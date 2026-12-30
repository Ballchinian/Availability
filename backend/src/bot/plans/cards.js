import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { planUrl, overviewUrl, threadUrl } from '../util.js';
import { formatDay, formatDate, formatTime } from '../../lib/dates.js';
import { inOf } from '../../lib/coverage.js';
import { safeZone, planInstant, discordStamp } from '../../lib/zones.js';

//Discord caps a thread name at 100 characters
export function threadName(plan) {
    const day = plan.chosenDate ? ` · ${formatDay(plan.chosenDate)}` : '';
    return `${plan.name.slice(0, 100 - day.length)}${day}`;
}

function joinRow(planId, joined) {
    return new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId(`join|yes|${planId}`)
            .setLabel(joined === true ? "✓ I'm in" : 'Count me in')
            .setStyle(joined === false ? ButtonStyle.Secondary : ButtonStyle.Success),
        new ButtonBuilder()
            .setCustomId(`join|no|${planId}`)
            .setLabel(joined === false ? '✓ Not for me' : 'Not for me')
            .setStyle(joined === true ? ButtonStyle.Secondary : ButtonStyle.Danger)
    );
}

export function linkButton(label, url) {
    return new ButtonBuilder().setLabel(label).setStyle(ButtonStyle.Link).setURL(url);
}

export const datesButton = (plan) => linkButton('Add my dates', planUrl(plan.planId));

export const answersButton = (plan) => linkButton("See everyone's answers", overviewUrl(plan.planId));

export const overviewRow = (plan) => new ActionRowBuilder().addComponents(answersButton(plan));

export function banner(title) {
    return `**${title}**\n\n`;
}

export function whenLine(plan) {
    const time = formatTime(plan.chosenTime);
    if (!time) return formatDate(plan.chosenDate);

    const instant = planInstant(safeZone(plan.timeZone), plan.chosenDate, plan.chosenTime);
    return `${formatDate(plan.chosenDate)} at ${time}${instant ? ` (${discordStamp(instant, 'f')} your time)` : ''}`;
}

function aboutLine(plan) {
    return plan.description ? `What it is about: ${plan.description}\n` : '';
}

export function findingLine(plan) {
    const lead = plan.repeatedFrom ? 'Back round again, finding a day' : 'Finding a day';
    return `${lead}, ${formatDay(plan.dateRange.start)} to ${formatDay(plan.dateRange.end)}`;
}

export function noMoreLine(plan) {
    return plan.repeatWeeks ? " It won't come round again." : '';
}

export function roundOf(customId) {
    const tag = customId.split('|').find((bit) => /^r\d+$/.test(bit));
    return tag ? Number(tag.slice(1)) : 0;
}

export function probeRow(plan) {
    const r = `r${plan.round || 0}`;
    return new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`vote|yes|${plan.planId}|${r}`).setLabel("I'm coming").setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`vote|no|${plan.planId}|${r}`).setLabel("Can't make it").setStyle(ButtonStyle.Danger),
        answersButton(plan)
    );
}

function votedDmRow(plan, vote) {
    const r = `r${plan.round || 0}`;
    return new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId(`vote|yes|${plan.planId}|${r}`)
            .setLabel(vote === 'yes' ? '✓ Coming' : "I'm coming")
            .setStyle(vote === 'yes' ? ButtonStyle.Success : ButtonStyle.Secondary),
        new ButtonBuilder()
            .setCustomId(`vote|no|${plan.planId}|${r}`)
            .setLabel(vote === 'no' ? "✓ Can't make it" : "Can't make it")
            .setStyle(vote === 'no' ? ButtonStyle.Danger : ButtonStyle.Secondary),
        answersButton(plan)
    );
}

export function onIt(plan) {
    return plan.participants.filter((p) => p.in !== false);
}

export function invitedOnly(plan) {
    return onIt(plan).filter((p) => p.invited !== false);
}

export function effectiveVote(p) {
    return p.override || p.vote || null;
}

function cancelledCard(plan, { where, actorName, title }) {
    const lead = actorName ? `${actorName} called off "${plan.name}"${where}.` : `"${plan.name}"${where} is off.`;
    return { content: banner(title || 'CALLED OFF') + `${lead}${noMoreLine(plan)} Nothing more to fill in.`, components: [] };
}

function invitationCard(plan, p, { where, who, title, aside, ask }) {
    const range = `${formatDate(plan.dateRange.start)} to ${formatDate(plan.dateRange.end)}`;
    let lead = `You are on the plan "${plan.name}"${where} (${range}).`;
    if (plan.repeatedFrom) lead = `"${plan.name}" is back round again${where} (${range}).`;
    else if (who) lead = `${who} added you to the plan "${plan.name}"${where} (${range}).`;

    const joined = inOf(p);
    const stand = joined === false ? "You said it's not for you." : [joined ? "You're in." : 'Are you in?', ask].filter(Boolean).join(' ');
    const links = new ActionRowBuilder().addComponents(datesButton(plan));
    if (plan.threadId) links.addComponents(linkButton('Open the thread', threadUrl(plan.guildId, plan.threadId)));
    return {
        content: banner(title || 'INVITED') + [lead, aboutLine(plan).trimEnd(), aside].filter(Boolean).join('\n') + `\n\n${stand}`,
        components: [joinRow(plan.planId, joined), links]
    };
}

function setDayLead(plan, { where, who, wasMoved }, when) {
    if (plan.repeatedFrom) return `"${plan.name}" is back round again${where}, set for ${when}.`;
    if (!who) return `"${plan.name}"${where} is set for ${when}.`;
    return wasMoved ? `${who} moved the plan "${plan.name}"${where} to ${when}.` : `${who} set the plan "${plan.name}"${where} for ${when}.`;
}

function setDayCard(plan, p, told) {
    const when = whenLine(plan);
    if (p.invited === false) {
        return {
            content: banner('NOT THIS ONE') +
                `"${plan.name}"${told.where} is set for ${when}, and you are not on the list for this one. ` +
                `Nothing to do. Say so in the thread if that looks wrong.`,
            components: []
        };
    }

    const top = banner(told.title || (!plan.repeatedFrom && told.wasMoved ? 'CHANGED' : 'DAY SET'));
    const details = [plan.description && `What it is about: ${plan.description}`, plan.chosenNote, told.aside]
        .filter(Boolean)
        .map((line) => `\n${line}`)
        .join('');

    const vote = plan.probeActive ? p.vote || null : null;
    if (vote) {
        const line = vote === 'yes' ? "You're down as coming." : "You're down as not coming.";
        return { content: `${top}**${plan.name}** is set for ${when}.${details}\n${line}`, components: [votedDmRow(plan, vote)] };
    }
    const lead = setDayLead(plan, told, when);
    if (plan.probeActive) return { content: `${top}${lead}${details}\n\nCan you make it?`, components: [probeRow(plan)] };
    return { content: top + lead + details, components: [overviewRow(plan)] };
}

export function planCard(plan, p, { guildName = '', actorName = null, moved = null, title = null, aside = '', ask = '' } = {}) {
    const where = guildName ? ` in ${guildName}` : '';

    if (plan.deleted) {
        return { content: `"${plan.name}"${where} was deleted, so there is nothing more to answer here.`, components: [] };
    }
    if (plan.status === 'cancelled') return cancelledCard(plan, { where, actorName, title });

    const told = { where, who: actorName ?? p.cardActor ?? '', wasMoved: moved ?? Boolean(p.cardMoved), title, aside, ask };
    return plan.status === 'closed' && plan.chosenDate ? setDayCard(plan, p, told) : invitationCard(plan, p, told);
}
