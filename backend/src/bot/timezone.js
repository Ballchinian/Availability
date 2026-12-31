import { MessageFlags } from 'discord.js';
import { config } from '../config.js';
import { getGuildConfig, saveGuildConfig } from '../db/guilds.js';
import { setGuildPlansTimeZone } from '../db/plans/index.js';
import { safeZone, isValidZone, zoneOffsetLabel } from '../lib/zones.js';
import { announceToServer } from './util.js';
import { canPlan } from './permissions.js';

const ALL_ZONES = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];

//Discord takes 25 suggestions at most
const MAX_CHOICES = 25;

//The list is alphabetical, so its first 25 are all African cities
function openingZones() {
    const byRegion = new Map();
    for (const zone of ALL_ZONES) {
        const region = zone.split('/')[0];
        if (!byRegion.has(region)) byRegion.set(region, []);
        byRegion.get(region).push(zone);
    }

    const regions = [...byRegion.values()].sort((a, b) => b.length - a.length);
    const picked = new Set([config.defaultTimeZone]);

    for (let depth = 0; picked.size < MAX_CHOICES; depth++) {
        let reached = false;
        for (const zones of regions) {
            if (depth >= zones.length) continue;
            reached = true;
            picked.add(zones[depth]);
            if (picked.size >= MAX_CHOICES) break;
        }
        if (!reached) break;
    }
    return [...picked];
}

const OPENING_ZONES = openingZones();

export function suggestZones(typed) {
    const q = String(typed || '').trim().toLowerCase().replace(/\s+/g, '_');
    if (!q) return [...OPENING_ZONES];

    const starts = [];
    const contains = [];
    for (const zone of ALL_ZONES) {
        const lower = zone.toLowerCase();
        if (lower.startsWith(q)) starts.push(zone);
        else if (lower.includes(q)) contains.push(zone);
        if (starts.length >= MAX_CHOICES) break;
    }
    return [...starts, ...contains].slice(0, MAX_CHOICES);
}

export async function handleZoneAutocomplete(interaction) {
    const typed = interaction.options.getFocused();
    await interaction.respond(suggestZones(typed).map((zone) => ({ name: zone, value: zone })));
}

export function describeZone(zone) {
    const offset = zoneOffsetLabel(zone);
    return offset ? `${zone} (${offset})` : zone;
}

export function readZoneOption(interaction) {
    const picked = interaction.options.getString('timezone');
    if (!picked) return null;
    return isValidZone(picked) ? picked : false;
}

async function moveClock(interaction, cfg, current, picked) {
    await saveGuildConfig(interaction.guildId, { timeZone: picked });
    const moved = await setGuildPlansTimeZone(interaction.guildId, picked);

    const told = await announceToServer(
        interaction.guild,
        cfg.infoChannelId,
        `<@${interaction.user.id}> moved this server's clock to **${describeZone(picked)}**, from ${describeZone(current)}.${clockMovedLine(moved, picked)}`
    );

    return interaction.reply({
        content: `Right, this server is on **${describeZone(picked)}** now, moved from ${describeZone(current)}.${clockMovedLine(moved, picked)}${
            told ? `\n\nI have said so in <#${cfg.infoChannelId}>, since it changes what times mean for everybody.` : ''
        }`,
        flags: MessageFlags.Ephemeral
    });
}

export async function handleTimeZone(interaction) {
    if (!interaction.inGuild()) {
        return interaction.reply({ content: 'Run this inside a server, not in a DM.', flags: MessageFlags.Ephemeral });
    }

    const cfg = await getGuildConfig(interaction.guildId);
    if (!cfg?.setupComplete) {
        return interaction.reply({ content: 'Run /setup first and I will ask about this there.', flags: MessageFlags.Ephemeral });
    }

    const current = safeZone(cfg.timeZone);
    const picked = readZoneOption(interaction);

    if (picked === null) {
        const note = cfg.timeZone ? '' : `\nNobody has picked one, so it is on my default. Run \`/timezone timezone:\` to change it.`;
        return interaction.reply({
            content: `This server runs on **${describeZone(current)}**. A plan set for 8pm means 8pm there.${note}`,
            flags: MessageFlags.Ephemeral
        });
    }
    if (picked === false) {
        return interaction.reply({ content: 'I do not know that zone. Pick one from the list I offer as you type.', flags: MessageFlags.Ephemeral });
    }

    const member = await interaction.guild.members.fetch(interaction.user.id).catch(() => null);
    if (!member || !canPlan(member, cfg)) {
        return interaction.reply({ content: 'Only admins and people with the planner role can change the server clock.', flags: MessageFlags.Ephemeral });
    }
    if (picked === current) {
        return interaction.reply({ content: `Already on **${describeZone(current)}**.`, flags: MessageFlags.Ephemeral });
    }

    return moveClock(interaction, cfg, current, picked);
}

export function clockMovedLine(moved, to) {
    if (!moved) return '';
    const plans =
        moved === 1
            ? 'The one plan here keeps the time written on it'
            : `All ${moved} plans here keep the time written on them`;
    return ` ${plans}, so a plan at 8pm is still at 8pm, now 8pm ${to}.`;
}

export function setupZoneLine(zone, picked) {
    if (picked) return `\n\nI have this server on **${describeZone(zone)}**, so that is what a plan set for 8pm means.`;
    return `\n\nI have this server on **${describeZone(zone)}**, which is just my default. If that is wrong, run \`/timezone\` to change it, otherwise the times I show in each person's own clock land an hour or two out.`;
}
