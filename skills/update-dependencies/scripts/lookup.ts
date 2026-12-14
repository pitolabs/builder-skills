#!/usr/bin/env bun
// Lists the updates Renovate would propose for a repository today, under the repository's own renovate.json and the
// shared presets, without the Mend-hosted app and without creating a branch or a pull request.
//
//   bun lookup.ts <repo> [--json]
//
// It copies the repository's committed HEAD to a temporary directory and, in that copy only, makes three changes:
// `local>` presets become `github>` (Renovate's local platform cannot resolve `local>`), `:security-only` is dropped
// (it is what keeps the hosted app to vulnerability fixes; here every update is wanted) and the schedule becomes "at
// any time" (the request is the schedule). Everything else holds: groups, `allowedVersions`, `minimumReleaseAge`,
// disabled packages. Then it runs `renovate --platform=local` (lookup only) and prints one line per update, grouped by
// the branch Renovate would open. Needs git, gh (logged in: GitHub lookups and the presets) and mise (Renovate needs
// Node 24 or 26). Exit 1 when Renovate fails.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

// renovate: datasource=npm depName=renovate
const RENOVATE = "45.28.5";
const NODE = "24";

const args = process.argv.slice(2);
const repo = args.find((a) => !a.startsWith("--"));
const asJson = args.includes("--json");
if (!repo) {
	console.error("usage: bun lookup.ts <repo> [--json]");
	process.exit(2);
}

function sh(cmd: string[], cwd: string, env?: Record<string, string>) {
	const p = Bun.spawnSync(cmd, { cwd, env: { ...process.env, ...env }, stdout: "pipe", stderr: "pipe" });
	return { ok: p.exitCode === 0, out: p.stdout.toString(), err: p.stderr.toString() };
}
function must(cmd: string[], cwd: string) {
	const r = sh(cmd, cwd);
	if (!r.ok) throw new Error(`${cmd.join(" ")}: ${r.err.trim()}`);
	return r.out;
}

const source = resolve(repo);
const tmp = mkdtempSync(join(tmpdir(), "renovate-lookup-"));
try {
	must(["git", "clone", "-q", "--no-hardlinks", source, tmp], tmpdir());
	must(["git", "checkout", "-q", "--detach", must(["git", "rev-parse", "HEAD"], source).trim()], tmp);
	const file = ["renovate.json", ".github/renovate.json"].find((f) => sh(["test", "-f", f], tmp).ok);
	if (!file) throw new Error("no renovate.json in the repository");
	const config = JSON.parse(readFileSync(join(tmp, file), "utf8"));
	config.extends = (config.extends ?? [])
		.map((p: string) => p.replace(/^local>/, "github>"))
		.filter((p: string) => !/^github>pitolabs\/renovate-config:security-only$/.test(p));
	config.schedule = ["at any time"];
	writeFileSync(join(tmp, file), JSON.stringify(config, null, 2));
	must(["git", "-c", "user.name=lookup", "-c", "user.email=lookup@example.com", "commit", "-qam", "lookup"], tmp);

	const token = must(["gh", "auth", "token"], tmp).trim();
	const run = sh(
		[
			"mise",
			"exec",
			`node@${NODE}`,
			"--",
			"npx",
			"-y",
			`renovate@${RENOVATE}`,
			"--platform=local",
			"--repository-cache=disabled",
		],
		tmp,
		{ GITHUB_COM_TOKEN: token, RENOVATE_TOKEN: token, LOG_LEVEL: "debug", LOG_FORMAT: "json" },
	);
	const lines = run.out
		.split("\n")
		.filter((l) => l.startsWith("{"))
		.map((l) => JSON.parse(l));
	const errors = lines.filter((l) => l.level >= 50 && !/Unsupported node/.test(l.msg));
	const finished = lines.find((l) => l.msg === "Repository finished");
	// A clean run logs "Repository finished" with no result; a config error adds one (e.g. "config-validation").
	if (!run.ok || errors.length || !finished || finished.result) {
		for (const e of errors) console.error(`renovate: ${e.msg} ${e.err?.message ?? e.validationError ?? ""}`);
		console.error(
			`renovate: ${finished ? `result ${finished.result}` : run.err.trim().split("\n").slice(-5).join("\n")}`,
		);
		process.exit(1);
	}

	type Update = {
		branch: string;
		type: string;
		manager: string;
		file: string;
		datasource: string;
		dep: string;
		currentValue?: string;
		currentDigest?: string;
		newValue?: string;
		newDigest?: string;
		// every candidate release is younger than minimumReleaseAge: with internalChecksFilter "strict" (the preset)
		// Renovate reports the newest anyway, flagged, and never opens its branch
		pending: boolean;
	};
	const updates: Update[] = [];
	const found = lines.find((l) => l.msg === "packageFiles with updates")?.config ?? {};
	type LoggedFile = {
		packageFile: string;
		deps?: {
			depName: string;
			datasource: string;
			currentValue?: string;
			currentDigest?: string;
			updates?: {
				branchName: string;
				updateType: string;
				newValue?: string;
				newDigest?: string;
				pendingChecks?: boolean;
			}[];
		}[];
	};
	for (const [manager, files] of Object.entries(found) as [string, LoggedFile[]][])
		for (const f of files)
			for (const d of f.deps ?? [])
				for (const u of d.updates ?? [])
					updates.push({
						branch: u.branchName,
						manager,
						file: f.packageFile,
						datasource: d.datasource,
						dep: d.depName,
						currentValue: d.currentValue,
						currentDigest: d.currentDigest,
						newValue: u.newValue ?? d.currentValue,
						// npm reports the tarball's integrity as newDigest: keep a digest only where the file pins one
						newDigest: d.currentDigest || u.updateType === "pinDigest" ? u.newDigest : undefined,
						type: u.updateType,
						pending: u.pendingChecks === true,
					});
	if (asJson) console.log(JSON.stringify(updates, null, 2));
	else if (!updates.length) console.log("no updates");
	else
		for (const [heading, group] of [
			...[...new Set(updates.filter((u) => !u.pending).map((u) => u.branch))]
				.sort()
				.map((branch) => [branch, updates.filter((u) => !u.pending && u.branch === branch)] as const),
			["held back: younger than minimumReleaseAge (not to apply)", updates.filter((u) => u.pending)] as const,
		]) {
			if (!group.length) continue;
			console.log(heading);
			// a Dockerfile with several stages on one image reports the same update once per stage
			const rows = group.map((u) => {
				const [from, to] = [
					[u.currentValue, u.currentDigest],
					[u.newValue, u.newDigest],
				].map(([value, digest]) => [value, digest?.slice(0, 19)].filter(Boolean).join("@"));
				return `  ${u.type.padEnd(8)} ${u.dep} ${from} → ${to}  (${u.manager}, ${u.file})`;
			});
			for (const row of new Set(rows)) console.log(row);
		}
} finally {
	rmSync(tmp, { recursive: true, force: true });
}
