import { Router } from 'express';
import { client } from '../../bot/client.js';
import { canPlan } from '../../bot/permissions.js';
import { requireUser } from '../../lib/session.js';
import { getUserById, setUserGuilds, setUserTimeZone, getPlanningPrefs } from '../../db/users.js';
import { getGuildConfigs } from '../../db/guilds.js';
import { getActivePlansForUser, getFinishedPlansForUser } from '../../db/plans/index.js';
import { computeUserGuilds } from '../../bot/cleanup.js';
import { planRole } from '../roles.js';
import { today } from '../../lib/dates.js';
import { isValidZone, safeZone } from '../../lib/zones.js';
import { hostIdsOf } from '../../lib/hosts.js';
import { rowFor } from '../../lib/coverage.js';
import { memberOf } from '../../lib/members.js';

const router = Router();

async function sharedGuildIds(userId) {
    const user = await getUserById(userId);
    if (Array.isArray(user?.guilds)) return user.guilds;

    const ids = await computeUserGuilds(userId);
    await setUserGuilds(userId, ids);
    return ids;
}

router.get('/guilds', requireUser, async (req, res) => {
    const ids = await sharedGuildIds(req.user.id);
    const configs = await getGuildConfigs(ids);
    const byId = new Map(configs.map((cfg) => [cfg.guildId, cfg]));

    const rows = await Promise.all(
        ids.map(async (guildId) => {
            const guild = client.guilds.cache.get(guildId) || (await client.guilds.fetch(guildId).catch(() => null));
            if (!guild) return null;

            const member = guild.members.cache.get(req.user.id) || (await guild.members.fetch(req.user.id).catch(() => null));
            if (!member) return null;

            const cfg = byId.get(guildId);
            return {
                guildId,
                guildName: cfg?.guildName || guild.name,
                iconUrl: guild.iconURL({ size: 64 }),
                setupComplete: Boolean(cfg?.setupComplete),
                isPlanner: Boolean(cfg && canPlan(member, cfg))
            };
        })
    );

    const guilds = rows.filter(Boolean).sort((a, b) => a.guildName.localeCompare(b.guildName));
    res.json({ guilds });
});

router.put('/timezone', requireUser, async (req, res) => {
    const { timeZone } = req.body || {};
    if (!isValidZone(timeZone)) return res.status(400).json({ error: 'That is not a time zone I know.' });
    await setUserTimeZone(req.user.id, timeZone);
    res.json({ ok: true, timeZone });
});

async function namesIn(guildId, ids) {
    if (!ids.length) return [];
    const guild = client.guilds.cache.get(guildId) || (await client.guilds.fetch(guildId).catch(() => null));
    if (!guild) return [];
    const members = await Promise.all(ids.map((id) => memberOf(guild, id)));
    return members.filter(Boolean).map((m) => m.displayName);
}

async function planRow(plan, userId, names, prefs) {
    const role = planRole(plan, userId);
    if (!role) return null;
    const me = plan.participants.find((p) => p.userId === userId);
    if (plan.status === 'closed' && me?.invited === false && role !== 'host') return null;

    return {
        planId: plan.planId,
        name: plan.name,
        guildName: names.get(plan.guildId) || '',
        status: plan.status,
        start: plan.dateRange?.start ?? null,
        end: plan.dateRange?.end ?? null,
        chosenDate: plan.chosenDate || null,
        chosenTime: plan.chosenTime || null,
        timeZone: safeZone(plan.timeZone),
        repeatWeeks: plan.repeatWeeks || null,
        hosts: await namesIn(plan.guildId, hostIdsOf(plan).filter((id) => id !== userId)),
        ...rowFor(plan, userId, prefs),
        inIt: Boolean(me),
        filledIn: Boolean(me?.confirmed),
        mine: role === 'host'
    };
}

router.get('/plans', requireUser, async (req, res) => {
    const from = today();
    const [live, over] = await Promise.all([
        getActivePlansForUser(req.user.id, from),
        getFinishedPlansForUser(req.user.id, from)
    ]);

    const waitingOn = live.filter((plan) => plan.status === 'collecting' && hostIdsOf(plan).includes(req.user.id));
    const [configs, prefs] = await Promise.all([
        getGuildConfigs([...new Set([...live, ...over].map((plan) => plan.guildId))]),
        getPlanningPrefs([...new Set([req.user.id, ...waitingOn.flatMap((plan) => plan.participants.map((p) => p.userId))])])
    ]);
    const names = new Map(configs.map((cfg) => [cfg.guildId, cfg.guildName]));
    const rows = (plans) => Promise.all(plans.map((plan) => planRow(plan, req.user.id, names, prefs)));
    const [plans, past] = await Promise.all([rows(live), rows(over)]);

    res.json({
        plans: plans.filter(Boolean),
        past: past.filter(Boolean)
    });
});

export default router;
