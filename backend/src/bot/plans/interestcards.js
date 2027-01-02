import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { interestedIn, inOf } from '../../lib/coverage.js';
import { hostIdsOf } from '../../lib/hosts.js';
import { listLine, literal } from './opener.js';

const press = (plan, step, label, style) =>
    new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`interest|${step}|${plan.planId}`).setLabel(label).setStyle(style));

const interestedRow = (plan) => press(plan, 'yes', "I'm interested", ButtonStyle.Primary);

export const takeOffRow = (plan) => press(plan, 'no', 'Take me off', ButtonStyle.Secondary);

export function interestList(plan, names) {
    const ids = interestedIn(plan);
    return { title: 'Interested', count: ids.length, names: ids.map((id) => names[id]).filter(Boolean) };
}

export function interestPost(plan) {
    const maker = (plan.history || []).find((e) => e.type === 'created')?.byName;
    return { line: `${literal(maker || 'Someone')} is seeing who's interested. No dates yet.`, row: interestedRow(plan) };
}

//Discord caps a message at 2000 characters, and the rest of this one can take 400
const NAMES_CHARS = 1500;

function hostBody(plan, { where }, ask) {
    const list = ask?.interested ?? interestList(plan, {});
    return {
        text: `**${plan.name}**${where}\n${list.count ? listLine(list, NAMES_CHARS) : 'Nobody is interested yet.'}`,
        row: press(plan, 'make', 'Make it a plan', ButtonStyle.Primary)
    };
}

function guestBody(plan, p, { where, who }) {
    const joined = inOf(p);
    if (joined) return { text: `You're down as interested in **${plan.name}**${where}.`, row: takeOffRow(plan) };
    if (joined === false) return { text: `You're off the list for **${plan.name}**${where}.`, row: interestedRow(plan) };
    const lead = `${who || 'Someone'} is seeing who's interested in **${plan.name}**${where}.`;
    return { text: `${[lead, plan.description].filter(Boolean).join('\n')}\n\nAre you interested?`, row: interestedRow(plan) };
}

export function interestCard(plan, p, { ask, ...told }) {
    const { text, row } = hostIdsOf(plan).includes(p.userId) ? hostBody(plan, told, ask) : guestBody(plan, p, told);
    return { content: text, components: [row] };
}
