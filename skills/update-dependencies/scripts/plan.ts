type Branch = {
	branchName: string;
	automerge: boolean;
	dependencyDashboardApproval: boolean;
	dependencyDashboardPrApproval: boolean;
	pendingChecks?: boolean;
	skippedForLookupFailure?: boolean;
	minimumGroupSize?: number;
	labels?: string[];
	upgrades: {
		updateType: string;
		manager: string;
		packageFile: string;
		datasource?: string;
		depName?: string;
		newName?: string;
		currentValue?: string;
		currentDigest?: string;
		newValue?: string;
		newDigest?: string;
		lockFiles?: string[];
	}[];
};

// Renovate's `branches` trace comes after generateBranchConfig applies group settings and aggregates approval with
// some() and automerge with every(). The raw packageFiles log comes before those decisions and must not drive edits.
export function resolvedPlan(records: unknown[]) {
	if (records.length !== 1 || !Array.isArray(records[0])) throw new Error("Expected one resolved Renovate branch plan");
	return (records[0] as Branch[]).map((branch) => {
		if (
			!branch.branchName ||
			typeof branch.automerge !== "boolean" ||
			typeof branch.dependencyDashboardApproval !== "boolean" ||
			typeof branch.dependencyDashboardPrApproval !== "boolean" ||
			!Array.isArray(branch.upgrades) ||
			!branch.upgrades.length
		)
			throw new Error("Incomplete resolved Renovate branch policy");

		const labels = branch.labels ?? [];
		let decision: "apply" | "approval" | "held" = "apply";
		let reason: string | undefined;
		if (
			branch.skippedForLookupFailure ||
			(branch.minimumGroupSize ?? 1) > branch.upgrades.length ||
			branch.pendingChecks
		) {
			decision = "held";
			reason = branch.skippedForLookupFailure
				? "lookup failed for part of the group"
				: branch.pendingChecks
					? "Renovate checks pending"
					: "minimum group size not met";
		} else if (branch.dependencyDashboardApproval || branch.dependencyDashboardPrApproval) {
			decision = "approval";
			reason = "Renovate requires dashboard approval";
		} else if (
			!branch.automerge ||
			labels.includes("major-update") ||
			labels.includes("upstream-repush") ||
			branch.upgrades.some((u) => u.updateType === "major")
		) {
			decision = "approval";
			reason = "not eligible for automatic application";
		}

		return {
			branch: branch.branchName,
			decision,
			reason,
			automerge: branch.automerge,
			dependencyDashboardApproval: branch.dependencyDashboardApproval,
			dependencyDashboardPrApproval: branch.dependencyDashboardPrApproval,
			labels,
			upgrades: branch.upgrades.map((u) => ({
				type: u.updateType,
				manager: u.manager,
				file: u.packageFile,
				datasource: u.datasource,
				dep: u.depName,
				newName: u.newName,
				currentValue: u.currentValue,
				currentDigest: u.currentDigest,
				newValue: u.newValue ?? u.currentValue,
				// Package integrity hashes are not pins in the manifest.
				newDigest: u.currentDigest || u.updateType === "pinDigest" ? u.newDigest : undefined,
				lockFiles: u.lockFiles ?? [],
			})),
		};
	});
}
