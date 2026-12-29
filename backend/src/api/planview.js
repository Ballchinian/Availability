import { threadUrl } from '../bot/util.js';
import { toFillRuns, coverageOf, standing, inOf } from '../lib/coverage.js';

//What the overview is sent about a plan and each person on it

//zone is the clock the grid, the hours and the set time are all read in
export function planView(plan, guildName, zone) {
    return {
        planId: plan.planId,
        name: plan.name,
        description: plan.description || '',
        guildId: plan.guildId,
        guildName,
        start: plan.dateRange.start,
        end: plan.dateRange.end,
        allowedWeekdays: plan.allowedWeekdays || null,
        timeZone: zone,
        status: plan.status,
        chosenDate: plan.chosenDate,
        chosenTime: plan.chosenTime || null,
        chosenNote: plan.chosenNote || null,
        probeActive: Boolean(plan.probeActive),
        repeatWeeks: plan.repeatWeeks || null,
        repeatBy: plan.repeatWeeks ? plan.repeatBy?.name || null : null,
        repeatedFrom: plan.repeatedFrom || null,
        repeatedInto: plan.repeatedInto || null,
        threadUrl: plan.threadId ? threadUrl(plan.guildId, plan.threadId) : null,
        //What the edit form sends back, so a save made since it opened is caught
        rev: plan.rev || 0,
        createdBy: plan.createdBy
    };
}

//One person as whoever runs the plan sees them, which forGuest cuts down for everyone else
export function personView(p, { member, prefs, answers, updatedAt, seesDays }) {
    const joined = inOf(p);
    const coverage = coverageOf(answers);
    return {
        userId: p.userId,
        displayName: member?.displayName || 'Someone who left',
        avatarUrl: member?.displayAvatarURL({ size: 64 }) || '',
        confirmed: p.confirmed,
        in: joined,
        inReason: joined === false ? p.inReason || null : null,
        standing: standing(p, coverage),
        daysLeft: coverage.daysLeft,
        coveredUntil: prefs?.coveredUntil || null,
        //Their last save anywhere, so a host can see a calendar has gone stale
        updatedAt: updatedAt ? new Date(updatedAt).toISOString() : null,
        //Only for people whose days the grid counts
        unanswered: joined === true && seesDays ? toFillRuns(answers) : [],
        vote: p.vote || null,
        voteReason: p.voteReason || null,
        //A host's manual call on them, sitting over whatever they answered
        override: p.override || null,
        invited: p.invited !== false,
        dmsClosed: Boolean(p.dmsClosed),
        //Only who moved them: what they had is for putting back, not for showing
        sentBack: p.sentBack ? { byName: p.sentBack.byName || '' } : null
    };
}
