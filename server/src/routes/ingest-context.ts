import { Hono } from "hono";

// POST /ingest-context
// Body: { in_meeting: boolean, meeting_ends_at?: string, focus_mode?: string,
//         current_app?: string, location_label?: string }
// Upserts the single row in context_state.
// Called by iOS Shortcut every 5 min and on focus mode change.
//
// TODO (Phase 3): implement context ingestion

export const ingestContextRoute = new Hono().post("/", async (c) => {
  return c.json({ error: "not implemented" }, 501);
});
