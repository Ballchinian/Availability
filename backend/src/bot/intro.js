import { ChannelType, MessageFlags } from 'discord.js';
import { getGuildConfig, saveGuildConfig } from '../db/guilds.js';
import { infoPost } from './start.js';

async function moveIntro({ guildId, parentId, parent }) {
    const cfg = await getGuildConfig(guildId);
    if (!cfg?.setupComplete || cfg.plansChannelId !== parentId) return;

    const sent = await parent.send({ ...infoPost(), flags: MessageFlags.SuppressNotifications });
    await saveGuildConfig(guildId, { introMessageId: sent.id });
    if (!cfg.introMessageId) return;
    const old = await parent.messages.fetch(cfg.introMessageId).catch(() => null);
    await old?.delete();
}

//One at a time, or two threads made together would each leave a start message behind
let moving = Promise.resolve();

export function onThreadCreate(thread) {
    if (thread.type !== ChannelType.PublicThread) return;
    moving = moving.then(() => moveIntro(thread)).catch((err) => console.error('[intro] could not move the start message:', err.message));
    return moving;
}
