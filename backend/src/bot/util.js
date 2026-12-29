import { ChannelType, PermissionFlagsBits } from 'discord.js';
import { config } from '../config.js';

export function createUrl(guildId) {
    return `${config.baseUrl}/#/g/${guildId}`;
}

export function planUrl(planId) {
    return `${config.baseUrl}/#/plan/${planId}`;
}

export function overviewUrl(planId) {
    return `${config.baseUrl}/#/plan/${planId}/overview`;
}

export function datesUrl(planId) {
    return `${config.baseUrl}/#/plan/${planId}/dates`;
}

export function calendarUrl() {
    return `${config.baseUrl}/#/availability`;
}

export function threadUrl(guildId, threadId) {
    return `https://discord.com/channels/${guildId}/${threadId}`;
}

export async function reviveThread(thread) {
    if (thread.archived) await thread.setArchived(false).catch(() => {});
}

export function findWritableChannel(guild) {
    const me = guild.members.me;
    if (!me) return null;

    const canSend = (channel) =>
        channel &&
        channel.type === ChannelType.GuildText &&
        channel.permissionsFor(me)?.has(PermissionFlagsBits.SendMessages);

    if (canSend(guild.systemChannel)) return guild.systemChannel;
    return guild.channels.cache.find(canSend) || null;
}

export function findAnnounceChannel(guild) {
    const me = guild.members.me;
    if (!me) return null;

    const canSend = (channel) =>
        channel &&
        (channel.type === ChannelType.GuildText || channel.type === ChannelType.GuildAnnouncement) &&
        channel.permissionsFor(me)?.has(PermissionFlagsBits.SendMessages);

    const byType = guild.channels.cache.find((c) => c.type === ChannelType.GuildAnnouncement && canSend(c));
    if (byType) return byType;

    const byName = guild.channels.cache.find((c) => /announce/i.test(c.name) && canSend(c));
    if (byName) return byName;

    return findWritableChannel(guild);
}

export function findPlannerRole(guild) {
    return guild.roles.cache.find((r) => r.name.toLowerCase() === 'planner') || null;
}

export function plannerRoleFor(guild, prev) {
    const saved = prev?.plannerRoleId ? guild.roles.cache.get(prev.plannerRoleId) : null;
    if (saved) return { role: saved, saved: true };
    return { role: findPlannerRole(guild), saved: false };
}

export function freeRoleName(guild) {
    const taken = new Set(guild.roles.cache.map((r) => r.name.toLowerCase()));
    if (!taken.has('planner')) return 'planner';
    //Discord caps a server at 250 roles
    for (let n = 1; n <= 250; n++) {
        const name = n === 1 ? 'Plan Master' : `Plan Master ${n}`;
        if (!taken.has(name.toLowerCase())) return name;
    }
    return 'Plan Master';
}

//Discord caps a button label at 80 characters, and a role name can be 100
export function buttonLabel(text) {
    return text.length > 80 ? `${text.slice(0, 77)}...` : text;
}

//Discord rate limits the gateway's member fetch, so the list is cached once
export async function warmGuildMembers(guild) {
    if (guild.members.cache.size >= guild.memberCount) return;
    await guild.members.fetch().catch(() => {});
}

//Discord can refuse archive windows over a day to a server without boosts
export async function createThread(channel, name, type = ChannelType.PublicThread, preferredDuration = 10080) {
    const durations = [...new Set([preferredDuration, 1440])];
    const invitable = type === ChannelType.PrivateThread ? { invitable: false } : {};
    let lastErr;
    for (const autoArchiveDuration of durations) {
        try {
            return await channel.threads.create({ name, type, autoArchiveDuration, ...invitable });
        } catch (err) {
            lastErr = err;
        }
    }
    throw lastErr;
}

export const INFO_CHANNEL_NAME = 'plan-bot-info';

export async function createInfoChannel(guild) {
    const me = guild.members.me;
    //The bot is part of @everyone, so denying it denies the bot too
    const overwrites = [
        { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.SendMessages] }
    ];
    if (me) {
        overwrites.push({
            id: me.id,
            allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages]
        });
    }
    return guild.channels.create({
        name: INFO_CHANNEL_NAME,
        type: ChannelType.GuildText,
        topic: 'Plan bot info, and the home for plan threads. Read only, the bot posts here.',
        permissionOverwrites: overwrites
    });
}

//The plan threads live under the old channel, and a deleted thread deletes its plan
export async function placeIntro(guild, prev, body) {
    const channel = prev?.infoChannelId ? await guild.channels.fetch(prev.infoChannelId).catch(() => null) : null;

    if (!channel && prev?.introThreadId) {
        const thread = await guild.channels.fetch(prev.introThreadId).catch(() => null);
        if (thread) await thread.delete().catch(() => {});
    }

    if (!channel) {
        const made = await createInfoChannel(guild);
        return { channel: made, intro: await made.send(body), madeChannel: true };
    }

    if (prev?.introMessageId) {
        const old = await channel.messages.fetch(prev.introMessageId).catch(() => null);
        if (old) {
            const edited = await old.edit(body).catch(() => null);
            if (edited) return { channel, intro: edited, madeChannel: false };
        }
    }

    return { channel, intro: await channel.send(body), madeChannel: false };
}

export async function announceToServer(guild, channelId, content) {
    //channels.fetch with no id fetches every channel in the server
    if (!channelId) return false;
    try {
        const channel = await guild.channels.fetch(channelId);
        await channel.send({ content, allowedMentions: { parse: [] } });
        return true;
    } catch (err) {
        console.warn('[notice] could not post to the info channel:', err.message);
        return false;
    }
}

//message.pin() calls the endpoint Discord retired in 2025, which quietly does nothing
export async function pinMessage(message) {
    await message.client.rest.put(`/channels/${message.channelId}/messages/pins/${message.id}`);
}

export function welcomeText() {
    return [
        "Trying to help the self-torment of organising when you're an adult",
        '',
        'To get going, someone with Manage Server runs `/setup`. I will make a read-only info channel with the link, and anyone with the planner role can start a plan from there.'
    ].join('\n');
}

export function introText(guildId, plannerRoleId) {
    return [
        "Every plan gets its own thread off this channel. `/overview` and `/cancel` only work inside a plan's thread.",
        '',
        `**Your calendar:** ${calendarUrl()}`,
        `**Your plans:** ${config.baseUrl}/#/`,
        `**Start a plan** (planners): ${createUrl(guildId)}`,
        '',
        '**Commands**',
        "- `/free`: tick off the days you're free without leaving Discord",
        "- `/mylink`: your link for every plan you're in here",
        '- `/mycalendar`: the link to your calendar',
        "- `/overview`: the plan's overview, for anyone on it",
        '- `/cancel`: call the plan off, for whoever runs it',
        "- `/timezone`: the clock this server's plans run on (planners change it)",
        '',
        whoCanPlan(plannerRoleId),
        'Deleting a plan thread clears the plan for good.'
    ].join('\n');
}

export function whoCanPlan(plannerRoleId) {
    return `Anyone with <@&${plannerRoleId}> can start a plan and pick who runs it with them.`;
}
