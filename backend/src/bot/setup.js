import {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    PermissionFlagsBits,
    MessageFlags
} from 'discord.js';
import { getGuildConfig, saveGuildConfig } from '../db/guilds.js';
import { plannerRoleFor, freeRoleName, buttonLabel, placeIntro, pinMessage, introText, whoCanPlan, announceToServer } from './util.js';
import { readZoneOption, setupZoneLine, describeZone } from './timezone.js';
import { safeZone } from '../lib/zones.js';
import { config } from '../config.js';

export async function startSetup(interaction) {
    if (!interaction.inGuild()) {
        return interaction.reply({ content: 'Run this inside a server, not in a DM.', flags: MessageFlags.Ephemeral });
    }
    //guild is null when the bot was added to someone's apps and not to the server
    if (!interaction.guild) {
        return interaction.reply({
            content: 'I am not actually in this server, it looks like I was added to your apps instead of the server. Re-add me with my invite link (choose Add to Server) and run /setup again.',
            flags: MessageFlags.Ephemeral
        });
    }
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
        return interaction.reply({ content: 'You need the Manage Server permission to set me up.', flags: MessageFlags.Ephemeral });
    }

    const zone = readZoneOption(interaction);
    if (zone === false) {
        return interaction.reply({
            content: 'I do not know that zone. Pick one from the list I offer as you type, or leave it out and I will ask again with /timezone.',
            flags: MessageFlags.Ephemeral
        });
    }

    return askAboutRole(interaction, true, zone || '');
}

export async function handleSetupComponent(interaction) {
    const parts = interaction.customId.split('|');
    const step = parts[1];

    if (step === 'role') {
        const mode = parts[2];
        const roleId = parts[3];
        const zone = parts[4] || '';
        //Discord drops a press left for three seconds, and making a role is slow
        await interaction.update({ content: 'Setting things up...', components: [] });
        const role = await resolveRole(interaction.guild, { mode, roleId });
        return finalize(interaction, role.id, zone);
    }
}

async function askAboutRole(interaction, fresh, zone) {
    await interaction.guild.roles.fetch();
    const prev = await getGuildConfig(interaction.guild.id);
    const { role: existing, saved } = plannerRoleFor(interaction.guild, prev);

    if (saved) {
        const ack = { content: 'Setting things up...', components: [] };
        if (fresh) await interaction.reply({ ...ack, flags: MessageFlags.Ephemeral });
        else await interaction.update(ack);
        return finalize(interaction, existing.id, zone, true);
    }

    if (!existing) {
        //Discord drops a press left for three seconds, and making a role is slow
        const ack = { content: 'Setting things up...', components: [] };
        if (fresh) await interaction.reply({ ...ack, flags: MessageFlags.Ephemeral });
        else await interaction.update(ack);
        const role = await resolveRole(interaction.guild, { mode: 'new' });
        return finalize(interaction, role.id, zone);
    }

    const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId(`setup|role|adopt|${existing.id}|${zone}`)
            .setLabel(buttonLabel(`Use existing ${existing.name}`))
            .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
            .setCustomId(`setup|role|new||${zone}`)
            .setLabel('Make a fresh role')
            .setStyle(ButtonStyle.Secondary)
    );

    const payload = {
        content: `There is already a role called "${existing.name}". Want me to use it, or make a separate role just for planning?`,
        components: [row]
    };
    if (fresh) return interaction.reply({ ...payload, flags: MessageFlags.Ephemeral });
    return interaction.update(payload);
}

async function givePlannerRole(guild, userId, roleId) {
    const member = await guild.members.fetch(userId).catch(() => null);
    if (member && !member.roles.cache.has(roleId)) await member.roles.add(roleId).catch(() => {});
}

async function pinIntro(intro) {
    if (intro.pinned) return true;
    try {
        await pinMessage(intro);
        return true;
    } catch (err) {
        console.warn('[setup] could not pin intro:', err.message);
        return false;
    }
}

function setupDone({ channel, madeChannel, pinned, plannerRoleId, zoneLine }) {
    const opening = madeChannel
        ? `All set. I made the ${channel} channel, read only so it stays clean, with the intro and the link pinned at the top.`
        : `All set. ${channel} was already there, so I left it and its plan threads alone and brought the pinned intro up to date.`;
    const pinNote = pinned
        ? ''
        : '\n\nI could not pin the intro. Give me the Manage Messages permission and rerun `/setup` if you want it pinned.';
    return `${opening} ${whoCanPlan(plannerRoleId)}${zoneLine}${pinNote}`;
}

async function finalize(interaction, plannerRoleId, zone, keptRole = false) {
    const guild = interaction.guild;

    try {
        const prev = await getGuildConfig(guild.id);
        const timeZone = chooseZone(zone, prev);
        if (!keptRole) await givePlannerRole(guild, interaction.user.id, plannerRoleId);

        const { channel, intro, madeChannel } = await placeIntro(guild, prev, {
            content: introText(guild.id, plannerRoleId),
            allowedMentions: { parse: [] }
        });
        const pinned = await pinIntro(intro);

        const next = {
            guildName: guild.name,
            plansChannelId: channel.id,
            infoChannelId: channel.id,
            plannerRoleId,
            trustedRoleId: null,
            introThreadId: null,
            introMessageId: intro.id,
            timeZone,
            setupBy: interaction.user.id,
            setupComplete: true
        };
        await saveGuildConfig(guild.id, next);

        if (prev?.setupComplete) {
            await announceToServer(guild, channel.id, rerunNotice(interaction.user.id, setupChanges(prev, next)));
        }

        const zoneLine = setupZoneLine(timeZone, Boolean(zone) || Boolean(prev?.timeZone));
        return interaction.editReply({
            content: setupDone({ channel, madeChannel, pinned, plannerRoleId, zoneLine }),
            allowedMentions: { parse: [] }
        });
    } catch (err) {
        console.error('[setup] finalize failed:', err);
        return interaction.editReply({
            content: `That did not work: ${err.message}\n\nCheck that I have Manage Channels and Manage Roles, and that I can create threads and post.`,
            components: []
        });
    }
}

export function chooseZone(picked, prev) {
    return picked || prev?.timeZone || config.defaultTimeZone;
}

export function setupChanges(prev, next) {
    const changes = [];
    if (prev.plannerRoleId !== next.plannerRoleId) {
        changes.push(`Who can plan: it is <@&${next.plannerRoleId}> now, it was <@&${prev.plannerRoleId}>.`);
    }
    if (safeZone(prev.timeZone) !== next.timeZone) {
        changes.push(
            `The clock: this server runs on ${describeZone(next.timeZone)} now, it was ${describeZone(safeZone(prev.timeZone))}. A plan set for 8pm means 8pm there.`
        );
    }
    if (prev.infoChannelId !== next.infoChannelId) {
        changes.push('This channel: the old one had gone, so this is a fresh one.');
    }
    return changes;
}

export function rerunNotice(byUserId, changes) {
    const opening = `<@${byUserId}> ran \`/setup\` again.`;
    if (!changes.length) return `${opening} Nothing changed, the pinned message above is just current again.`;
    return [`${opening} What changed:`, ...changes.map((c) => `- ${c}`)].join('\n');
}

async function resolveRole(guild, roleChoice) {
    if (roleChoice.mode === 'adopt') {
        const role = await guild.roles.fetch(roleChoice.roleId);
        if (!role) throw new Error('That role is gone now');
        return role;
    }

    return guild.roles.create({ name: freeRoleName(guild), mentionable: true, reason: 'Role that can start availability plans' });
}
