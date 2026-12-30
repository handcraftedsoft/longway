export const meta = {
  name: "v3-strict-round",
  description: "Deterministic Option (c) hybrid realism loop: Orchestrator Neon worker -> mechanical gates -> Claude Opus 5.5 reviewer (with Gemini Carbon fallback if Antigravity Claude pool runs out)",
  phases: [
    { title: "Implement", detail: "Orchestrator Neon worker round (escalates to Neon xhigh after 2 visual rejects)" },
    { title: "Gate", detail: "Deterministic run-round-gates.sh mechanical check" },
    { title: "Review", detail: "Independent Claude Opus 5.5 photographic review (Gemini Carbon fallback if Claude pool exhausted)" },
  ],
  inputSchema: {
    type: "object",
    required: ["repo", "track", "tagPrefix", "initialBrief"],
    properties: {
      repo: { type: "string" },
      track: { enum: ["world", "hair"] },
      tagPrefix: { type: "string" },
      initialBrief: { type: "string" },
      startRound: { type: "integer", minimum: 1 },
      maxRounds: { type: "integer", minimum: 1, maximum: 12 },
      tracePath: { type: "string" },
    },
  },
};

const maxRounds = args.maxRounds || 4;
const startRound = args.startRound || 1;
const track = args.track || "world";
const repo = args.repo;
const workerPromptFile =
  track === "hair"
    ? "/Users/digital_den_agent/bb_prompts/v3_hair_worker_prompt.md"
    : "/Users/digital_den_agent/bb_prompts/v3_world_worker_prompt.md";
const reviewerPromptFile =
  track === "hair"
    ? "/Users/digital_den_agent/bb_prompts/v3_hair_reviewer_prompt.md"
    : "/Users/digital_den_agent/bb_prompts/v3_world_reviewer_prompt.md";

let feedback = args.initialBrief;
let consecutiveVisualRejects = 0;
const history = [];

