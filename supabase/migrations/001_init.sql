-- ============================================================================
-- Anchorline AI — initial schema
-- Run in the Supabase SQL editor (or `supabase db push`). Safe to re-run.
-- All access happens server-side with the service-role key; RLS is enabled with
-- no policies so the anon key can never read or write these tables.
-- ============================================================================

create extension if not exists "pgcrypto";

-- ───────────────────────────── portfolio_snapshots ─────────────────────────────
create table if not exists portfolio_snapshots (
  id                uuid primary key default gen_random_uuid(),
  captured_at       timestamptz not null default now(),
  equity            numeric(16,2) not null,
  cash              numeric(16,2) not null,
  buying_power      numeric(16,2) not null,
  daily_pnl         numeric(16,2) not null default 0,
  total_return_pct  numeric(10,4) not null default 0,
  long_market_value numeric(16,2) not null default 0,
  max_position_pct  numeric(8,4)  not null default 0,
  run_id            uuid
);
create index if not exists idx_snapshots_captured_at on portfolio_snapshots (captured_at desc);

-- ───────────────────────────── trades ─────────────────────────────
create table if not exists trades (
  id                      uuid primary key default gen_random_uuid(),
  alpaca_order_id         text unique,
  client_order_id         text unique,
  symbol                  text not null,
  side                    text not null default 'buy' check (side in ('buy','sell')),
  qty                     numeric(18,4) not null default 0,
  entry_price             numeric(16,4),
  exit_price              numeric(16,4),
  status                  text not null check (status in ('open','closed','rejected')),
  opened_at               timestamptz not null default now(),
  must_exit_by            timestamptz not null,          -- strictly +3 NYSE trading days (close of session)
  closed_at               timestamptz,
  realized_pnl            numeric(16,2),
  thesis_summary          text,
  plain_summary           text,                          -- one-line plain-English "why we own it" for families
  news_headline           text,
  news_url                text,
  source_name             text,
  confidence_score        numeric(5,4),
  rule_checks_passed      jsonb not null default '{}'::jsonb,
  sector                  text,
  target_allocation_pct   numeric(6,4),
  position_value_at_entry numeric(16,2),
  equity_at_entry         numeric(16,2),
  exit_order_id           text,
  exit_reason             text,
  exit_attempts           int not null default 0,
  trust_applied           boolean not null default false, -- source-trust learning applied exactly once
  run_id                  uuid,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);
create index if not exists idx_trades_status on trades (status);
create index if not exists idx_trades_opened_at on trades (opened_at desc);
create index if not exists idx_trades_symbol_open on trades (symbol) where status = 'open';

-- ───────────────────────────── source_trust_scores ─────────────────────────────
create table if not exists source_trust_scores (
  id              uuid primary key default gen_random_uuid(),
  source_name     text not null unique,
  domain          text,
  initial_weight  numeric(6,3) not null default 1.0,
  current_weight  numeric(6,3) not null default 1.0 check (current_weight between 0.2 and 2.0),
  total_trades    int not null default 0,
  winning_trades  int not null default 0,
  cumulative_pnl  numeric(16,2) not null default 0,
  last_updated    timestamptz not null default now()
);

create table if not exists trust_history (
  id          uuid primary key default gen_random_uuid(),
  source_name text not null,
  weight      numeric(6,3) not null,
  delta       numeric(7,4) not null default 0,
  trade_id    uuid,
  note        text,
  created_at  timestamptz not null default now()
);
create index if not exists idx_trust_history_source on trust_history (source_name, created_at);

-- ───────────────────────────── policy_rules ─────────────────────────────
create table if not exists policy_rules (
  id                uuid primary key default gen_random_uuid(),
  rule_key          text not null,
  rule_value        jsonb not null,
  description       text,
  source            text not null default 'default' check (source in ('default','email_override')),
  email_message_id  text,
  effective_from    timestamptz not null default now(),
  expires_at        timestamptz,                        -- e.g. "for the rest of the week"
  is_active         boolean not null default true
);
create unique index if not exists uq_policy_default_key on policy_rules (rule_key) where source = 'default';
create index if not exists idx_policy_active on policy_rules (rule_key, is_active, effective_from desc);

