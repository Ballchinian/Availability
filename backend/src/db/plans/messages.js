import { col, collections } from '../mongo.js';

export async function setReminded(planId) {
    await col(collections.plans).updateOne({ planId }, { $set: { lastRemindedAt: new Date() } });
}

export async function setVoteReminded(planId) {
    await col(collections.plans).updateOne({ planId }, { $set: { lastVoteRemindedAt: new Date() } });
}

export async function setPlanThread(planId, threadId, threadParentId) {
    await col(collections.plans).updateOne({ planId }, { $set: { threadId, threadParentId } });
}

export async function setPlanOpener(planId, messageId) {
    await col(collections.plans).updateOne({ planId }, { $set: { openerMessageId: messageId } });
}

export async function markAllInNotified(planId) {
    const now = new Date();
    await col(collections.plans).updateOne({ planId }, { $set: { allInNotifiedAt: now, mostInNotifiedAt: now } });
}

export async function markMostInNotified(planId) {
    await col(collections.plans).updateOne({ planId }, { $set: { mostInNotifiedAt: new Date() } });
}

export async function setPlanCards(planId, cards, { actorName = '', moved = false, keepLead = false } = {}) {
    if (!cards.length) return;
    const lead = keepLead ? {} : { 'participants.$.cardActor': actorName, 'participants.$.cardMoved': moved };
    await col(collections.plans).bulkWrite(
        cards.map(({ userId, messageId }) => ({
            updateOne: {
                filter: { planId, 'participants.userId': userId },
                update: { $set: { 'participants.$.cardMessageId': messageId, ...lead } }
            }
        })),
        { ordered: false }
    );
}

export async function clearPlanCard(planId, userId, messageId) {
    await col(collections.plans).updateOne(
        { planId, participants: { $elemMatch: { userId, cardMessageId: messageId } } },
        { $set: { 'participants.$.cardMessageId': null } }
    );
}

export async function forgetProbeMessage(planId) {
    await col(collections.plans).updateOne({ planId }, { $unset: { probeThreadMessageId: '' } });
}

export async function markProbeAllYes(planId) {
    await col(collections.plans).updateOne({ planId }, { $set: { probeAllYesNotifiedAt: new Date() } });
}
