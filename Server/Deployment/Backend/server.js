const express = require("express");
const cors = require("cors");
const pool = require("./db");

const app = express();

const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || '0.0.0.0';

const allowedOrigins = [
  "http://localhost:4200",
  "null"
];

app.use(
  cors({
    origin: (origin, callback) => {
      if (
        !origin ||
        allowedOrigins.includes(origin)
      ) {
        callback(null, true);
        return;
      }

      callback(
        new Error(
          `Origin ${origin} is not allowed by CORS`
        )
      );
    }
  })
);

const sseClients = new Set();

function broadcastSkuChanged(action, id = null) {
  const data = JSON.stringify({
    type: 'sku-changed',
    action,
    id
  });

  for (const client of sseClients) {
    client.write(`event: sku-changed\ndata: ${data}\n\n`);
  }
}

app.use(express.json());

function cleanValue(value, length) {
  if (!value || typeof value !== "string") {
    return "";
  }

  return value
    .trim()
    .replace(/[\s-]+/g, "")
    .toUpperCase()
    .slice(0, length);
}

function generateSku(data) {
  return (
    cleanValue(data.brand, 0) +
    cleanValue(data.series, 2) +
    cleanValue(data.model, 4) +
    cleanValue(data.opt1, 2) +
    cleanValue(data.opt2, 2) +
    cleanValue(data.opt3, 2) +
    cleanValue(data.opt4, 2) +
    cleanValue(data.colour, 1) +
    cleanValue(data.grade, 1)
  );
}

function generateIdentifiers(data) {
  return [
    data.brand,
    data.series,
    data.model,
    data.opt1,
    data.opt2,
    data.opt3,
    data.opt4,
    data.colour,
    data.grade,
  ]
    .filter((value) => typeof value === "string" && value.trim())
    .map((value) => value.trim())
    .join(" ");
}

function normaliseValue(value) {
  if (!value || typeof value !== "string") {
    return null;
  }

  const cleaned = value.trim().toLowerCase();

  return cleaned || null;
}

async function findDuplicate(data) {
  const result = await pool.query(
    `
    SELECT *
    FROM sku_entries
    WHERE deleted = FALSE
      AND NULLIF(LOWER(TRIM(brand)), '') IS NOT DISTINCT FROM $1
      AND NULLIF(LOWER(TRIM(series)), '') IS NOT DISTINCT FROM $2
      AND NULLIF(LOWER(TRIM(model)), '') IS NOT DISTINCT FROM $3
      AND NULLIF(LOWER(TRIM(opt1)), '') IS NOT DISTINCT FROM $4
      AND NULLIF(LOWER(TRIM(opt2)), '') IS NOT DISTINCT FROM $5
      AND NULLIF(LOWER(TRIM(opt3)), '') IS NOT DISTINCT FROM $6
      AND NULLIF(LOWER(TRIM(opt4)), '') IS NOT DISTINCT FROM $7
      AND NULLIF(LOWER(TRIM(colour)), '') IS NOT DISTINCT FROM $8
      AND NULLIF(LOWER(TRIM(grade)), '') IS NOT DISTINCT FROM $9
    LIMIT 1
    `,
    [
      normaliseValue(data.brand),
      normaliseValue(data.series),
      normaliseValue(data.model),
      normaliseValue(data.opt1),
      normaliseValue(data.opt2),
      normaliseValue(data.opt3),
      normaliseValue(data.opt4),
      normaliseValue(data.colour),
      normaliseValue(data.grade),
    ]
  );

  return result.rows[0] || null;
}

app.get("/", (req, res) => {
  res.send("SKU Generator API is running");
});

app.get('/api/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  if (res.flushHeaders) {
    res.flushHeaders();
  }

  sseClients.add(res);

  res.write(
    `event: connected\ndata: ${JSON.stringify({
      type: 'connected'
    })}\n\n`
  );

  req.on('close', () => {
    sseClients.delete(res);
  });
});

app.get("/api/database-test", async (req, res) => {
  try {
    const result = await pool.query("SELECT NOW()");

    res.json({
      message: "Database connected successfully",
      time: result.rows[0].now,
    });
  } catch (error) {
    console.error(error);

    res.status(500).json({
      message: "Database connection failed",
    });
  }
});

app.get("/api/skus", async (req, res) => {
  try {
    const result = await pool.query(
      `
      SELECT *
      FROM sku_entries
      ORDER BY created_at DESC
      `
    );

    res.json(result.rows);
  } catch (error) {
    console.error(error);

    res.status(500).json({
      message: "Could not retrieve SKUs",
    });
  }
});

app.get("/api/skus/active", async (req, res) => {
  try {
    const result = await pool.query(
      `
      SELECT *
      FROM sku_entries
      WHERE deleted = FALSE
      ORDER BY created_at DESC
      `
    );

    res.json(result.rows);
  } catch (error) {
    console.error(error);

    res.status(500).json({
      message: "Could not retrieve active SKUs",
    });
  }
});

app.get("/api/skus/deleted", async (req, res) => {
  try {
    const result = await pool.query(
      `
      SELECT *
      FROM sku_entries
      WHERE deleted = TRUE
      ORDER BY created_at DESC
      `
    );

    res.json(result.rows);
  } catch (error) {
    console.error(error);

    res.status(500).json({
      message: "Could not retrieve deleted SKUs",
    });
  }
});

