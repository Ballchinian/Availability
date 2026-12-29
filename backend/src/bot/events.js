import { MessageFlags } from 'discord.js';
import { registerCommands } from './commands.js';
import { startSetup, handleSetupComponent } from './setup.js';
import { handleTimeZone, handleZoneAutocomplete } from './timezone.js';
import { handleFree, handleFreeComponent } from './availability.js';
import { handleOverview, handleMyLink, handleMyCalendar, handleCancel, handlePlanComponent, handleDrop, handleUndrop, handleJoin, handleJoinModal, handleVote, handleVoteModal, handleBlockDay, handleUnblockDay } from './plans/index.js';
import { onThreadDelete, onChannelDelete, onGuildDelete, onGuildMemberRemove, onGuildMemberAdd, onThreadMembersUpdate } from './cleanup.js';
import { findAnnounceChannel, welcomeText, warmGuildMembers } from './util.js';
import { inviteUrl } from './permissions.js';

export function attachEvents(client) {
    client.once('clientReady', async (c) => {
        console.log(`[bot] logged in as ${c.user.tag}`);
        console.log(`[bot] invite link: ${inviteUrl(c.user.id)}`);
        try {
            await registerCommands(c);
        } catch (err) {
            console.error('[bot] could not register commands:', err.message);
        }

        for (const guild of c.guilds.cache.values()) {
            await warmGuildMembers(guild);
        }
    });

    client.on('guildCreate', async (guild) => {
        const channel = findAnnounceChannel(guild);
        if (channel) {
            await channel.send(welcomeText()).catch(() => {});
        }
        await warmGuildMembers(guild);
    });

    client.on('threadDelete', (thread) => onThreadDelete(thread).catch((err) => console.error('[cleanup] threadDelete:', err.message)));
    client.on('channelDelete', (channel) => onChannelDelete(channel).catch((err) => console.error('[cleanup] channelDelete:', err.message)));
    client.on('guildDelete', (guild) => onGuildDelete(guild).catch((err) => console.error('[cleanup] guildDelete:', err.message)));
    client.on('guildMemberRemove', (member) => onGuildMemberRemove(member).catch((err) => console.error('[cleanup] memberRemove:', err.message)));
    client.on('guildMemberAdd', (member) => onGuildMemberAdd(member).catch((err) => console.error('[cleanup] memberAdd:', err.message)));
    client.on('threadMembersUpdate', (added, removed, thread) => onThreadMembersUpdate(added, removed, thread).catch((err) => console.error('[cleanup] threadMembersUpdate:', err.message)));

    client.on('interactionCreate', async (interaction) => {
        try {
            //Discord allows three seconds, and this fires on every keystroke
            if (interaction.isAutocomplete()) {
                return await handleZoneAutocomplete(interaction);
            }
            if (interaction.isChatInputCommand() && interaction.commandName === 'setup') {
                return await startSetup(interaction);
            }
            if (interaction.isChatInputCommand() && interaction.commandName === 'timezone') {
                return await handleTimeZone(interaction);
            }
            if (interaction.isChatInputCommand() && interaction.commandName === 'overview') {
                return await handleOverview(interaction);
            }
            if (interaction.isChatInputCommand() && interaction.commandName === 'free') {
                return await handleFree(interaction);
            }
            if (interaction.isChatInputCommand() && interaction.commandName === 'mylink') {
                return await handleMyLink(interaction);
            }
            if (interaction.isChatInputCommand() && interaction.commandName === 'mycalendar') {
                return await handleMyCalendar(interaction);
            }
            if (interaction.isChatInputCommand() && interaction.commandName === 'cancel') {
                return await handleCancel(interaction);
            }
            if (interaction.isModalSubmit() && interaction.customId.startsWith('votemodal|')) {
                return await handleVoteModal(interaction);
            }
            //Boxes opened before drop out became Not for me still send dropmodal
            if (interaction.isModalSubmit() && (interaction.customId.startsWith('joinmodal|') || interaction.customId.startsWith('dropmodal|'))) {
                return await handleJoinModal(interaction);
            }
            if (interaction.isMessageComponent() && interaction.customId.startsWith('free|')) {
                return await handleFreeComponent(interaction);
            }
            if (interaction.isMessageComponent() && interaction.customId.startsWith('setup|')) {
                return await handleSetupComponent(interaction);
            }
            if (interaction.isMessageComponent() && interaction.customId.startsWith('cancel|')) {
                return await handlePlanComponent(interaction);
            }
            if (interaction.isMessageComponent() && interaction.customId.startsWith('vote|')) {
                return await handleVote(interaction);
            }
            if (interaction.isMessageComponent() && interaction.customId.startsWith('join|')) {
                return await handleJoin(interaction);
            }
            if (interaction.isMessageComponent() && interaction.customId.startsWith('undrop|')) {
                return await handleUndrop(interaction);
            }
            if (interaction.isMessageComponent() && interaction.customId.startsWith('drop|')) {
                return await handleDrop(interaction);
            }
            if (interaction.isMessageComponent() && interaction.customId.startsWith('unblock|')) {
                return await handleUnblockDay(interaction);
            }
            if (interaction.isMessageComponent() && interaction.customId.startsWith('block|')) {
                return await handleBlockDay(interaction);
            }
        } catch (err) {
            console.error('[bot] interaction failed:', err);
            await replyError(interaction);
        }
    });
}

async function replyError(interaction) {
    const body = { content: 'something went wrong on my end, give it another go.', flags: MessageFlags.Ephemeral };
    try {
        if (interaction.deferred || interaction.replied) {
            await interaction.followUp(body);
        } else if (interaction.isRepliable()) {
            await interaction.reply(body);
        }
    } catch {
        //Nothing left to answer
    }
}
