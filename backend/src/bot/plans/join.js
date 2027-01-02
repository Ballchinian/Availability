import { addParticipants } from '../../db/plans/index.js';
import { MAX_PARTICIPANTS } from '../../lib/limits.js';
import { addToPlanThread } from './thread.js';

export async function joinPlan(plan, userId, name = '') {
    if (plan.participants.length >= MAX_PARTICIPANTS) return null;
    const updated = await addParticipants(plan.planId, [userId], { id: userId, name }, { picked: false });
    //Not awaited: Discord drops a press left for three seconds
    addToPlanThread(plan, userId).catch((err) => console.error(`[plans] ${plan.planId}: could not add someone to the thread:`, err));
    return updated;
}
