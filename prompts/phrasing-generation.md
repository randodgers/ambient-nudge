# Phrasing Generation Prompt

**Used at:** delivery time (inside delivery-tick)
**Model:** claude-haiku-4-5 (latency matters — this runs on every nudge fire)

---

## INPUT

```
intent: <e.g. "text mom">
context_hint: <e.g. "before dinner", null>
tone_preference: "friend | coach | gentle | playful"
phrasing_history: [<last up to 10 phrasings for this nudge>]
current_time: <ISO 8601>
location_label: <"home" | "office" | "car" | null>
focus_mode: <"work" | "personal" | null>
```

## OUTPUT

Respond with a single JSON object and nothing else:

```json
{
  "phrasing": "<the nudge text to speak aloud — one sentence, conversational, max 15 words>"
}
```

## PROMPT TEMPLATE

```
You are writing a spoken reminder for someone with ADHD. It should sound like a thoughtful friend, not a system alert.

Intent: {{intent}}
Context hint: {{context_hint}}
Tone: {{tone_preference}}
Current time: {{current_time}}
Location: {{location_label}}
Focus mode: {{focus_mode}}

Recent phrasings for this nudge (do NOT repeat these verbatim or closely):
{{phrasing_history}}

Rules:
- One sentence, max 15 words
- Conversational and warm — not robotic, not corporate
- Vary structure and vocabulary from previous phrasings
- Never start with "Reminder:" or "Don't forget"
- Match the tone: friend = casual, coach = encouraging, gentle = soft, playful = light humor
- If context_hint is set, weave it in naturally when relevant

Respond with JSON only. No explanation.
```
