import { col, collections } from './mongo.js';

const WINDOW_MS = 24 * 60 * 60 * 1000;

export async function takeAction(userId, guildId, action, limit) {
    const now = new Date();
    const cutoff = new Date(now.getTime() - WINDOW_MS);
    const key = { userId, guildId, action };
    const c = col(collections.ratelimits);

    const surviving = { $filter: { input: { $ifNull: ['$hits', []] }, cond: { $gt: ['$$this', cutoff] } } };

    //A guarded upsert that missed would insert a second row and trip the unique index
    await c.updateOne(key, { $setOnInsert: { hits: [] } }, { upsert: true });

    const spent = await c.findOneAndUpdate(
        { ...key, $expr: { $lt: [{ $size: surviving }, limit] } },
        [{ $set: { hits: { $concatArrays: [surviving, [now]] } } }],
        { returnDocument: 'after' }
    );

    if (spent) return { allowed: true, used: spent.hits.length, limit };

    const doc = await c.findOne(key);
    const recent = (doc?.hits || []).filter((t) => new Date(t).getTime() > cutoff.getTime());
    const freesAt = recent.length ? new Date(recent[0]).getTime() + WINDOW_MS : now.getTime();
    const retryAfterHours = Math.max(1, Math.ceil((freesAt - now.getTime()) / 3600000));
    return { allowed: false, used: recent.length, limit, retryAfterHours };
}

export async function refundAction(userId, guildId, action, at = null) {
    const key = { userId, guildId, action };
    const doc = await col(collections.ratelimits).findOne(key);
    if (!doc?.hits?.length) return;

    let drop = 0;
    if (at) {
        const target = new Date(at).getTime();
        let closest = Infinity;
        doc.hits.forEach((t, i) => {
            const gap = Math.abs(new Date(t).getTime() - target);
            if (gap < closest) {
                closest = gap;
                drop = i;
            }
        });
    }

    const hits = doc.hits.filter((_, i) => i !== drop);
    await col(collections.ratelimits).updateOne(key, { $set: { hits } });
}
