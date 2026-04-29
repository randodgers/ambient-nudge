-- Migration: 0001_initial
-- Creates the core schema for ambient-nudge.
-- DO NOT EDIT after committing. Add a new migration file for changes.

create table nudges (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),

  -- capture
  raw_capture text not null,
  intent text not null,
  context_hint text,

  -- triggering
  trigger_type text not null check (trigger_type in ('time', 'recurring', 'conditional', 'location')),
  trigger_config jsonb not null,
  next_fire_at timestamptz,
  fire_count int default 0,
  max_fires int, -- null = unlimited (recurring), 1 = one-shot

  -- state
  status text not null default 'active' check (status in ('active', 'paused', 'completed', 'dismissed', 'expired')),
  last_fired_at timestamptz,
  last_dismissed_at timestamptz,
  last_phrasing text,

  -- phrasing context
  tone_preference text default 'friend' check (tone_preference in ('friend', 'coach', 'gentle', 'playful')),
  phrasing_history jsonb default '[]'::jsonb
);

create index nudges_due_idx on nudges (next_fire_at) where status = 'active';
create index nudges_status_idx on nudges (status);

create table delivery_log (
  id uuid primary key default gen_random_uuid(),
  nudge_id uuid references nudges(id) on delete cascade,
  fired_at timestamptz default now(),
  phrasing text not null,
  context_snapshot jsonb,
  user_action text check (user_action in ('done', 'snooze', 'dismiss', 'ignored')),
  action_at timestamptz
);

create index delivery_log_nudge_idx on delivery_log (nudge_id);

-- Single-row table updated by iOS Shortcuts on schedule and on focus change.
create table context_state (
  id int primary key default 1,
  updated_at timestamptz default now(),
  in_meeting boolean default false,
  meeting_ends_at timestamptz,
  focus_mode text check (focus_mode in ('work', 'sleep', 'personal')),
  current_app text,
  in_conversation boolean default false,
  location_label text check (location_label in ('home', 'office', 'car')),
  constraint single_row check (id = 1)
);

-- Seed the single context_state row so delivery loop never has to INSERT.
insert into context_state (id) values (1);
