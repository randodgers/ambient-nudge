# Project: ambient-nudge

## Stack
- **Server**: Bun + Hono (TypeScript) on Mac mini — `server/`
- **Database**: Supabase — `supabase/migrations/`
- **TTS**: Kokoro (local, on Mac mini)
- **Push delivery**: ntfy (self-hosted on Mac mini)
- **AI**: Claude API (intent extraction + phrasing)
- **Tunnel**: Cloudflare (exposes server to iOS Shortcuts)

## Conventions
- TypeScript everywhere. No Python unless a Bun limitation forces it.
- All webhook endpoints require `x-nudge-secret` header matching `NUDGE_SECRET` env var.
- Supabase migrations are append-only — never edit a committed migration file.
- Prompts live in `prompts/` as markdown with clear INPUT / OUTPUT contracts. Treat them as code: review changes, version them, never inline them in route handlers.
- After modifying a route, export a curl example to `server/src/routes/<route>.md`.

## Don'ts
- No template-string TTS phrasings. Phrasing always comes from Claude.
- No deletes that bypass the `delivery_log` audit trail.
- No always-on microphone use without explicit discussion.
- No partial scaffolds. Outputs should be production-ready or clearly marked TODO.

## Testing
- Capture loop: `scripts/test-capture-roundtrip.sh` should produce a row in Supabase with `intent` and `trigger_config` populated.
- Delivery: a manual `next_fire_at = now()` row should fire within 60s and produce both a `delivery_log` entry and audible audio on the test device.
- Health: `GET /health` returns `{ok: true, time: <iso>}` with 200.
