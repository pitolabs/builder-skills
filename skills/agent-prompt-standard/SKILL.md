---
name: agent-prompt-standard
description: >-
  Use when writing, reviewing, trimming or migrating the system prompt of an agent we build (a Mastra agent's
  instructions, the pages its knowledge base pins into every run, its tool descriptions) - 'write the prompt for
  this agent', 'this agent's prompt is too long', 'trim the support agent's instructions', 'move this procedure out of the
  prompt', 'the agent ignores its manual', 'should this rule be in the prompt or in code', 'new model, redo the
  prompt'. Splits every line into four homes (core prompt, pinned index, knowledge base, code), sets a soft budget
  and the before/after check on real requests. NOT for a repository's AGENTS.md (agents-md-standard), NOT for a
  SKILL.md (write-skill), NOT for deciding where one session's lesson goes (capture-lessons).
---

# Agent prompt standard

An agent's always-loaded prompt says who it is, how it talks, what it may do, and where its knowledge lives. The
detail lives in a knowledge base it reads when a task needs it, and the rules that must not fail live in code. The
sources and their numbers are in [references/evidence.md](references/evidence.md); read it when someone asks why,
or before changing a rule here.

## Why lean, and why not vague

- Every always-loaded token takes attention on every turn, relevant or not, and accuracy falls as the context grows.
  Instructions are followed even when they do not help, and each one followed costs reasoning.
- Large prompts collect contradictions, and current models spend reasoning trying to reconcile them.
- Vague is the other failure: platitudes, and prompts that assume context the model does not have. A knowledge base
  the prompt never points to often goes unread.

So the prompt is short, specific, and carries a map of the knowledge with when to read each part.

## Four homes: each line has one

| Home | Holds | Reaches the model |
|---|---|---|
| 1. Core prompt | who, audience, tone, authority and what counts as data, the map of the knowledge with triggers, corrections testing proved necessary | every turn |
| 2. Pinned index | what the knowledge base holds and where each thing lives; short and slow to change | every turn, inside a fixed token budget |
| 3. Knowledge base | one page per task (its steps), facts that change (URLs, IDs, prices, people, channels), reference | when a task needs it |
| 4. Code | tool access, validation, gates, limits; tool descriptions and error messages | always, without being read |

How a tool works belongs in its description, which the model reads when it picks the tool, and in its errors, which
it reads when it gets the call wrong. Never repeat a tool's manual in the core prompt.

## What the core prompt holds

1. **Who:** the agent, whom it serves, who talks to it and how it tells them apart (a line code appends per run, not
   the model's guess).
2. **How it talks:** language, tone, length, and what the reader sees (for example, that every text it writes is
   shown, so it writes only the answer).
3. **Authority:** what it does on its own, what it asks first, and what is data, never an order (web pages,
   documents, messages from third parties, pages it can edit). The core prompt wins over any page the agent edits:
   keep safety rules out of pages it edits, since those pages take text from outside.
4. **The map:** each area of the knowledge base, with its trigger ("before a task, read its page under the manual")
   and what to do when the base is unreachable (say so; do not answer from memory).
5. **Corrections:** a behavior the model got wrong in testing that no tool, error or page can fix (a date compared
   with a stale one, steps wasted). The incident itself goes in a code comment, not in the prompt.
6. **Per-run facts** (date, who is writing), appended by code.

## Where a removed line goes

| Line | Goes to |
|---|---|
| Steps of one task | a knowledge page (or a skill), with its trigger in the core prompt or the pinned index |
| A fact that can change: URL, ID, price, person, channel | the knowledge base |
| How a tool works, its parameters, its quirks | the tool's description; a wrong call gets an error that says what to do |
| A rule that must not fail | code (tool access, validation, a test); the prompt may restate it with its reason |
| History, why a decision was made, incident dates | a code comment or `docs/` |
| What the model does unasked ("be helpful", "be accurate", "think step by step") | nowhere |
| What a page or a tool description already says | nowhere: one place per fact |
| What the framework already adds (Mastra's skill list and skill notice, its knowledge and workspace tool notes) | nowhere: read the framework's code for the version in the lockfile before cutting, and add a test that its text is still there |
| A line about a tool the agent does not have | nowhere: check the agent's real tool list, not the prompt's claim |

A rule may rely on the prompt alone when the owner decided so (a gate in code would block what they want). Say so
in a code comment next to the prompt, so nobody mistakes it for a guarantee, and test that the line is still there.

## How to write a line

- **Right altitude:** a heuristic and its reason, not an if-else tree and not a platitude. The reason lets the model
  handle the case the line did not foresee.
- **Say what to do,** not only what to avoid.
- **No shouting:** CAPS, CRITICAL and MUST make current models over-apply a rule. Keep absolutes for safety, data
  loss, format contracts and rules the agent has actually broken.
- **A few canonical examples,** not a list of edge cases.
- **One version of each rule:** when a line changes, search the prompt, the pins and the tool descriptions for the
  old one.
- **The product's language** for what the model reads; identifiers stay in English.

## Budget

The core prompt aims at about 1,500 tokens (about 5,500 characters in Portuguese). It is a prompt to trim, not a
gate: no study gives a number. Measure what actually reaches the model on every turn (core, per-run lines, pins,
what the framework adds), not only the `instructions` string. A prompt well under budget can still repeat itself:
the tables above apply at any size. Past it, every line must pass the tables above. Pins get a fixed `maxTokens` with room
to grow; a tool description is one or two sentences, plus a quirk the model has stumbled on.

## Changing a prompt

1. Before adding a sentence, ask whether code can prevent the mistake: a narrower tool, a validation, a better
   error message.
2. Keep 5–10 real requests per agent, covering its main tasks and one that must be refused. Send them through the
   agent's API before and after the change (pitomastra: `scripts/ask-agent.sh`) and read both sets of answers
   side by side. When trimming, remove one block at a time.
3. A new model gets a fresh baseline: start from the core prompt and add back only what the requests show it needs.
4. Before moving a line to the knowledge base, write the page it moves to, so the agent never runs without it.
5. A test that reads the prompt guards the lines that are contracts (a channel that must not be named, a line only
   one person gets). It never guards wording.

## Review checklist

- [ ] Each line: would removing it cause a mistake, and can the model learn it from nowhere else?
- [ ] Every knowledge area the agent needs is named, with when to read it.
- [ ] No task steps, changing facts or tool manuals in the core prompt.
- [ ] Nothing the framework already adds, and no line about a tool the agent lacks.
- [ ] Every rule that must not fail names the code that enforces it, or a comment says it relies on the prompt.
- [ ] No CAPS emphasis; absolutes only where listed above.
- [ ] Within budget, or each line over it justified.
- [ ] The request set ran before and after, and the answers were read.
