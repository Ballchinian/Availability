import { announceAfter } from './announce.js';
import { readPlanForm } from './planForm.js';
import { createPlan, setPlanChosen } from '../db/plans/index.js';
import { announcePlan, announceSetPlan, notifyHostsPicked } from '../bot/plans/index.js';
import { takeAction } from '../db/ratelimits.js';
import { DAILY_LIMIT } from '../lib/limits.js';
import { realMembers } from '../lib/members.js';
import { safeZone, todayIn } from '../lib/zones.js';

export async function startPlan(ctx, userId, body) {
    const { error, form } = readPlanForm(body, { today: todayIn(ctx.cfg.timeZone) });
    if (error) return { status: 400, error };

    const guests = await realMembers(ctx.guild, form.participantIds);
    if (guests.length === 0) return { status: 400, error: 'None of those people are in the server.' };
    const hosts = [userId, ...(await realMembers(ctx.guild, form.hostIds)).filter((id) => id !== userId)];

    const rl = await takeAction(userId, ctx.cfg.guildId, 'create', DAILY_LIMIT);
    if (!rl.allowed) {
        return { status: 429, error: `You have started your ${DAILY_LIMIT} plans for today. Try again in ${rl.retryAfterHours} hours.` };
    }

    const planId = await makePlan(ctx, userId, form, { guests, hosts });
    const kept = new Set([...guests, ...hosts]);
    const dropped = new Set([...form.participantIds, ...form.hostIds].filter((id) => !kept.has(id))).size;
    return { planId, dropped };
}

async function makePlan(ctx, userId, form, { guests, hosts }) {
    const actorName = ctx.member.displayName;
    const { planId } = await createPlan({
        guildId: ctx.cfg.guildId,
        name: form.name,
        description: form.description,
        createdBy: userId,
        hostIds: hosts,
        actorName,
        interest: form.interest,
        dateRange: form.set ? { start: form.date, end: form.date } : form.window,
        participantIds: guests,
        allowedWeekdays: form.set ? null : form.allowedWeekdays,
        timeOfDay: form.timeOfDay,
        isPublic: form.isPublic,
        timeZone: safeZone(ctx.cfg.timeZone),
        repeatWeeks: form.set ? form.repeatWeeks : null,
        repeatBy: { id: userId, name: actorName }
    });

    if (form.set) {
        await setPlanChosen(planId, form.date, form.time, null, { id: userId, name: actorName });
        announceAfter(planId, 'set-plan announce', (current) => announceSetPlan(current, ctx.cfg, actorName));
    } else {
        announceAfter(planId, 'announce', (current) => announcePlan(current, ctx.cfg, actorName));
    }
    announceAfter(planId, 'hosts picked', (current) => notifyHostsPicked(current, userId));
    return planId;
}
