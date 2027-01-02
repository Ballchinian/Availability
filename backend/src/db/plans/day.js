import { col, collections } from '../mongo.js';
import { inOf } from '../../lib/coverage.js';
import { getPlan } from './find.js';
import { moved } from './rev.js';

export const wipe = (who) => ({
    [`participants.${who}.vote`]: null,
    [`participants.${who}.voteReason`]: null,
    [`participants.${who}.votedAt`]: null,
    [`participants.${who}.override`]: null,
    [`participants.${who}.sentBack`]: null
});

const freshProbe = {
    ...wipe('$[]'),
    'participants.$[].invited': true,
    probeActive: true,
    probeAllYesNotifiedAt: null,
    lastVoteRemindedAt: null
};

export async function setGuildPlansTimeZone(guildId, timeZone) {
    const res = await col(collections.plans).updateMany({ guildId }, { $set: { timeZone } });
    return res.modifiedCount;
}

const PAST_VOTES = 3;

export function stashVotes(plan) {
    const past = plan?.pastVotes || [];
    if (!plan?.chosenDate) return past;
    const votes = plan.participants
        .filter((p) => p.vote || p.override)
        .map((p) => ({ userId: p.userId, vote: p.vote || null, voteReason: p.voteReason || null, votedAt: p.votedAt || null, override: p.override || null }));
    return [...past.filter((d) => d.date !== plan.chosenDate), { date: plan.chosenDate, round: plan.round || 0, votes }].slice(-PAST_VOTES);
}

function settersYes(plan, by, answers) {
    const me = plan?.participants.find((p) => p.userId === by?.id);
    if (!me || inOf(me) === false || answers.some((v) => v.userId === by.id)) return [];
    return [{ userId: by.id, vote: 'yes', voteReason: null, votedAt: new Date(), override: null }];
}

export function roundFor(plan, date, by = null) {
    const past = stashVotes(plan);
    const back = past.find((d) => d.date === date) || null;
    const lastRound = plan?.lastRound ?? plan?.round ?? 0;
    const round = back ? back.round : lastRound + 1;
    const votes = back?.votes || [];
    return {
        round,
        lastRound: Math.max(lastRound, round),
        pastVotes: past.filter((d) => d !== back),
        restore: [...votes, ...settersYes(plan, by, votes)]
    };
}

export async function setPlanChosen(planId, date, time = null, note = null, by = null) {
    const { restore, ...turn } = roundFor(await getPlan(planId), date, by);
    await col(collections.plans).updateOne(
        { planId },
        moved({ $set: { chosenDate: date, chosenTime: time, chosenNote: note, status: 'closed', ...freshProbe, ...turn } }, by)
    );
    if (restore.length) {
        await col(collections.plans).bulkWrite(
            restore.map((v) => ({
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

export async function setPlanWhen(planId, time, note, by = null) {
    await col(collections.plans).updateOne({ planId }, moved({ $set: { chosenTime: time, chosenNote: note } }, by));
    return getPlan(planId);
}

export async function markPlanCancelled(planId) {
    return col(collections.plans).findOneAndUpdate(
        { planId, status: { $ne: 'cancelled' } },
        moved({ $set: { status: 'cancelled' } }),
        { returnDocument: 'after' }
    );
}
