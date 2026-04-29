# Ambient Nudge System — Project Spec

A phone-anchored ADHD nudge system that delivers context-aware, conversationally-phrased reminders through Shokz OpenRun (or any Bluetooth audio device). Capture is voice-first via the headphones; delivery is gated by context (calendar, focus mode, recent dismissals) and phrased by Claude so each nudge feels like a friend, not a system.

**Working title:** `ambient-nudge`
**Owner:** Dan
**Stack alignment:** iOS phone + n8n on Mac mini M4 + Supabase + Claude API + TTS

---

## Why this exists

ADHD-friendly reminders fail in two predictable ways:
1. **Tone fatigue** — identical templated phrasing trains the brain to ignore the channel.
2. **Bad timing** — firing during meetings, conversations, or right after a dismissal teaches you to tune the system out.

Bone conduction headphones change the equation. Because they don't isolate you, a low-volume nudge feels ambient rather than intrusive — closer to overhearing a friend than getting a notification. That tolerance budget is the unlock: more nudges become acceptable *if* they're well-timed and well-phrased. The product is the timing logic and the phrasing logic. The headphones are just the speaker.

---

## Architecture

```
┌──────────────┐    ┌─────────────────┐    ┌──────────────────┐
│ Shokz OpenRun│ ←→ │  iPhone         │ ←→ │ n8n (Mac mini)   │
│  (audio I/O) │    │  (Shortcuts +   │    │ via Cloudflare   │
│              │    │   Pushcut)      │    │ tunnel           │
└──────────────┘    └─────────────────┘    └─────────┬────────┘
                                                     │
                              ┌──────────────────────┼──────────────────────┐
                              │                      │                      │
                       ┌──────▼─────┐         ┌──────▼─────┐         ┌─────▼──────┐
                       │  Supabase  │         │ Claude API │         │ ElevenLabs │
                       │  (nudges,  │         │ (intent +  │         │ or Apple   │
                       │  history)  │         │  phrasing) │         │   TTS      │
                       └────────────┘         └────────────┘         └────────────┘
```

**Two independent loops:**
- **Capture loop:** voice → STT → intent extraction → Supabase row
- **Delivery loop:** cron poll → context check → phrasing → audio out

They're decoupled on purpose. Capture works on day one with dumb time-based triggers; delivery gets smarter over time without touching capture.

---

## Components

### Shokz OpenRun
Pure audio I/O. No firmware mods. The multifunction button triggers the phone's voice assistant by default — we'll work with that or use a custom Shortcut.

### iPhone (primary client)
- **Capture:** Siri Shortcut "Add nudge" — dictates → POSTs transcript to n8n
- **Delivery:** Pushcut subscribes to a webhook, plays scheduled audio through paired Bluetooth
- **Actions:** Shortcuts for "done," "snooze 15," "stop reminding me"

### n8n on Mac mini
Exposed via Cloudflare tunnel (already in use). Hosts:
- `/capture` — receives transcript, calls Claude for intent extraction, writes to Supabase
- `/delivery-tick` — cron-triggered, polls due nudges, applies context gates, generates phrasing, fires push to Pushcut
- `/action` — dismiss/snooze/done/stop callbacks
- `/ingest-context` — receives calendar + focus mode state from phone (iOS Shortcuts can push this on schedule)

### Supabase
Single source of truth. Schema below.

### Claude API
Two distinct calls:
1. **Intent extraction** (capture-time): turns "remind me to text mom before dinner" into structured `{intent, trigger_type, trigger_config}`.
2. **Phrasing generation** (delivery-time): takes intent + recent phrasing history + current context and produces a fresh, friendly phrasing. Never reuses exact wording within 7 days.

### TTS
**ElevenLabs** (warmth) or **Apple neural voices** (latency, on-device, no per-char cost). Recommend starting with Apple — round-trip latency matters more than vocal warmth for nudges, and you can swap later.

---

## Data model (Supabase)

