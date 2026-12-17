# Evidence behind the agent prompt standard

What each rule in [SKILL.md](../SKILL.md) rests on, as of December 2026. Read it before changing a rule, and add to it
when a newer study or vendor guide changes the picture.

## Context is a budget

- **Anthropic, "Effective context engineering for AI agents"** (2025-09):
  <https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents>. Context is "a finite
  resource with diminishing marginal returns"; aim for "the smallest possible set of high-signal tokens". The system
  prompt sits at the "right altitude", between brittle if-else logic and "vague, high-level guidance that … falsely
  assumes shared context". Use a few canonical examples, not "a laundry list of edge cases". Keep lightweight
  pointers and load details "just in time".
- **Chroma, "Context Rot"** (2025-07): <https://www.trychroma.com/research/context-rot>. Across 18 models, accuracy
  falls as input grows, even on simple tasks, and distractors make it worse. On LongMemEval a focused prompt of about
  300 tokens beat the full one of about 113k.

## Instructions are followed, and that costs

- **Gloaguen et al., "Evaluating AGENTS.md"** (ETH Zürich, 2026-02): <https://arxiv.org/abs/2602.11988>. Context
  files did not raise success in general and cost over 20% more. Agents followed them, exploring more and spending
  14–22% more reasoning tokens. Their advice: describe "only minimal requirements".
- **Lulla et al.** (ICSE JAWs 2026): <https://arxiv.org/abs/2601.20404>. A concise AGENTS.md came with 28.6% lower
  median runtime and 16.6% fewer output tokens. Minimal is not none.
- **OpenAI, GPT-5 prompting guide**: <https://developers.openai.com/api/docs/guides/latest-model/gpt-5.md>.
  Contradictory instructions make the model spend reasoning reconciling them. **GPT-5.5 guide**
  (<https://developers.openai.com/api/docs/guides/latest-model?model=gpt-5.5>): for a new model, "start with the
  smallest prompt that preserves the product contract". **GPT-6.3 guide**
  (<https://developers.openai.com/api/docs/guides/prompt-guidance>): remove broad instructions one at a time and
  compare on the same tasks.

## Load on demand, but point to it

- **Agent Skills specification**: <https://agentskills.io/specification>. About 100 tokens of metadata per skill at
  start, the body when it fires, references when read: the same layering as core prompt, index and knowledge.
- **Vercel, "AGENTS.md outperforms skills"** (2026-01):
  <https://vercel.com/blog/agents-md-outperforms-skills-in-our-agent-evals>. A docs skill went unused in 56% of runs
  and scored 53%, the same as no docs; with explicit instructions to use it, 79%. An 8 KB index always in context
  scored 100%. One framework and small samples, but it is why the core prompt carries a map with triggers.

## How to write

- **Anthropic, prompting best practices**:
  <https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices>. Give
  the reason behind an instruction; say what to do instead of what not to do; current models over-trigger on
  "CRITICAL: You MUST", so use plain wording.
- **Anthropic, "Writing effective tools for agents"**: <https://www.anthropic.com/engineering/writing-tools-for-agents>.
  Tool descriptions are prompt; an error response should say what to do next. Why a tool's manual lives in the tool.
- **Claude Code best practices**: <https://code.claude.com/docs/en/best-practices>. Every always-loaded line costs
  attention on every task; under 200 lines; rules that cannot have exceptions go in hooks, not prose.

## Where the evidence is weaker

- **Instruction count alone.** IFScale (<https://arxiv.org/abs/2507.11538>, 2025) found the best model at 68% with
  500 instructions; Arize's 2026 replication
  (<https://github.com/Arize-ai/instruction-budget/blob/main/IFSCALE_REPLICATION.md>, not peer reviewed) found some
  2026 models near 100% at 5,000 simple ones. Argue from attention, cost, contradictions and maintenance, not from a
  hard limit.
- **The budget number.** No study gives one; ours is a judgment, and a warning, not a gate.
