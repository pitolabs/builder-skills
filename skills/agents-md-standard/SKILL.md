---
name: agents-md-standard
description: >-
  Use when writing, reviewing, trimming or checking a repository's AGENTS.md (or CLAUDE.md) -
  'audit our AGENTS.md', 'this AGENTS.md is too long', 'trim AGENTS.md', 'make AGENTS.md follow
  the standard', 'write an AGENTS.md for this repo', 'AGENTS.md points to a file that is gone'. Runs an
  audit script that fails on broken links and package scripts the repository no longer has, and
  warns on size, missing paths and a CLAUDE.md that hides AGENTS.md; then proposes a trimmed file
  with a destination for every removed line. NOT for deciding where one session's lesson goes
  (capture-lessons), NOT for SKILL.md files (write-skill), NOT for a README (readme-standard), NOT for
  an agent's system prompt (agent-prompt-standard).
---

# AGENTS.md standard

The shared instructions (`instructions/AGENTS.md`, "AGENTS.md holds only what the code can't tell") say what belongs
in the file and that a new line is a proposal until the person agrees. This skill is how to check a file, trim it and
write one.

## Why lean

Every agent loads the file into every session. Measured on real tasks, context files did not raise success rates in
general and cost over 20% more inference; agents follow the instructions in them, but repository overviews do not help
([Gloaguen et al., 2026](https://arxiv.org/abs/2602.11988)). A file on its pull requests went with about 29% lower median
runtime and 17% fewer output tokens ([Lulla et al., 2026](https://arxiv.org/abs/2601.20404)), a study that did not
measure correctness in depth. Anthropic's target is under 200 lines per file, because longer files "reduce adherence"
([memory docs](https://code.claude.com/docs/en/memory)). So: few lines, each one something the agent cannot get
elsewhere, and a change to the file is checked on real tasks, not assumed to help.

## What a line must pass

1. **Can't be found:** could the agent learn it from the code, a test, CI or a tool's own error, and would it go and
   look? Both yes: it goes.
2. **Dead weight:** would removing it cause a mistake? No: it goes.
3. **Harmful precision:** is it wrong on some plausible task here? A blanket ban is obeyed on the task where it is
   wrong, and the agent cannot tell that task is the exception. State the outcome wanted ("match the comment density
   of the file you edit", not "never write comments"). Absolutes stay for safety, data loss, format contracts and
   rules agents here have actually broken.

What usually passes: the commands that check work (one test file too), places where the code misleads, decisions
made outside the repository, and anything a person has had to correct twice.

## Where a removed line goes

| Line | Goes to |
|---|---|
| Already said by a file header, a test, CI or a script's usage | nowhere: delete it (open that file first and confirm it says it) |
| A procedure (deploy, release, onboarding, a runbook) | a skill, or `docs/<topic>.md` with one pointer line |
| A rule for one directory | an `AGENTS.md` in that directory; rules every task needs stay at root |
| A rule that must never be broken | a hook, a test or CI; AGENTS.md is read, not enforced |
| Something a later change must keep in sync | the failing test's message, a comment where the change must pass, the CI error |
| An overview, history, how something works | README or `docs/` |

A lesson from work climbs the same ladder from the top: enforce it if a test, type or lint can fail on the mistake
itself; else a comment at the site; else a doc; AGENTS.md last.

## Run the audit

The script sits next to this SKILL.md (`scripts/audit.ts`); installed as the builder-skills README says, that is
`~/.config/opencode/skills/agents-md-standard/`.

```bash
audit=~/.config/opencode/skills/agents-md-standard/scripts/audit.ts
bun "$audit" <repo> --ref origin/main   # what is on main
bun "$audit" <repo> --working-tree      # your uncommitted change
```

It reads every tracked `AGENTS.md`, `AGENTS.override.md`, `CLAUDE.md` and `CLAUDE.local.md` (not under `assets/`,
`fixtures/`, `templates/`, `testdata/`), writes nothing, and needs only `bun` and `git`. Exit 0: nothing fails; 1: a
check fails; 2: bad usage; `--json` for a machine report.

| Check | Status | Why not stricter, or looser |
|---|---|---|
| `links` | FAIL | a relative Markdown link that resolves to nothing is always wrong |
| `commands` | FAIL | `bun/npm/pnpm/yarn run <script>` missing from the nearest `package.json`; a line that forbids the command ("never `bun run biome`") only warns |
| `runs` | WARN | a `mise run <task>` with no such task here, or a command that runs a file not here (`./x.sh`, `sh x.sh`, `bun test x.ts`): instruction files also give other repositories' tasks and commands |
| `paths` | WARN | a backtick path that reads as this repository's (a known extension, or starting with a top-level directory) and is missing: it may name another repository or a host. Bare names match any file of that name; partial paths match a suffix |
| `size` | WARN | over 200 lines: no study supports a fixed cap, so it is a prompt to trim, not a gate |
| `claude-md` | WARN | a `CLAUDE.md` beside `AGENTS.md` that is not a link to it or `@AGENTS.md`: Claude Code then reads only `CLAUDE.md` and other agents only `AGENTS.md` |
| `claude-local` | WARN | a tracked `CLAUDE.local.md`, which is meant to be one person's and gitignored |
| `emphasis` | WARN | more than five lines with IMPORTANT, MUST, NEVER, ALWAYS or CRITICAL |

The audit proves that names exist, not that statements are true. Asked whether a file is stale, also read each claim
against the code or config it describes ("every deploy recreates the containers", "redaction catches every phone
number") and report the ones the source contradicts; those mislead an agent more than a dead link does.

## Trim a file

```text
- [ ] 1. Audit: bun "$audit" <repo> --ref origin/main
- [ ] 2. Every line: keep, move (with its destination) or delete (with the file that already says it, opened)
- [ ] 3. git grep -n "AGENTS.md" in the repository, and search the other repositories' AGENTS.md for this one:
         every pointer to a moved section changes in the same commit
- [ ] 4. Public repository: keep the section public-repo-standard requires (its audit's files.agents-rule)
- [ ] 5. Propose: the new file, a table removed -> destination -> already there?, the supporting edits; wait for the OK
- [ ] 6. In a worktree: apply, bun "$audit" . --working-tree, the repository's own checks, push
- [ ] 7. Compare the next few tasks' outcome and cost with recent ones
```

Move text word for word into its new home: a trim is not the moment to rewrite a procedure. Keep lines that are
already elsewhere only when the reader who needs them would not open that file first (someone editing in a UI what a
source file overwrites at each start).

## Write a file or a line

```markdown
# AGENTS.md

<One sentence: what this repository is.> Operations done by hand: [docs/operations.md](docs/operations.md).

## Commands
- Install: `bun install --frozen-lockfile`
- Check: `bun run typecheck && bun run test`; one file: `bun test test/<name>.test.ts`

## Not obvious from the code
- `src/legacy/` is still live; don't copy its patterns.

## Decisions
- Errors go through `src/lib/errors.ts`, not thrown strings.
```

- Specific and checkable: "API routes go in `src/api/handlers`, one per file", not "follow best practices".
- Name the replacement: "named exports, not default exports".
- Plain words: capitals make an agent over-apply a rule. A rule it keeps missing needs a shorter file or a hook.
- A command alone is enough; "always typecheck before finishing" belongs in a hook or CI.
- No contradiction with the shared instructions or a nested file: the agent may follow either.

## Traps

- `@path` imports in a `CLAUDE.md` load at start, so they reorganize a file without shrinking it, and only Claude
  Code follows them; a rule every agent needs stays inline.
- Nested files load differently per agent: Claude Code reads one when it opens a file in that directory, Codex only
  those on the path to where it started. Universal rules go at root.
- The audit checks Markdown links, not prose pointers such as `AGENTS.md "Onboarding"` in a script's message: grep
  for the section name when you move one.
- A file under 200 lines can still be mostly overview, and a long one can be all traps: read the lines, not the count.
