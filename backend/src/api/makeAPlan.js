import { announceAfter } from './announce.js';
import { hostsAfter } from './hostsAfter.js';
import { readPlanForm } from './planForm.js';
import { addPlanEvent, setMade } from '../db/plans/index.js';
import { announceMade } from '../bot/plans/index.js';
import { interestedIn } from '../lib/coverage.js';
import { hostIdsOf } from '../lib/hosts.js';
import { NEEDS_PLANNER } from '../lib/limits.js';
import { realMembers } from '../lib/members.js';
import { todayIn } from '../lib/zones.js';

const ALREADY = { status: 409, error: 'This is already a plan.' };

export async function makeAPlan(ctx, plan, userId, body) {
    if (plan.status !== 'interest') return ALREADY;
    const interested = interestedIn(plan);
    if (!body?.participantIds && !interested.length) return { status: 400, error: 'Nobody is interested yet.' };

    const asItIs = { name: plan.name, description: plan.description, participantIds: interested, hostIds: hostIdsOf(plan) };
    const { error, form } = readPlanForm({ ...asItIs, ...body, interest: false }, { today: todayIn(ctx.cfg.timeZone) });
    if (error) return { status: 400, error };
    if (form.repeatWeeks && !ctx.isPlanner) return { status: 403, error: NEEDS_PLANNER };

    const participantIds = await realMembers(ctx.guild, form.participantIds);
    if (!participantIds.length) return { status: 400, error: 'None of those people are in the server.' };
    const { error: dropped, hostIds } = await hostsAfter(plan, ctx.guild, form.hostIds, userId);
    if (dropped) return { status: 403, error: dropped };

    const actorName = ctx.member.displayName;
    const made = await setMade(plan, { ...form, participantIds, hostIds }, { id: userId, name: actorName });
    if (!made) return ALREADY;

    await addPlanEvent(plan.planId, { type: 'made', by: userId, byName: actorName });
    announceAfter(plan.planId, 'made a plan', (current) => announceMade(current, ctx.cfg, actorName, plan));
    return { ok: true };
}
