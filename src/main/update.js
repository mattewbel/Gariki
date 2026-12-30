const { app } = require('electron');
const fs = require('fs');
const path = require('path');

// Asks the releases on GitHub ("publish" in package.json). The first installer with that address is 1.0.2: older ones have to be replaced by hand.
let updater, tell, version;
function start(onState) {
  if (process.platform === 'darwin') return; // shortcut: macOS updates only apps with an Apple certificate; until there is one they download the new version themselves
  if (!app.isPackaged || !fs.existsSync(path.join(process.resourcesPath, 'app-update.yml'))) return;
  tell = onState;
  updater = require('electron-updater').autoUpdater;
  updater.autoDownload = false; // only when the user presses the button. What was downloaded then goes in at the latest when the app closes
  updater.on('update-available', (i) => { version = i.version; tell({ version }); });
  updater.on('download-progress', (p) => tell({ version, percent: Math.floor(p.percent) }));
  updater.on('error', () => {}); // offline is no news; install() reports its own errors
  updater.checkForUpdates().catch(() => {});
}
// The download takes a while. Whoever has started to talk or work meanwhile is not thrown out.
async function install(idle) { await updater.downloadUpdate(); if (idle()) updater.quitAndInstall(true, true); else tell({ version, later: true }); }
module.exports = { start, install };