app.post("/api/skus/check-duplicate", async (req, res) => {
  try {
    const duplicate = await findDuplicate(req.body);

    res.json({
      duplicate: duplicate !== null,
      existingEntry: duplicate,
    });
  } catch (error) {
    console.error(error);

    res.status(500).json({
      message: "Could not check for duplicate SKU",
    });
  }
});

app.post("/api/skus", async (req, res) => {
  try {
    const skuData = req.body;

    if (
      !skuData.createdBy ||
      typeof skuData.createdBy !== "string" ||
      !skuData.createdBy.trim()
    ) {
      return res.status(400).json({
        message: "Created by is required",
      });
    }

    const hasProductData =
      normaliseValue(skuData.brand) ||
      normaliseValue(skuData.series) ||
      normaliseValue(skuData.model) ||
      normaliseValue(skuData.opt1) ||
      normaliseValue(skuData.opt2) ||
      normaliseValue(skuData.opt3) ||
      normaliseValue(skuData.opt4) ||
      normaliseValue(skuData.colour) ||
      normaliseValue(skuData.grade);

    if (!hasProductData) {
      return res.status(400).json({
        message: "At least one SKU field is required",
      });
    }

    const duplicate = await findDuplicate(skuData);

    if (duplicate && skuData.allowDuplicate !== true) {
      return res.status(409).json({
        message: "Duplicate SKU entry found",
        duplicate: true,
        existingEntry: duplicate,
      });
    }

    const sku = generateSku(skuData);
    const identifiers = generateIdentifiers(skuData);

    const result = await pool.query(
      `
      INSERT INTO sku_entries (
        brand,
        series,
        model,
        opt1,
        opt2,
        opt3,
        opt4,
        colour,
        grade,
        identifiers,
        sku,
        created_by
      )
      VALUES (
        $1, $2, $3, $4, $5, $6,
        $7, $8, $9, $10, $11, $12
      )
      RETURNING *
      `,
      [
        normaliseValueForStorage(skuData.brand),
        normaliseValueForStorage(skuData.series),
        normaliseValueForStorage(skuData.model),
        normaliseValueForStorage(skuData.opt1),
        normaliseValueForStorage(skuData.opt2),
        normaliseValueForStorage(skuData.opt3),
        normaliseValueForStorage(skuData.opt4),
        normaliseValueForStorage(skuData.colour),
        normaliseValueForStorage(skuData.grade),
        identifiers,
        sku,
        skuData.createdBy.trim(),
      ]
    );

    broadcastSkuChanged('created', result.rows[0].id);

    res.status(201).json({
      message: "SKU saved successfully",
      entry: result.rows[0],
    });
  } catch (error) {
    console.error(error);

    res.status(500).json({
      message: "Could not save SKU",
    });
  }
});

function normaliseValueForStorage(value) {
  if (!value || typeof value !== "string") {
    return null;
  }

  const cleaned = value.trim();

  return cleaned || null;
}

app.patch("/api/skus/:id/delete", async (req, res) => {
  try {
    const id = req.params.id;

    const deletedBy =
      typeof req.body.deletedBy === "string" &&
      req.body.deletedBy.trim()
        ? req.body.deletedBy.trim()
        : "Unknown";

    const result = await pool.query(
      `
      UPDATE sku_entries
      SET
        deleted = TRUE,
        deleted_by = $1,
        deleted_at = NOW()
      WHERE id = $2
        AND deleted = FALSE
      RETURNING *
      `,
      [deletedBy, id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        message: "Active SKU entry not found",
      });
    }

    broadcastSkuChanged('deleted', result.rows[0].id);

    res.json({
      message: "SKU moved to deleted",
      entry: result.rows[0],
    });
  } catch (error) {
    console.error(error);

    res.status(500).json({
      message: "Could not delete SKU",
    });
  }
});

app.patch("/api/skus/:id/restore", async (req, res) => {
  try {
    const id = req.params.id;

    const result = await pool.query(
      `
      UPDATE sku_entries
      SET
        deleted = FALSE,
        deleted_by = NULL,
        deleted_at = NULL
      WHERE id = $1
        AND deleted = TRUE
      RETURNING *
      `,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        message: "Deleted SKU entry not found",
      });
    }

    broadcastSkuChanged('restored', result.rows[0].id);

    res.json({
      message: "SKU restored successfully",
      entry: result.rows[0],
    });
  } catch (error) {
    console.error(error);

    res.status(500).json({
      message: "Could not restore SKU",
    });
  }
});

app.delete("/api/skus/:id", async (req, res) => {
  try {
    const id = req.params.id;

    const result = await pool.query(
      `
      DELETE FROM sku_entries
      WHERE id = $1
        AND deleted = TRUE
      RETURNING *
      `,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        message: "Deleted SKU entry not found",
      });
    }

    broadcastSkuChanged('permanently-deleted', result.rows[0].id);

    res.json({
      message: "SKU permanently deleted",
      entry: result.rows[0],
    });
  } catch (error) {
    console.error(error);

    res.status(500).json({
      message: "Could not permanently delete SKU",
    });
  }
});

app.listen(PORT, HOST, () => {
  console.log(`SKU Server running on ${HOST}:${PORT}`);
  console.log(`Local:   http://localhost:${PORT}`);
  console.log(`Network: http://<SERVER-IP>:${PORT}`);
});