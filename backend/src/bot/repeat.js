import { getPlan, getPlansDueToRepeat, getPlansNeedingRepair, claimForRepeat, releaseRepeatClaim, createPlan, setPlanChosen, setPlanRepeat, setNeedsRepair, addPlanEvent } from '../db/plans/index.js';
import { getGuildConfig } from '../db/guilds.js';
import { isMongoReady } from '../db/mongo.js';
import { client } from './client.js';
import { canPlan } from './permissions.js';
import { announcePlan, announceSetPlan, syncPlan } from './plans/index.js';
import { shortId } from '../lib/ids.js';
import { today, shiftDate, nextPlanShape } from '../lib/dates.js';
import { safeZone, dayHasPassed } from '../lib/zones.js';
import { hostIdsOf } from '../lib/hosts.js';

const SWEEP_MS = 30 * 60 * 1000;
const FIRST_SWEEP_MS = 60 * 1000;

let timer = null;

//10007 is Unknown Member and 10013 Unknown User. Anything else is Discord failing, not people gone
async function hostsHere(plan) {
    const guild = await client.guilds.fetch(plan.guildId);
    const found = await Promise.all(
        hostIdsOf(plan).map(async (id) => {
            try {
                return guild.members.cache.get(id) || (await guild.members.fetch(id));
            } catch (err) {
                if (err?.code === 10007 || err?.code === 10013) return null;
                throw err;
            }
        })
    );
    return found.filter(Boolean);
}

async function stopRepeat(plan, why) {
    console.warn(`[repeat] ${plan.planId}: ${why}, stopping the repeat`);
    await setPlanRepeat(plan.planId, null);
}

async function whoCarriesOn(plan, cfg) {
    let hosts;
    try {
        hosts = await hostsHere(plan);
    } catch (err) {
        //10004 is Unknown Guild
        if (err?.code === 10004) await stopRepeat(plan, `no longer in server ${plan.guildId}`);
        else console.warn(`[repeat] ${plan.planId}: could not check who runs it, leaving it for the next sweep:`, err.message);
        return null;
    }
    if (!hosts.some((m) => canPlan(m, cfg))) {
        await stopRepeat(plan, 'nobody who runs it can start plans');
        await addPlanEvent(plan.planId, { type: 'repeatended', by: plan.createdBy, byName: '' }).catch(() => {});
        return null;
    }
    return hosts;
}

async function makeNext(plan, nextId, { cfg, hosts, shape }) {
    try {
        return await createPlan({
            planId: nextId,
            guildId: plan.guildId,
            name: plan.name,
            description: plan.description,
            createdBy: plan.createdBy,
            hostIds: hosts.map((m) => m.id),
            actorName: (plan.history || []).find((e) => e.type === 'created')?.byName || '',
            dateRange: shape.dateRange,
            participantIds: plan.participants.map((p) => p.userId),
            allowedWeekdays: plan.allowedWeekdays || null,
            isPublic: Boolean(plan.isPublic),
            timeZone: safeZone(cfg.timeZone),
            repeatWeeks: plan.repeatWeeks,
            repeatBy: plan.repeatBy || null,
            repeatedFrom: plan.planId
        });
    } catch (err) {
        //An insert can throw after it landed, so the claim goes only once the plan is known not to exist
        console.error(`[repeat] ${plan.planId} failed:`, err);
        if (await getPlan(nextId).catch(() => null)) await setNeedsRepair(nextId, true).catch(() => {});
        else await releaseRepeatClaim(plan.planId).catch(() => {});
        return null;
    }
}

async function repeatOne(plan) {
    const cfg = await getGuildConfig(plan.guildId);
    if (!cfg?.setupComplete || !cfg.plansChannelId) {
        await stopRepeat(plan, `server ${plan.guildId} has no working setup`);
        return false;
    }
    if (!plan.participants.length) {
        await stopRepeat(plan, 'nobody left on the guest list');
        return false;
    }
    const shape = nextPlanShape(plan);
    if (!shape) {
        await stopRepeat(plan, 'no date left in the series');
        return false;
    }
    const hosts = await whoCarriesOn(plan, cfg);
    if (!hosts) return false;

    const nextId = shortId(10);
    if (!(await claimForRepeat(plan.planId, nextId))) return false;
    const next = await makeNext(plan, nextId, { cfg, hosts, shape });
    if (!next) return false;

    await addPlanEvent(plan.planId, { type: 'repeated', by: plan.createdBy, byName: '', planId: nextId }).catch(() => {});

    try {
        const set = await setPlanChosen(next.planId, shape.chosen.date, shape.chosen.time, shape.chosen.note);
        await announceSetPlan(set, cfg, '');
    } catch (err) {
        console.error(`[repeat] ${nextId} was made but not announced, repairing it next sweep:`, err);
        await setNeedsRepair(nextId, true).catch(() => {});
    }

    console.log(`[repeat] ${plan.planId} came round again as ${nextId}`);
    return true;
}

async function repairOne(plan) {
    const cfg = await getGuildConfig(plan.guildId);
    if (!cfg?.setupComplete || !cfg.plansChannelId) {
        console.warn(`[repeat] ${plan.planId}: server ${plan.guildId} has no working setup, giving up the repair`);
        await setNeedsRepair(plan.planId, false);
        return;
    }

    if (plan.threadId) await syncPlan(plan, { cfg });
    else if (plan.status === 'closed') await announceSetPlan(plan, cfg, '');
    else await announcePlan(plan, cfg, '');

    await setNeedsRepair(plan.planId, false);
    console.log(`[repeat] ${plan.planId} repaired`);
}

export async function sweepRepeats() {
    if (!isMongoReady()) return 0;

    for (const plan of await getPlansNeedingRepair()) {
        await repairOne(plan).catch((err) => console.error(`[repeat] repairing ${plan.planId} failed:`, err));
    }

    const due = await getPlansDueToRepeat(shiftDate(today(), 1));
    let made = 0;
    for (const plan of due) {
        if (!dayHasPassed(plan)) continue;
        if (await repeatOne(plan)) made++;
    }
    return made;
}

export function startRepeats() {
    if (timer) return;
    const run = () => {
        sweepRepeats().catch((err) => console.error('[repeat] sweep failed:', err));
    };
    timer = setTimeout(() => {
        run();
        timer = setInterval(run, SWEEP_MS);
        timer.unref?.();
    }, FIRST_SWEEP_MS);
    timer.unref?.();
}

export function stopRepeats() {
    if (!timer) return;
    clearTimeout(timer);
    clearInterval(timer);
    timer = null;
}
