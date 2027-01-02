import { addParticipants, setIn } from '../../db/plans/index.js';
import { MAX_PARTICIPANTS } from '../../lib/limits.js';
import { syncPlanCards } from './send.js';
import { addToPlanThread, refreshOpener } from './thread.js';

export async function joinPlan(plan, userId, name = '') {
    if (plan.participants.length >= MAX_PARTICIPANTS) return null;
    const updated = await addParticipants(plan.planId, [userId], { id: userId, name }, { picked: false });
    //Not awaited: Discord drops a press left for three seconds
    addToPlanThread(plan, userId).catch((err) => console.error(`[plans] ${plan.planId}: could not add someone to the thread:`, err));
    return updated;
}

export async function markInterest(plan, userId, name, interested, { card = true } = {}) {
    const on = plan.participants.some((p) => p.userId === userId);
    if (!on && !(await joinPlan(plan, userId, name))) return null;
    const updated = await setIn(plan.planId, userId, interested);
    refreshOpener(plan.planId);
    if (card) syncPlanCards(updated, null, { only: [userId] }).catch((err) => console.error(`[plans] ${plan.planId}: card sync failed:`, err));
    return updated;
}
