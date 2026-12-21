create extension if not exists pgcrypto;

create table if not exists public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  created_at timestamptz not null default now()
);

create table if not exists public.matches (
  id text primary key,
  home_team text not null,
  away_team text not null,
  format text not null check (format in ('T20')),
  status text not null check (status in ('live', 'complete')),
  current_innings smallint not null default 1 check (current_innings in (1, 2)),
  target integer check (target is null or target >= 0),
  result text,
  run_id integer not null default 1 check (run_id > 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.players (
  id text primary key,
  name text not null,
  team text not null check (team in ('IND', 'AUS')),
  created_at timestamptz not null default now()
);

create table if not exists public.innings (
  id text primary key,
  match_id text not null references public.matches(id) on delete cascade,
  run_id integer not null check (run_id > 0),
  innings_number smallint not null check (innings_number in (1, 2)),
  batting_team text not null check (batting_team in ('IND', 'AUS')),
  bowling_team text not null check (bowling_team in ('IND', 'AUS')),
  runs integer not null default 0 check (runs >= 0),
  wickets smallint not null default 0 check (wickets between 0 and 10),
  legal_balls smallint not null default 0 check (legal_balls between 0 and 120),
  target integer check (target is null or target >= 0),
  extras jsonb not null default '{"total":0,"wides":0,"noBalls":0}'::jsonb,
  completed boolean not null default false,
  unique (match_id, run_id, innings_number),
  check (batting_team <> bowling_team)
);

create table if not exists public.balls (
  id text primary key,
  match_id text not null references public.matches(id) on delete cascade,
  run_id integer not null check (run_id > 0),
  innings_number smallint not null check (innings_number in (1, 2)),
  sequence integer not null check (sequence > 0),
  over_number smallint not null check (over_number between 1 and 20),
  ball_number smallint not null check (ball_number between 1 and 6),
  batter_id text not null,
  bowler_id text not null,
  kind text not null check (kind in ('dot', 'single', 'double', 'triple', 'four', 'six', 'wicket', 'wide', 'no-ball')),
  batter_runs smallint not null check (batter_runs between 0 and 6),
  extras smallint not null check (extras >= 0),
  total_runs smallint not null check (total_runs >= 0),
  legal boolean not null,
  wickets smallint not null check (wickets between 0 and 1),
  commentary text not null,
  occurred_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (match_id, run_id, innings_number, sequence),
  foreign key (match_id, run_id, innings_number)
    references public.innings(match_id, run_id, innings_number) on delete cascade
);

create table if not exists public.predictions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.users(id) on delete set null,
  match_id text not null references public.matches(id) on delete cascade,
  innings_number smallint not null check (innings_number in (1, 2)),
  predicted_runs smallint not null check (predicted_runs >= 0),
  created_at timestamptz not null default now()
);

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.users(id) on delete set null,
  match_id text not null references public.matches(id) on delete cascade,
  message text not null check (char_length(message) between 1 and 1000),
  moderation_status text not null default 'pending'
    check (moderation_status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now()
);

create table if not exists public.leaderboard (
  match_id text not null references public.matches(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  points integer not null default 0 check (points >= 0),
  updated_at timestamptz not null default now(),
  primary key (match_id, user_id)
);

create index if not exists balls_match_order_idx
  on public.balls (match_id, run_id, innings_number, sequence);
create index if not exists commentary_balls_idx
  on public.balls (match_id, occurred_at desc);
create index if not exists predictions_match_idx
  on public.predictions (match_id, created_at desc);
create index if not exists chat_messages_match_idx
  on public.chat_messages (match_id, created_at desc);
create index if not exists leaderboard_points_idx
  on public.leaderboard (match_id, points desc);

alter table public.users enable row level security;
alter table public.matches enable row level security;
alter table public.players enable row level security;
alter table public.innings enable row level security;
alter table public.balls enable row level security;
alter table public.predictions enable row level security;
alter table public.chat_messages enable row level security;
alter table public.leaderboard enable row level security;
