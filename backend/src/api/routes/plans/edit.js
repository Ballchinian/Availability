import { announceAfter } from '../../announce.js';
import { readPlanForm } from '../../planForm.js';
import { getPlan, addPlanEvent, planEdit, applyPlanEdit } from '../../../db/plans/index.js';
import { getPlanningPrefs } from '../../../db/users.js';
import { announceEdit } from '../../../bot/plans/index.js';
import { buildEditMessages } from '../../../bot/edits.js';
import { todayIn } from '../../../lib/zones.js';
import { inOf, owedAcross } from '../../../lib/coverage.js';
import { diffPlan, whoHears, kindOf } from '../../../../../shared/planDiff.js';
import { takeAction, refundAction } from '../../../db/ratelimits.js';
import { EDIT_LIMIT, PLAN_ANNOUNCE_LIMIT } from '../../../lib/limits.js';
import { realMembers, namesFor } from '../../../lib/members.js';
import { hostIdsOf } from '../../../lib/hosts.js';
import { requireHost, byOf, refuseFinished } from './gates.js';

const NEEDS_PLANNER = 'You need the planner role to make a plan come round again.';

function staleEdit(plan, userId) {
    const by = plan?.revBy;
    if (by?.id === userId) return 'You changed this plan somewhere else while this was open. Reload to see it as it is now.';
    return `${by?.name || 'Someone'} changed this plan while you were editing. Reload to see their changes.`;
}

function idsIn(changes) {
    return changes.flatMap((c) => c.ids || [...(c.added || []), ...(c.removed || [])]);
}

function named(changes, names) {
    const name = (id) => names[id] || 'Someone who left';
    return changes.map((c) => {
        if (c.type === 'added' || c.type === 'removed') return { type: c.type, names: c.ids.map(name) };
        if (c.type === 'hosts') return { type: 'hosts', added: c.added.map(name), removed: c.removed.map(name) };
        return c;
    });
}

async function spendEdit(userId, plan) {
    const mine = await takeAction(userId, plan.guildId, 'edit', EDIT_LIMIT);
    if (!mine.allowed) return `You have saved ${EDIT_LIMIT} edits today. Try again in ${mine.retryAfterHours} hours.`;
    const its = await takeAction(plan.planId, plan.guildId, 'edit', PLAN_ANNOUNCE_LIMIT);
    if (its.allowed) return null;
    await refundAction(userId, plan.guildId, 'edit');
    return `This plan has been changed ${PLAN_ANNOUNCE_LIMIT} times today. Try again in ${its.retryAfterHours} hours.`;
}

async function previewEdit(ctx, before, after, changes, prefs, actorName) {
    const owed = owedAcross(before, after, prefs);
    const heard = whoHears(before, after, { owed });
    const quietly = whoHears(before, after, { quiet: true, owed });
    const messages = buildEditMessages(before, after, changes, { actorName, guildName: ctx.cfg.guildName, heard });
    const names = await namesFor(ctx.guild, [...idsIn(changes), ...heard.map((h) => h.userId), ...quietly.map((h) => h.userId)]);
    const name = (id) => names[id] || 'Someone who left';

    const waiting = after.participants.filter((p) => inOf(p) !== false && !(kindOf(after) === 'set' && p.invited === false));
    const asked = waiting.filter((p) => owed[p.userId]?.after).length;
    return {
        preview: true,
        changes: named(changes, names),
        settled: waiting.length - asked,
        asked,
        messages: messages.map((m) => ({ ...m, to: m.to === 'thread' ? 'thread' : m.to.map(name) })),
        quietly: quietly.map((h) => ({ name: name(h.userId), why: h.why }))
    };
}

async function guestsAfter(plan, guild, participantIds) {
    const wanted = new Set(participantIds);
    const on = plan.participants.map((p) => p.userId);
    const joining = await realMembers(guild, [...wanted].filter((id) => !on.includes(id)));
    return { on, joining, coming: [...on.filter((id) => wanted.has(id)), ...joining] };
}

async function hostsAfter(plan, guild, wanted, userId) {
    const listed = hostIdsOf(plan);
    const here = await realMembers(guild, listed);
    if (here.includes(plan.createdBy) && plan.createdBy !== userId && !wanted.includes(plan.createdBy)) return { creatorDropped: true };
    const staying = here.filter((id) => id === userId || wanted.includes(id));
    return { here, hostIds: [...staying, ...(await realMembers(guild, wanted.filter((id) => !listed.includes(id))))] };
}

async function saveEdit(req, { before, edit, prefs, quiet }) {
    const { plan, ctx, user } = req;
    const spent = await spendEdit(user.id, plan);
    if (spent) return { status: 429, error: spent };

    const saved = await applyPlanEdit(plan, edit, byOf(req));
    if (!saved) {
        await refundAction(user.id, plan.guildId, 'edit');
        await refundAction(plan.planId, plan.guildId, 'edit');
        return { status: 409, error: staleEdit(await getPlan(plan.planId), user.id) };
    }

    const after = { ...saved, hostIds: hostIdsOf(saved) };
    const changes = diffPlan(before, after);
    const owed = owedAcross(before, after, prefs);
    const heard = whoHears(before, after, { quiet, owed });
    const owing = after.participants.map((p) => p.userId).filter((id) => owed[id]?.after);
    const actorName = ctx.member.displayName;
    await addPlanEvent(plan.planId, { type: 'edited', by: user.id, byName: actorName, changes: named(changes, await namesFor(ctx.guild, idsIn(changes))), quiet });

    announceAfter(plan.planId, 'edit', (current) => announceEdit(current, ctx.cfg, { before, changes, actorName, quiet, heard, owing }));
    return null;
}

export function editRoutes(router) {
    router.post('/:planId/edit', requireHost, refuseFinished, async (req, res) => {
        const { plan, ctx } = req;
        const { rev, preview = false } = req.body || {};
        const quiet = req.body?.quiet === true;
        if (rev !== (plan.rev || 0)) return res.status(409).json({ error: staleEdit(plan, req.user.id) });

        const read = readPlanForm(req.body, { today: todayIn(plan.timeZone), plan });
        if (read.error) return res.status(400).json({ error: read.error });
        const { form } = read;
        if (form.repeatWeeks && form.repeatWeeks !== (plan.repeatWeeks || null) && !ctx.isPlanner) {
            return res.status(403).json({ error: NEEDS_PLANNER });
        }

        const { on, joining, coming } = await guestsAfter(plan, ctx.guild, form.participantIds);
        if (!coming.length) return res.status(400).json({ error: 'None of those people are in the server.' });

        const { here, hostIds, creatorDropped } = await hostsAfter(plan, ctx.guild, form.hostIds, req.user.id);
        if (creatorDropped) return res.status(403).json({ error: 'Only whoever made this plan can stop running it.' });

        const before = { ...plan, hostIds: here };
        const edit = planEdit(before, { ...form, participantIds: coming, hostIds }, byOf(req));
        const changes = diffPlan(before, edit.plan);
        if (!changes.length) return res.status(400).json({ error: 'Nothing has changed yet.' });

        const prefs = await getPlanningPrefs([...new Set([...on, ...joining])]);
        if (preview) return res.json(await previewEdit(ctx, before, edit.plan, changes, prefs, ctx.member.displayName));

        const refused = await saveEdit(req, { before, edit, prefs, quiet });
        if (refused) return res.status(refused.status).json({ error: refused.error });

        res.json({ ok: true, quiet });
    });
}
