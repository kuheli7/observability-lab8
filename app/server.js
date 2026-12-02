// Fest Registration API: a small app used to try out Prometheus, Alertmanager and Grafana
const http = require("http");
const { URL } = require("url");
const client = require("prom-client");
const { version } = require("./package.json");

const PORT = Number(process.env.PORT || 8080);

// ---------- metrics ----------
const register = new client.Registry();
client.collectDefaultMetrics({ register }); // CPU, memory, event loop lag of the Node.js process

const httpRequests = new client.Counter({
  name: "http_requests_total",
  help: "HTTP requests handled, by route, method and status code",
  labelNames: ["route", "method", "status"],
  registers: [register],
});

const httpDuration = new client.Histogram({
  name: "http_request_duration_seconds",
  help: "Time taken to answer HTTP requests",
  labelNames: ["route", "method"],
  buckets: [0.05, 0.1, 0.25, 0.5, 1, 2.5],
  registers: [register],
});

const registrations = new client.Counter({
  name: "fest_registrations_total",
  help: "Successful registrations, by event",
  labelNames: ["event"],
  registers: [register],
});

const seatsAvailable = new client.Gauge({
  name: "fest_seats_available",
  help: "Seats still free, by event",
  labelNames: ["event"],
  registers: [register],
});

const appInfo = new client.Gauge({
  name: "fest_app_info",
  help: "Version of the running app (value is always 1)",
  labelNames: ["version"],
  registers: [register],
});
appInfo.set({ version }, 1);

// ---------- data ----------
const events = {
  hackathon: { title: "24-hour Hackathon", seats: 2000 },
  quiz: { title: "Tech Quiz", seats: 3000 },
  dance: { title: "Group Dance", seats: 2500 },
  workshop: { title: "Docker Workshop", seats: 1500 },
};
for (const [id, e] of Object.entries(events)) seatsAvailable.set({ event: id }, e.seats);

// fault injection, to make the alerts fire on purpose
const fault = { errorRate: 0, delayMs: 0 };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const randomBetween = (a, b) => a + Math.random() * (b - a);

function send(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

// business routes go through the injected fault; /health and /metrics do not
async function withFault(res) {
  if (fault.delayMs > 0) await sleep(fault.delayMs);
  if (Math.random() < fault.errorRate) {
    send(res, 500, { error: "database timeout (fault injected)" });
    return true;
  }
  return false;
}

const routes = {
  "GET /events": async (req, res) => {
    await sleep(randomBetween(5, 40));
    if (await withFault(res)) return;
    send(res, 200, Object.entries(events).map(([id, e]) => ({ id, title: e.title, seatsLeft: e.seats })));
  },

  "POST /register": async (req, res, url) => {
    await sleep(randomBetween(20, 120));
    if (await withFault(res)) return;
    const id = url.searchParams.get("event");
    const e = events[id];
    if (!e) return send(res, 404, { error: `no event called '${id}'` });
    if (e.seats === 0) return send(res, 409, { error: `${e.title} is full` });
    e.seats -= 1;
    seatsAvailable.set({ event: id }, e.seats);
    registrations.inc({ event: id });
    send(res, 201, { registered: id, seatsLeft: e.seats });
  },

  "GET /health": async (req, res) => send(res, 200, { status: "ok", version }),

  "POST /admin/fault": async (req, res, url) => {
    fault.errorRate = Number(url.searchParams.get("error_rate") || 0);
    fault.delayMs = Number(url.searchParams.get("delay_ms") || 0);
    send(res, 200, { fault });
  },

  "POST /admin/fault/reset": async (req, res) => {
    fault.errorRate = 0;
    fault.delayMs = 0;
    send(res, 200, { fault });
  },
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");

  if (url.pathname === "/metrics") {
    res.writeHead(200, { "Content-Type": register.contentType });
    return res.end(await register.metrics());
  }

  const key = `${req.method} ${url.pathname}`;
  const handler = routes[key];
  const route = handler ? url.pathname : "other"; // keeps the label values to a fixed set
  const stopTimer = httpDuration.startTimer({ route, method: req.method });

  res.on("finish", () => {
    stopTimer();
    httpRequests.inc({ route, method: req.method, status: res.statusCode });
  });

  try {
    if (handler) await handler(req, res, url);
    else send(res, 404, { error: "not found" });
  } catch (err) {
    send(res, 500, { error: err.message });
  }
});

server.listen(PORT, () => console.log(`fest-app ${version} listening on ${PORT}`));
process.on("SIGTERM", () => server.close(() => process.exit(0)));
