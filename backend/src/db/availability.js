import { col, collections } from './mongo.js';

export async function getAvailabilityInRange(userId, start, end) {
    return col(collections.availability)
        .find({ userId, date: { $gte: start, $lte: end } })
        .project({ _id: 0, date: 1, hours: 1 })
        .toArray();
}

export async function getAvailabilityForUsersInRange(userIds, start, end) {
    if (!userIds.length) return [];
    return col(collections.availability)
        .find({ userId: { $in: userIds }, date: { $gte: start, $lte: end } })
        .project({ _id: 0, userId: 1, date: 1, hours: 1 })
        .toArray();
}

export async function countAvailability(userId) {
    return col(collections.availability).countDocuments({ userId });
}

export async function deleteAllForUser(userId) {
    await col(collections.availability).deleteMany({ userId });
}

export async function blockDay(userId, date) {
    await col(collections.availability).deleteOne({ userId, date });
}

export async function setDayFree(userId, date, hours = []) {
    await col(collections.availability).updateOne(
        { userId, date },
        { $set: { hours: Array.isArray(hours) ? hours : [], updatedAt: new Date() } },
        { upsert: true }
    );
}

export async function getAvailabilitySummary(userId) {
    const c = col(collections.availability);
    //Two reads answered from the indexes alone, where one $group would read every row the person has
    const [byDate, byUpdate] = await Promise.all([
        c.find({ userId }).project({ _id: 0, date: 1 }).sort({ date: -1 }).limit(1).next(),
        c.find({ userId }).project({ _id: 0, updatedAt: 1 }).sort({ updatedAt: -1 }).limit(1).next()
    ]);
    return {
        lastFilled: byDate?.date || null,
        lastUpdatedAt: byUpdate?.updatedAt || null
    };
}

export async function getLastUpdated(userIds) {
    if (!userIds.length) return {};
    const rows = await col(collections.availability)
        .aggregate([
            { $match: { userId: { $in: userIds } } },
            { $sort: { userId: 1, updatedAt: -1 } },
            { $group: { _id: '$userId', at: { $first: '$updatedAt' } } }
        ])
        .toArray();
    return Object.fromEntries(rows.map((r) => [r._id, r.at]));
}

export async function replaceAvailabilityInRange(userId, start, end, days, onlyDates = null) {
    //{userId, date} is unique, so the same day twice in a body would fail the whole write
    const byDate = new Map();
    for (const d of days) byDate.set(d.date, Array.isArray(d.hours) ? d.hours : []);

    const scope = onlyDates ? { $in: onlyDates } : { $gte: start, $lte: end };
    const now = new Date();
    await col(collections.availability).bulkWrite(
        [
            { deleteMany: { filter: { userId, date: { ...scope, $nin: [...byDate.keys()] } } } },
            ...[...byDate].map(([date, hours]) => ({
                updateOne: { filter: { userId, date }, update: { $set: { hours, updatedAt: now } }, upsert: true }
            }))
        ],
        { ordered: false }
    );
    return byDate.size;
}
