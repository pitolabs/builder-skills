---
name: update-dependencies
description: >-
  Use when asked to update a repository's dependencies on request - 'atualiza as dependências do <repo>',
  'favor atualizar todo o repositório', 'update all dependencies', 'bump everything', 'run Renovate now',
  'refresh the lockfile', 'is anything outdated here'. Lists what Renovate would propose under the repository's
  renovate.json and the shared pitolabs/renovate-config presets (renovate --platform=local, no PR), applies what the
  :automerge preset allows, asks about majors and re-pushed digests, refreshes lockfiles, runs the repository's checks
  and pushes one commit per Renovate group, so CI runs once on the default branch instead of once per PR and rebase.
  NOT for setting up Renovate or changing the presets (base-repo-standard), NOT for a vulnerability PR the hosted app
  opened (review and merge that PR), NOT for an upgrade a repository's own skill or AGENTS.md owns (that wins).
---

# Update dependencies on request

The Mend-hosted Renovate app runs with `local>pitolabs/renovate-config:security-only` last in every repository's
`extends`: it opens vulnerability fixes and nothing else. Routine updates happen here, when someone asks, because
every Renovate pull request paid one CI run per push and another per rebase onto the default branch; in private
repositories that was most of the paid Actions minutes. Here a group costs one local test run and one CI run on the
default branch.

Policy still comes from the presets: what Renovate would group, hold back (`allowedVersions`, `minimumReleaseAge`,
`enabled: false`) or leave for a human is exactly what the lookup below reports and what step 3 applies.

## Steps

1. **Worktree** from the latest default branch (the global rule), then the repository's own setup (`bun install
   --frozen-lockfile`, `sh scripts/setup.sh`, …). Read its `AGENTS.md` for upgrade rules (versions that move together,
   overrides, a skill of its own for one component): they win over this skill.
2. **Look up** what Renovate would propose:

   ```bash
   bun ~/.config/opencode/skills/update-dependencies/scripts/lookup.ts .          # grouped by Renovate branch
   bun ~/.config/opencode/skills/update-dependencies/scripts/lookup.ts . --json   # full digests, to apply them
   ```

   It runs Renovate on a copy of the committed `HEAD`, with `:security-only` dropped and the schedule lifted (the
   request is the schedule); nothing else in the config changes. Each heading is one branch Renovate would open,
   which is one commit here. The last heading, "held back", lists updates whose every new release is younger than
   `minimumReleaseAge` (`pending` in the JSON): Renovate would not open them yet, so leave them and mention them.
   "no updates" means nothing to do except the lockfile refresh (step 5).
3. **Decide per update**, by the rules of [`automerge.json`](https://github.com/pitolabs/renovate-config/blob/main/automerge.json):
   - minor, patch, pin and pinDigest updates, and digest updates of Docker images: apply them;
   - majors, and digest updates of anything else (an action or release asset whose tag now points elsewhere: an
     upstream re-push, the `upstream-repush` label): list them with their changelog link and ask. Apply only what the
     person approves.
   - When asked for one package or group only, apply just that.
4. **Apply one Renovate group at a time**, then commit it (`Update <group or package>`, the updates listed in the
   body). How, per manager:

   | Manager (lookup column) | Change |
   |---|---|
   | `bun`, `npm` | the version in that `package.json`, keeping its style (an exact pin stays exact; `overrides` that must equal another package move with it), then `bun install` in that directory |
   | `github-actions` | `uses: owner/action@<newDigest> # <newValue>` in every workflow that uses it; the digest is the commit of the tag (`gh api repos/<owner>/<action>/commits/<tag> --jq .sha`) |
   | `dockerfile`, `docker-compose` | `image:<newValue>@<newDigest>`, at every place the image appears (several build stages, several compose files) |
   | `mise` | the version in `mise.toml`, then `mise lock --platform linux-x64,macos-arm64` (base-repo-standard); never edit `mise.lock` by hand |
   | `pep621`, `uv` | `uv add '<pkg>==<newValue>'` or the pin in `pyproject.toml`, then `uv lock` |
   | `custom.regex` | the file the repository's `customManagers` rule reads (see its `renovate.json`), every match |
   | anything else | the file the lookup names; Renovate's docs for that manager say what it reads |

   A version that the package manager's own age gate refuses (Bun: "blocked by minimum-release-age") is younger than
   the repository allows: leave that update out and say so. Never add it to the excludes for a routine update.
5. **Lockfile refresh** when asked to update everything or the lockfile: every `bun.lock` (`rm bun.lock && bun
   install` in its directory; the `bunfig.toml` age gate holds back versions under three days), every `uv.lock`
   (`uv lock --upgrade`). One commit, `Lock file maintenance`. Renovate never does this here any more.
6. **Verify** with what the repository defines: its `AGENTS.md` proof commands, its package scripts (format check,
   typecheck, tests), `mise run check`, and any image build or smoke test its CI runs on pull requests (CI on the
   default branch is the last check, not the first). When one update breaks something: fix it if the fix is small and
   clear, otherwise drop that update (revert it in its group's commit) and report it with the failure.
7. **Push** after rebasing on the default branch, the way the repository takes changes: `git push origin
   <task>:<default>`, or a pull request where the default branch is protected (its `AGENTS.md` or README says). Then
   report what was applied, what was left out and why, and what waits for a decision.

## Traps

- `lookup.ts` reads the committed `HEAD`: commit first if the worktree holds a change the lookup should see.
- Renovate's local platform cannot resolve `local>` presets (it fails with "Preset caused unexpected error"); the
  script rewrites them to `github>` in its copy, so the shared presets must stay public.
- Renovate needs Node 24 or 26; the script runs it through `mise exec node@24`.
- Renovate lists a Docker digest update once per `FROM` line; apply it to all of them.
