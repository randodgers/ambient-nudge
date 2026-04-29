import { Hono } from "hono";
import { captureRoute } from "./routes/capture";
import { deliveryTickRoute } from "./routes/delivery-tick";
import { actionRoute } from "./routes/action";
import { ingestContextRoute } from "./routes/ingest-context";

const app = new Hono();

// Auth middleware — all routes except /health require x-nudge-secret
app.use("*", async (c, next) => {
  if (c.req.path === "/health") return next();
  const secret = c.req.header("x-nudge-secret");
  if (secret !== process.env.NUDGE_SECRET) {
    return c.json({ error: "unauthorized" }, 401);
  }
  return next();
});

app.get("/health", (c) =>
  c.json({ ok: true, time: new Date().toISOString() })
);

app.route("/capture", captureRoute);
app.route("/delivery-tick", deliveryTickRoute);
app.route("/action", actionRoute);
app.route("/ingest-context", ingestContextRoute);

const port = Number(process.env.PORT ?? 3000);
console.log(`ambient-nudge server listening on :${port}`);

export default { fetch: app.fetch, port };
