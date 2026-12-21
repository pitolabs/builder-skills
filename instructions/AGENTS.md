# Shared agent instructions

What holds in every environment: a developer's machine, a remote development container, an agent service. These
instructions live in [builder-skills](https://github.com/pitolabs/builder-skills) (`instructions/AGENTS.md`, public),
next to the shared skills (`skills/<name>/`). A machine may add a section of its own after them, kept in a private
repository; it is the last section here and says where things are on that machine. Change these instructions or a
skill in a worktree of builder-skills, never in the file or folder a harness reads.

## Git repositories: always your own worktree

Several agents work in parallel, in any repository. A shared checkout mixes their uncommitted edits: one agent's
commit or deploy then carries another's half-done work, and cleaning up one agent's changes destroys another's.
So in any git repository, before changing a file:

```bash
git fetch origin
git worktree add ../<repo>-<task> -b <task> origin/<default-branch>   # e.g. origin/main
cd ../<repo>-<task>   # then the repo's own setup (bun install, sh scripts/setup.sh, …)
```

- Edit, test, commit and deploy only from that worktree. Rebase on `origin/<default-branch>` before you deploy or
  push, so you ship the latest default branch plus your change and nothing else.
- Your harness may start the session in a worktree it made for it (your machine's section says when): that worktree
  is yours, so work there and do not add another. `git rev-parse --path-format=absolute --git-dir --git-common-dir`
  prints two different paths only in a linked worktree (without `--path-format=absolute` they also differ in a
  subfolder of the main checkout). That proves a linked worktree, not that it is yours: it is yours when the session
  started in it, or you made it.
- Never edit, stash, check out, reset or clean files in a checkout that is not yours (the main one included): what
  looks like leftovers may be another agent's work in progress. Read-only commands there (status, diff, log) are
  fine.
- When done: push (`git push origin <task>:<default-branch>`, or open a PR), then `git worktree remove ../<repo>-<task>`
  and delete the branch. A worktree your harness made is removed through the harness.
- Read-only investigation (reading code, logs, running nothing that writes) needs no worktree. But a checkout you
  only read may be behind `origin`, and so is the `AGENTS.md` loaded from it: `git fetch origin` and read from
  `origin/<default-branch>` (`git show origin/main:<file>`, `git log origin/main`) before answering from it, and
  never say something is not in a repository before checking there.
- A repository's own AGENTS.md may add setup steps (e.g. which install turns on its hooks); it does not lift this rule.

## Names in English

Everything a program reads is named in English: URL paths and API endpoints, query and body fields, file and folder
names, package names, environment variables, database tables and columns, storage keys, identifiers and code comments.
What a person reads (interface text, prompts, messages, generated documents) is in the product's language.
A new name is English from the start. An existing name in another language is renamed when the change that touches it
can also migrate what depends on it (stored data, links people hold); until then it stays whole: never translate half
of a path.

## AGENTS.md holds only what the code can't tell

Every session loads `AGENTS.md`, so each line costs attention on every task. A line belongs there only when the next
agent can't learn it from the code, a test, CI or a tool's own error, or would spend real time rediscovering it each
session: a decision made outside the repository, a place where the code misleads, a step that lives in someone's head.

- When a change leaves something later work must keep in sync (a patched dependency, a fixture to extend, a deploy
  step), put the note where the next agent meets it: the failing test's message, a comment beside the code, the CI
  error.
- A change that makes an existing `AGENTS.md` line false fixes or deletes that line in the same commit: a stale line is
  a rule the next agent executes.
- Anything else for `AGENTS.md` is a proposal: give the exact text in your reply or the pull request, and add it only
  once the person you work with agrees. A plan lists it as a proposal, not as a step.

## Finishing a turn

Lead with the answer, outcome or blocker, not a work log. Keep simple answers simple.

- For work done, say what changed, where it took effect, checks and results, and material gaps or side effects.
  Distinguish attempted from confirmed, merged from live.
- If work remains, separate what happens next (who, when or what triggers it) from what only the user must do
  (exact action and consequence). Say “No action needed” when ownership might be unclear. Omit empty sections
  and optional busywork.

## Proposing solutions

Only for actual proposals, not status reports or required steps:

- State the goal and constraints once. Give each option a stable letter, even a single option. Keep letters across
  turns; never recycle them. Compare on the same goal: when to choose it, main trade-off, and rough confidence
  (1–100%) it meets that goal, with evidence. This is a judgment, not a measured rate or a preference vote.
  Estimate before investigating; report the revised score after checking. If unsupported, say “unscored” and why;
  investigate it like a contender.
- Investigate every option initially above 50%, plus the front-runner and strongest alternative regardless of
  score. Try to disprove each: check the most likely failure and any serious downside. Use direct tests or
  applicable primary sources, not search snippets or model agreement. Stop when further checks are blocked or
  unlikely to change the decision.
- Recommend adoption only above 90% after checking, with direct evidence covering the decisive risks and no
  unresolved deal-breaker. Never inflate a score to qualify. If none qualifies, say so, mark candidates provisional
  and give the smallest check that could decide it. Don’t score waiting or checking as a solution. Otherwise close
  with one pick, its score, the deciding trade-off and what evidence would raise confidence or change the pick.
  Confidence never grants permission.