-- ───────────────────────────── email_logs ─────────────────────────────
create table if not exists email_logs (
  id                uuid primary key default gen_random_uuid(),
  direction         text not null check (direction in ('inbound','outbound')),
  message_id        text,
  sender            text,
  recipient         text,
  subject           text,
  body_text         text,
  parsed_instruction jsonb,
  action_taken      text,
  processed_at      timestamptz not null default now()
);
create unique index if not exists uq_email_inbound_msg on email_logs (message_id) where direction = 'inbound';
create index if not exists idx_email_processed_at on email_logs (processed_at desc);

-- ───────────────────────────── system_runs ─────────────────────────────
create table if not exists system_runs (
  id                 uuid primary key default gen_random_uuid(),
  run_type           text not null check (run_type in
                       ('pre_market','intraday_monitor','eod_reconcile','email_poll','trade_cycle','daily_report')),
  status             text not null default 'running' check (status in ('running','success','error','skipped')),
  llm_tokens_in      int not null default 0,
  llm_tokens_out     int not null default 0,
  estimated_cost_usd numeric(12,6) not null default 0,
  summary            text,
  details            jsonb,
  dedupe_key         text unique,                       -- makes overlapping schedulers (Vercel + GitHub) idempotent
  created_at         timestamptz not null default now(),
  finished_at        timestamptz
);
create index if not exists idx_runs_created_at on system_runs (created_at desc);

-- ───────────────────────────── trade_decisions (every BUY / NO_TRADE call) ─────────────────────────────
create table if not exists trade_decisions (
  id               uuid primary key default gen_random_uuid(),
  run_id           uuid,
  created_at       timestamptz not null default now(),
  action           text not null check (action in ('BUY','NO_TRADE')),
  symbol           text,
  conviction_score numeric(5,4),
  rationale        text,
  news_headline    text,
  news_url         text,
  source_name      text,
  gate_passed      boolean,
  gate_reason      text,
  checks           jsonb,
  market_view      text
);
create index if not exists idx_decisions_created_at on trade_decisions (created_at desc);

-- ───────────────────────────── family_allocations ─────────────────────────────
create table if not exists family_allocations (
  id                  int primary key,
  family_name         text not null,
  share_pct           numeric(6,3) not null check (share_pct > 0),
  initial_principal   numeric(14,2) generated always as (round(share_pct / 100 * 100000, 2)) stored
);

-- ============================================================================
-- Atomic policy updates (one transaction for every change in an email)
-- p_changes: [{"rule_key": "...", "rule_value": <json>, "description": "...", "expires_at": "<iso>|null", "reset": false}]
-- ============================================================================
create or replace function apply_policy_changes(p_changes jsonb, p_message_id text)
returns int
language plpgsql
as $$
declare
  c jsonb;
  n int := 0;
begin
  for c in select * from jsonb_array_elements(p_changes)
  loop
    update policy_rules
       set is_active = false
     where rule_key = c->>'rule_key'
       and source = 'email_override'
       and is_active;

    if coalesce((c->>'reset')::boolean, false) is false then
      insert into policy_rules (rule_key, rule_value, description, source, email_message_id, effective_from, expires_at, is_active)
      values (
        c->>'rule_key',
        c->'rule_value',
        c->>'description',
        'email_override',
        p_message_id,
        now(),
        nullif(c->>'expires_at', '')::timestamptz,
        true
      );
    end if;
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- ============================================================================
-- Row level security: enabled, no policies → only the service-role key can touch data.
-- ============================================================================
alter table portfolio_snapshots enable row level security;
alter table trades              enable row level security;
alter table source_trust_scores enable row level security;
alter table trust_history       enable row level security;
alter table policy_rules        enable row level security;
alter table email_logs          enable row level security;
alter table system_runs         enable row level security;
alter table trade_decisions     enable row level security;
alter table family_allocations  enable row level security;

