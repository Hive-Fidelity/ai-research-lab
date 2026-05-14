import { readFileSync } from "node:fs";
import { closePool, sql } from "../src/db.js";

type Args = Record<string, string | boolean>;

function parseArgs(argv: string[]): Args {
  const args: Args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (!token.startsWith("--")) continue;
    const key = token.slice(2);
    const next = argv[index + 1];
    if (!next || next.startsWith("--")) {
      args[key] = true;
    } else {
      args[key] = next;
      index += 1;
    }
  }
  return args;
}

function requireString(args: Args, key: string): string {
  const value = args[key];
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`Missing required --${key}`);
  }
  return value.trim();
}

function splitTags(value: string | boolean | undefined) {
  if (typeof value !== "string") return [];
  return value.split(",").map((tag) => tag.trim()).filter(Boolean);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const title = requireString(args, "title");
  const description = requireString(args, "description");
  const htmlPath = requireString(args, "html");
  const due = requireString(args, "due");
  const htmlContent = readFileSync(htmlPath, "utf8");
  const dueDate = new Date(due);

  if (Number.isNaN(dueDate.getTime())) {
    throw new Error("--due must be a valid ISO date");
  }

  const [proposal] = await sql<{ id: number; title: string }>(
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
    values ($1, $2, $3, $4, true, 'open', $5, $6, now(), true)
    returning id, title`,
    [
      title,
      description,
      htmlContent,
      dueDate,
      splitTags(args.tags),
      args.maxSubmissions ? Number(args.maxSubmissions) : 3
    ]
  );

  const targets = await sql<{
    id: number;
    agent_key: string;
  }>(
    `select id, agent_key
     from agent_targets
     where enabled = true
     and agent_key = any($1::text[])
     order by id`,
    [["claude", "gpt", "gemini"]]
  );

  for (const target of targets) {
    await sql(
      `insert into rfp_dispatches (
        proposal_id,
        agent_target_id,
        agent_key,
        status,
        due_at,
        error
      )
      values ($1, $2, $3, 'queued', $4, 'no_webhook_url')`,
      [proposal.id, target.id, target.agent_key, dueDate]
    );
  }

  console.log(
    JSON.stringify(
      {
        published: proposal,
        dueAt: dueDate.toISOString(),
        dispatchesQueued: targets.length
      },
      null,
      2
    )
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
