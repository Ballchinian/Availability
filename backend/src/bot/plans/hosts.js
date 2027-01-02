import { markAllInNotified, markMostInNotified, markProbeAllYes } from '../../db/plans/index.js';
import { getGuildConfig } from '../../db/guilds.js';
import { getPlanningPrefs } from '../../db/users.js';
import { answeredSoFar, pickedOn } from '../../lib/coverage.js';
import { hostIdsOf } from '../../lib/hosts.js';
import { pickedText } from '../edits.js';
import { overviewRow, banner, whenLine, onIt, invitedOnly, effectiveVote } from './cards.js';
import { deliver, deliverEach, memberName } from './send.js';

export async function notifyHostsAnswered(plan) {
    if (!plan || plan.status !== 'collecting' || plan.allInNotifiedAt) return;
    const { answered, total } = answeredSoFar(plan, await getPlanningPrefs(onIt(plan).map((p) => p.userId)));
    const everyone = answered === total;
    if (answered <= total / 2 || (!everyone && plan.mostInNotifiedAt)) return;

    await (everyone ? markAllInNotified : markMostInNotified)(plan.planId);

    const cfg = await getGuildConfig(plan.guildId);
    const where = cfg?.guildName ? ` in ${cfg.guildName}` : '';
    await deliverEach(plan, hostIdsOf(plan), {
        content: everyone
            ? banner('EVERYONE IS IN') + `Everyone has answered "${plan.name}"${where}, so you can pick a day now.`
            : banner('MOST PEOPLE HAVE ANSWERED') +
                `${answered} of ${total} people have answered "${plan.name}"${where}. You can pick a day now or wait for the rest.`,
        components: [overviewRow(plan)]
    });
}

export async function notifyHostsAllYes(plan) {
    if (!plan || !plan.probeActive) return;
    const invited = invitedOnly({ ...plan, participants: pickedOn(plan) });
    if (!invited.length || !invited.every((p) => effectiveVote(p) === 'yes')) return;
    if (plan.probeAllYesNotifiedAt) return;

    await markProbeAllYes(plan.planId);

    const cfg = await getGuildConfig(plan.guildId);
    const where = cfg?.guildName ? ` in ${cfg.guildName}` : '';
    await deliverEach(plan, hostIdsOf(plan),
        banner('EVERYONE IS COMING') +
        `Everyone confirmed they can make "${plan.name}"${where} on ${whenLine(plan)}. You are good to go.`);
}

async function tellHosts(plan, userId, write) {
    const ids = hostIdsOf(plan).filter((id) => id !== userId);
    if (!ids.length) return { told: [], missed: [] };
    const cfg = await getGuildConfig(plan.guildId);
    const where = cfg?.guildName ? ` in ${cfg.guildName}` : '';
    const payload = write(await memberName(plan.guildId, userId), where);
    const heard = await Promise.all(ids.map(async (id) => ({
        name: await memberName(plan.guildId, id, 'whoever runs it'),
        reached: Boolean(await deliver(plan, id, payload))
    })));
    return {
        told: heard.filter((h) => h.reached).map((h) => h.name),
        missed: heard.filter((h) => !h.reached).map((h) => h.name)
    };
}

const reasonLine = (reason) => (reason ? `\nReason: ${reason}` : '');

export function notifyHostsVoteNo(plan, userId, reason) {
    return tellHosts(plan, userId, (name, where) => ({
        content: banner('SOMEONE CANNOT MAKE IT') +
            `${name} cannot make "${plan.name}"${where} on ${whenLine(plan)}.${reason ? reasonLine(reason) : '\nThey did not give a reason.'}`,
        components: [overviewRow(plan)]
    }));
}

export async function notifyHostsDropped(plan, userId, reason) {
    if (plan.status === 'interest') return { told: [], missed: [] };
    return tellHosts(plan, userId, (name, where) =>
        banner('SOMEONE DROPPED OUT') + `${name} dropped out of "${plan.name}"${where}.${reasonLine(reason)}`);
}

export function notifyHostsOut(plan, userId, reason) {
    return tellHosts(plan, userId, (name, where) => ({
        content: banner('SOMEONE CANNOT MAKE IT') + `${name} can't make "${plan.name}"${where}.${reasonLine(reason)}`,
        components: [overviewRow(plan)]
    }));
}

export function notifyHostsBackIn(plan, userId) {
    return tellHosts(plan, userId, (name, where) => banner('BACK IN') + `${name} is in for "${plan.name}"${where} after all.`);
}

export function notifyHostsPicked(plan, userId) {
    return tellHosts(plan, userId, (name, where) => ({
        content: banner('YOU RUN THIS') + pickedText(name, plan, where),
        components: [overviewRow(plan)]
    }));
}
