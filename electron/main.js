const { app, BrowserWindow } = require("electron");
const { spawn } = require("child_process");
const path = require("path");

let panelProcess;

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    title: "YStudios Panel",
    backgroundColor: "#090d18",
    webPreferences: { nodeIntegration: false, contextIsolation: true }
  });
  win.loadURL("http://127.0.0.1:3000");
  win.setMenuBarVisibility(false);
}

app.whenReady().then(() => {
  panelProcess = spawn(process.execPath, [path.join(__dirname, "..", "server.js")], {
    cwd: path.join(__dirname, ".."),
    env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" }
  });
  setTimeout(createWindow, 1200);
});

app.on("window-all-closed", () => app.quit());
app.on("quit", () => {
  if (panelProcess && !panelProcess.killed) panelProcess.kill();
});