for (let i = 0; i < maxRounds; i++) {
  const round = startRound + i;
  const tag = `${args.tagPrefix}${round}`;
  const escalate = consecutiveVisualRejects >= 2;

  phase("Implement");
  const implPrompt =
    `Read and follow ${workerPromptFile} and the astra-realism-method skill.\n` +
    `Track: ${track} | Repo: ${repo} | Round: ${round} | Tag: ${tag}.\n` +
    `Never declare done. End with STATUS: READY_FOR_GATE (Round ${round}), commit hash, comparison sheet paths, trace path, and top-5 remaining visual differences.\n\n` +
    feedback;

  const impl = escalate
    ? await agent(implPrompt, {
        label: `${track}-round-${round}-worker-xhigh`,
        phase: "Implement",
        provider: "acp-antigravity",
        model: "gemini-4-neon",
        reasoningLevel: "xhigh",
      })
    : await agent(implPrompt, {
        label: `${track}-round-${round}-worker`,
        phase: "Implement",
        provider: "acp-antigravity",
        model: "gemini-pro-orchestrator-neon",
        reasoningLevel: "medium",
      });

  phase("Gate");
  const traceFlag = args.tracePath ? ` --trace "${args.tracePath}"` : "";
  const gate = await agent(
    `Run this exact command and return structured pass/fail with no edits:\n` +
      `/Users/digital_den_agent/bb_prompts/gates/run-round-gates.sh --repo "${repo}" --track ${track} --tag "${tag}"${traceFlag}\n` +
      `Also extract commitHash and tracePath from the worker handoff if present:\n${impl}`,
    {
      label: `${track}-round-${round}-gate`,
      phase: "Gate",
      provider: "acp-antigravity",
      model: "claude-sonnet-5-5",
      reasoningLevel: "medium",
      schema: {
        type: "object",
        required: ["passed", "summary"],
        properties: {
          passed: { type: "boolean" },
          summary: { type: "string" },
          commitHash: { type: "string" },
          tracePath: { type: "string" },
        },
      },
    }
  );

  if (!gate.passed) {
    history.push({ round, tag, status: "gate_failed", gate });
    feedback =
      `ROUND ${round} BLOCKED BY MECHANICAL GATES (reviewer NOT invoked):\n${gate.summary}\n` +
      `Fix every failure cleanly without cutting Desktop High settings (512/4096/5120 scale 1) or weakening tests.`;
    continue;
  }

  phase("Review");
  const reviewPrompt =
    `Read and follow ${reviewerPromptFile}. Keep your charter strictly read-only (zero file edits).\n` +
    `Gates already passed (exit 0) for track=${track}, round=${round}, tag=${tag}, commit=${gate.commitHash || "HEAD"}.\n` +
    `Gate summary:\n${gate.summary}\n\nWorker handoff:\n${impl}\n\n` +
    `Inspect the comparison sheets, gate numbers, and git diff, then return a strict structured verdict.`;

  const reviewSchema = {
    type: "object",
    required: ["verdict", "approved", "summary", "defects"],
    properties: {
      verdict: { enum: ["REJECT", "APPROVE_ROUND", "APPROVE_MILESTONE"] },
      approved: { type: "boolean" },
      summary: { type: "string" },
      defects: { type: "array", items: { type: "string" } },
    },
  };

  let review;
  let reviewerUsed = "acp-antigravity/claude-opus-5-5@high";
  let fallbackLogged = false;
  try {
    review = await agent(reviewPrompt, {
      label: `${track}-round-${round}-review-opus`,
      phase: "Review",
      provider: "acp-antigravity",
      model: "claude-opus-5-5",
      reasoningLevel: "high",
      schema: reviewSchema,
    });
  } catch (err) {
    // Antigravity Claude quota exhaustion fallback: Gemini Carbon at max supported effort (high; carbon exposes low|medium|high)
    reviewerUsed = "acp-antigravity/gemini-4-carbon@high (FALLBACK: Antigravity Claude pool unavailable)";
    fallbackLogged = true;
    log(`Antigravity claude-opus-5-5 unavailable (${String(err)}); falling back to acp-antigravity/gemini-4-carbon@high`);
    review = await agent(
      `[FALLBACK REVIEWER: acp-antigravity/claude-opus-5-5 quota exhausted; logged in round record]\n\n` + reviewPrompt,
      {
        label: `${track}-round-${round}-review-carbon-fallback`,
        phase: "Review",
        provider: "acp-antigravity",
        model: "gemini-4-carbon",
        reasoningLevel: "high",
        schema: reviewSchema,
      }
    );
  }

  history.push({ round, tag, status: review.verdict, reviewerUsed, fallbackLogged, gate, review });

  if (review.verdict === "APPROVE_MILESTONE") {
    return { status: "APPROVE_MILESTONE", round, tag, reviewerUsed, fallbackLogged, review, history };
  }

  if (review.verdict === "APPROVE_ROUND" || review.approved) {
    consecutiveVisualRejects = 0;
    const residual = review.defects && review.defects.length
      ? `\n\nResidual defects to address next:\n- ${review.defects.join("\n- ")}`
      : "";
    feedback =
      `ROUND ${round} APPROVED BY INDEPENDENT REVIEWER (${reviewerUsed}) — AUTO-ADVANCING TO ROUND ${round + 1}:\n` +
      `${review.summary}${residual}\n\n` +
      `Continue automatically to the next remaining priority in your track brief without pausing or declaring done.`;
    continue;
  }

  consecutiveVisualRejects += 1;
  feedback =
    `ROUND ${round} REJECTED BY INDEPENDENT REVIEWER (${reviewerUsed}):\n${review.summary}\n\n` +
    `Fix these ranked defects next:\n- ${review.defects.join("\n- ")}`;
}

return { status: "max_rounds_reached", lastFeedback: feedback, history };