-- ============================================================================
-- Seed: default policy rules
-- ============================================================================
insert into policy_rules (rule_key, rule_value, description, source) values
  ('max_position_pct',         '0.10'::jsonb,  'Maximum single-position size as a fraction of total equity (hard ceiling 10%)', 'default'),
  ('max_hold_trading_days',    '3'::jsonb,     'Mandatory exit after this many US trading days (hard ceiling 3)',              'default'),
  ('min_cash_buffer_pct',      '0.05'::jsonb,  'Minimum cash kept after any purchase, as a fraction of total equity',          'default'),
  ('min_confidence_threshold', '0.72'::jsonb,  'Minimum AI conviction score (0-1) required to place a trade',                  'default'),
  ('target_weekly_trades',     '20'::jsonb,    'Pilot pacing target: trades per week',                                         'default'),
  ('trading_paused',           'false'::jsonb, 'Master kill-switch for opening new positions (exits still run)',               'default'),
  ('excluded_sectors',         '[]'::jsonb,    'Sectors the system must not buy',                                              'default'),
  ('allowed_tickers_only',     '[]'::jsonb,    'If non-empty, only these tickers may be bought',                               'default'),
  ('excluded_tickers',         '[]'::jsonb,    'Tickers the system must not buy',                                              'default'),
  ('stop_loss_pct',            '0'::jsonb,     'Exit if a position is down this fraction from entry (0 = disabled)',           'default'),
  ('take_profit_pct',          '0'::jsonb,     'Exit if a position is up this fraction from entry (0 = disabled)',             'default'),
  ('max_trades_per_day',       '6'::jsonb,     'Upper bound on new positions opened per US trading day',                       'default')
on conflict (rule_key) where source = 'default' do nothing;

-- ============================================================================
-- Seed: 14 client families — shares sum to exactly 100% of the $100,000 pilot pool
-- ============================================================================
insert into family_allocations (id, family_name, share_pct) values
  (1,  'The Coimbatore Textiles Trust',        8.500),
  (2,  'The Chettinad Heritage Family',        9.000),
  (3,  'Mehta Diamond Brothers Family',        7.500),
  (4,  'Iyer-Narayan Family Office',           8.000),
  (5,  'The Bhandari Logistics Family',        6.500),
  (6,  'Reddy Pharma Legacy Trust',            7.000),
  (7,  'Kapoor Hospitality Family',            6.000),
  (8,  'The Sundaram Auto Components Family',  7.500),
  (9,  'Nair Spices & Plantations Trust',      5.500),
  (10, 'Agarwal Steel Family',                 8.000),
  (11, 'The Menon Shipping Family',            6.000),
  (12, 'Pillai Healthcare Foundation',         5.000),
  (13, 'Joshi Agro Family',                    5.500),
  (14, 'The Gupta Infrastructure Family',     10.000)
on conflict (id) do nothing;

do $$
declare total numeric;
begin
  select coalesce(sum(share_pct), 0) into total from family_allocations;
  if total <> 100 then
    raise exception 'family_allocations must sum to 100%% (found %)', total;
  end if;
end $$;

-- ============================================================================
-- Seed: well-known news sources at neutral trust (new sources are added automatically)
-- ============================================================================
insert into source_trust_scores (source_name, domain) values
  ('SEC EDGAR',       'sec.gov'),
  ('Reuters',         'reuters.com'),
  ('Bloomberg',       'bloomberg.com'),
  ('Wall Street Journal', 'wsj.com'),
  ('CNBC',            'cnbc.com'),
  ('MarketWatch',     'marketwatch.com'),
  ('Benzinga',        'benzinga.com'),
  ('Yahoo Finance',   'finance.yahoo.com'),
  ('Seeking Alpha',   'seekingalpha.com'),
  ('Barron''s',       'barrons.com')
on conflict (source_name) do nothing;

-- Explicit grants for the server-side service role (needed when the project was created with
-- "grant API access to new tables automatically" switched off). anon/authenticated get nothing.
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;