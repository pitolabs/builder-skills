#!/usr/bin/env bun
// Audits a repository's agent instruction files (every tracked AGENTS.md, AGENTS.override.md, CLAUDE.md and
// CLAUDE.local.md) against agents-md-standard. A check fails only on a reference that is unambiguous and checkable here:
// a relative Markdown link that resolves to nothing, or a `<pm> run <script>` the nearest package.json does not have,
// on a line that does not forbid it ("never `bun run biome`"). What needs judgement is a warning, since instruction
// files also name other repositories, hosts and commands to avoid: a `mise run <task>` with no such task here, a
// command that runs a file that is not here, a backtick path that reads as this repository's and is missing, a file
// over the size target, a CLAUDE.md that hides AGENTS.md from Claude Code, a tracked CLAUDE.local.md, rules in capitals.
//
//   bun audit.ts <repo> [--ref <rev> | --working-tree] [--json]
//
// Reads one commit (HEAD, or --ref) through git, or the working tree; writes nothing. Files under assets/, fixtures/,
// templates/ or testdata/ are templates for other repositories and are skipped. Exit 1 if a check fails, 2 on bad usage.
import { lstatSync, readFileSync, readlinkSync } from "node:fs";
import { join, posix } from "node:path";

type Status = "pass" | "fail" | "warn" | "skip";
interface Check {
	id: string;
	status: Status;
	detail: string;
	fix?: string;
}

const args = process.argv.slice(2);
const refAt = args.indexOf("--ref");
const ref = refAt >= 0 ? args[refAt + 1] : undefined;
const repo = args.find((a, i) => !a.startsWith("--") && !(refAt >= 0 && i === refAt + 1));
const workingTree = args.includes("--working-tree");
const asJson = args.includes("--json");
if (!repo || (refAt >= 0 && !ref) || (ref && workingTree)) {
	console.error("usage: bun audit.ts <repo> [--ref <rev> | --working-tree] [--json]");
	process.exit(2);
}

