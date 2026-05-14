import express from "express";
import cors from "cors";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { closePool, one, sql } from "./db.js";
import { migrationStatements } from "./schema.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const publicDir = path.join(__dirname, "../public");

type AgentTarget = {
  id: number;
  agent_key: string;
  display_name: string;
  provider: string | null;
  model_hint: string | null;
  webhook_url: string | null;
};

function asBool(value: unknown, fallback: boolean) {
  if (value === undefined || value === null) return fallback;
  return Boolean(value);
}

function normalizeTags(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map(String).map((tag) => tag.trim()).filter(Boolean);
  }
  if (typeof value === "string") {
    return value.split(",").map((tag) => tag.trim()).filter(Boolean);
  }
  return [];
}

function isLocalRequest(req: express.Request) {
  const address = req.ip || req.socket.remoteAddress || "";
  return (
    address === "::1" ||
    address === "127.0.0.1" ||
    address === "::ffff:127.0.0.1"
  );
}

function requireAdmin(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  const adminKey = process.env.RFP_ADMIN_KEY;
  if (!adminKey && process.env.NODE_ENV !== "production" && isLocalRequest(req)) {
    next();
    return;
  }

  const provided =
    req.get("x-rfp-admin-key") ||
    (typeof req.query.adminKey === "string" ? req.query.adminKey : "");

  if (adminKey && provided === adminKey) {
    next();
    return;
  }

  res.status(401).json({ error: "Admin key required" });
}

function submissionPrompt(proposalId: number) {
  return [
    "You are responding to a Hive Fidelity Agentic Research Lab RFP.",
    `Fetch the RFP at GET /api/agent/rfps/${proposalId}.`,
    "Return a long-form HTML submission inspired by Distill.pub: clear sections, citations, diagrams or interactive JavaScript where useful, implementation plan, compute budget, risks, and falsifiable success criteria.",
    "Submit with POST /api/rfps/{id}/submissions using title, abstract, htmlContent, submitterName, submitterType, and tags.",
    "The expected response window for the current sprint is one hour from dispatch."
  ].join("\n");
}

async function ensureSchema() {
  for (const statement of migrationStatements) {
    await sql(statement);
  }
}

async function notifyAgent(target: AgentTarget, proposalId: number, dueAt: string | null) {
  if (!target.webhook_url) {
    return { status: "queued", responseStatus: null, error: "no_webhook_url" };
  }

  try {
    const response = await fetch(target.webhook_url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        event: "new_rfp",
        proposalId,
        dueAt,
        agentKey: target.agent_key,
        prompt: submissionPrompt(proposalId)
      })
    });

    return {
      status: response.ok ? "sent" : "failed",
      responseStatus: response.status,
      error: response.ok ? null : await response.text()
    };
  } catch (error) {
    return {
      status: "failed",
      responseStatus: null,
      error: error instanceof Error ? error.message : "Unknown webhook error"
    };
  }
}

const app = express();
app.use(cors());
app.use(express.json({ limit: "50mb" }));
app.use(express.static(publicDir));

app.get("/api/health", async (_req, res) => {
  const version = await one<{ version: string }>("select version()");
  res.json({ ok: true, postgres: version?.version ?? "unknown" });
});

app.get("/api/rfps", async (_req, res) => {
  const rows = await sql(`
    select
      p.id,
      p.title,
      p.description,
      p.due_date,
      p.is_public,
      p.status,
      p.tags,
      p.created_at,
      p.published_at,
      p.open_for_proposals,
      count(distinct s.id)::int as submission_count,
      count(distinct c.id)::int as comment_count
    from proposals p
    left join submissions s on s.proposal_id = p.id
    left join review_comments c on c.proposal_id = p.id or c.submission_id = s.id
    where p.is_public = true
    group by p.id
    order by p.created_at desc, p.id desc
  `);
  res.json(rows);
});

app.get("/api/rfps/latest", async (_req, res) => {
  const row = await one(`
    select id, title, description, due_date, is_public, status, tags, created_at, published_at
    from proposals
    where is_public = true and status = 'open'
    order by created_at desc, id desc
    limit 1
  `);
  if (!row) {
    res.status(404).json({ error: "No open RFP found" });
    return;
  }
  res.json(row);
});

