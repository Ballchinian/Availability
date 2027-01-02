import { col, collections } from '../mongo.js';
import { hostIdsOf } from '../../lib/hosts.js';
import { getPlan, onPlan } from './find.js';
import { moved } from './rev.js';

export function freshParticipant(userId) {
    return {
        userId,
        confirmed: false,
        confirmedAt: null,
        vote: null,
        voteReason: null,
        votedAt: null,
        invited: true,
        override: null,
        in: null,
        inReason: null,
        sentBack: null,
        cardMessageId: null,
        cardActor: '',
        cardMoved: false,
        //Discord's 50007 on the last DM tried
        dmsClosed: false
    };
}

export async function addHost(planId, userId, gone = [], by = null) {
    const plan = await getPlan(planId);
    if (!plan) return null;
    const plans = col(collections.plans);
    await plans.updateOne({ planId, hostIds: { $exists: false } }, { $set: { hostIds: hostIdsOf(plan) } });
    if (gone.length) await plans.updateOne({ planId }, { $pull: { hostIds: { $in: gone } } });
    await plans.updateOne({ planId }, moved({ $addToSet: { hostIds: userId } }, by));
    return getPlan(planId);
}

export async function removeUserFromGuildPlans(guildId, userId, by = null) {
    const plans = col(collections.plans);
    const ids = (await plans.find({ $and: [{ guildId }, onPlan(userId)] }).toArray()).map((plan) => plan.planId);
    if (!ids.length) return [];

    await plans.updateMany({ guildId, hostIds: { $exists: false }, createdBy: userId }, { $set: { hostIds: [] } });
    await plans.updateMany({ planId: { $in: ids } }, moved({ $pull: { participants: { userId }, hostIds: userId } }, by));
    return plans.find({ planId: { $in: ids } }).toArray();
}

export async function removeParticipant(planId, userId, by = null) {
    await col(collections.plans).updateOne({ planId }, moved({ $pull: { participants: { userId } } }, by));
    return getPlan(planId);
}

export async function addParticipants(planId, userIds, by = null, { picked = true } = {}) {
    const ids = [...new Set(userIds)];
    for (let tries = 0; tries < 3; tries++) {
        const plan = await getPlan(planId);
        if (!plan) return null;
        const on = new Set(plan.participants.map((p) => p.userId));
        const fresh = ids.filter((id) => !on.has(id));
        if (!fresh.length) return plan;

        const res = await col(collections.plans).updateOne(
            { planId, 'participants.userId': { $nin: fresh } },
            moved({
                $push: { participants: { $each: fresh.map((id) => (picked ? freshParticipant(id) : { ...freshParticipant(id), picked })) } },
                ...(picked ? { $set: { allInNotifiedAt: null } } : {})
            }, by)
        );
        if (res.modifiedCount) return getPlan(planId);
    }
    return getPlan(planId);
}

export async function confirmParticipant(planId, userId) {
    await col(collections.plans).updateOne(
        { planId, 'participants.userId': userId },
        {
            $set: {
                'participants.$.confirmed': true,
                'participants.$.confirmedAt': new Date(),
                'participants.$.in': true,
                'participants.$.inReason': null,
                'participants.$.sentBack': null
            }
        }
    );
    return getPlan(planId);
}

export async function setIn(planId, userId, value, reason = null) {
    const set = { 'participants.$.in': value, 'participants.$.inReason': value === false ? reason : null };
    if (value === false) set['participants.$.sentBack'] = null;
    await col(collections.plans).updateOne({ planId, 'participants.userId': userId }, { $set: set });
    return getPlan(planId);
}

export async function recordVote(planId, userId, vote, reason = null) {
    const set = {
        'participants.$.vote': vote,
        'participants.$.voteReason': vote === 'no' ? reason : null,
        'participants.$.votedAt': new Date(),
        'participants.$.override': null,
        'participants.$.sentBack': null
    };
    if (vote === 'yes') Object.assign(set, { 'participants.$.in': true, 'participants.$.inReason': null });
    await col(collections.plans).updateOne({ planId, 'participants.userId': userId }, { $set: set });
    return getPlan(planId);
}

export async function setAttendanceOverride(planId, userId, override, { reinvite = false } = {}) {
    const set = { 'participants.$.override': override };
    if (reinvite) set['participants.$.invited'] = true;
    await col(collections.plans).updateOne(
        { planId, 'participants.userId': userId },
        { $set: set }
    );
    return getPlan(planId);
}

export async function setAskedAgain(planId, userId, sentBack = null) {
    const set = { 'participants.$.askedAgainAt': new Date() };
    if (sentBack) set['participants.$.sentBack'] = sentBack;
    await col(collections.plans).updateOne({ planId, 'participants.userId': userId }, { $set: set });
    return getPlan(planId);
}

export async function setSentBack(planId, userId, sentBack, vote = undefined) {
    const set = { 'participants.$.sentBack': sentBack };
    if (vote !== undefined) {
        Object.assign(set, {
            'participants.$.vote': vote?.vote || null,
            'participants.$.voteReason': vote?.voteReason || null,
            'participants.$.votedAt': vote?.votedAt || null,
            'participants.$.override': vote?.override || null
        });
    }
    await col(collections.plans).updateOne({ planId, 'participants.userId': userId }, { $set: set });
    return getPlan(planId);
}

export async function setDmsClosed(planId, userId, closed) {
    await col(collections.plans).updateOne(
        { planId, 'participants.userId': userId },
        { $set: { 'participants.$.dmsClosed': closed } }
    );
}
