import { client } from '../client.js';
import { setPlanCards, clearPlanCard, setDmsClosed } from '../../db/plans/index.js';
import { getGuildConfig } from '../../db/guilds.js';
import { getAvailabilityForUsersInRange, getLastUpdated } from '../../db/availability.js';
import { getPlanningPrefs } from '../../db/users.js';
import { fanOut } from '../../lib/fanout.js';
import { hostIdsOf } from '../../lib/hosts.js';
import { memberOf, namesFor } from '../../lib/members.js';
import { shiftDate } from '../../lib/dates.js';
import { askFor, interestedIn } from '../../lib/coverage.js';
import { planCard } from './cards.js';
import { interestList } from './interestcards.js';

//Discord answers 50007 when someone has DMs from the server off or has blocked the bot
export async function deliver(plan, userId, payload) {
    const p = plan.participants?.find((q) => q.userId === userId);
    try {
        const user = await client.users.fetch(userId);
        const msg = await user.send(payload);
        if (p?.dmsClosed) await setDmsClosed(plan.planId, userId, false).catch(() => {});
        return msg;
    } catch (err) {
        if (err?.code === 50007 && p && !p.dmsClosed) await setDmsClosed(plan.planId, userId, true).catch(() => {});
        return null;
    }
}

export async function deliverEach(plan, ids, build) {
    const sent = [];
    await fanOut(ids, async (id) => {
        const msg = await deliver(plan, id, typeof build === 'function' ? build(id) : build);
        if (msg) sent.push({ userId: id, messageId: msg.id });
    });
    return sent;
}

export async function sendCards(plan, ids, build, lead = {}) {
    const sent = await deliverEach(plan, ids, build);
    await setPlanCards(plan.planId, sent, lead);
    const old = new Map(plan.participants.map((p) => [p.userId, p.cardMessageId]));
    await fanOut(sent.filter((s) => old.get(s.userId)), (s) => retireCard(s.userId, old.get(s.userId)));
    return sent;
}

export async function resendCards(plan, ids, cfg, opts) {
    const asks = await askLines(plan, ids);
    return sendCards(plan, ids, (id) =>
        planCard(plan, plan.participants.find((p) => p.userId === id) || {}, {
            guildName: cfg?.guildName || '',
            ...(typeof opts === 'function' ? opts(id) : opts),
            ask: asks[id]
        }), { keepLead: true });
}

async function interestLines(plan, ids) {
    const runs = ids.filter((id) => hostIdsOf(plan).includes(id));
    if (!runs.length) return {};
    const guild = await client.guilds.fetch(plan.guildId);
    const interested = interestList(plan, await namesFor(guild, interestedIn(plan)));
    return Object.fromEntries(runs.map((id) => [id, { interested }]));
}

export async function askLines(plan, ids) {
    if (!['collecting', 'interest'].includes(plan.status) || !ids.length) return {};
    try {
        if (plan.status === 'interest') return await interestLines(plan, ids);
        const { start, end } = plan.dateRange;
        const [prefs, rows, updated] = await Promise.all([
            getPlanningPrefs(ids),
            getAvailabilityForUsersInRange(ids, shiftDate(start, -1), shiftDate(end, 1)),
            getLastUpdated(ids)
        ]);
        const theirs = {};
        for (const r of rows) (theirs[r.userId] ||= []).push(r);
        const lines = {};
        for (const p of plan.participants.filter((q) => ids.includes(q.userId))) {
            lines[p.userId] = askFor(plan, p, prefs[p.userId], theirs[p.userId] || [], updated[p.userId]);
        }
        return lines;
    } catch (err) {
        console.error('[plans] ask lines failed:', err);
        return {};
    }
}

export async function cardFor(plan, p, opts = {}) {
    const [cfg, asks] = await Promise.all([getGuildConfig(plan.guildId).catch(() => null), askLines(plan, [p.userId])]);
    return planCard(plan, p, { guildName: cfg?.guildName || '', ...opts, ask: asks[p.userId] });
}

//Discord can refuse the delete, so the card at least loses its buttons
export async function retireCard(userId, messageId) {
    try {
        const user = await client.users.fetch(userId);
        const dm = await user.createDM();
        const msg = await dm.messages.fetch(messageId);
        await msg.delete().catch(() => msg.edit({ content: "There's a newer message about this plan.", components: [] }));
    } catch {
        //Gone already
    }
}

export async function rewriteCard(userId, messageId, payload) {
    try {
        const user = await client.users.fetch(userId);
        const dm = await user.createDM();
        const msg = await dm.messages.fetch(messageId);
        await msg.edit(payload);
    } catch {
        //Gone already
    }
}

export function missedBy(ids, sent) {
    const reached = new Set(sent.map((s) => s.userId));
    return ids.filter((id) => !reached.has(id));
}

//Discord's caps: 2000 characters in a post, 100 users in allowedMentions
const POST_CHARS = 2000;

const POST_MENTIONS = 100;

export function mentionPosts(ids, payload) {
    const tag = (id) => `<@${id}>`;
    const posts = [];
    let batch = [];
    let length = 0;
    let room = POST_CHARS - payload.content.length - 2;

    const flush = () => {
        const lead = batch.map(tag).join(' ');
        posts.push(posts.length
            ? { content: lead, allowedMentions: { users: batch } }
            : { ...payload, content: batch.length ? `${lead}\n\n${payload.content}` : payload.content, allowedMentions: { users: batch } });
        batch = [];
        length = 0;
        room = POST_CHARS;
    };

    for (const id of ids) {
        if (batch.length === POST_MENTIONS || length + tag(id).length + 1 > room) flush();
        length += tag(id).length + 1;
        batch.push(id);
    }
    flush();
    return posts;
}

export async function postMentioning(thread, ids, payload) {
    const [first, ...rest] = mentionPosts(ids, payload);
    const msg = await thread.send(first);
    for (const post of rest) await thread.send(post).catch(() => {});
    return msg;
}

export async function memberName(guildId, userId, fallback = 'Someone') {
    try {
        const guild = await client.guilds.fetch(guildId);
        return (await memberOf(guild, userId))?.displayName || fallback;
    } catch {
        return fallback;
    }
}

//Edits only, since Discord notifies nobody of one and a new send would ping everyone
export async function syncPlanCards(plan, cfg = null, { only = null } = {}) {
    const wanted = only ? new Set(only) : null;
    const holders = plan.participants.filter((p) => p.cardMessageId && (!wanted || wanted.has(p.userId)));
    if (!holders.length) return 0;

    const conf = cfg || (await getGuildConfig(plan.guildId).catch(() => null));
    const guildName = conf?.guildName || '';
    const asks = await askLines(plan, holders.map((p) => p.userId));

    let done = 0;
    await fanOut(holders, async (p) => {
        try {
            const user = await client.users.fetch(p.userId);
            const dm = await user.createDM();
            const msg = await dm.messages.fetch(p.cardMessageId);
            await msg.edit(planCard(plan, p, { guildName, ask: asks[p.userId] }));
            done++;
        } catch (err) {
            //10008 is Discord's Unknown Message
            if (err?.code === 10008) await clearPlanCard(plan.planId, p.userId, p.cardMessageId).catch(() => {});
        }
    });
    return done;
}