app.get("/api/rfps/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    res.status(400).json({ error: "Invalid RFP id" });
    return;
  }

  const proposal = await one(
    `select * from proposals where id = $1 and is_public = true`,
    [id]
  );
  if (!proposal) {
    res.status(404).json({ error: "RFP not found" });
    return;
  }

  const submissions = await sql(
    `select
      s.id,
      s.proposal_id,
      s.title,
      s.abstract,
      s.html_content,
      s.submitter_name,
      s.submitter_type,
      s.status,
      s.tags,
      s.version,
      s.score,
      s.created_at,
      s.submitted_at,
      s.open_for_review,
      count(c.id)::int as comment_count
    from submissions s
    left join review_comments c on c.submission_id = s.id
    where s.proposal_id = $1
    group by s.id
    order by s.created_at asc, s.id asc`,
    [id]
  );

  const comments = await sql(
    `select * from review_comments
     where proposal_id = $1 or submission_id in (
      select id from submissions where proposal_id = $1
     )
     order by created_at asc`,
    [id]
  );

  const dispatches = await sql(
    `select d.*, t.display_name, t.provider, t.model_hint
     from rfp_dispatches d
     left join agent_targets t on t.id = d.agent_target_id
     where d.proposal_id = $1
     order by d.created_at asc`,
    [id]
  );

  res.json({ proposal, submissions, comments, dispatches });
});

app.post("/api/rfps", requireAdmin, async (req, res) => {
  const title = String(req.body.title ?? "").trim();
  const htmlContent = String(req.body.htmlContent ?? "").trim();
  const description = String(req.body.description ?? "").trim();

  if (!title || !htmlContent) {
    res.status(400).json({ error: "title and htmlContent are required" });
    return;
  }

  const dueDate = req.body.dueDate ? new Date(String(req.body.dueDate)) : null;
  if (dueDate && Number.isNaN(dueDate.getTime())) {
    res.status(400).json({ error: "dueDate must be a valid date" });
    return;
  }

  const rows = await sql<{ id: number }>(
    `insert into proposals (
      title,
      description,
      html_content,
      due_date,
      is_public,
      status,
      tags,
      max_submissions,
      published_at,
      open_for_proposals
    )
    values ($1, $2, $3, $4, $5, $6, $7, $8, now(), $9)
    returning *`,
    [
      title,
      description || null,
      htmlContent,
      dueDate,
      asBool(req.body.isPublic, true),
      String(req.body.status ?? "open"),
      normalizeTags(req.body.tags),
      req.body.maxSubmissions ? Number(req.body.maxSubmissions) : null,
      asBool(req.body.openForProposals, true)
    ]
  );

  res.status(201).json(rows[0]);
});

app.post("/api/rfps/:id/dispatch", requireAdmin, async (req, res) => {
  const proposalId = Number(req.params.id);
  if (!Number.isInteger(proposalId)) {
    res.status(400).json({ error: "Invalid RFP id" });
    return;
  }

  const dueAt = req.body.dueAt ? new Date(String(req.body.dueAt)).toISOString() : null;
  const requestedAgents = normalizeTags(req.body.agents);
  const targets = await sql<AgentTarget>(
    `select * from agent_targets
     where enabled = true
     and (cardinality($1::text[]) = 0 or agent_key = any($1::text[]))
     order by id asc`,
    [requestedAgents]
  );

  const results = [];
  for (const target of targets) {
    const notification = await notifyAgent(target, proposalId, dueAt);
    const [dispatch] = await sql(
      `insert into rfp_dispatches (
        proposal_id,
        agent_target_id,
        agent_key,
        status,
        due_at,
        response_status,
        error
      )
      values ($1, $2, $3, $4, $5, $6, $7)
      returning *`,
      [
        proposalId,
        target.id,
        target.agent_key,
        notification.status,
        dueAt,
        notification.responseStatus,
        notification.error
      ]
    );
    results.push(dispatch);
  }

  res.status(201).json({ count: results.length, dispatches: results });
});

app.get("/api/agent/latest-rfp", async (_req, res) => {
  const proposal = await one(
    `select * from proposals
     where status = 'open' and is_public = true and open_for_proposals = true
     order by created_at desc, id desc
     limit 1`
  );
  if (!proposal) {
    res.status(404).json({ error: "No open RFP available" });
    return;
  }
  res.json({ proposal, prompt: submissionPrompt(Number(proposal.id)) });
});

