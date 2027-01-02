import { registerCommands } from './commands.js';
import { handleInteraction } from './interactions.js';
import { onThreadDelete, onChannelDelete, onGuildDelete, onGuildMemberRemove, onGuildMemberAdd, onThreadMembersUpdate } from './cleanup.js';
import { onThreadCreate } from './intro.js';
import { findAnnounceChannel, welcomeText, warmGuildMembers } from './util.js';
import { inviteUrl } from './permissions.js';

async function onReady(client) {
    console.log(`[bot] logged in as ${client.user.tag}`);
    console.log(`[bot] invite link: ${inviteUrl(client.user.id)}`);
    try {
        await registerCommands(client);
    } catch (err) {
        console.error('[bot] could not register commands:', err.message);
    }

    for (const guild of client.guilds.cache.values()) {
        await warmGuildMembers(guild);
    }
}

async function onGuildCreate(guild) {
    const channel = findAnnounceChannel(guild);
    if (channel) {
        await channel.send(welcomeText()).catch(() => {});
    }
    await warmGuildMembers(guild);
}

export function attachEvents(client) {
    client.once('clientReady', onReady);
    client.on('guildCreate', onGuildCreate);

    client.on('threadCreate', onThreadCreate);
    client.on('threadDelete', (thread) => onThreadDelete(thread).catch((err) => console.error('[cleanup] threadDelete:', err.message)));
    client.on('channelDelete', (channel) => onChannelDelete(channel).catch((err) => console.error('[cleanup] channelDelete:', err.message)));
    client.on('guildDelete', (guild) => onGuildDelete(guild).catch((err) => console.error('[cleanup] guildDelete:', err.message)));
    client.on('guildMemberRemove', (member) => onGuildMemberRemove(member).catch((err) => console.error('[cleanup] memberRemove:', err.message)));
    client.on('guildMemberAdd', (member) => onGuildMemberAdd(member).catch((err) => console.error('[cleanup] memberAdd:', err.message)));
    client.on('threadMembersUpdate', (added, removed, thread) => onThreadMembersUpdate(added, removed, thread).catch((err) => console.error('[cleanup] threadMembersUpdate:', err.message)));

    client.on('interactionCreate', handleInteraction);
}
