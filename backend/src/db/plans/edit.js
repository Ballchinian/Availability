import { col, collections } from '../mongo.js';
import { weekdayAllowed, weekdayOf } from '../../lib/dates.js';
import { kindOf } from '../../../../shared/planDiff.js';
import { getPlan } from './find.js';
import { freshParticipant, addParticipants } from './people.js';
import { moved } from './rev.js';
import { wipe, stashVotes, roundFor } from './day.js';

//The edit form's save, worked out first and then written

//The plan on the form's day. A day it was not on starts the round of answers again, less what a day moved back to gets back.
function onDay(plan, form) {
    const { start, end } = plan.dateRange;
    const pinned = plan.allowedWeekdays || null;
    const set = {
        status: 'closed',
        chosenDate: form.date,
        chosenTime: form.time,
        //Stretched to reach the day rather than replaced by it, so the dates people gave are still about something
        dateRange: { start: form.date < start ? form.date : start, end: form.date > end ? form.date : end },
        //A day off the pinned weekdays joins them, or every path reading the two together drops the day
        allowedWeekdays: pinned && !weekdayAllowed(form.date, pinned) ? [...pinned, weekdayOf(form.date)].sort((a, b) => a - b) : pinned
    };
    if (kindOf(plan) === 'set' && plan.chosenDate === form.date) return { set, wiped: false, restore: [] };

    const { round, lastRound, pastVotes, restore } = roundFor(plan, form.date);
    Object.assign(set, { round, lastRound, pastVotes, probeActive: true, probeAllYesNotifiedAt: null, lastVoteRemindedAt: null });
    return { set, wiped: true, restore };
}

//The plan out finding a day over the form's window
function onWindow(plan, form) {
    const { start, end } = form.window;
    const set = { status: 'collecting', chosenDate: null, chosenTime: null, dateRange: { start, end }, allowedWeekdays: form.allowedWeekdays || null };
    //A fresh round of dates to chase, so the nudge's cooldown and the all-in DM start over
    const chase = { lastRemindedAt: null, allInNotifiedAt: null };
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
    const kept = plan.participants
        .filter((p) => keep.has(p.userId))
        .map((p) => (wiped ? { ...p, ...blank, ...back.get(p.userId) } : p));
    const on = new Set(plan.participants.map((p) => p.userId));
    const joining = ids.filter((id) => !on.has(id)).map((id) => freshParticipant(id));
    return { participants: [...kept, ...joining], joined: joining.length > 0 };
}

/*
    The plan as an edit would leave it, worked out without writing anything: the edit
    form's review is read off this, and applyPlanEdit writes it. form is readPlanForm's,
    with participantIds and hostIds already settled against who is in the server.

    wiped is everyone's yes or no going, and restore the answers a day moved back to
    gets back, the same as setPlanChosen. by is whoever saves, who the overview names as
    setting a repeat they turn on or change.
*/
export function planEdit(plan, form, by = null) {
    const { set, wiped, restore } = form.set ? onDay(plan, form) : onWindow(plan, form);
    const { participants, joined } = guestList(plan, form.participantIds, { wiped, restore });
    const repeatWeeks = form.repeatWeeks || null;
    const sameRepeat = repeatWeeks === (plan.repeatWeeks || null);
    const after = {
        ...plan,
        name: form.name,
        description: form.description,
        //Folded into the description by the form, see aboutOf in shared/planDiff.js
        chosenNote: null,
        repeatWeeks,
        repeatBy: repeatWeeks ? (sameRepeat ? plan.repeatBy || null : by) : null,
        hostIds: form.hostIds,
        ...set,
        participants
    };
    if (joined) after.allInNotifiedAt = null;
    return { plan: after, wiped, restore };
}

//What an edit can change on the plan itself. Only what did change is written, so nothing written since the read is put back.
const EDITABLE = [
    'name', 'description', 'chosenNote', 'repeatWeeks', 'repeatBy', 'hostIds', 'status', 'chosenDate', 'chosenTime', 'dateRange', 'allowedWeekdays',
    'round', 'lastRound', 'pastVotes', 'probeActive', 'probeAllYesNotifiedAt', 'lastVoteRemindedAt', 'lastRemindedAt', 'allInNotifiedAt'
];

/*
    Writes what planEdit worked out, only while the plan's rev is still the one it was
    read at. Null when it was not. The first write is the guard and moves rev on, so the
    rest cannot race another edit: who is on the plan changes in writes of their own,
    since one update cannot set into an array and pull from it, and answers are written
    in place for the reason clearedProbe gives.
*/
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
