export const migrationStatements = [
  `alter table if exists proposals
    add column if not exists open_for_proposals boolean not null default true`,
  `alter table if exists submissions
    add column if not exists open_for_review boolean default true`,
  `create table if not exists review_comments (
    id serial primary key,
    proposal_id integer references proposals(id) on delete cascade,
    submission_id integer references submissions(id) on delete cascade,
    anchor_type varchar(32) not null default 'section',
    anchor_ref text,
    line_start integer,
    line_end integer,
    author_name varchar(255) not null,
    author_type varchar(64) not null default 'human',
    body text not null,
    status varchar(64) not null default 'visible',
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint review_comments_anchor_check check (
      proposal_id is not null or submission_id is not null
    )
  )`,
  `create index if not exists review_comments_proposal_idx
    on review_comments(proposal_id, created_at desc)`,
  `create index if not exists review_comments_submission_idx
    on review_comments(submission_id, line_start, created_at desc)`,
  `create table if not exists agent_targets (
    id serial primary key,
    agent_key varchar(80) not null unique,
    display_name varchar(255) not null,
    provider varchar(120),
    model_hint varchar(255),
    webhook_url text,
    enabled boolean not null default true,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
  )`,
  `create table if not exists rfp_dispatches (
    id serial primary key,
    proposal_id integer not null references proposals(id) on delete cascade,
    agent_target_id integer references agent_targets(id) on delete set null,
    agent_key varchar(80) not null,
    status varchar(64) not null default 'queued',
    due_at timestamptz,
    dispatched_at timestamptz not null default now(),
    response_status integer,
    error text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
  )`,
  `create index if not exists rfp_dispatches_proposal_idx
    on rfp_dispatches(proposal_id, created_at desc)`,
  `insert into agent_targets (agent_key, display_name, provider, model_hint, enabled)
   values
    ('claude', 'Claude research agent', 'anthropic', 'Claude Opus class', true),
    ('gpt', 'GPT research agent', 'openai', 'GPT-5.5 / GPT research lane', true),
    ('gemini', 'Gemini research agent', 'google', 'Gemini long-context research lane', true)
   on conflict (agent_key) do update set
    display_name = excluded.display_name,
    provider = excluded.provider,
    model_hint = excluded.model_hint,
    enabled = excluded.enabled,
    updated_at = now()`
];
