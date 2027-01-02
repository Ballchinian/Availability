import { guildContext } from '../../context.js';
import { planRole, canJoin, canTakeOn } from '../../roles.js';
import { forGuest, historyForGuest, nameless, unansweredCounts } from '../../guestview.js';
import { announceAfter } from '../../announce.js';
import { addPlanEvent, addHost } from '../../../db/plans/index.js';
import { getAvailabilityForUsersInRange, getLastUpdated } from '../../../db/availability.js';
import { getPlanningPrefs } from '../../../db/users.js';
import { addToPlanThread } from '../../../bot/plans/index.js';
import { planView, personView } from '../../planview.js';
import { shiftDate } from '../../../lib/dates.js';
import { safeZone } from '../../../lib/zones.js';
import { gatherFreeDays } from '../../../lib/freedays.js';
import { answersOn, daysToFill, inOf, interestedIn } from '../../../lib/coverage.js';
import { realMembers, listMembers, memberOf } from '../../../lib/members.js';
import { hostIdsOf } from '../../../lib/hosts.js';
import { requireHost, requirePlanner, finished } from './gates.js';

async function readAnswers(plan, guild, joinedIds, host) {
    const everyone = plan.participants.map((p) => p.userId);
    const [prefs, members, rows, updated] = await Promise.all([
        getPlanningPrefs(everyone),
        Promise.all(everyone.map((id) => memberOf(guild, id))),
        plan.dateRange ? getAvailabilityForUsersInRange(joinedIds, shiftDate(plan.dateRange.start, -1), shiftDate(plan.dateRange.end, 1)) : [],
        host ? getLastUpdated(everyone) : {}
    ]);
    const answers = Object.fromEntries(plan.participants.map((p) => [p.userId, answersOn(plan, prefs[p.userId], p)]));
    return { prefs, members, rows, updated, answers };
}

async function hostsHere(plan, guild) {
    const listed = hostIdsOf(plan);
    const found = await Promise.all(listed.map((id) => memberOf(guild, id)));
    return { hostIds: listed.filter((_, i) => found[i]), hosts: found.filter(Boolean).map((m) => m.displayName) };
}

function freeDays(plan, zone, joinedIds, { rows, prefs, answers }, seesDays) {
    if (!plan.dateRange) return { freeByDate: {} };
    const free = gatherFreeDays(rows, { userIds: joinedIds, prefs, zone, start: plan.dateRange.start, end: plan.dateRange.end, answeredOnly: true });
    if (seesDays) return { freeByDate: free };
    const toFill = Object.fromEntries(joinedIds.map((id) => [id, daysToFill(answers[id])]));
    return { freeByDate: nameless(free), unansweredCounts: unansweredCounts(toFill, free) };
}

export function overviewRoutes(router) {
    router.get('/:planId/compare', async (req, res) => {
        const { plan } = req;

        const ctx = await guildContext(plan.guildId, req.user.id);
        if (ctx.error) return res.status(ctx.error).json({ error: ctx.message });
        if (!ctx.isMember) return res.status(403).json({ error: 'You are not in that server.' });
        const role = planRole(plan, req.user.id);

        const { hostIds, hosts } = await hostsHere(plan, ctx.guild);
        const takeOn = canTakeOn(plan, req.user.id, ctx, hosts);
        const open = canJoin(plan, req.user.id, ctx);

        if (!role && !open) {
            if (!takeOn) return res.status(403).json({ error: 'You are not on this plan.' });
            return res.json({ plan: { planId: plan.planId, name: plan.name, guildName: ctx.cfg.guildName }, role: null, canTakeOn: true, hosts });
        }

        const host = role === 'host';
        const seesDays = host || (!open && plan.guestsSeeDays === true);

        const zone = safeZone(ctx.cfg.timeZone);
        const joinedIds = interestedIn(plan);
        const read = await readAnswers(plan, ctx.guild, joinedIds, host);

        const people = plan.participants.map((p, i) =>
            personView(p, {
                member: read.members[i],
                prefs: read.prefs[p.userId],
                answers: read.answers[p.userId],
                updatedAt: read.updated[p.userId],
                seesDays
            })
        );
        const history = (plan.history || []).map((e) => ({ ...e, at: new Date(e.at).toISOString() }));
        const me = plan.participants.find((p) => p.userId === req.user.id);

        res.json({
            plan: planView(plan, ctx.cfg.guildName, zone),
            role: role || 'guest',
            canJoin: open,
            hosts,
            ...(host ? { hostIds } : {}),
            canTakeOn: takeOn,
            isPlanner: ctx.isPlanner,
            seesDays,
            participants: host ? people : people.map(forGuest),
            youAreIn: Boolean(me),
            you: me ? { vote: me.vote || null, invited: me.invited !== false, interested: inOf(me) === true } : null,
            confirmedCount: plan.participants.filter((p) => p.confirmed).length,
            totalParticipants: plan.participants.length,
            ...freeDays(plan, zone, joinedIds, read, seesDays),
            history: host ? history : historyForGuest(history)
        });
    });

    router.get('/:planId/template', requirePlanner, async (req, res) => {
        const { plan, ctx } = req;
        res.json({
            name: plan.name,
            description: plan.description || '',
            allowedWeekdays: plan.allowedWeekdays || null,
            timeOfDay: plan.timeOfDay || 'any',
            isPublic: Boolean(plan.isPublic),
            participantIds: plan.participants.map((p) => p.userId),
            hostIds: await realMembers(ctx.guild, hostIdsOf(plan))
        });
    });

    router.get('/:planId/members', requireHost, async (req, res) => {
        try {
            res.json({ members: await listMembers(req.ctx.guild) });
        } catch (err) {
            console.error('[members] failed:', err);
            res.status(500).json({ error: 'Could not load the member list.' });
        }
    });

    router.post('/:planId/takeon', async (req, res) => {
        const { plan } = req;

        const ctx = await guildContext(plan.guildId, req.user.id);
        if (ctx.error) return res.status(ctx.error).json({ error: ctx.message });
        if (ctx.isMember && planRole(plan, req.user.id) === 'host') return res.json({ ok: true });

        const listed = hostIdsOf(plan);
        const here = await realMembers(ctx.guild, listed);
        if (!canTakeOn(plan, req.user.id, ctx, here)) {
            return res.status(403).json({ error: 'A planner can take a plan on once nobody who runs it is left in the server.' });
        }
        const over = finished(plan);
        if (over) return res.status(409).json({ error: over });

        await addHost(plan.planId, req.user.id, listed.filter((id) => !here.includes(id)), { id: req.user.id, name: ctx.member.displayName });
        await addPlanEvent(plan.planId, { type: 'tookon', by: req.user.id, byName: ctx.member.displayName });
        announceAfter(plan.planId, 'take on', (current) => addToPlanThread(current, req.user.id));

        res.json({ ok: true });
    });
}
