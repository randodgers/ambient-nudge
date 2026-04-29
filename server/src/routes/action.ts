import { Hono } from "hono";

// POST /action
// Body: { nudge_id: string, action: "done" | "snooze" | "dismiss" | "stop" }
// Updates nudge status and logs action to delivery_log.
//
// TODO (Phase 2): implement action handler

export const actionRoute = new Hono().post("/", async (c) => {
  return c.json({ error: "not implemented" }, 501);
});
