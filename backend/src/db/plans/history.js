import { col, collections } from '../mongo.js';

const HISTORY_LIMIT = 100;

export async function addPlanEvent(planId, event) {
    await col(collections.plans).updateOne(
        { planId },
        { $push: { history: { $each: [{ ...event, at: new Date() }], $slice: -HISTORY_LIMIT } } }
    );
}
