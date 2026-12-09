// agents-md-standard's audit against throwaway repositories: what is unambiguous fails, what an instruction file
// legitimately names (other repositories, hosts, git refs, placeholders, forbidden commands) never does.
import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const AUDIT = join(import.meta.dir, "../skills/agents-md-standard/scripts/audit.ts");

interface Result {
	failed: number;
	checks: { id: string; status: string; detail: string }[];
}

function sh(cmd: string[], cwd: string) {
	const p = Bun.spawnSync(cmd, { cwd, stdout: "pipe", stderr: "pipe" });
	if (p.exitCode !== 0) throw new Error(`${cmd.join(" ")}: ${p.stderr}`);
}

const PACKAGE = JSON.stringify({ scripts: { test: "bun test", typecheck: "tsc --noEmit" } });
const MISE = '[tasks.check]\nrun = "true"\n[tasks."check:shell"]\nrun = "true"\n';

/** A repository with the given files (a value of `{ link }` makes a symlink), committed; then audited. */
function audit(tree: Record<string, string | { link: string }>): Result & { exit: number } {
	const dir = mkdtempSync(join(tmpdir(), "agents-md-"));
	try {
		const all: Record<string, string | { link: string }> = { "package.json": PACKAGE, "mise.toml": MISE, ...tree };
		for (const [file, content] of Object.entries(all)) {
			mkdirSync(dirname(join(dir, file)), { recursive: true });
			if (typeof content === "string") writeFileSync(join(dir, file), content);
			else symlinkSync(content.link, join(dir, file));
		}
		sh(["git", "init", "-q", "-b", "main"], dir);
		sh(["git", "add", "-A"], dir);
		sh(["git", "-c", "user.email=a@example.com", "-c", "user.name=a", "commit", "-q", "--no-verify", "-m", "x"], dir);
		const p = Bun.spawnSync(["bun", AUDIT, dir, "--json"], { stdout: "pipe", stderr: "pipe" });
		return { ...(JSON.parse(p.stdout.toString()) as Result), exit: p.exitCode ?? -1 };
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

const status = (r: Result, id: string) => r.checks.filter((c) => c.id === id).map((c) => c.status);

describe("agents-md-standard audit", () => {
	test("what an instruction file legitimately names passes", () => {
		const r = audit({
			"docs/ops.md": "# Ops\n",
			"scripts/deploy.sh": "#!/bin/sh\n",
			"src/agents/shop.ts": "",
			"AGENTS.md": [
				"# AGENTS.md",
				"See [ops](docs/ops.md), [the spec](https://example.com/spec) and [below](#commands).",
				"## Commands",
				"- Check: `bun run typecheck && bun run test`; one file: `bun test test/<name>.test.ts`",
				"- Tasks: `mise run check` and `mise run check:shell`; deploy: `sh scripts/deploy.sh`",
				"- Work in `../my-app-<task>` from `origin/main`; secrets in `~/.env` and `/etc/my-app/env`.",
				"- Another repository: `owner/other-repo`, its `infra/index.ts`; the code is in `agents/shop.ts`.",
				"- Relative imports keep the `.ts` extension.",
				"- Formatting runs through the script, never `bun run biome`.",
				"```bash",
				"bun run test",
				"```",
			].join("\n"),
		});
		expect(r.exit).toBe(0);
		expect(status(r, "links")).toEqual(["pass"]);
		expect(status(r, "commands")).toEqual(["pass"]);
		expect(status(r, "runs")).toEqual(["warn"]); // the forbidden `bun run biome` is reported, not failed
		expect(r.checks.find((c) => c.id === "paths")?.detail).toContain("infra/index.ts");
		expect(r.checks.find((c) => c.id === "paths")?.detail).not.toContain("agents/shop.ts");
	});

	test("a link to a moved file fails", () => {
		const r = audit({ "AGENTS.md": "Onboarding: [docs](docs/onboarding.md).\n" });
		expect(r.exit).toBe(1);
		expect(r.checks.find((c) => c.id === "links")?.detail).toContain("docs/onboarding.md");
	});

	test("a link inside inline code or a fence is literal", () => {
		const r = audit({ "AGENTS.md": "Write `[x](missing.md)`.\n```md\n[y](missing.md)\n```\n" });
		expect(status(r, "links")).toEqual(["pass"]);
	});

	test("a malformed %-escape is checked as written, and the report still prints", () => {
		const ok = audit({ "docs/%foo.md": "", "AGENTS.md": "[a](docs/%foo.md) and [b](docs/my%20notes.md)\n" });
		expect(ok.exit).toBe(1); // the report parsed as JSON: no crash
		expect(ok.checks.find((c) => c.id === "links")?.detail).toBe("AGENTS.md: links to nothing: docs/my%20notes.md");
	});

	test("a reference link definition to a moved file fails", () => {
		const r = audit({ "AGENTS.md": "See the [runbook][ops].\n\n[ops]: docs/runbook.md\n" });
		expect(r.exit).toBe(1);
		expect(r.checks.find((c) => c.id === "links")?.detail).toContain("docs/runbook.md");
	});

	test("a renamed package script fails; a missing mise task only warns (it may be another repository's)", () => {
		const r = audit({ "AGENTS.md": "- Lint: `bun run lint`\n- All checks: `mise run check:all`\n" });
		expect(r.exit).toBe(1);
		expect(r.checks.find((c) => c.id === "commands" && c.status === "fail")?.detail).toContain("bun run lint");
		expect(r.checks.find((c) => c.id === "runs")?.detail).toContain("mise run check:all");
	});

	test("flags before the script name are not read as the script", () => {
		const r = audit({ "AGENTS.md": 'ssh host "$(bun run --silent test)"\n' });
		expect(r.exit).toBe(0);
	});

	test("a script run in a workspace is not checked", () => {
		const r = audit({ "AGENTS.md": "`pnpm run build --filter web`\n" });
		expect(r.exit).toBe(0);
		expect(status(r, "commands")).toContain("skip");
	});

	test("a nested file uses its own package.json", () => {
		const r = audit({
			"apps/web/package.json": JSON.stringify({ scripts: { dev: "vite" } }),
			"apps/web/AGENTS.md": "Dev: `bun run dev`\n",
			"AGENTS.md": "Root.\n",
		});
		expect(r.exit).toBe(0);
	});

	test("a missing file a command runs only warns", () => {
		const r = audit({ "AGENTS.md": "Deploy: `./deploy.sh app`\n" });
		expect(r.exit).toBe(0);
		expect(status(r, "runs")).toEqual(["warn"]);
	});

	test("CLAUDE.md: a separate file warns, a link or an import passes", () => {
		expect(status(audit({ "AGENTS.md": "A\n", "CLAUDE.md": "B\n" }), "claude-md")).toEqual(["warn"]);
		expect(status(audit({ "AGENTS.md": "A\n", "CLAUDE.md": { link: "AGENTS.md" } }), "claude-md")).toEqual(["pass"]);
		expect(status(audit({ "AGENTS.md": "A\n", "CLAUDE.md": "@AGENTS.md\n" }), "claude-md")).toEqual(["pass"]);
	});

	test("templates for other repositories are not audited", () => {
		const r = audit({ "AGENTS.md": "A\n", "skills/x/assets/AGENTS.md": "[gone](nowhere.md)\n" });
		expect(r.exit).toBe(0);
		expect(r.checks.find((c) => c.id === "files")?.detail).toBe("AGENTS.md");
	});

	test("over 200 lines warns, never fails", () => {
		const r = audit({ "AGENTS.md": `${Array.from({ length: 201 }, (_, i) => `- line ${i}`).join("\n")}\n` });
		expect(r.exit).toBe(0);
		expect(status(r, "size")).toEqual(["warn"]);
	});
});
