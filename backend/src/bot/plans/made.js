import { client } from '../client.js';
import { reviveThread } from '../util.js';
import { pickedText } from '../edits.js';
import { fanOut } from '../../lib/fanout.js';
import { hostIdsOf } from '../../lib/hosts.js';
import { changeHosts } from './announce.js';
import { planCard, threadName } from './cards.js';
import { askLines, missedBy, rewriteCard, sendCards } from './send.js';
import { addToThread, renameThread, repostOpener, threadPeople } from './thread.js';

async function tellTheRest(plan, before, where) {
    const on = new Set(plan.participants.map((p) => p.userId));
    const rest = before.participants.filter((p) => p.cardMessageId && !on.has(p.userId));
    const join = plan.threadId ? ` You can still join from <#${plan.threadId}>.` : '';
    await fanOut(rest, (p) => rewriteCard(p.userId, p.cardMessageId, { content: `**${plan.name}**${where} is a plan now.${join}`, components: [] }));
}

async function swapHosts(plan, before, { thread, actorName, where }) {
    const [ran, runs] = [hostIdsOf(before), hostIdsOf(plan)];
    const to = runs.filter((id) => !ran.includes(id));
    await changeHosts(plan, thread, ran.filter((id) => !runs.includes(id)), to.length ? { to, text: pickedText(actorName, plan, where) } : null);
}

export async function announceMade(plan, cfg, actorName, before) {
    const guildName = cfg?.guildName || '';
    const where = guildName ? ` in ${guildName}` : '';
    const thread = plan.threadId ? await client.channels.fetch(plan.threadId).catch(() => null) : null;
    if (thread) {
        await reviveThread(thread);
        await addToThread(thread, threadPeople(plan));
    }

    const ids = plan.participants.map((p) => p.userId);
    const asks = await askLines(plan, ids);
    const sent = await sendCards(plan, ids, (id) =>
        planCard(plan, plan.participants.find((p) => p.userId === id), { guildName, actorName, title: "IT'S A PLAN", ask: asks[id] }), { actorName });
    await tellTheRest(plan, before, where);
    await swapHosts(plan, before, { thread, actorName, where });

    if (!thread) return;
    await repostOpener(plan, thread, { lead: `${actorName} made it a plan.`, mention: missedBy(ids, sent) });
    renameThread(thread, threadName(plan));
}
