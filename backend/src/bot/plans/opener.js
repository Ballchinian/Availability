import { ActionRowBuilder } from 'discord.js';
import { answersOn, coverageOf, inOf, joinsInThread, standing } from '../../lib/coverage.js';
import { answersButton, banner, datesButton, effectiveVote, findingLine, noMoreLine, overviewRow, probeRow, whenLine } from './cards.js';
import { interestList, interestPost } from './interestcards.js';

const NO = "Can't make it";
const WAITING = 'Still to answer';

function datesTitle(plan, p, prefs) {
    const s = standing(p, coverageOf(answersOn(plan, prefs, p)));
    if (s === 'out') return NO;
    return s === 'done' ? 'Answered' : WAITING;
}

function dayTitle(p) {
    const vote = effectiveVote(p) || (inOf(p) === false ? 'no' : null);
    if (!vote) return WAITING;
    return vote === 'yes' ? 'Coming' : NO;
}

export function answerLists(plan, prefs, names) {
    if (plan.status === 'interest') return [interestList(plan, names)].filter((list) => list.count);
    const collecting = plan.status === 'collecting';
    const titles = collecting ? ['Answered', WAITING, NO] : ['Coming', NO, WAITING];
    const people = collecting ? plan.participants : plan.participants.filter((p) => p.invited !== false);
    const titled = people.map((p) => ({ id: p.userId, title: collecting ? datesTitle(plan, p, prefs[p.userId]) : dayTitle(p) }));

    return titles
        .map((title) => titled.filter((t) => t.title === title).map((t) => t.id))
        .map((ids, i) => ({ title: titles[i], count: ids.length, names: ids.map((id) => names[id]).filter(Boolean) }))
        .filter((list) => list.count);
}

export const literal = (name) => name.replace(/[\\*_~`|[<]/g, '\\$&');

export function listLine({ title, count, names }, room = Infinity) {
    const write = (shown) => {
        const more = count - shown;
        const said = [names.slice(0, shown).map(literal).join(', '), more && `and ${more} more`].filter(Boolean);
        return `**${title} (${count}):** ${said.join(' ')}`;
    };
    let shown = names.length;
    while (shown && write(shown).length > room) shown--;
    return write(shown);
}

function listLines(lists, room) {
    const shortestFirst = [...lists].sort((a, b) => listLine(a).length - listLine(b).length);
    const lines = new Map();
    let left = room;
    shortestFirst.forEach((list, i) => {
        const line = listLine(list, Math.floor(left / (lists.length - i)));
        lines.set(list, line);
        left -= line.length + 1;
    });
    return lists.map((list) => lines.get(list)).join('\n');
}

//Discord caps a post at 2000 characters
const POST_CHARS = 2000;

function withLists(lead, lines, lists) {
    const top = [lead && `${lead}\n`, ...lines].filter(Boolean).join('\n');
    return lists.length ? `${top}\n\n${listLines(lists, POST_CHARS - top.length - 2)}` : top;
}

const joinLine = (plan, how) => (joinsInThread(plan) ? `Anyone can join by ${how}.` : '');

export function opener(plan, lists = [], lead = '') {
    const quietly = { allowedMentions: { parse: [] } };
    const title = `**${plan.name}**`;

    if (plan.status === 'cancelled') {
        return { content: banner('CALLED OFF') + `${title} was called off.${noMoreLine(plan)}`, components: [], ...quietly };
    }

    if (plan.status === 'interest') {
        const { line, row } = interestPost(plan);
        return { content: withLists(lead, [title, line, plan.description], lists), components: [row], ...quietly };
    }

    if (plan.status === 'closed' && plan.chosenDate) {
        const last = plan.probeActive ? joinLine(plan, "pressing I'm coming") : 'Confirmations are closed.';
        return {
            content: withLists(lead, [title, whenLine(plan), plan.description, plan.chosenNote, last], lists),
            components: [plan.probeActive ? probeRow(plan) : overviewRow(plan)],
            ...quietly
        };
    }

    return {
        content: withLists(lead, [title, findingLine(plan), plan.description, joinLine(plan, 'ticking their days')], lists),
        components: [new ActionRowBuilder().addComponents(datesButton(plan), answersButton(plan))],
        ...quietly
    };
}
