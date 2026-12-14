import { expect, test } from "bun:test";
import { resolvedPlan } from "../skills/update-dependencies/scripts/plan";

const branch = {
	branchName: "renovate/mastra",
	automerge: true,
	dependencyDashboardApproval: false,
	dependencyDashboardPrApproval: false,
	upgrades: [
		{ depName: "@mastra/core", updateType: "minor", manager: "bun", packageFile: "package.json" },
		{ depName: "@mastra/deployer", updateType: "patch", manager: "bun", packageFile: "package.json" },
	],
};

test("a dashboard approval holds the entire otherwise automergeable group", () => {
	const [group] = resolvedPlan([[{ ...branch, dependencyDashboardApproval: true }]]);
	expect(group.decision).toBe("approval");
	expect(group.upgrades.map((u) => u.dep)).toEqual(["@mastra/core", "@mastra/deployer"]);
	expect(resolvedPlan([[{ ...branch, dependencyDashboardPrApproval: true }]])[0].decision).toBe("approval");
	expect(resolvedPlan([[{ ...branch, automerge: false }]])[0].decision).toBe("approval");
	expect(resolvedPlan([[branch]])[0].decision).toBe("apply");
});

test("branch eligibility blocks both automatic and approved updates", () => {
	for (const gate of [{ pendingChecks: true }, { skippedForLookupFailure: true }, { minimumGroupSize: 3 }]) {
		expect(resolvedPlan([[{ ...branch, dependencyDashboardApproval: true, ...gate }]])[0].decision).toBe("held");
	}
});

test("missing resolved policy fails instead of treating raw updates as approved", () => {
	expect(() => resolvedPlan([])).toThrow("Expected one resolved Renovate branch plan");
	expect(() => resolvedPlan([[{ ...branch, automerge: undefined }]])).toThrow(
		"Incomplete resolved Renovate branch policy",
	);
});
