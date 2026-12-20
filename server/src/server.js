const express = require("express");
const http = require("http");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.HOST || "::";
const SECRET = process.env.JWT_SECRET;

if (!SECRET || SECRET.length < 32) {
  throw new Error("Set JWT_SECRET to at least 32 characters.");
}

const DATA = path.join(__dirname, "../data");
const DB = path.join(DATA, "database.json");

fs.mkdirSync(DATA, { recursive: true });

function readDB() {
  try {
    return JSON.parse(fs.readFileSync(DB, "utf8"));
  } catch {
    return { devices: [], pairing: [], licenses: [] };
  }
}

let database = readDB();

function saveDB() {
  const temp = DB + ".tmp";
  fs.writeFileSync(temp, JSON.stringify(database, null, 2), {
    mode: 0o600
  });
  fs.renameSync(temp, DB);
}

function id() {
  return crypto.randomUUID();
}

function hash(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function token(payload, expiresIn) {
  return jwt.sign(payload, SECRET, { expiresIn });
}

function adminAuth(req, res, next) {
  const value = req.headers.authorization || "";
  const raw = value.startsWith("Bearer ") ? value.slice(7) : "";

  try {
    const decoded = jwt.verify(raw, SECRET);
    if (decoded.role !== "admin") throw new Error("Unauthorized");
    req.admin = decoded;
    next();
  } catch {
    res.status(401).json({ error: "Authentication required" });
  }
}

function deviceAuth(req, res, next) {
  const value = req.headers.authorization || "";
  const raw = value.startsWith("Bearer ") ? value.slice(7) : "";

  if (!raw) return res.status(401).json({ error: "Device token required" });

  const digest = hash(raw);
  const device = database.devices.find(d => d.tokenHash === digest);

  if (!device) return res.status(401).json({ error: "Invalid device token" });

  req.device = device;
  next();
}

app.use(express.json({ limit: "32kb" }));
app.use(express.static(path.join(__dirname, "../../dashboard")));

app.get("/api/health", (req, res) => {
  res.json({
    status: "online",
    service: "RatSupport Pro",
    version: "1.0.0",
    network: "IPv4 + IPv6"
  });
});

// Admin login
app.post("/api/login", async (req, res) => {
  const { username, password } = req.body || {};

  const expectedUser = process.env.ADMIN_USERNAME || "admin";
  const expectedPass = process.env.ADMIN_PASSWORD;

  if (!expectedPass || expectedPass.length < 12) {
    return res.status(503).json({
      error: "Configure a strong ADMIN_PASSWORD before login"
    });
  }

  if (username !== expectedUser || password !== expectedPass) {
    return res.status(401).json({ error: "Invalid credentials" });
  }

  const accessToken = token({ role: "admin" }, "8h");

  res.json({ token: accessToken });
});

// Admin dashboard device listing
app.get("/api/devices", adminAuth, (req, res) => {
  res.json(database.devices.map(d => ({
    id: d.id,
    name: d.name,
    model: d.model,
    status: d.status,
    lastSeen: d.lastSeen,
    createdAt: d.createdAt
  })));
});

// Generate single-use pairing code
app.post("/api/pairing", adminAuth, (req, res) => {
  const code = crypto.randomInt(100000, 999999).toString();

  database.pairing = database.pairing.filter(
    p => p.expiresAt > Date.now() && !p.used
  );

  database.pairing.push({
    codeHash: hash(code),
    expiresAt: Date.now() + 10 * 60 * 1000,
    used: false
  });

  saveDB();

  res.json({
    code,
    expiresInSeconds: 600,
    instructions: "Enter this code in the Android app."
  });
});

// Android enrollment
app.post("/api/device/pair", (req, res) => {
  const { code, name, model, consent } = req.body || {};

  if (consent !== true) {
    return res.status(400).json({ error: "User consent is required" });
  }

  if (!/^\d{6}$/.test(String(code || ""))) {
    return res.status(400).json({ error: "Invalid pairing code" });
  }

  const pairing = database.pairing.find(p =>
    !p.used &&
    p.expiresAt > Date.now() &&
    p.codeHash === hash(code)
  );

  if (!pairing) {
    return res.status(401).json({ error: "Pairing code expired or invalid" });
  }

  pairing.used = true;

  const secret = crypto.randomBytes(32).toString("hex");

  const device = {
    id: id(),
    name: String(name || "Android Device").slice(0, 80),
    model: String(model || "Unknown").slice(0, 80),
    tokenHash: hash(secret),
    status: "online",
    lastSeen: new Date().toISOString(),
    createdAt: new Date().toISOString(),
    health: {}
  };

  database.devices.push(device);
  saveDB();

  res.json({
    success: true,
    deviceId: device.id,
    deviceToken: secret
  });

  io.emit("device:update", {
    id: device.id,
    name: device.name,
    status: device.status
  });
});

// Authorized device heartbeat
app.post("/api/device/heartbeat", deviceAuth, (req, res) => {
  const body = req.body || {};

  const health = {
    battery: Number.isFinite(body.battery)
      ? Math.max(0, Math.min(100, body.battery))
      : null,
    charging: body.charging === true,
    appVersion: String(body.appVersion || "unknown").slice(0, 30)
  };

  req.device.status = "online";
  req.device.lastSeen = new Date().toISOString();
  req.device.health = health;

  saveDB();

  io.emit("device:update", {
    id: req.device.id,
    name: req.device.name,
    status: "online",
    lastSeen: req.device.lastSeen,
    health
  });

  res.json({ success: true });
});

// License creation
app.post("/api/licenses", adminAuth, (req, res) => {
  const { type, customer } = req.body || {};

  if (!["monthly", "lifetime"].includes(type)) {
    return res.status(400).json({ error: "Invalid license type" });
  }

  const key = crypto.randomBytes(20).toString("hex").toUpperCase();

  const license = {
    id: id(),
    key,
    type,
    customer: String(customer || "Unassigned").slice(0, 100),
    createdAt: new Date().toISOString(),
    expiresAt: type === "monthly"
      ? new Date(Date.now() + 30 * 86400000).toISOString()
      : null
  };

  database.licenses.push(license);
  saveDB();

  res.json(license);
});

app.get("/api/licenses", adminAuth, (req, res) => {
  res.json(database.licenses.map(({ id, type, customer, createdAt, expiresAt }) => ({
    id, type, customer, createdAt, expiresAt
  })));
});

// Revoke access to a device
app.delete("/api/devices/:id", adminAuth, (req, res) => {
  const before = database.devices.length;

  database.devices = database.devices.filter(d => d.id !== req.params.id);
  saveDB();

  if (before === database.devices.length) {
    return res.status(404).json({ error: "Device not found" });
  }

  io.emit("device:removed", { id: req.params.id });

  res.json({ success: true });
});

// Socket authentication
io.use((socket, next) => {
  try {
    const decoded = jwt.verify(socket.handshake.auth.token, SECRET);
    if (decoded.role !== "admin") throw new Error("Unauthorized");
    next();
  } catch {
    next(new Error("Unauthorized"));
  }
});

io.on("connection", socket => {
  socket.emit("dashboard:connected", { success: true });
});

// Mark stale devices offline
setInterval(() => {
  let changed = false;

  for (const device of database.devices) {
    if (Date.now() - Date.parse(device.lastSeen) > 120000 &&
        device.status !== "offline") {
      device.status = "offline";
      changed = true;
    }
  }

  if (changed) {
    saveDB();
    io.emit("devices:refresh");
  }
}, 30000).unref();

server.listen(PORT, HOST, () => {
  console.log("RatSupport Pro server running");
  console.log(`Port: ${PORT}`);
  console.log(`Host: ${HOST}`);
  console.log(`Dashboard: http://127.0.0.1:${PORT}`);
});
