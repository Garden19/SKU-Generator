const {
  app,
  BrowserWindow
} = require('electron');

const path = require('path');

function createWindow() {
  const mainWindow =
    new BrowserWindow({
      width: 1400,
      height: 900,

      minWidth: 900,
      minHeight: 650,

      title: 'SKU Generator',

      autoHideMenuBar: true,

      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false
      }
    });

  const indexPath =
    path.join(
      __dirname,
      '..',
      'dist',
      'sku-generator-frontend',
      'browser',
      'index.html'
    );

  mainWindow.loadFile(indexPath);
}

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (
      BrowserWindow
        .getAllWindows()
        .length === 0
    ) {
      createWindow();
    }
  });
});

app.on(
  'window-all-closed',
  () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  }
);