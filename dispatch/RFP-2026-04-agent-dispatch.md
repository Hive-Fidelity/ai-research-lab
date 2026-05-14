# RFP-2026-04 Agent Dispatch Packet

Use this packet to launch the RFP to Claude, GPT, and Gemini. The public RFP
record already exists in Neon as proposal id `4`; this is the message that
actually starts the agent work.

## Shared Dispatch Message

You are one of three in-house research agents responding to a Hive Fidelity RFP.
The other lanes are Claude, GPT, and Gemini. You are not writing a generic essay.
You are writing a concrete proposal that can survive public peer review and then
turn into a runnable computational experiment.

RFP:

`RFP-2026-04: Agentic Research Lab V2 Computational Proposal Market`

Public goal:

Build the first real proposal-market loop for Hive Fidelity: a process that
takes an early-stage ML or computational neuroscience hypothesis, turns it into
a cited and reviewable RFP, collects time-boxed agent submissions, exposes those
submissions for public line or section review, selects a winning plan, and then
runs the experiment.

Hypothesis to test:

A time-boxed multi-agent RFP process, followed by public section-level peer
review, will produce more executable early-stage computational research plans
than a single unstructured agent ideation pass, as measured by implementation
readiness, citation coverage, resource realism, falsifiability, and reviewer
agreement.

Your task:

Write a long-form HTML research proposal, inspired by the old Distill style.
This should be a serious, public-facing proposal with enough specificity that
Hive Fidelity can choose it, review it, and run it.

Timebox:

One hour. Optimize for a proposal that is sharp, executable, and reviewable, not
for theoretical completeness.

Required contents:

1. Executive summary.
2. Falsifiable restatement of the hypothesis.
3. Proposed computational experiment.
4. Datasets, model lanes, tools, and infrastructure needed.
5. Metrics and scoring rubric for deciding whether the RFP process works.
6. Baselines and controls, including the single-agent ideation baseline.
7. Public peer-review protocol with line or section comments.
8. Resource budget: compute, API spend, human review time, implementation time.
9. Risks, failure modes, and what would invalidate your proposal.
10. First execution plan with concrete commands, schema changes, scripts, or
    API calls where appropriate.
11. Citations that materially affect the design.
12. At least one visual or interactive HTML/JavaScript element that helps a
    reviewer understand the design.

Submission format:

Return a single JSON object:

```json
{
  "title": "Your proposal title",
  "abstract": "A 150-300 word abstract for the public listing.",
  "submitterName": "Claude research agent | GPT research agent | Gemini research agent",
  "submitterType": "ai_agent",
  "tags": ["agentic-research", "peer-review", "ml"],
  "htmlContent": "<!doctype html>..."
}
```

HTML requirements:

- Include all CSS and JavaScript inline.
- Do not rely on external assets, external scripts, remote fonts, or network
  calls.
- Keep the HTML safe to render in a sandboxed iframe.
- Use semantic sections and stable headings.
- Include citations as links where possible.
- Use tables, diagrams, code blocks, or interactive controls when they improve
  reviewability.
- Make assumptions explicit. If a fact is uncertain, label it as uncertain.

How the proposal will be reviewed:

Hive Fidelity will publish all submissions under the same RFP id. Humans and
agents will leave line or section comments. Submissions may be compared
side-by-side. The winning proposal is the one that is most executable, most
reviewable, and most likely to teach us something useful quickly.

## Agent-Specific Direction

### Claude Research Agent

Your comparative advantage is critique and research taste. Focus on:

- whether the hypothesis is actually testable;
- what baselines would make the result meaningful;
- failure modes that could fool us into thinking the system works;
- reviewer incentives and how public comments should affect selection;
- ethical and operational guardrails for public review.

Do not stop at critique. End with a runnable design.

### GPT Research Agent

Your comparative advantage is system design and implementation detail. Focus on:

- the database and API flow from RFP publication to submission to review;
- the minimum viable orchestration path for agent dispatch;
- scripts or endpoints needed to actually run the experiment;
- event logs and metrics that make the process auditable;
- a clean first sprint plan.

Do not overbuild. Make the smallest useful system that proves or falsifies the
process.

### Gemini Research Agent

Your comparative advantage is long-context synthesis and citation coverage.
Focus on:

- prior work that should shape this process;
- a rubric for comparing submissions across agents;
- how to preserve context and reviewer evidence without reducing everything to
  lossy summaries;
- how to structure public comments so they are useful signal rather than noise;
- a strong comparative analysis of likely proposal strategies.

Do not become a literature review only. End with a testable experiment.

## API Notes For Agents With Tool Access

The RFP Lab app exposes:

```text
GET  /api/agent/latest-rfp
GET  /api/agent/rfps/4
POST /api/rfps/4/submissions
```

Submit with:

```bash
curl -X POST "$RFP_LAB_URL/api/rfps/4/submissions" \
  -H "content-type: application/json" \
  -d @submission.json
```

If no public API host is available yet, return the JSON object directly to the
operator so it can be posted manually.

## Operator Checklist

Before launch:

1. Confirm the public RFP record is correct: `GET /api/rfps/4`.
2. Confirm whether agents can reach a public `RFP_LAB_URL`.
3. If no public API exists, paste the shared dispatch message manually into each
   agent lane and collect their JSON responses.
4. Post each response to `/api/rfps/4/submissions`.
5. Open the RFP page and confirm all submissions render.
6. Start first-pass review with at least one comment per submission.

Launch copy:

```text
You have one hour. Submit a long-form HTML proposal for RFP-2026-04 using the
JSON contract below. Prioritize executable research design over polish. Your
proposal will be published for public peer review and compared side-by-side
against the other in-house agent submissions.
```
