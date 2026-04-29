import { Hono } from "hono";

// POST /capture
// Body: { transcript: string }
// Calls Claude for intent extraction, writes nudge row to Supabase.
// Returns: { id: string, intent: string, trigger_config: object, confirmation_text: string }
//
// TODO (Phase 1): implement intent extraction + Supabase insert

export const captureRoute = new Hono().post("/", async (c) => {
  return c.json({ error: "not implemented" }, 501);
});