// Anthropic's target for one instruction file (code.claude.com/docs/en/memory, "Write effective instructions").
const LINE_TARGET = 200;
const SHOUT_LIMIT = 5;
const SHOUT = /\b(IMPORTANT|MUST|NEVER|ALWAYS|CRITICAL)\b/;
const INSTRUCTION = /(^|\/)(AGENTS(\.override)?|CLAUDE(\.local)?)\.md$/;
const TEMPLATE_DIR = /(^|\/)(assets|fixtures|templates|testdata|__fixtures__)\//;
// A line that names a command in order to forbid it.
const FORBIDS = /\b(never|not|don't|do not|instead of|rather than|avoid|falls? back)\b/i;
// Extensions and names that make a backtick span read as a file of this repository.
const FILE_EXT =
	/\.(md|mdx|ts|tsx|js|jsx|mjs|cjs|json|jsonc|toml|ya?ml|sh|py|rs|go|txt|lock|sql|css|html|service|timer|example)$/i;
const FILE_NAME = /^(Dockerfile|Caddyfile|Makefile|Justfile|Procfile)([.-][\w.-]+)?$/;
const MISE_CONFIGS = [
	"mise.toml",
	".mise.toml",
	"mise/config.toml",
	".mise/config.toml",
	".config/mise.toml",
	".config/mise/config.toml",
];
const MISE_TASK_DIRS = ["mise-tasks", ".mise-tasks", "mise/tasks", ".mise/tasks", ".config/mise/tasks"];

const checks: Check[] = [];
const add = (id: string, status: Status, detail: string, fix?: string) => checks.push({ id, status, detail, fix });

function run(cmd: string[], cwd: string) {
	const p = Bun.spawnSync(cmd, { cwd, stdout: "pipe", stderr: "pipe" });
	return { ok: p.exitCode === 0, out: p.stdout.toString(), err: p.stderr.toString() };
}

const top = run(["git", "rev-parse", "--show-toplevel"], repo);
if (!top.ok) {
	console.error(`${repo} is not a git repository`);
	process.exit(2);
}
const root = top.out.trim();

// --- the tree audited: tracked paths, symlink targets, file text ----------------------------------------------------
const files = new Map<string, string | null>(); // path -> symlink target, or null for a regular file
let audited: string;
let readText: (path: string) => string;
if (workingTree) {
	for (const f of run(["git", "ls-files", "-co", "--exclude-standard"], root).out.split("\n").filter(Boolean)) {
		try {
			const st = lstatSync(join(root, f));
			files.set(f, st.isSymbolicLink() ? readlinkSync(join(root, f)) : null);
		} catch {
			// deleted in the working tree
		}
	}
	audited = "working tree";
	readText = (p) => readFileSync(join(root, p), "utf8");
} else {
	const rev = ref ?? "HEAD";
	const sha = run(["git", "rev-parse", "--verify", "--quiet", `${rev}^{commit}`], root);
	if (!sha.ok) {
		console.error(`${rev} is not a commit in ${root}`);
		process.exit(2);
	}
	const id = sha.out.trim();
	for (const line of run(["git", "ls-tree", "-r", "--full-tree", id], root).out.split("\n").filter(Boolean)) {
		const [meta, path] = line.split("\t");
		const [mode, , blob] = meta.split(" ");
		files.set(path, mode === "120000" ? run(["git", "cat-file", "-p", blob], root).out.trim() : null);
	}
	audited = `${rev} (${id.slice(0, 7)})`;
	readText = (p) => run(["git", "show", `${id}:${p}`], root).out;
}
const dirs = new Set<string>();
for (const f of files.keys()) for (let d = posix.dirname(f); d !== "."; d = posix.dirname(d)) dirs.add(d);
const exists = (p: string) => p === "" || p === "." || files.has(p) || dirs.has(p);
const topLevel = new Set([...files.keys()].map((f) => f.split("/")[0]));

/** A path inside the repository, normalized; undefined when it leaves the repository. */
function inRepo(base: string, target: string): string | undefined {
	const p = posix.normalize(target.startsWith("/") ? target.slice(1) : posix.join(base, target)).replace(/\/$/, "");
	return p.startsWith("../") || p === ".." ? undefined : p === "." ? "" : p;
}

/** The nearest file named one of `names`, from `dir` up to the root. */
function nearest(dir: string, names: string[]): string | undefined {
	for (let d = dir; ; d = posix.dirname(d)) {
		const hit = names.map((n) => (d === "." ? n : `${d}/${n}`)).find((p) => files.has(p));
		if (hit || d === ".") return hit;
	}
}

/** Whether `target` names something here, from the root or from `base`; true when it leaves the repository. */
function existsHere(target: string, base: string): boolean {
	const fromRoot = inRepo("", target);
	const fromBase = inRepo(base, target);
	if (fromRoot === undefined && fromBase === undefined) return true;
	return (fromRoot !== undefined && exists(fromRoot)) || (fromBase !== undefined && exists(fromBase));
}
const basenames = new Set([...files.keys(), ...dirs].map((p) => posix.basename(p)));
/** Whether some tracked path ends with `span`: a path written from a subdirectory (`agents/x.ts` for `src/agents/x.ts`). */
const suffixes = (span: string) => [...files.keys(), ...dirs].some((p) => p.endsWith(`/${span}`));

// --- which files ------------------------------------------------------------------------------------------------------
const instructionFiles = [...files.keys()].filter((f) => INSTRUCTION.test(f) && !TEMPLATE_DIR.test(f)).sort();
if (!instructionFiles.length) {
	add(
		"files",
		"warn",
		"no AGENTS.md or CLAUDE.md: agents start with no repository rules",
		"write one (SKILL.md, Write)",
	);
	report();
}
add("files", "pass", instructionFiles.join(", "));

// CLAUDE.md beside AGENTS.md: Claude Code reads AGENTS.md only when no project CLAUDE.md is found.
for (const claude of instructionFiles.filter((f) => /(^|\/)CLAUDE\.md$/.test(f))) {
	const dir = posix.dirname(claude);
	const agents = dir === "." ? "AGENTS.md" : `${dir}/AGENTS.md`;
	const link = files.get(claude);
	if (!files.has(agents))
		add(
			"claude-md",
			"warn",
			`${claude} has no AGENTS.md beside it: omp, OpenCode and Codex read AGENTS.md`,
			`move it to ${agents}`,
		);
	else if (link && posix.normalize(posix.join(dir, link)) === agents)
		add("claude-md", "pass", `${claude} links to AGENTS.md`);
	else if (link === null && /^@AGENTS\.md\s*$/m.test(readText(claude)))
		add("claude-md", "pass", `${claude} imports AGENTS.md`);
	else
		add(
			"claude-md",
			"warn",
			`${claude} is a separate file: Claude Code reads it instead of ${agents}, other agents read only ${agents}`,
			`merge what is unique into ${agents}, then delete ${claude} or make it \`@AGENTS.md\``,
		);
}
for (const local of instructionFiles.filter((f) => /CLAUDE\.local\.md$/.test(f)))
	add(
		"claude-local",
		"warn",
		`${local} is tracked: it is meant to be one person's, gitignored`,
		`git rm --cached ${local}`,
	);

// --- per file ---------------------------------------------------------------------------------------------------------
const packageScripts = new Map<string, Set<string>>();
function scriptsOf(manifest: string): Set<string> {
	let s = packageScripts.get(manifest);
	if (!s) {
		try {
			s = new Set(Object.keys(JSON.parse(readText(manifest)).scripts ?? {}));
		} catch {
			s = new Set();
		}
		packageScripts.set(manifest, s);
	}
	return s;
}

let miseTasks: Set<string> | "includes" | undefined;
function taskExists(name: string): boolean | "unknown" {
	if (miseTasks === undefined) {
		miseTasks = new Set();
		for (const cfg of MISE_CONFIGS.filter((c) => files.has(c))) {
			try {
				const t = Bun.TOML.parse(readText(cfg)) as Record<string, unknown>;
				if (t.task_config) miseTasks = "includes";
				if (miseTasks !== "includes") for (const k of Object.keys((t.tasks as object) ?? {})) miseTasks.add(k);
			} catch {
				// an unparsable config is the base standard's finding
			}
		}
	}
	if (miseTasks === "includes") return "unknown";
	if (miseTasks.has(name)) return true;
	const asPath = name.replaceAll(":", "/");
	return [...files.keys()].some((f) =>
		MISE_TASK_DIRS.some(
			(d) => f.startsWith(`${d}/`) && [asPath, name].includes(f.slice(d.length + 1).replace(/\.\w+$/, "")),
		),
	);
}

for (const file of instructionFiles) {
	if (files.get(file)) continue; // a symlink: its target is audited as itself
	const text = readText(file);
	const lines = text.split("\n");
	const base = posix.dirname(file) === "." ? "" : posix.dirname(file);
	const broken = new Set<string>();
	const missingCommands = new Set<string>();
	const missingRuns = new Set<string>();
	const unchecked = new Set<string>();
	const missingPaths = new Set<string>();
	let shouted = 0;
	let fenced = false;

	for (const line of lines) {
		const forbids = FORBIDS.test(line);
		if (/^\s*(```|~~~)/.test(line)) {
			fenced = !fenced;
			continue;
		}
		if (SHOUT.test(line)) shouted++;

		// Commands: in fences, inline code and prose alike. A package script missing on a line that forbids the
		// command is only reported; elsewhere it fails. Flags before the script name (`bun run --silent x`) are skipped.
		const missing = (what: string) => (forbids ? missingRuns : missingCommands).add(what);
		for (const m of line.matchAll(
			/\b(bun|npm|pnpm|yarn)\s+run\s+(?:-[\w-]+\s+)*([^\s`'"&|;)-][^\s`'"&|;)]*)([^`&|;]*)/g,
		)) {
			const [, pm, name, rest] = m;
			if (/[<>$*{]/.test(name)) continue;
			if (/\.(sh|ts|tsx|js|mjs|cjs|py)$/.test(name)) {
				if (!existsHere(name, base)) missingRuns.add(`${pm} run ${name}`);
				continue;
			}
			if (/--(filter|cwd|workspace|prefix)\b|\s-[FCw]\s/.test(rest)) {
				unchecked.add(`${pm} run ${name} (scoped to a workspace)`);
				continue;
			}
			const manifest = nearest(base || ".", ["package.json"]);
			if (!manifest) unchecked.add(`${pm} run ${name} (no package.json)`);
			else if (!scriptsOf(manifest).has(name)) missing(`${pm} run ${name} (not in ${manifest})`);
		}
		// A mise task: advisory, since a line may give another repository's task ("`mise run report` in that repo").
		for (const m of line.matchAll(/\bmise\s+run\s+([A-Za-z0-9][\w:.-]*)/g)) {
			const found = taskExists(m[1]);
			if (found === "unknown") unchecked.add(`mise run ${m[1]} (tasks come from task_config includes)`);
			else if (!found) missingRuns.add(`mise run ${m[1]}`);
		}
		// A command that runs a file: advisory, since a line may give another repository's command.
		const runners = [
			/(?:^|[\s`(;&|$])(?:ba)?sh\s+((?:\.\/)?[\w./-]+\.sh)\b/g,
			/(?:^|[\s`(;&|$])(?:bun|node|tsx|python3?|uv run)\s+((?:\.\/)?[\w./-]+\.(?:sh|ts|tsx|js|mjs|cjs|py))\b/g,
			/\bbun\s+test\s+((?:\.\/)?[\w./-]+\.(?:ts|tsx|js|mjs))\b/g,
			/(?:^|[\s`(;&|$])(\.\/[\w./-]+\.(?:sh|ts|tsx|js|mjs|cjs|py))\b/g,
		];
		for (const re of runners) for (const m of line.matchAll(re)) if (!existsHere(m[1], base)) missingRuns.add(m[1]);

		if (fenced) continue;
		// Links in prose, inline (`[x](path)`) and reference definitions (`[x]: path`); inline code is removed first,
		// since a link inside backticks is literal. A malformed %-escape is checked as written.
		const prose = line.replace(/`[^`]*`/g, "");
		const targets = [
			...[...prose.matchAll(/\[[^\]]*\]\(<?([^)\s>]+)>?(?:\s+"[^"]*")?\)/g)].map((m) => m[1]),
			...[...prose.matchAll(/^\s{0,3}\[[^\]]+\]:\s*<?([^\s>]+)>?/g)].map((m) => m[1]),
		];
		for (const target of targets) {
			if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith("#")) continue;
			const bare = target.replace(/[#?].*$/, "");
			let decoded = bare;
			try {
				decoded = decodeURIComponent(bare);
			} catch {
				// not a valid escape: the path as written
			}
			const p = inRepo(base, decoded);
			if (p === undefined) unchecked.add(`link ${target} (outside the repository)`);
			else if (!exists(p)) broken.add(target);
		}
		// Backtick spans that read as a file of this repository: advisory only.
		for (const m of line.matchAll(/`([^`\s]+)`/g)) {
			const span = m[1].replace(/[:#]L?\d+(-\d+)?$/, "").replace(/\/$/, "");
			// Not a path: placeholders, URLs, absolute or home paths, flags, or a bare extension ("the `.ts` extension").
			if (/[<>{}$*~@]|:\/\/|^[/-]|^\.\.\/|^\.[a-z0-9]{1,5}$/i.test(span)) continue;
			const name = posix.basename(span);
			const looksLikeFile = FILE_EXT.test(span) || FILE_NAME.test(name);
			const underTop = span.includes("/") && topLevel.has(span.split("/")[0]);
			if (!looksLikeFile && !underTop) continue;
			if (forbids || (span.includes("/") ? existsHere(span, base) || suffixes(span) : basenames.has(span))) continue;
			missingPaths.add(span);
		}
	}

	const n = lines.length - (text.endsWith("\n") ? 1 : 0);
	if (n > LINE_TARGET)
		add("size", "warn", `${file}: ${n} lines, over the ${LINE_TARGET}-line target`, "trim it (SKILL.md, Trim)");
	else add("size", "pass", `${file}: ${n} lines`);

	if (broken.size)
		add(
			"links",
			"fail",
			`${file}: links to nothing: ${[...broken].join(", ")}`,
			"point each link at the file's new place, or drop it",
		);
	else add("links", "pass", `${file}: every relative link resolves`);

	if (missingCommands.size)
		add(
			"commands",
			"fail",
			`${file}: names what the repository does not have: ${[...missingCommands].join("; ")}`,
			"fix the command or remove the line",
		);
	else add("commands", "pass", `${file}: every checkable command resolves`);
	if (unchecked.size) add("commands", "skip", `${file}: not checkable here: ${[...unchecked].join("; ")}`);
	if (missingRuns.size)
		add(
			"runs",
			"warn",
			`${file}: commands naming what is not here (fine if another repository's, or forbidden on that line): ${[...missingRuns].join("; ")}`,
			"fix or remove the ones that meant this repository",
		);

	if (missingPaths.size)
		add(
			"paths",
			"warn",
			`${file}: backtick paths not in this repository (fine if they name another repository or a host): ${[...missingPaths].join(", ")}`,
			"fix or remove the ones that meant this repository",
		);
	else add("paths", "pass", `${file}: every backtick path that reads as this repository's exists`);

	if (shouted > SHOUT_LIMIT)
		add(
			"emphasis",
			"warn",
			`${file}: ${shouted} lines with rules in capitals`,
			"word them plainly; enforce the unbreakable ones (SKILL.md, Write)",
		);
}

report();

function report(): never {
	const failed = checks.filter((c) => c.status === "fail").length;
	if (asJson) console.log(JSON.stringify({ repo: root, audited, failed, checks }, null, 2));
	else {
		console.log(`agents-md-standard audit: ${root} at ${audited}`);
		for (const c of checks)
			console.log(
				`${c.status.toUpperCase().padEnd(4)} ${c.id}: ${c.detail}${c.fix && c.status !== "pass" ? `\n     fix: ${c.fix}` : ""}`,
			);
		console.log(failed ? `\n${failed} check(s) failed` : "\nall required checks pass");
	}
	return process.exit(failed ? 1 : 0);
}
