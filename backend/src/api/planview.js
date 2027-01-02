import { threadUrl } from '../bot/util.js';
import { toFillRuns, coverageOf, standing, inOf } from '../lib/coverage.js';

export function planView(plan, guildName, zone) {
    return {
        planId: plan.planId,
        name: plan.name,
        description: plan.description || '',
        guildId: plan.guildId,
        guildName,
        start: plan.dateRange?.start ?? null,
        end: plan.dateRange?.end ?? null,
        allowedWeekdays: plan.allowedWeekdays || null,
        timeOfDay: plan.timeOfDay || 'any',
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
        rev: plan.rev || 0,
        createdBy: plan.createdBy
    };
}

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
        updatedAt: updatedAt ? new Date(updatedAt).toISOString() : null,
        unanswered: joined === true && seesDays ? toFillRuns(answers) : [],
        vote: p.vote || null,
        voteReason: p.voteReason || null,
        override: p.override || null,
        invited: p.invited !== false,
        dmsClosed: Boolean(p.dmsClosed),
        sentBack: p.sentBack ? { byName: p.sentBack.byName || '' } : null
    };
}