```sql
create table nudges (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),

  -- capture
  raw_capture text not null,           -- exact transcript
  intent text not null,                -- extracted: "drink water", "text mom"
  context_hint text,                   -- e.g. "before dinner", "after meeting"

  -- triggering
  trigger_type text not null check (trigger_type in ('time','recurring','conditional','location')),
  trigger_config jsonb not null,       -- shape varies by type
  next_fire_at timestamptz,            -- denormalized for fast polling
  fire_count int default 0,
  max_fires int,                       -- null = unlimited (recurring), 1 = one-shot

  -- state
  status text not null default 'active' check (status in ('active','paused','completed','dismissed','expired')),
  last_fired_at timestamptz,
  last_dismissed_at timestamptz,
  last_phrasing text,                  -- avoid repeating

  -- phrasing context
  tone_preference text default 'friend',  -- friend|coach|gentle|playful
  phrasing_history jsonb default '[]'::jsonb  -- last N phrasings

);

create index nudges_due_idx on nudges (next_fire_at) where status = 'active';
create index nudges_status_idx on nudges (status);

create table delivery_log (
  id uuid primary key default gen_random_uuid(),
  nudge_id uuid references nudges(id) on delete cascade,
  fired_at timestamptz default now(),
  phrasing text not null,
  context_snapshot jsonb,              -- what the gates saw at fire time
  user_action text,                    -- done|snooze|dismiss|ignored|null
  action_at timestamptz
);

create table context_state (
  -- single-row table, current phone-reported context
  id int primary key default 1,
  updated_at timestamptz default now(),
  in_meeting boolean default false,
  meeting_ends_at timestamptz,
  focus_mode text,                     -- "work","sleep","personal", null
  current_app text,                    -- if reportable
  in_conversation boolean default false, -- mic-detected
  location_label text,                 -- "home","office","car"
  constraint single_row check (id = 1)
);
```

### Trigger config shapes

```json
// time
{ "fire_at": "2026-04-29T16:30:00-04:00" }

// recurring
{ "cron": "0 */2 9-17 * * 1-5", "tz": "America/New_York" }

// conditional
{ "after_event": "meeting_end", "delay_minutes": 5 }

// location
{ "geofence": "home", "trigger_on": "arrive" }
```

---

## Context gates (delivery loop)

A nudge is **eligible to fire** only if all gates pass. Order matters — cheap checks first.

1. **Status check** — must be `active`, `next_fire_at <= now()`
2. **Cooldown** — no fire within last 90s (any nudge, any source)
3. **Recent-dismissal memory** — same intent dismissed in last 30 min → skip and reschedule
4. **Focus mode gate** — if `focus_mode='sleep'` skip entirely; if `'work'` only fire `priority=high`
5. **Calendar gate** — `in_meeting=true` → reschedule to `meeting_ends_at + 2 min`
6. **Conversation gate** — `in_conversation=true` (optional, requires mic poll) → defer 60s

Failing a gate doesn't kill the nudge — it reschedules. Failing 3 times in a row marks it `paused` and asks the user via morning summary whether to resurrect it.

---

## Phasing plan

### Phase 0 — Foundation (1 session)
- Supabase project + schema migration
- n8n workspace, Cloudflare tunnel verified
- Env vars, secrets management
- Health-check webhook end-to-end

### Phase 1 — Capture loop (1 session)
- iOS "Add Nudge" Shortcut: dictate → POST `/capture`
- n8n flow: receive transcript → Claude intent extraction → write nudge row
- TTS confirmation back: "Got it — I'll remind you to text mom around 5."
- **Done when:** speaking a nudge into Shokz produces a row in Supabase with correct trigger config, and you hear confirmation.

### Phase 2 — Dumb delivery (1 session)
- n8n cron polls every 30s for due nudges
- Pushcut receives webhook, plays TTS audio
- Action shortcuts: done / snooze / dismiss → POST `/action`
- **Done when:** you can capture a nudge, walk away, hear it fire, and dismiss it via Shokz button.

### Phase 3 — Context awareness (1–2 sessions)
- iOS Shortcut pushes calendar + focus state to `/ingest-context` every 5 min and on focus change
- Implement gate logic in n8n delivery flow
- Reschedule logic for blocked nudges
- **Done when:** firing a nudge during a Calendar meeting silently reschedules to after the meeting.

### Phase 4 — Smart phrasing (1 session)
- Phrasing generator: Claude prompt with intent + recent phrasings + current context
- Phrasing history stored on nudge row, capped at 10 entries
- A/B feel: tone presets selectable per-nudge at capture time
- **Done when:** the same recurring nudge sounds different every time, and never demanding.

### Phase 5 — ADHD-specific modes
Pick from this list as standalone features:
- **Hyperfocus exit** — phone reports current_app duration; n8n triggers a check-in after 90 min single-app
- **Transition warnings** — auto-create 10/5/1 min nudges before each calendar event
- **Body doubling** — every 30 min during a "deep work" focus session, ask "what are you working on?" and log the verbal answer
- **Park-it capture** — "park: [thought]" intent type that doesn't reschedule, just stores for end-of-day review
- **Morning summary** — daily 8am audio briefing of paused nudges + day's auto-generated transition warnings

