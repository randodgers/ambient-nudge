# Intent Extraction Prompt

**Used at:** capture time (POST /capture)
**Model:** claude-haiku-4-5 (fast, cheap — this runs on every voice capture)

---

## INPUT

```
transcript: <raw voice transcript from user>
current_time: <ISO 8601 timestamp>
user_timezone: <IANA timezone string, e.g. "America/New_York">
```

## OUTPUT

Respond with a single JSON object and nothing else:

```json
{
  "intent": "<short present-tense description, e.g. 'text mom', 'drink water', 'check on the build'>",
  "context_hint": "<optional timing or situational hint from transcript, e.g. 'before dinner', 'after the meeting', null>",
  "trigger_type": "time | recurring | conditional | location",
  "trigger_config": {
    // shape depends on trigger_type — see examples below
  },
  "tone_preference": "friend | coach | gentle | playful",
  "confirmation_text": "<natural one-sentence confirmation to read back to user, e.g. 'Got it — I\\'ll remind you to text mom around 5.'>"
}
```

### trigger_config shapes

```json
// time
{ "fire_at": "2026-04-29T17:00:00-04:00" }

// recurring
{ "cron": "0 0 9 * * 1-5", "tz": "America/New_York" }

// conditional
{ "after_event": "meeting_end", "delay_minutes": 5 }

// location
{ "geofence": "home", "trigger_on": "arrive" }
```

## PROMPT TEMPLATE

```
You are a reminder parser for an ADHD nudge system. Extract structured intent from a voice transcript.

Current time: {{current_time}}
User timezone: {{user_timezone}}

Transcript: "{{transcript}}"

Rules:
- intent should be concise, present tense, action-oriented (2–5 words)
- If the user mentions a specific time, use trigger_type "time"
- If the user says "every", "daily", "weekly", use trigger_type "recurring" and write a cron expression
- If the user says "after meeting", "when I get home", use trigger_type "conditional" or "location"
- Default tone_preference to "friend" unless the user's phrasing suggests otherwise
- confirmation_text should sound natural, not robotic

Respond with JSON only. No explanation.
```
