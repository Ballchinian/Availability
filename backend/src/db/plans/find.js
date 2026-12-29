import { col, collections } from '../mongo.js';
import { shiftDate, LAPSE_DAYS } from '../../lib/dates.js';

export async function getPlan(planId) {
    return col(collections.plans).findOne({ planId });
}

export async function getPlanByThread(threadId) {
    return col(collections.plans).findOne({ threadId });
}

export async function getOpenPlansForUser(guildId, userId) {
    return col(collections.plans)
        .find({ guildId, 'participants.userId': userId, status: 'collecting' })
        .sort({ createdAt: -1 })
        .toArray();
}

export async function getCollectingPlansForUser(userId) {
    return col(collections.plans).find({ 'participants.userId': userId, status: 'collecting' }).toArray();
}

export function onPlan(userId) {
    return { $or: [{ 'participants.userId': userId }, { hostIds: userId }, { hostIds: { $exists: false }, createdBy: userId }] };
}

function stillOn(fromDate) {
    return {
        $or: [
            { status: 'collecting', 'dateRange.end': { $gte: shiftDate(fromDate, -LAPSE_DAYS) } },
            { status: 'closed', chosenDate: { $gte: fromDate } }
        ]
    };
}

export async function getActivePlansForUser(userId, fromDate) {
    return col(collections.plans)
        .find({ $and: [onPlan(userId), stillOn(fromDate)] })
        .sort({ createdAt: -1 })
        .toArray();
}

export async function getLivePlansForUser(guildId, userId, fromDate) {
    return col(collections.plans)
        .find({ $and: [{ guildId }, onPlan(userId), stillOn(fromDate)] })
        .sort({ createdAt: -1 })
        .toArray();
}

export async function getFinishedPlansForUser(userId, fromDate, limit = 12) {
    return col(collections.plans)
        .find({
            $and: [
                onPlan(userId),
                {
                    $or: [
                        { status: 'cancelled' },
                        { status: 'closed', chosenDate: { $lt: fromDate } },
                        { status: 'collecting', 'dateRange.end': { $lt: shiftDate(fromDate, -LAPSE_DAYS) } }
                    ]
                }
            ]
        })
        .sort({ createdAt: -1 })
        .limit(limit)
        .toArray();
}
