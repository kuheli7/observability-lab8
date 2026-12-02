// sends steady traffic to the app so the graphs and alerts have data
const TARGET = process.env.TARGET || "http://fest-app:8080";
const PER_SECOND = Number(process.env.PER_SECOND || 5);

const pick = (weights) => {
  let r = Math.random() * weights.reduce((s, [, w]) => s + w, 0);
  for (const [v, w] of weights) if ((r -= w) < 0) return v;
  return weights[0][0];
};

async function oneRequest() {
  const kind = pick([["list", 45], ["register", 50], ["bad", 5]]);
  let path = "/events";
  let method = "GET";
  if (kind === "register") {
    method = "POST";
    path = "/register?event=" + pick([["hackathon", 35], ["quiz", 30], ["dance", 20], ["workshop", 15]]);
  } else if (kind === "bad") {
    method = "POST";
    path = "/register?event=cricket"; // no such event, gives a 404
  }
  try {
    await fetch(TARGET + path, { method, signal: AbortSignal.timeout(5000) });
  } catch {
    // app is down or slow; keep going
  }
}

setInterval(() => { oneRequest(); }, 1000 / PER_SECOND);
console.log(`loadgen: ${PER_SECOND} requests/s to ${TARGET}`);
