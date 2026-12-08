# AGENTS.md

## This repository is public

A push publishes at once, on any branch, and a later commit that removes something leaves it in the history. The
privacy hooks (`scripts/privacy-scan.sh`) refuse known secret formats and the exact strings on the personal
blocklist; they do not see what a person did or how our systems are built. That judgement is yours:

- **Nothing about a person:** names, contacts, what someone bought, searched for, said, earns or suffers from, where
  they live or work, whose session something happened in. A lesson from a session goes in as the rule and a neutral
  example ("a session sat 36 minutes on …"), never as the story (who, what they were doing, the date).
- **Nothing internal:** host names and addresses, where secrets and keys are kept, the names and interfaces of private
  tools and services, how servers and containers are locked down, backup schedules. They belong in the `AGENTS.md` of
  the private repository that owns them.
- Examples use neutral names (`example.com`, `<dev>`, `my-app`).
- Before committing, read the staged diff once against this list, as you would for a secret. Something already
  pushed: remove it in a new commit and tell the developer; rewriting public history is their call.

This section is `skills/public-repo-standard/assets/agents-public.md`, which every public repository's `AGENTS.md`
carries (the audit's `files.agents-rule`): change it there and copy it here and into those repositories. Also kept
out of here: what one machine needs (paths, installed tools, where repositories go), which a private repository adds
after `instructions/AGENTS.md` on that machine.

## Tests that edit a template asset

Renovate bumps the version pins inside `skills/*/assets/` (pytest, ruff, …). A test that adapts an asset for its
fixture must not match those pins literally: a `.replace` that no longer matches changes nothing, and the test then
fails somewhere unrelated (ruff 0.17.5, November 2026: `setup.sh failed … os error 2`, because pre-commit was never
added). Edit through a helper that ignores versions and throws when it changed nothing, as `withPreCommit` in
`test/python-repo-standard.test.ts` does, and give the helper a pure-string test with other pins.

Proof: `bun test test/python-repo-standard.test.ts`.

## CI installs the pinned tools through a retried, verified `mise install`

Every job that needs the tools pinned in `mise.toml`, here and in the templates (`skills/base-repo-standard/assets/ci-base.yml`,
`skills/public-repo-standard/assets/ci-privacy.yml`), sets `install: false` on `jdx/mise-action` and follows it with the
step "mise install --locked (retried on a bad download)" from `ci-base.yml`; why is in base-repo-standard's SKILL.md
(Traps). A new job that needs those tools copies that step. Never drop `--locked` or turn the retry into a skip. A
change to the step goes into `ci-base.yml` first and into every copy in the same commit.

Proof: `mise run check:workflows` and `bun test test/base-repo-standard.test.ts test/public-repo-standard.test.ts`.

## Instructions: one shared file

`instructions/AGENTS.md` is read on every machine, either linked as is or with a private section appended after it
(the title must stay its first line: `scripts/check-load.sh` asks each harness for it, and a machine's own section is
checked with `sh scripts/check-load.sh "<its heading>"`). Nothing here may describe one machine; when a shared rule
needs a machine's detail, it says "your machine's section" instead.

It holds only what every agent needs in any repository on any machine (today: worktrees, English names, AGENTS.md
kept with the mechanism, how to propose options), since every harness loads all of it into every session. A rule for
one kind of repository or task goes into the skill that covers it, or into that repository's `AGENTS.md`.

Proof: `sh scripts/check-load.sh` on the machine.
