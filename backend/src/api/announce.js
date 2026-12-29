import { getPlan } from '../db/plans/index.js';

const queues = new Map();

//Discord takes a round trip per person, so this runs after the response or a big plan times out
export function announceAfter(planId, label, run, { cancel = false } = {}) {
    const turn = (queues.get(planId) || Promise.resolve())
        .then(async () => {
            const plan = await getPlan(planId);
            if (!plan || (plan.status === 'cancelled' && !cancel)) return;
            return run(plan);
        })
        .catch((err) => console.error(`[plans] ${label} failed:`, err));

    queues.set(planId, turn);
    turn.then(() => {
        if (queues.get(planId) === turn) queues.delete(planId);
    });
    return turn;
}
