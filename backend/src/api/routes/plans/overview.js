import { guildContext } from '../../context.js';
import { planRole, canTakeOn } from '../../roles.js';
import { forGuest, historyForGuest, nameless, unansweredCounts } from '../../guestview.js';
import { announceAfter } from '../../announce.js';
import { addPlanEvent, addHost } from '../../../db/plans/index.js';
import { getAvailabilityForUsersInRange, getLastUpdated } from '../../../db/availability.js';
import { getPlanningPrefs } from '../../../db/users.js';
import { addHostToThread } from '../../../bot/plans/index.js';
import { planView, personView } from '../../planview.js';
import { shiftDate } from '../../../lib/dates.js';
import { safeZone } from '../../../lib/zones.js';
import { gatherFreeDays } from '../../../lib/freedays.js';
import { answersOn, daysToFill, inOf } from '../../../lib/coverage.js';
import { realMembers, listMembers, memberOf } from '../../../lib/members.js';
import { hostIdsOf } from '../../../lib/hosts.js';
import { requireHost, requirePlanner, finished } from './gates.js';

/*
    The reads the overview needs, in one wait: everyone's clocks and answers, their names
    and avatars, the hours of whoever is in, and when each last saved, which only a host is
    shown. The hours reach a day past each end because everyone writes theirs in their own
    clock and the plan runs on the server's. gatherFreeDays drops whatever still lands outside.
*/
async function readAnswers(plan, guild, joinedIds, host) {
    const everyone = plan.participants.map((p) => p.userId);
    const [prefs, members, rows, updated] = await Promise.all([
        getPlanningPrefs(everyone),
        Promise.all(everyone.map((id) => memberOf(guild, id))),
        getAvailabilityForUsersInRange(joinedIds, shiftDate(plan.dateRange.start, -1), shiftDate(plan.dateRange.end, 1)),
        host ? getLastUpdated(everyone) : {}
    ]);
    const answers = Object.fromEntries(plan.participants.map((p) => [p.userId, answersOn(plan, prefs[p.userId], p)]));
    return { prefs, members, rows, updated, answers };
}

//Who runs it and is still in the server, as ids and as names
async function hostsHere(plan, guild) {
    const listed = hostIdsOf(plan);
    const found = await Promise.all(listed.map((id) => memberOf(guild, id)));
    return { hostIds: listed.filter((_, i) => found[i]), hosts: found.filter(Boolean).map((m) => m.displayName) };
}

/*
    Who is free each day, by name only where the reader may see that. Only people who are
    in count, and only on the days their answer reaches, since a day marked on My calendar
    past their answer date is not an answer.
*/
function freeDays(plan, zone, joinedIds, { rows, prefs, answers }, seesDays) {
    const free = gatherFreeDays(rows, { userIds: joinedIds, prefs, zone, start: plan.dateRange.start, end: plan.dateRange.end, answeredOnly: true });
    if (seesDays) return { freeByDate: free };
    const toFill = Object.fromEntries(joinedIds.map((id) => [id, daysToFill(answers[id])]));
    return { freeByDate: nameless(free), unansweredCounts: unansweredCounts(toFill, free) };
}

//The overview and what hangs off it
export function overviewRoutes(router) {
    /*
        Everything the overview needs: who is in, where each person stands, and who is free
        each day. For anyone on the plan. Whoever runs it gets all of it, and a guest gets
        what guestview.js leaves them.
    */
    router.get('/:planId/compare', async (req, res) => {
        const { plan } = req;

        const ctx = await guildContext(plan.guildId, req.user.id);
        if (ctx.error) return res.status(ctx.error).json({ error: ctx.message });
        if (!ctx.isMember) return res.status(403).json({ error: 'You are not in that server.' });
        const role = planRole(plan, req.user.id);

        const { hostIds, hosts } = await hostsHere(plan, ctx.guild);
        const takeOn = canTakeOn(plan, req.user.id, ctx, hosts);

        /*
            Someone who could take the plan on gets that much and the name, which anyone
            holding the link can already read. Anyone else not on it gets nothing.
        */
        if (!role) {
            if (!takeOn) return res.status(403).json({ error: 'You are not on this plan.' });
            return res.json({ plan: { planId: plan.planId, name: plan.name, guildName: ctx.cfg.guildName }, role: null, canTakeOn: true, hosts });
        }

        const host = role === 'host';
        //Guests see each other's days by name only on a plan made since they could
        const seesDays = host || plan.guestsSeeDays === true;

        const zone = safeZone(ctx.cfg.timeZone);
        const joinedIds = plan.participants.filter((p) => inOf(p) === true).map((p) => p.userId);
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
        //Oldest first
        const history = (plan.history || []).map((e) => ({ ...e, at: new Date(e.at).toISOString() }));
        const me = plan.participants.find((p) => p.userId === req.user.id);

        res.json({
            plan: planView(plan, ctx.cfg.guildName, zone),
            role,
            hosts,
            //The same people by id, for the edit form's picker
            ...(host ? { hostIds } : {}),
            canTakeOn: takeOn,
            //Whether they could start another plan like it
            isPlanner: ctx.isPlanner,
            seesDays,
            participants: host ? people : people.map(forGuest),
            youAreIn: Boolean(me),
            //Their own answer for a set day, which a guest's row above has a host's call folded into
            you: me ? { vote: me.vote || null, invited: me.invited !== false } : null,
            confirmedCount: plan.participants.filter((p) => p.confirmed).length,
            totalParticipants: plan.participants.length,
            ...freeDays(plan, zone, joinedIds, read, seesDays),
            history: host ? history : historyForGuest(history)
        });
    });

    /*
        What it takes to set another plan up like this one, for the create form to open with.
        The crowd, the name, the days and whoever ran it carry, the dates never do: a plan run
        again is the same shape in a different month, and the window is the part that moves.

        No refuseFinished on purpose. A plan that fell through and one that has already been
        are the two you most want to run again, and both are read only everywhere else.
    */
    router.get('/:planId/template', requirePlanner, async (req, res) => {
        const { plan, ctx } = req;
        res.json({
            name: plan.name,
            description: plan.description || '',
            allowedWeekdays: plan.allowedWeekdays || null,
            participantIds: plan.participants.map((p) => p.userId),
            //Only the ones still in the server, since nobody else can run the new one
            hostIds: await realMembers(ctx.guild, hostIdsOf(plan))
        });
    });

    /*
        The server's members, for the people picker on a plan already running. The server's
        own route to the same list takes the planner role, which whoever runs a plan may not
        hold.
    */
    router.get('/:planId/members', requireHost, async (req, res) => {
        try {
            res.json({ members: await listMembers(req.ctx.guild) });
        } catch (err) {
            console.error('[members] failed:', err);
            res.status(500).json({ error: 'Could not load the member list.' });
        }
    });

    /*
        Take a plan on: the requester becomes one of the people who run it. A planner can once
        nobody who runs it is left in the server, and anyone who can manage the server can at
        any time, see canTakeOn. Written into the plan's history, and anyone on the list who
        has left the server comes off it.
    */
    router.post('/:planId/takeon', async (req, res) => {
        const { plan } = req;

        const ctx = await guildContext(plan.guildId, req.user.id);
        if (ctx.error) return res.status(ctx.error).json({ error: ctx.message });
        //Pressed twice, or on a page from before someone else let them in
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
        announceAfter(plan.planId, 'take on', (current) => addHostToThread(current, req.user.id));

        res.json({ ok: true });
    });
}
