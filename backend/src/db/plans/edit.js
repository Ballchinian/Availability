import { col, collections } from '../mongo.js';
import { weekdayAllowed, weekdayOf } from '../../lib/dates.js';
import { kindOf } from '../../../../shared/planDiff.js';
import { getPlan } from './find.js';
import { freshParticipant, addParticipants } from './people.js';
import { moved } from './rev.js';
import { wipe, stashVotes, roundFor } from './day.js';

function onDay(plan, form, by) {
    const { start, end } = plan.dateRange;
    const pinned = plan.allowedWeekdays || null;
    const set = {
        status: 'closed',
        chosenDate: form.date,
        chosenTime: form.time,
        dateRange: { start: form.date < start ? form.date : start, end: form.date > end ? form.date : end },
        allowedWeekdays: pinned && !weekdayAllowed(form.date, pinned) ? [...pinned, weekdayOf(form.date)].sort((a, b) => a - b) : pinned
    };
    if (kindOf(plan) === 'set' && plan.chosenDate === form.date) return { set, wiped: false, restore: [] };

    const { round, lastRound, pastVotes, restore } = roundFor(plan, form.date, by);
    Object.assign(set, { round, lastRound, pastVotes, probeActive: true, probeAllYesNotifiedAt: null, lastVoteRemindedAt: null });
    return { set, wiped: true, restore };
}

function onWindow(plan, form) {
    const { start, end } = form.window;
    const set = {
        status: 'collecting', chosenDate: null, chosenTime: null, dateRange: { start, end }, allowedWeekdays: form.allowedWeekdays || null, timeOfDay: form.timeOfDay
    };
    const chase = { lastRemindedAt: null, allInNotifiedAt: null, mostInNotifiedAt: null };
    if (kindOf(plan) === 'set') {
        Object.assign(set, chase, { pastVotes: stashVotes(plan), probeActive: false, probeAllYesNotifiedAt: null, lastVoteRemindedAt: null });
        return { set, wiped: true, restore: [] };
    }
    const moved = start !== plan.dateRange.start || end !== plan.dateRange.end || String(form.allowedWeekdays || '') !== String(plan.allowedWeekdays || '');
    if (moved) Object.assign(set, chase);
    return { set, wiped: false, restore: [] };
}

function guestList(plan, ids, { wiped, restore }) {
    const keep = new Set(ids);
    const back = new Map(restore.map((v) => [v.userId, v]));
    const blank = { vote: null, voteReason: null, votedAt: null, override: null, sentBack: null, invited: true };
    return plan.participants
        .filter((p) => keep.has(p.userId))
        .map((p) => (wiped ? { ...p, ...blank, ...back.get(p.userId) } : p));
}

export function planEdit(plan, form, by = null) {
    const on = new Set(plan.participants.map((p) => p.userId));
    const joining = form.participantIds.filter((id) => !on.has(id)).map((id) => freshParticipant(id));
    const everyone = { ...plan, participants: [...plan.participants, ...joining] };
    const { set, wiped, restore } = form.set ? onDay(everyone, form, by) : onWindow(plan, form);
    const participants = guestList(everyone, form.participantIds, { wiped, restore });
    const repeatWeeks = form.repeatWeeks || null;
    const sameRepeat = repeatWeeks === (plan.repeatWeeks || null);
    const after = {
        ...plan,
        name: form.name,
        description: form.description,
        chosenNote: null,
        repeatWeeks,
        repeatBy: repeatWeeks ? (sameRepeat ? plan.repeatBy || null : by) : null,
        hostIds: form.hostIds,
        ...set,
        participants
    };
    if (joining.length) after.allInNotifiedAt = null;
    return { plan: after, wiped, restore };
}

const EDITABLE = [
    'name', 'description', 'chosenNote', 'repeatWeeks', 'repeatBy', 'hostIds', 'status', 'chosenDate', 'chosenTime', 'dateRange', 'allowedWeekdays', 'timeOfDay',
    'round', 'lastRound', 'pastVotes', 'probeActive', 'probeAllYesNotifiedAt', 'lastVoteRemindedAt', 'lastRemindedAt', 'allInNotifiedAt', 'mostInNotifiedAt'
];

//Mongo cannot set into an array and pull from it in one update
export async function applyPlanEdit(plan, edit, by = null) {
    const { planId } = plan;
    const after = edit.plan;
    const set = {};
    for (const key of EDITABLE) {
        if (JSON.stringify(after[key] ?? null) !== JSON.stringify(plan[key] ?? null)) set[key] = after[key] ?? null;
    }
    if (edit.wiped) Object.assign(set, wipe('$[]'), { 'participants.$[].invited': true });

    const plans = col(collections.plans);
    const rev = plan.rev || 0;
    const res = await plans.updateOne({ planId, rev: rev || { $in: [null, 0] } }, moved({ $set: set }, by));
    if (!res.matchedCount) return null;

    const on = new Set(after.participants.map((p) => p.userId));
    const gone = plan.participants.map((p) => p.userId).filter((id) => !on.has(id));
    if (gone.length) await plans.updateOne({ planId }, { $pull: { participants: { userId: { $in: gone } } } });
    const was = new Set(plan.participants.map((p) => p.userId));
    const joining = [...on].filter((id) => !was.has(id));
    if (joining.length) await addParticipants(planId, joining, by);

    if (edit.restore.length) {
        await plans.bulkWrite(
            edit.restore.map((v) => ({
                updateOne: {
                    filter: { planId, 'participants.userId': v.userId },
                    update: {
                        $set: {
                            'participants.$.vote': v.vote,
                            'participants.$.voteReason': v.voteReason,
                            'participants.$.votedAt': v.votedAt,
                            'participants.$.override': v.override
                        }
                    }
                }
            })),
            { ordered: false }
        );
    }
    return getPlan(planId);
}
