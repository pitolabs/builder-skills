---
name: update-dependencies
description: >-
  Use when asked to update a repository's dependencies on request - 'atualiza as dependências do <repo>',
  'favor atualizar todo o repositório', 'update all dependencies', 'bump everything', 'run Renovate now',
  'refresh the lockfile', 'is anything outdated here'. Lists what Renovate would propose under the repository's
  renovate.json and the shared pitolabs/renovate-config presets (renovate --platform=local, no PR), applies what the
  resolved group policy allows, asks before applying a group that needs approval, refreshes eligible lockfiles, and
  runs the repository's checks. Pushes only when in scope, in one batch rather than one CI run per group and rebase.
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

   It runs Renovate on a copy of the committed `HEAD`, without the hosted-only preset or calendar restriction.
   JSON contains one object per resolved branch, with `decision`, approval flags, `automerge`, and `upgrades`.
   If lookup fails or cannot read the resolved policy, stop; do not infer approval from the update type.
3. **Decide per group**, using lookup's decision, not a rule of thumb based on semver:
   - `apply`: apply the complete group if it is in scope.
   - `approval`: show the group and ask before editing any member. A minor/patch group can require dashboard
     approval even with `automerge: true`. Majors and `upstream-repush` groups also require review.
   - `held`: report why and leave it alone. Do not split off an update from a group to bypass policy or scope.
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
   the repository allows: leave the group out and say so. Never add it to the excludes for a routine update.
5. **Lockfile refresh** when asked to update everything or the lockfile: use the resolved `lockFileMaintenance`
   group's decision and its lockfile list. No group means no full refresh. In each listed project, regenerate
   `bun.lock` with `rm bun.lock && bun install` (retaining `bunfig.toml`), `uv.lock` with `uv lock --upgrade`, or
   `mise.lock` with the repo's platform list. This is separate from the lockfile changes required by step 4. Skip a
   `bun.lock` whose directory has no `bunfig.toml` with `minimumReleaseAge`, and report the missing gate: a refresh there
   would pull transitive versions younger than the policy.
6. **Verify** with what the repository defines: its `AGENTS.md` proof commands, its package scripts (format check,
   typecheck, tests), `mise run check`, and any image build or smoke test its CI runs on pull requests (CI on the
   default branch is the last check, not the first). When one update breaks something: fix it if the fix is small and
   clear, otherwise drop the entire group and report the failure.
7. **Push only if in scope.** For a local-only run, leave the verified commits in the worktree and report its path.
   Otherwise rebase on the default branch and land changes the way the repository takes them: `git push origin
   <task>:<default>`, or a pull request where the default branch is protected (its `AGENTS.md` or README says). Then
   report what was applied, what was left out and why, and what waits for a decision.

## Traps

- `lookup.ts` reads the committed `HEAD`: commit first if the worktree holds a change the lookup should see.
- Renovate's local platform cannot resolve `local>` presets (it fails with "Preset caused unexpected error"); the
  script rewrites them to `github>` in its copy, so the shared presets must stay public.
- Renovate needs Node 24 or 26; the script runs it through `mise exec node@24`.
- Renovate lists a Docker digest update once per `FROM` line; apply it to all of them.
