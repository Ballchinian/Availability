import { col, collections } from '../mongo.js';
import { getPlan } from './find.js';
import { moved } from './rev.js';

export async function setPlanRepeat(planId, repeatWeeks) {
    const set = repeatWeeks ? { repeatWeeks } : { repeatWeeks: null, repeatBy: null };
    await col(collections.plans).updateOne({ planId }, moved({ $set: set }));
    return getPlan(planId);
}

export async function getPlansDueToRepeat(beforeDate, limit = 25) {
    return col(collections.plans)
        //$gt: 0 matches the partial index behind this exactly
        .find({
            repeatWeeks: { $gt: 0 },
            repeatedInto: null,
            status: 'closed',
            chosenDate: { $ne: null, $lt: beforeDate }
        })
        .sort({ chosenDate: 1 })
        .limit(limit)
        .toArray();
}

export async function claimForRepeat(planId, nextPlanId) {
    const res = await col(collections.plans).updateOne(
        { planId, repeatedInto: null },
        { $set: { repeatedInto: nextPlanId } }
    );
    return res.modifiedCount === 1;
}

export async function releaseRepeatClaim(planId) {
    await col(collections.plans).updateOne({ planId }, { $set: { repeatedInto: null } });
}

export async function setNeedsRepair(planId, needsRepair) {
    await col(collections.plans).updateOne({ planId }, needsRepair ? { $set: { needsRepair: true } } : { $unset: { needsRepair: '' } });
}

export async function getPlansNeedingRepair(limit = 25) {
    return col(collections.plans).find({ needsRepair: true }).limit(limit).toArray();
}