---

## Open questions before Claude Code starts

These should be answered first because they shape the early architecture.

1. **Phone OS confirmation.** iPhone, right? Spec assumes iOS + Shortcuts + Pushcut. If Android, swap to Tasker + AutoNotification and the iOS-specific sections need rewriting.
2. **Push delivery mechanism.** Pushcut is the cleanest path on iOS but is a paid app. Alternative: silent push via APNs to a tiny native app you build later. Recommend Pushcut for v1.
3. **TTS choice for Phase 1.** Apple neural (free, fast, on-device) vs ElevenLabs (warmer, costs $, latency). Recommend Apple for v1, swap later if it grates.
4. **Mic-based conversation detection.** Skip for v1? It's the most invasive gate (always-on mic) and the trickiest to build well. Recommend deferring to Phase 5+.
5. **Authentication.** n8n webhooks behind Cloudflare tunnel — protect with a shared secret header? Or full Cloudflare Access with your existing setup?
6. **Existing reminder data.** Are you migrating anything from Apple Reminders, or starting clean? If migrating, add a Phase 0.5 importer.
7. **Repo location.** New GitHub repo? Existing personal monorepo?

---

## Repo structure (proposed)

```
ambient-nudge/
├── README.md
├── CLAUDE.md                    # Claude Code project conventions
├── spec/
│   ├── architecture.md          # this doc, trimmed
│   └── decisions/               # ADRs as you make them
├── supabase/
│   ├── migrations/
│   │   └── 0001_initial.sql
│   └── seed.sql
├── n8n/
│   ├── flows/                   # exported JSON of each n8n flow
│   │   ├── capture.json
│   │   ├── delivery-tick.json
│   │   └── action.json
│   └── README.md                # how to import flows + env vars needed
├── ios/
│   ├── shortcuts/               # exported .shortcut files + screenshots
│   │   ├── add-nudge.shortcut
│   │   ├── push-context.shortcut
│   │   └── nudge-action.shortcut
│   └── pushcut-config.md
├── prompts/
│   ├── intent-extraction.md
│   └── phrasing-generation.md
└── scripts/
    ├── deploy-migrations.sh
    └── test-capture-roundtrip.sh
```

---

## CLAUDE.md (project conventions for Claude Code)

Drop this in repo root so Claude Code respects it.

```markdown
# Project: ambient-nudge

## Conventions
- TypeScript for any glue code; Python only when n8n nodes need it.
- All n8n flows are version-controlled as exported JSON in `n8n/flows/`.
  After modifying a flow in the n8n UI, re-export and commit.
- Supabase migrations are append-only — never edit a committed migration.
- All webhook endpoints require `x-nudge-secret` header matching env var.
- Prompts live in `prompts/` as markdown with a clear "INPUT" / "OUTPUT" contract.
  Treat them as code: review changes, version them, don't inline in n8n nodes.
- Owner prefers minimal targeted edits over full file rewrites.
- Owner prefers complete production-ready outputs over partial scaffolds.

## Don'ts
- No template-string TTS phrasings. Phrasing always comes from Claude.
- No deletes that bypass the `delivery_log` audit trail.
- No new always-on microphone use without explicit discussion.

## Testing
- Capture loop: `scripts/test-capture-roundtrip.sh` should produce a row in
  Supabase with `intent` and `trigger_config` populated.
- Delivery: a manual `next_fire_at = now()` row should fire within 60s and
  produce both a `delivery_log` entry and audible audio on the test device.
```

---

## First task for Claude Code

Once questions above are resolved:

> Read `spec/architecture.md` and `CLAUDE.md`. Set up Phase 0: initialize the Supabase migration in `supabase/migrations/0001_initial.sql` based on the schema in the spec. Create a stub `n8n/flows/health-check.json` that responds to `GET /health` with `{ok: true, time: <iso>}`. Add `scripts/test-capture-roundtrip.sh` as a placeholder that we'll fill in next phase. Stop there and report what's ready.

---

## Out of scope (for now)

- Multi-user. Single-user system. Auth is just a shared secret.
- Web dashboard. Manage via direct Supabase SQL or n8n until pain demands UI.
- Cross-device sync beyond what Supabase already gives you.
- Watch app. iPhone + Shokz is the device pair; watch is a possible Phase 6+.
- Local LLM for intent/phrasing. Cloud Claude is fine; revisit if cost or latency demands it.
