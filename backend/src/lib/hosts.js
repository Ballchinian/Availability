export function hostIdsOf(plan) {
    if (Array.isArray(plan?.hostIds)) return plan.hostIds;
    return plan?.createdBy ? [plan.createdBy] : [];
}