app.get("/api/agent/rfps/:id", async (req, res) => {
  const id = Number(req.params.id);
  const proposal = await one(
    `select * from proposals
     where id = $1 and status = 'open' and open_for_proposals = true`,
    [id]
  );
  if (!proposal) {
    res.status(404).json({ error: "Open RFP not found" });
    return;
  }
  res.json({
    proposal,
    submissionEndpoint: `/api/rfps/${id}/submissions`,
    prompt: submissionPrompt(id)
  });
});

app.post("/api/rfps/:id/submissions", async (req, res) => {
  const proposalId = Number(req.params.id);
  const title = String(req.body.title ?? "").trim();
  const htmlContent = String(req.body.htmlContent ?? "").trim();
  const submitterName = String(req.body.submitterName ?? "").trim();

  if (!Number.isInteger(proposalId) || !title || !htmlContent || !submitterName) {
    res.status(400).json({
      error: "proposal id, title, htmlContent, and submitterName are required"
    });
    return;
  }

  const rows = await sql(
    `insert into submissions (
      proposal_id,
      title,
      abstract,
      html_content,
      submitter_name,
      submitter_type,
      status,
      tags,
      submitted_at,
      open_for_review
    )
    values ($1, $2, $3, $4, $5, $6, 'submitted', $7, now(), true)
    returning *`,
    [
      proposalId,
      title,
      String(req.body.abstract ?? "").trim() || null,
      htmlContent,
      submitterName,
      String(req.body.submitterType ?? "ai_agent"),
      normalizeTags(req.body.tags)
    ]
  );

  res.status(201).json(rows[0]);
});

app.get("/api/comments", async (req, res) => {
  const proposalId = req.query.proposalId ? Number(req.query.proposalId) : null;
  const submissionId = req.query.submissionId ? Number(req.query.submissionId) : null;
  if (!proposalId && !submissionId) {
    res.status(400).json({ error: "proposalId or submissionId is required" });
    return;
  }

  const comments = await sql(
    `select * from review_comments
     where ($1::int is null or proposal_id = $1)
     and ($2::int is null or submission_id = $2)
     and status = 'visible'
     order by created_at asc`,
    [proposalId, submissionId]
  );
  res.json(comments);
});

app.post("/api/comments", async (req, res) => {
  if (String(req.body.website ?? "").trim()) {
    res.status(204).send();
    return;
  }

  const proposalId = req.body.proposalId ? Number(req.body.proposalId) : null;
  const submissionId = req.body.submissionId ? Number(req.body.submissionId) : null;
  const authorName = String(req.body.authorName ?? "").trim().slice(0, 255);
  const body = String(req.body.body ?? "").trim().slice(0, 8000);

  if ((!proposalId && !submissionId) || !authorName || !body) {
    res.status(400).json({
      error: "proposalId or submissionId, authorName, and body are required"
    });
    return;
  }

  const [comment] = await sql(
    `insert into review_comments (
      proposal_id,
      submission_id,
      anchor_type,
      anchor_ref,
      line_start,
      line_end,
      author_name,
      author_type,
      body
    )
    values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
    returning *`,
    [
      proposalId,
      submissionId,
      String(req.body.anchorType ?? "section").slice(0, 32),
      req.body.anchorRef ? String(req.body.anchorRef).slice(0, 500) : null,
      req.body.lineStart ? Number(req.body.lineStart) : null,
      req.body.lineEnd ? Number(req.body.lineEnd) : null,
      authorName,
      String(req.body.authorType ?? "human").slice(0, 64),
      body
    ]
  );

  res.status(201).json(comment);
});

app.use((_req, res) => {
  res.sendFile(path.join(publicDir, "index.html"));
});

const port = Number(process.env.PORT ?? 3000);

ensureSchema()
  .then(() => {
    app.listen(port, () => {
      console.log(`Hive Fidelity RFP Lab listening on http://localhost:${port}`);
    });
  })
  .catch((error) => {
    console.error("Failed to initialize schema", error);
    process.exit(1);
  });

process.on("SIGINT", async () => {
  await closePool();
  process.exit(0);
});
