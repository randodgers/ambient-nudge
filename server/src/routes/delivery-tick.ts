import { Hono } from "hono";

// POST /delivery-tick
// Triggered by Bun cron every 30s.
// Polls Supabase for due nudges, applies context gates,
// generates phrasing via Claude, sends to ntfy, logs delivery.
//
// TODO (Phase 2): implement delivery loop

export const deliveryTickRoute = new Hono().post("/", async (c) => {
  return c.json({ error: "not implemented" }, 501);
});
