import { col, collections } from './mongo.js';
import { saveAnswered } from '../lib/answered.js';
import { todayIn } from '../lib/zones.js';

export async function upsertUser(user) {
    const now = new Date();
    return col(collections.users).findOneAndUpdate(
        { userId: user.id },
        {
            $set: {
                userId: user.id,
                username: user.username,
                displayName: user.displayName,
                avatar: user.avatar,
                lastSeenAt: now
            },
            $setOnInsert: { createdAt: now, tokenVersion: 0 }
        },
        { upsert: true, returnDocument: 'after' }
    );
}

export async function revokeSessions(userId) {
    await col(collections.users).updateOne({ userId }, { $inc: { tokenVersion: 1 } });
}

export async function getTokenVersion(userId) {
    const row = await col(collections.users).findOne({ userId }, { projection: { _id: 0, tokenVersion: 1 } });
    return row ? row.tokenVersion || 0 : null;
}

export async function getUserById(userId) {
    return col(collections.users).findOne({ userId });
}

export async function setUserGuilds(userId, guildIds) {
    await col(collections.users).updateOne({ userId }, { $set: { guilds: guildIds } });
}

export async function addUserGuild(userId, guildId) {
    await col(collections.users).updateOne({ userId }, { $addToSet: { guilds: guildId } });
}

export async function removeUserGuild(userId, guildId) {
    await col(collections.users).updateOne({ userId }, { $pull: { guilds: guildId } });
}

export async function getUsersInGuild(guildId) {
    return col(collections.users).find({ guilds: guildId }).toArray();
}

//tokenVersion stays, or a cookie from before a logout would work again
export async function forgetUser(userId) {
    await col(collections.users).updateOne({ userId }, [
        { $replaceWith: { userId: '$userId', tokenVersion: { $ifNull: ['$tokenVersion', 0] } } }
    ]);
}

export async function setCoveredUntil(userId, date) {
    await col(collections.users).updateOne({ userId }, { $set: { coveredUntil: date || null } });
}

//Nowhere is further behind than UTC-12
export async function addAnswered(userId, window) {
    return saveAnswered(col(collections.users), userId, [window], todayIn('Etc/GMT+12'));
}

export async function setUserTimeZone(userId, zone) {
    await col(collections.users).updateOne({ userId }, { $set: { timeZone: zone || null } });
}

export async function getPlanningPrefs(userIds) {
    if (!userIds.length) return {};
    const rows = await col(collections.users)
        .find({ userId: { $in: userIds } })
        .project({ _id: 0, userId: 1, coveredUntil: 1, answered: 1, timeZone: 1 })
        .toArray();
    const map = {};
    for (const r of rows) {
        map[r.userId] = {
            coveredUntil: r.coveredUntil || null,
            answered: r.answered || [],
            timeZone: r.timeZone || null
        };
    }
    return map;
}
