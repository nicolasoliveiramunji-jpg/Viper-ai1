const { app, BrowserWindow, Menu, shell, nativeImage } = require('electron');
const path = require('path');

const APP_URL = 'https://aurora-ai-app.vercel.app';
const APP_HOST = 'aurora-ai-app.vercel.app';

// Instância única: clicar de novo foca a janela aberta
if (!app.requestSingleInstanceLock()) {
  app.quit();
}

let mainWindow = null;

function isInternal(url) {
  try {
    const u = new URL(url);
    return (
      u.hostname === APP_HOST ||
      u.hostname.endsWith('.vercel.app') ||
      u.hostname.endsWith('.supabase.co') // login/sessão
    );
  } catch {
    return false;
  }
}

function createWindow() {
  const icon = nativeImage.createFromPath(path.join(__dirname, 'build', 'icon.png'));

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    title: 'AURORA AI',
    icon,
    backgroundColor: '#050816',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });

  // Sem menu de navegador nenhum
  Menu.setApplicationMenu(null);
  mainWindow.setMenuBarVisibility(false);

  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.loadURL(APP_URL);

  // Título sempre AURORA AI
  mainWindow.on('page-title-updated', (e) => {
    e.preventDefault();
    mainWindow.setTitle('AURORA AI');
  });

  // Links externos (WhatsApp, Instagram, pagamentos...) abrem no navegador padrão
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isInternal(url)) {
      mainWindow.loadURL(url);
    } else {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (e, url) => {
    if (!isInternal(url)) {
      e.preventDefault();
      shell.openExternal(url);
    }
  });

  // Atalhos úteis sem menu: F5/Ctrl+R recarrega, Ctrl+Shift+I devtools (só se precisar)
  mainWindow.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    const key = input.key.toLowerCase();
    if (key === 'f5' || ((input.control || input.meta) && key === 'r')) {
      mainWindow.webContents.reload();
    }
    if ((input.control || input.meta) && input.shift && key === 'i') {
      mainWindow.webContents.toggleDevTools();
    }
    // Alt+Left / Alt+Right voltar/avançar
    if (input.alt && key === 'arrowleft') mainWindow.webContents.navigationHistory.goBack();
    if (input.alt && key === 'arrowright') mainWindow.webContents.navigationHistory.goForward();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  app.setName('AURORA AI');
  if (process.platform === 'win32') app.setAppUserModelId('com.auroraai.desktop');
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
