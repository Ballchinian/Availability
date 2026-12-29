import { col, collections } from './mongo.js';

export async function getGuildConfig(guildId) {
    return col(collections.guilds).findOne({ guildId });
}

export async function getGuildConfigs(guildIds) {
    return col(collections.guilds)
        .find({ guildId: { $in: guildIds } })
        .toArray();
}

export async function saveGuildConfig(guildId, patch) {
    const now = new Date();
    await col(collections.guilds).updateOne(
        { guildId },
        {
            $set: { ...patch, guildId, updatedAt: now },
            $setOnInsert: { createdAt: now }
        },
        { upsert: true }
    );
    return getGuildConfig(guildId);
}

export async function deleteGuildConfig(guildId) {
    await col(collections.guilds).deleteOne({ guildId });
}

export async function markSetupBroken(guildId) {
    await col(collections.guilds).updateOne({ guildId }, { $set: { setupComplete: false } });
}
