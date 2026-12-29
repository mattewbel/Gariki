const { app } = require('electron');
const fs = require('fs');
const path = require('path');

// Works once the installer is built with a download address ("publish" in package.json); without one there is nothing to ask.
let updater, tell, version;
function start(onState) {
  if (process.platform === 'darwin') return; // shortcut: macOS updates only apps with an Apple certificate; until there is one they download the new version themselves
  if (!app.isPackaged || !fs.existsSync(path.join(process.resourcesPath, 'app-update.yml'))) return;
  tell = onState;
  updater = require('electron-updater').autoUpdater;
  updater.autoDownload = updater.autoInstallOnAppQuit = false; // only when the user presses the button
  updater.on('update-available', (i) => { version = i.version; tell({ version }); });
  updater.on('download-progress', (p) => tell({ version, percent: Math.floor(p.percent) }));
  updater.on('error', () => {}); // offline is no news; install() reports its own errors
  updater.checkForUpdates().catch(() => {});
}
async function install() { await updater.downloadUpdate(); updater.quitAndInstall(true, true); }
module.exports = { start, install };
