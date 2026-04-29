import { Hono } from "hono";
import { Cron } from "croner";
import { anthropic } from "../lib/anthropic";
import { supabase } from "../lib/supabase";

// Prompt contract: see prompts/intent-extraction.md
const SYSTEM_PROMPT = `You are a reminder parser for an ADHD nudge system. Extract structured intent from a voice transcript.

Rules:
- intent should be concise, present tense, action-oriented (2–5 words)
- If the user mentions a specific time, use trigger_type "time"
- If the user says "every", "daily", "weekly", use trigger_type "recurring" and write a cron expression
- If the user says "after meeting", "when I get home", use trigger_type "conditional" or "location"
- Default tone_preference to "friend" unless the user's phrasing suggests otherwise
- confirmation_text should sound natural, not robotic — like a thoughtful friend acknowledging the request

Respond with a single JSON object and nothing else:
{
  "intent": "<short present-tense description, e.g. 'text mom', 'drink water'>",
  "context_hint": "<optional timing hint, e.g. 'before dinner', or null>",
  "trigger_type": "time | recurring | conditional | location",
  "trigger_config": {},
  "tone_preference": "friend | coach | gentle | playful",
  "confirmation_text": "<natural one-sentence spoken confirmation, max 15 words>"
}

trigger_config shapes:
  time:        { "fire_at": "<ISO 8601 datetime>" }
  recurring:   { "cron": "<cron expression>", "tz": "<IANA timezone>" }
  conditional: { "after_event": "meeting_end", "delay_minutes": 5 }
  location:    { "geofence": "home", "trigger_on": "arrive" }`;

type TriggerType = "time" | "recurring" | "conditional" | "location";

interface IntentResult {
  intent: string;
  context_hint: string | null;
  trigger_type: TriggerType;
  trigger_config: Record<string, unknown>;
  tone_preference: "friend" | "coach" | "gentle" | "playful";
  confirmation_text: string;
}

function nextFireAt(
  trigger_type: TriggerType,
  trigger_config: Record<string, unknown>
): string | null {
  if (trigger_type === "time") {
    return (trigger_config.fire_at as string) ?? null;
  }
  if (trigger_type === "recurring") {
    const cron = trigger_config.cron as string;
    const tz = (trigger_config.tz as string) ?? "UTC";
    const job = new Cron(cron, { timezone: tz });
    const next = job.nextRun();
    return next ? next.toISOString() : null;
  }
  // conditional and location: set when the triggering event is detected
  return null;
}

export const captureRoute = new Hono().post("/", async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body?.transcript || typeof body.transcript !== "string") {
    return c.json({ error: "transcript is required" }, 400);
  }

  const { transcript } = body as { transcript: string };
  const now = new Date();
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;

  // Extract intent via Claude (cached system prompt — same prompt reused every call)
  let message;
  try {
    message = await anthropic.messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 512,
      system: [
        {
          type: "text",
          text: SYSTEM_PROMPT,
          cache_control: { type: "ephemeral" },
        },
      ],
      messages: [
        {
          role: "user",
          content: `Current time: ${now.toISOString()}\nUser timezone: ${tz}\n\nTranscript: "${transcript}"`,
        },
      ],
    });
  } catch (err) {
    console.error("Claude API error:", err);
    return c.json({ error: "intent extraction failed" }, 500);
  }

  // Parse response — strip markdown fences if Claude wraps in them
  const raw =
    message.content[0].type === "text" ? message.content[0].text : "";
  let result: IntentResult;
  try {
    const json = raw.replace(/^```(?:json)?\n?/, "").replace(/\n?```$/, "").trim();
    result = JSON.parse(json);
  } catch {
    console.error("Failed to parse Claude response:", raw);
    return c.json({ error: "intent extraction failed — unparseable response" }, 500);
  }

  const fire_at = nextFireAt(result.trigger_type, result.trigger_config);

  // Write to Supabase
  const { data, error } = await supabase
    .from("nudges")
    .insert({
      raw_capture: transcript,
      intent: result.intent,
      context_hint: result.context_hint ?? null,
      trigger_type: result.trigger_type,
      trigger_config: result.trigger_config,
      next_fire_at: fire_at,
      max_fires: result.trigger_type === "time" ? 1 : null,
      tone_preference: result.tone_preference ?? "friend",
    })
    .select("id")
    .single();

  if (error) {
    console.error("Supabase insert error:", error);
    return c.json({ error: "failed to save nudge" }, 500);
  }

  console.log(`Captured nudge ${data.id}: "${result.intent}" (${result.trigger_type})`);

  return c.json({
    id: data.id,
    intent: result.intent,
    trigger_type: result.trigger_type,
    trigger_config: result.trigger_config,
    next_fire_at: fire_at,
    confirmation_text: result.confirmation_text,
  });
});
