import { col, collections } from '../mongo.js';
import { shortId } from '../../lib/ids.js';
import { freshParticipant } from './people.js';

export async function createPlan({
    guildId,
    name,
    description,
    createdBy,
    actorName,
    dateRange = null,
    interest = false,
    participantIds,
    allowedWeekdays = null,
    timeOfDay = 'any',
    isPublic = false,
    timeZone = null,
    repeatWeeks = null,
    repeatBy = null,
    repeatedFrom = null,
    hostIds = null,
    planId = null
}) {
    const now = new Date();
    const doc = {
        planId: planId || shortId(10),
        guildId,
        name,
        description,
        createdBy,
        hostIds: hostIds || [createdBy],
        //Older plans go without this: people on them answered expecting only the planner to see their days
        guestsSeeDays: true,
        dateRange,
        timeZone,
        allowedWeekdays: allowedWeekdays || null,
        timeOfDay,
        isPublic,
        repeatWeeks: repeatWeeks || null,
        repeatBy: repeatWeeks ? repeatBy : null,
        repeatedFrom: repeatedFrom || null,
        repeatedInto: null,
        participants: participantIds.map((userId) => ({ ...freshParticipant(userId), ...(interest && userId === createdBy && { in: true }) })),
        threadId: null,
        threadParentId: null,
        openerMessageId: null,
        status: interest ? 'interest' : 'collecting',
        chosenDate: null,
        allInNotifiedAt: null,
        mostInNotifiedAt: null,
        probeActive: false,
        probeAllYesNotifiedAt: null,
        createdAt: now,
        history: [{ type: 'created', at: now, by: createdBy, byName: actorName || '', ...(interest && { interest }) }]
    };
    await col(collections.plans).insertOne(doc);
    return doc;
}

export async function deletePlan(planId) {
    await col(collections.plans).deleteOne({ planId });
}

export async function deletePlansForGuild(guildId) {
    const plans = await col(collections.plans).find({ guildId }).toArray();
    await col(collections.plans).deleteMany({ guildId });
    return plans;
}

export async function deletePlansUnderChannel(guildId, channelId, { unknownParent = false } = {}) {
    const under = [{ threadParentId: channelId }];
    //null matches a missing field as well as a stored null
    if (unknownParent) under.push({ threadId: { $ne: null }, threadParentId: null });
    const plans = await col(collections.plans).find({ guildId, $or: under }).toArray();
    if (plans.length) await col(collections.plans).deleteMany({ planId: { $in: plans.map((p) => p.planId) } });
    return plans;
}
