const fs = require("fs");
const http = require("http");
const https = require("https");
const path = require("path");
const crypto = require("crypto");
const express = require("express");

const app = express();
const PORT = Number(process.env.PORT || 3000);
const DATA_FILE = path.resolve(process.env.DATA_FILE || path.join(__dirname, "data", "locations.json"));
const DATA_DIR = path.dirname(DATA_FILE);
const EVALUATOR_PASSWORD = process.env.EVALUATOR_PASSWORD || "123456";
const SESSION_TTL_MS = 1000 * 60 * 60 * 8;

const clients = new Set();
const sessions = new Map();
let locations = loadLocations();

app.use(express.json({ limit: "32kb" }));
app.use(express.urlencoded({ extended: false }));
app.use(express.static(path.join(__dirname, "public")));

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, users: Object.keys(locations).length });
});

app.get("/api/evaluator/session", requireEvaluator, (_req, res) => {
  res.json({ ok: true });
});

app.post("/api/evaluator/login", (req, res) => {
  const password = typeof req.body.password === "string" ? req.body.password : "";

  if (!timingSafeEqual(password, EVALUATOR_PASSWORD)) {
    return res.status(401).json({ error: "Invalid evaluator password." });
  }

  const token = crypto.randomBytes(32).toString("hex");
  sessions.set(token, Date.now() + SESSION_TTL_MS);
  res.cookie("evaluator_session", token, {
    httpOnly: true,
    maxAge: SESSION_TTL_MS,
    sameSite: "lax",
    secure: Boolean(process.env.SSL_KEY_PATH && process.env.SSL_CERT_PATH)
  });
  res.json({ ok: true });
});

app.post("/api/evaluator/logout", (req, res) => {
  const token = getCookie(req, "evaluator_session");
  if (token) sessions.delete(token);
  res.clearCookie("evaluator_session");
  res.json({ ok: true });
});

app.get("/api/locations", requireEvaluator, (_req, res) => {
  res.json({ locations: Object.values(locations) });
});

app.post("/api/location", (req, res) => {
  const payload = normalizeLocation(req.body);

  if (!payload) {
    return res.status(400).json({ error: "Invalid location payload." });
  }

  locations[payload.userId] = payload;
  persistLocations();
  syncFirebase(payload).catch((error) => {
    console.error("Firebase sync failed:", error.message);
  });
  broadcast({ type: "location", location: payload, locations: Object.values(locations) });

  res.status(202).json({ ok: true, location: payload });
});

app.get("/api/locations/stream", requireEvaluator, (req, res) => {
  res.writeHead(200, {
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "Content-Type": "text/event-stream",
    "X-Accel-Buffering": "no"
  });

  res.write(`data: ${JSON.stringify({ type: "snapshot", locations: Object.values(locations) })}\n\n`);
  clients.add(res);

  req.on("close", () => {
    clients.delete(res);
  });
});

app.get("/admin", requireEvaluatorPage, (_req, res) => {
  res.sendFile(path.join(__dirname, "public", "admin.html"));
});

app.get("/evaluator", requireEvaluatorPage, (_req, res) => {
  res.sendFile(path.join(__dirname, "public", "admin.html"));
});

app.get("/user", (_req, res) => {
  res.sendFile(path.join(__dirname, "public", "user.html"));
});

app.get("/login", (_req, res) => {
  res.sendFile(path.join(__dirname, "public", "login.html"));
});

if (require.main === module) {
  const server = createServer(app);
  server.listen(PORT, () => {
    const protocol = server instanceof https.Server ? "https" : "http";
    console.log(`Live location tracker running at ${protocol}://localhost:${PORT}`);
    if (protocol === "http") {
      console.log("Geolocation works on localhost over HTTP. For phones, run behind HTTPS or set SSL_KEY_PATH and SSL_CERT_PATH.");
    }
  });
}

function createServer(handler) {
  const keyPath = process.env.SSL_KEY_PATH;
  const certPath = process.env.SSL_CERT_PATH;

  if (keyPath && certPath) {
    return https.createServer(
      {
        key: fs.readFileSync(path.resolve(keyPath)),
        cert: fs.readFileSync(path.resolve(certPath))
      },
      handler
    );
  }

  return http.createServer(handler);
}

function requireEvaluatorPage(req, res, next) {
  if (isEvaluatorAuthenticated(req)) return next();
  res.redirect(`/login?next=${encodeURIComponent(req.originalUrl)}`);
}

function requireEvaluator(req, res, next) {
  if (isEvaluatorAuthenticated(req)) return next();
  res.status(401).json({ error: "Evaluator login required." });
}

function isEvaluatorAuthenticated(req) {
  const token = getCookie(req, "evaluator_session");
  const expiresAt = token ? sessions.get(token) : null;

  if (!expiresAt) return false;
  if (expiresAt < Date.now()) {
    sessions.delete(token);
    return false;
  }

  sessions.set(token, Date.now() + SESSION_TTL_MS);
  return true;
}

function getCookie(req, name) {
  const header = req.headers.cookie || "";
  const cookies = header.split(";").map((item) => item.trim());

  for (const cookie of cookies) {
    const index = cookie.indexOf("=");
    if (index === -1) continue;
    const key = cookie.slice(0, index);
    if (key === name) return decodeURIComponent(cookie.slice(index + 1));
  }

  return "";
}

function timingSafeEqual(value, expected) {
  const valueBuffer = Buffer.from(value);
  const expectedBuffer = Buffer.from(expected);

  if (valueBuffer.length !== expectedBuffer.length) return false;
  return crypto.timingSafeEqual(valueBuffer, expectedBuffer);
}

function normalizeLocation(body) {
  const latitude = Number(body.latitude);
  const longitude = Number(body.longitude);
  const accuracy = Number(body.accuracy);
  const speed = body.speed === null || body.speed === undefined ? null : Number(body.speed);
  const heading = body.heading === null || body.heading === undefined ? null : Number(body.heading);
  const userId = typeof body.userId === "string" ? body.userId.trim().slice(0, 80) : "";
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 80) : "";

  if (!userId || !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return null;
  }

  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
    return null;
  }

  return {
    userId,
    name: name || "Mobile user",
    latitude,
    longitude,
    accuracy: Number.isFinite(accuracy) ? accuracy : null,
    speed: Number.isFinite(speed) ? speed : null,
    heading: Number.isFinite(heading) ? heading : null,
    timestamp: new Date().toISOString()
  };
}

function loadLocations() {
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
  } catch (_error) {
    return {};
  }
}

function persistLocations() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(DATA_FILE, JSON.stringify(locations, null, 2));
}

function broadcast(message) {
  const line = `data: ${JSON.stringify(message)}\n\n`;

  for (const client of clients) {
    client.write(line);
  }
}

async function syncFirebase(location) {
  const databaseUrl = process.env.FIREBASE_DATABASE_URL;
  if (!databaseUrl) return;

  const token = process.env.FIREBASE_AUTH_TOKEN;
  const baseUrl = databaseUrl.replace(/\/$/, "");
  const key = location.userId.replace(/[.#$/[\]]/g, "_");
  const auth = token ? `?auth=${encodeURIComponent(token)}` : "";
  const response = await fetch(`${baseUrl}/locations/${encodeURIComponent(key)}.json${auth}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(location)
  });

  if (!response.ok) {
    throw new Error(`Firebase returned ${response.status}`);
  }
}

module.exports = { app, createServer, normalizeLocation };
