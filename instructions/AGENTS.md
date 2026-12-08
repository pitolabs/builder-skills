# Shared agent instructions

What holds in every environment: a developer's machine, a remote development container, an agent service. These
instructions and the skills they name live in [builder-skills](https://github.com/pitolabs/builder-skills), which is
public (`instructions/AGENTS.md`, `skills/<name>/`). A machine may add a section of its own after them, kept in a
private repository; it is the last section here and says where things are on that machine. Change these instructions
or a skill in a worktree of builder-skills, never in the file or folder a harness reads.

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
- Never edit, stash, check out, reset or clean files in a checkout you did not create (the main one included):
  what looks like leftovers may be another agent's work in progress. Read-only commands there (status, diff, log)
  are fine.
- When done: push (`git push origin <task>:<default-branch>`, or open a PR), then
  `git worktree remove ../<repo>-<task>` and delete the branch.
- Read-only investigation (reading code, logs, running nothing that writes) needs no worktree. But a checkout you
  only read may be behind `origin`, and so is the `AGENTS.md` loaded from it: `git fetch origin` and read from
  `origin/<default-branch>` (`git show origin/main:<file>`, `git log origin/main`) before answering from it, and
  never say something is not in a repository before checking there.
- A repository's own AGENTS.md may add setup steps (e.g. which install turns on its hooks); it does not lift this rule.

## Repository standard

Every repository follows `base-repo-standard`, plus the standard for each language its projects use, wherever they
sit (a project only in a subdirectory gets a root Bun workspace or a root `pyproject.toml`):
`javascript-repo-standard` or `python-repo-standard`. A repository that is public, or about to be, also follows
`public-repo-standard`. When you create or adopt a repository, or change its package manager, formatter, pre-commit
hook, CI, tool pins or Renovate config, use the matching skills and run their audits; they must pass before you
push. Do not bring in another package manager, formatter, tool manager or dependency bot.

When you write a script (a tool, a helper an image runs, anything beyond a few lines of shell), write it in TypeScript
run by Bun, not Python. Exception: inside an image that already ships Node, use that Node when it runs the script
(test it with that image's `node`: older versions and non-erasable syntax fail), so the image gets no second runtime.

## Names in English

Everything a program reads is named in English: URL paths and API endpoints, query and body fields, file and folder
names, package names, environment variables, database tables and columns, storage keys, identifiers and code comments.
What a person reads (interface text, prompts, messages, generated documents) is in the product's language.
A new name is English from the start. An existing name in another language is renamed when the change that touches it
can also migrate what depends on it (stored data, links people hold); until then it stays whole: never translate half
of a path.

## A mechanism change carries its AGENTS.md

When a change adds or alters something later work must keep in sync — a test that gates merges, a deploy flow, a CI
job, a fixture or mock other code must extend, a convention — the nearest `AGENTS.md` covering it is part of the
deliverable, in the same commit or PR: what exists and where, the rule a later change must obey ("a new agent needs a
scenario in …"), and the command that proves it. A plan lists this as a step with the text to add; it is not
documentation cleanup for afterwards. Do not restate what code or CI already says; name the file that decides. An
`AGENTS.md` that still describes the old flow is a rule the next agent executes.

## Public repositories: nothing personal, nothing internal

Some repositories are public, builder-skills among them, and so are these instructions (`gh repo view <owner>/<repo>
--json visibility` says which). A push there publishes at once, on any branch, and a later fix leaves it in the
history. The privacy hooks of `public-repo-standard` refuse known secret formats and the exact strings on the personal
blocklist; they do not see what a person did or how our systems are built. That judgement is yours:

- **Nothing about a person:** names, contacts, what someone bought, searched for, said, earns or suffers from, where
  they live or work, whose session something happened in. A lesson from a session goes in as the rule and a neutral
  example ("a session sat 36 minutes on …"), never as the story (who, what they were doing, the date).
- **Nothing internal:** host names and addresses, where secrets and keys are kept, the names and interfaces of private
  tools and services, how servers and containers are locked down, backup schedules. They belong in the `AGENTS.md` of
  the private repository that owns them.
- Examples use neutral names (`example.com`, `<dev>`, `my-app`).
- Before committing to a public repository, read the staged diff once against this list, as you would for a secret.
  Something already pushed: remove it in a new commit and tell the developer; rewriting public history is their call.

## Scripts that call tools: every `await` must settle

A harness that runs code you write with tools inside it (OpenCode's `execute` script, an eval cell) waits for every
`await` in it: one promise that never settles holds the session until someone stops it, and nothing reports an error.

- Every `await` is a tool call or a promise that settles by itself: never a placeholder or a `new Promise` nothing
  resolves. To pause, use a bounded timer: `await new Promise((r) => setTimeout(r, ms))`.
- A wait the tool itself does not bound gets its own timeout: `Promise.race` with a `setTimeout` that rejects.
- A script running longer than its tool calls should: look at what it waits on before you blame the server or wait
  more.

## Proposing solutions

When offering fixes, options or a plan:

- Label each option with a letter (A, B, C, …) and keep that letter wherever the option appears, later messages
  included. A single option gets a letter too, and a later table goes on with the next letter.
- For each option, give a confidence level (%) that it solves the problem, and say what that number rests on:
  tested here, read in code or docs, or inferred.
- End with one recommendation: its letter, its confidence, and what would raise it.
- Do not present an option below ~90% as settled when more research could raise it: research first. On a long task
  you may check in before that bar; say so, name the research that would raise confidence, and recommend
  continuing it.
