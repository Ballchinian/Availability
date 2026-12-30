import { getGuildConfig } from '../../db/guilds.js';
import { getPlanningPrefs } from '../../db/users.js';
import { answersOn, coverageOf, owes, inOf } from '../../lib/coverage.js';
import { onIt, invitedOnly, effectiveVote } from './cards.js';
import { resendCards } from './send.js';
import { refreshOpener } from './thread.js';

export async function remindStragglers(plan, actorName) {
    const on = onIt(plan);
    const prefs = await getPlanningPrefs(on.map((p) => p.userId));
    const owing = new Map();
    for (const p of on) {
        const owed = owes(p, coverageOf(answersOn(plan, prefs[p.userId], p)));
        if (owed) owing.set(p.userId, owed === 'answer' ? "is still waiting to hear if you're in." : 'is still waiting on your dates.');
    }
    if (!owing.size) return 0;

    const cfg = await getGuildConfig(plan.guildId).catch(() => null);
    await resendCards(plan, [...owing.keys()], cfg, (id) => ({ title: 'REMINDER', aside: nudgeLine(plan, id, `${actorName} ${owing.get(id)}`) }));

    return owing.size;
}

function nudgeLine(plan, userId, waiting) {
    const back = plan.participants.find((p) => p.userId === userId)?.sentBack;
    if (!back?.byName) return waiting;
    return plan.chosenDate
        ? `${back.byName} moved you back to waiting for "${plan.name}".`
        : `${back.byName} asked you to go over your dates for "${plan.name}" again.`;
}

export async function askAgain(plan, userId, actorName) {
    const p = plan.participants.find((q) => q.userId === userId);
    if (!p || inOf(p) === false || plan.status !== 'collecting') return false;
    refreshOpener(plan.planId);
    const cfg = await getGuildConfig(plan.guildId).catch(() => null);
    const sent = await resendCards(plan, [userId], cfg, {
        title: 'REMINDER',
        aside: nudgeLine(plan, userId, `${actorName} is still waiting to hear if you're in.`)
    });
    return sent.length > 0;
}

export async function remindVoters(plan, actorName) {
    const pending = invitedOnly(plan).filter((p) => !effectiveVote(p)).map((p) => p.userId);
    if (!pending.length) return 0;

    const cfg = await getGuildConfig(plan.guildId).catch(() => null);
    await resendCards(plan, pending, cfg, (id) => ({
        title: 'REMINDER',
        aside: nudgeLine(plan, id, `${actorName} is still waiting to hear whether you can make it.`)
    }));

    return pending.length;
}
