# SKU Generator

A Windows desktop application for creating, managing, and sharing product **stock keeping units (SKUs)** across computers on the same local network.

SKU Generator combines an Angular/Electron desktop interface with a Node.js API, a PostgreSQL database, and a Windows service for hosting the server components.

## Features

- **Structured SKU creation:** build SKUs using Brand, Series, Model, up to four optional fields, Colour, and Grade.
- **Live preview:** see the SKU as you complete its fields.
- **Shared SKU register:** view and search SKUs created by connected users.
- **Copy SKUs:** quickly copy a generated SKU for use elsewhere.
- **Duplicate checks:** receive a warning before adding an existing SKU, with an option to proceed.
- **Record management:** soft-delete, restore, and permanently delete entries.
- **Real-time updates:** connected clients receive updates through server-sent events (SSE).
- **Server settings:** save the server's IP address and test the connection from the desktop app.

## Technology stack

| Component | Technology | Purpose |
| --- | --- | --- |
| Desktop UI | Angular, TypeScript, HTML, CSS | SKU creation and management interface |
| Desktop packaging | Electron | Windows desktop application |
| API | Node.js, Express | SKU operations and communication with the database |
| Database | PostgreSQL | Central storage for SKU records |
| Server host | .NET Windows Service | Runs the server components on Windows |
| Live updates | Server-sent events (SSE) | Keeps connected clients in sync |
| Installers | Electron packaging and NSIS | Desktop and server installation |

## How it works

```text
Windows client PC                           Windows server PC
┌───────────────────────┐                   ┌────────────────────────────┐
│ SKU Generator         │                   │ SKU Server                 │
│ Angular + Electron    │                   │ .NET Windows Service       │
│                       │                   │                            │
│ SKU editor and ledger ├── HTTP / SSE ────►│ Node.js / Express API      │
│ Server IP settings    │     port 3000     │           │                │
└───────────────────────┘                   │           ▼                │
                                            │ PostgreSQL database        │
                                            └────────────────────────────┘
```

The desktop application connects to the **server's LAN IP address**, rather than requiring a publicly hosted website. Multiple client computers can use the same central database.

## Repository structure

```text
SKU-Generator/
├── Backend/
│   ├── db.js                 # Database connection logic
│   ├── server.js             # Express API
│   ├── package.json
│   ├── package-lock.json
│   ├── .env                  # Local configuration (not committed)
│   └── runtime/              # Runtime data (not committed)
├── Frontend/
│   ├── src/                  # Angular application
│   ├── electron/             # Electron main process
│   ├── public/               # Static assets
│   ├── angular.json
│   ├── package.json
│   └── package-lock.json
├── Server/
│   ├── Deployment/           # Server deployment resources
│   ├── SkuServerService/     # .NET Windows Service source
│   └── SKU Server Setup.nsi  # NSIS installer script
├── .gitignore
└── README.md
```

Folders such as `node_modules`, Angular build output, packaged installers, and local runtime data are intentionally excluded from Git.

## Installing the application on Windows

The project has **two separate applications**:

1. **SKU Server** — installed on the computer hosting the database and API.
2. **SKU Generator** — installed on each computer used to generate SKUs.

### 1. Install the server

Build or obtain the server installer, `SKU Server Setup.exe`, from your own project build. The server installer is designed to provision the PostgreSQL database, install the backend and Windows service, and configure access to TCP port `3000`.

After installation, note the **LAN IP address** of the server PC (for example, `192.168.1.50`). The server computer must be powered on and accessible for clients to use the shared database.

### 2. Install the desktop application

Build or obtain `SKU Generator Setup.exe`, then install it on each Windows client PC.

Open **Server Settings** in the application, enter the server address using the server's IP and port, and run the connection test.

For example:

```text
http://192.168.1.50:3000
```

Replace this example address with the actual IP of your server PC. `localhost` refers to the **current computer**, so it is not the correct address when connecting from a different PC.

> **Network scope:** This configuration is intended for a trusted local network. Do not expose port `3000` directly to the public internet without adding suitable authentication, access controls, and HTTPS.

## Running from source (development)

### Prerequisites

- Node.js and npm
- PostgreSQL, with the project's database and schema configured
- Windows for the Electron installer and Windows service
- The .NET SDK if you intend to build or modify the Windows service

### 1. Start the backend

From the repository root:

```powershell
cd Backend
npm install
```

Configure `Backend/.env` with the database settings **expected by `Backend/db.js`**. The exact variable names and values must match the current source code. Never commit credentials or a populated `.env` file.

Start the API:

```powershell
npm start
```

The development API normally listens at:

```text
http://localhost:3000
```

### 2. Start the Angular frontend

Open another terminal in the repository root:

```powershell
cd Frontend
npm install
npm start
```

Use the local address printed by Angular in the terminal to open the development interface.

### 3. Build the Electron application

From `Frontend`:

```powershell
npm run electron:build
```

The packaged desktop application is generated in the frontend's build/release output according to the current Electron packaging configuration.

For other available scripts, check `Frontend/package.json`.

### 4. Build the server installer

The Windows service source is in `Server/SkuServerService/`, and the NSIS installer script is `Server/SKU Server Setup.nsi`. Review `Server/Deployment/` and the installer script for the required build and packaging steps. The release output is not included in this repository.

## API overview

The backend provides the following routes:

| Method | Route | Purpose |
| --- | --- | --- |
| `GET` | `/api/database-test` | Test backend-to-database connectivity |
| `GET` | `/api/skus` | Get SKU records |
| `GET` | `/api/skus/active` | Get active SKUs |
| `GET` | `/api/skus/deleted` | Get deleted SKUs |
| `POST` | `/api/skus` | Create a SKU |
| `POST` | `/api/skus/check-duplicate` | Check for an existing SKU |
| `PATCH` | `/api/skus/:id/delete` | Soft-delete a SKU |
| `PATCH` | `/api/skus/:id/restore` | Restore a deleted SKU |
| `DELETE` | `/api/skus/:id` | Permanently delete a SKU |

The default PostgreSQL database is named `sku_generator`, with SKU records stored in `sku_entries`.

## Troubleshooting

**The desktop app cannot connect**

- Check that the server computer is on and connected to the same accessible network.
- Confirm that Server Settings contains the **server's IP address**, not the client's IP.
- Confirm that the Windows service/backend is running and that TCP port `3000` is permitted through the server firewall.
- Try the connection test in the application. The backend's `/api/database-test` endpoint can also help diagnose database connectivity.

**SKUs do not load or save**

- Confirm PostgreSQL is running on the server.
- Check the database connection settings used by `Backend/db.js`.
- Inspect backend or Windows service logs for errors.

**The installer is missing from GitHub**

- Build outputs in `Frontend/release/` and `Server/release/` are ignored intentionally. Build the installer locally, or publish a release asset separately if distributing the application.

## Security and repository hygiene

- Keep `.env` files, database passwords, tokens, and private keys out of Git.
- Do not commit `node_modules`, databases, runtime data, or generated installer files.
- Review deployment scripts before making the repository public; they should not contain real secrets or private network details.
- Back up the PostgreSQL database separately. Git tracks application source code, **not** live business data.

## Project status

Built for Windows PCs communicating with a central server over a local network. Installation, service configuration, and network access should be tested in each deployment environment.
