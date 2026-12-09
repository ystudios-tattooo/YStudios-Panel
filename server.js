const express = require("express");
const http = require("http");
const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");
const os = require("os");
const archiver = require("archiver");

const app = express();
const server = http.createServer(app);
const PORT = Number(process.env.PORT || 3000);
const SERVER_DIR = process.env.MINECRAFT_DIR ||
  path.join(process.env.USERPROFILE || "", "Desktop", "Survival Clasico 1.21.4 Y Studios");
const PANEL_TOKEN = process.env.YSTUDIOS_TOKEN || "";

let minecraft = null;
let logs = [];
let serverStatus = "offline";

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

function isAuthorized(req) {
  if (!PANEL_TOKEN) return true;
  return req.headers["x-ystudios-token"] === PANEL_TOKEN ||
    req.query.token === PANEL_TOKEN;
}

function apiGuard(req, res, next) {
  if (isAuthorized(req)) return next();
  res.status(401).json({ error: "No autorizado" });
}

function pushLog(line) {
  logs.push(line);
  if (logs.length > 1500) logs.shift();
}

function startServer() {
  if (minecraft && !minecraft.killed) return { ok: false, error: "El servidor ya está iniciado" };
  if (!fs.existsSync(path.join(SERVER_DIR, "server.jar"))) {
    return { ok: false, error: `No existe server.jar en ${SERVER_DIR}` };
  }

  minecraft = spawn("java", [
    "-Xmx4096M", "-Xms4096M", "-jar", "server.jar", "nogui"
  ], { cwd: SERVER_DIR, windowsHide: true });
  serverStatus = "starting";

  minecraft.stdout.on("data", data => {
    const text = data.toString();
    text.split(/\r?\n/).filter(Boolean).forEach(pushLog);
  });
  minecraft.stderr.on("data", data => {
    const text = data.toString();
    text.split(/\r?\n/).filter(Boolean).forEach(pushLog);
  });
  minecraft.on("spawn", () => pushLog("[YStudios] Servidor iniciado"));
  minecraft.on("exit", (code, signal) => {
    pushLog(`[YStudios] Servidor detenido (codigo ${code}, señal ${signal})`);
    serverStatus = "offline";
    minecraft = null;
  });
  return { ok: true };
}

app.use("/api", apiGuard);

app.get("/api/status", (_req, res) => {
  res.json({
    status: serverStatus,
    running: Boolean(minecraft && !minecraft.killed),
    serverDir: SERVER_DIR,
    minecraftPid: minecraft ? minecraft.pid : null,
    platform: `${os.platform()} ${os.arch()}`,
    logs: logs.slice(-300)
  });
});

app.post("/api/start", (_req, res) => res.json(startServer()));

app.post("/api/stop", (_req, res) => {
  if (!minecraft || minecraft.killed) return res.json({ ok: false, error: "El servidor ya está detenido" });
  minecraft.stdin.write("stop\n");
  serverStatus = "stopping";
  res.json({ ok: true });
});

app.post("/api/restart", (_req, res) => {
  if (!minecraft || minecraft.killed) {
    return res.json(startServer());
  }
  minecraft.once("exit", () => startServer());
  minecraft.stdin.write("stop\n");
  serverStatus = "restarting";
  res.json({ ok: true });
});

app.post("/api/command", (req, res) => {
  const command = String(req.body.command || "").trim();
  if (!command) return res.status(400).json({ ok: false, error: "Comando vacío" });
  if (!minecraft || minecraft.killed) return res.status(409).json({ ok: false, error: "El servidor está detenido" });
  minecraft.stdin.write(`${command}\n`);
  pushLog(`> ${command}`);
  res.json({ ok: true });
});

app.get("/api/files", (req, res) => {
  const requested = path.resolve(SERVER_DIR, String(req.query.path || "."));
  if (requested !== SERVER_DIR && !requested.startsWith(`${SERVER_DIR}${path.sep}`)) {
    return res.status(403).json({ error: "Ruta fuera del servidor" });
  }
  try {
    const entries = fs.readdirSync(requested, { withFileTypes: true }).map(entry => ({
      name: entry.name,
      type: entry.isDirectory() ? "directory" : "file",
      size: entry.isDirectory() ? null : fs.statSync(path.join(requested, entry.name)).size
    }));
    res.json({ path: path.relative(SERVER_DIR, requested) || ".", entries });
  } catch (error) {
    res.status(404).json({ error: error.message });
  }
});

app.post("/api/backups", (_req, res) => {
  const backupDir = path.join(SERVER_DIR, "backups");
  fs.mkdirSync(backupDir, { recursive: true });
  const name = `backup-${new Date().toISOString().replace(/[:.]/g, "-")}.zip`;
  const output = fs.createWriteStream(path.join(backupDir, name));
  const archive = archiver("zip", { zlib: { level: 9 } });
  output.on("close", () => res.json({ ok: true, name, bytes: archive.pointer() }));
  archive.on("error", error => res.status(500).json({ ok: false, error: error.message }));
  archive.pipe(output);
  for (const item of fs.readdirSync(SERVER_DIR)) {
    if (item === "backups" || item === "logs") continue;
    const itemPath = path.join(SERVER_DIR, item);
    fs.statSync(itemPath).isDirectory()
      ? archive.directory(itemPath, item)
      : archive.file(itemPath, { name: item });
  }
  archive.finalize();
});

server.listen(PORT, "0.0.0.0", () => {
  pushLog(`[YStudios] Panel disponible en http://localhost:${PORT}`);
  console.log(`YStudios Panel escuchando en puerto ${PORT}`);
});
