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
const audits = [];

const JOB_KITS = {
  agricultor: "Granjero",
  granjero: "Granjero"
};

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

function requireMinecraft(req, res) {
  if (!minecraft || minecraft.killed) {
    res.status(409).json({ ok: false, error: "El servidor está detenido" });
    return false;
  }
  return true;
}

function executeMinecraftCommand(command) {
  minecraft.stdin.write(`${command}\n`);
  pushLog(`> ${command}`);
}

function cleanPlayerName(value) {
  return String(value || "").trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 16);
}

function cleanPluginValue(value) {
  return String(value || "").trim().replace(/[^a-zA-Z0-9_.-]/g, "").slice(0, 64);
}

app.get("/api/kits", (_req, res) => {
  const kitDir = path.join(SERVER_DIR, "plugins", "PlayerKits2", "kits");
  if (!fs.existsSync(kitDir)) return res.json({ kits: [] });
  const kits = fs.readdirSync(kitDir)
    .filter(name => name.toLowerCase().endsWith(".yml"))
    .map(name => name.slice(0, -4))
    .sort((a, b) => a.localeCompare(b));
  res.json({ kits });
});

app.get("/api/roles", (_req, res) => {
  res.json({ roles: ["default", "helper", "mod", "t.mod", "owner"] });
});

app.get("/api/jobs", (_req, res) => {
  res.json({
    jobs: ["agricultor", "minero", "Constructor", "Cazador", "carpintero", "explorador", "pescador", "cavador"]
  });
});

app.post("/api/role", (req, res) => {
  if (!requireMinecraft(req, res)) return;
  const player = cleanPlayerName(req.body.player);
  const role = cleanPluginValue(req.body.role);
  if (!player || !role) return res.status(400).json({ ok: false, error: "Jugador o rango inválido" });

  executeMinecraftCommand(`lp user ${player} parent set ${role}`);
  audits.push({ at: new Date().toISOString(), action: "role", player, role });
  res.json({ ok: true, message: `${player} ahora tiene el rango ${role}` });
});

app.post("/api/job", (req, res) => {
  if (!requireMinecraft(req, res)) return;
  const player = cleanPlayerName(req.body.player);
  const job = cleanPluginValue(req.body.job);
  const action = req.body.action === "remove" ? "remove" : "assign";
  if (!player || !job) return res.status(400).json({ ok: false, error: "Jugador o trabajo inválido" });

  if (action === "remove") {
    executeMinecraftCommand(`jobs fire ${player} ${job}`);
  } else {
    executeMinecraftCommand(`jobs employ ${player} ${job}`);
  }

  const kit = JOB_KITS[job.toLowerCase()];
  if (kit) {
    if (action === "assign") {
      executeMinecraftCommand(`lp user ${player} permission set playerkits.kit.${kit} true`);
    } else {
      executeMinecraftCommand(`lp user ${player} permission unset playerkits.kit.${kit}`);
    }
  }

  audits.push({ at: new Date().toISOString(), action: action === "assign" ? "job.assign" : "job.remove", player, job, kit: kit || null });
  res.json({ ok: true, message: `${action === "assign" ? "Trabajo asignado" : "Trabajo retirado"}: ${job}` });
});

app.post("/api/kit/grant", (req, res) => {
  if (!requireMinecraft(req, res)) return;
  const player = cleanPlayerName(req.body.player);
  const kit = cleanPluginValue(req.body.kit);
  if (!player || !kit) return res.status(400).json({ ok: false, error: "Jugador o kit inválido" });

  executeMinecraftCommand(`lp user ${player} permission set playerkits.kit.${kit} true`);
  executeMinecraftCommand(`kit give ${kit} ${player}`);
  audits.push({ at: new Date().toISOString(), action: "kit.grant", player, kit });
  res.json({ ok: true, message: `Kit ${kit} entregado a ${player}` });
});

app.post("/api/kit/revoke", (req, res) => {
  if (!requireMinecraft(req, res)) return;
  const player = cleanPlayerName(req.body.player);
  const kit = cleanPluginValue(req.body.kit);
  if (!player || !kit) return res.status(400).json({ ok: false, error: "Jugador o kit inválido" });

  executeMinecraftCommand(`lp user ${player} permission unset playerkits.kit.${kit}`);
  audits.push({ at: new Date().toISOString(), action: "kit.revoke", player, kit });
  res.json({ ok: true, message: `Acceso al kit ${kit} retirado de ${player}` });
});

app.get("/api/audits", (_req, res) => res.json({ audits: audits.slice(-100).reverse() }));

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
