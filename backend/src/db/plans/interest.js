import { col, collections } from '../mongo.js';
import { getPlan } from './find.js';
import { freshParticipant } from './people.js';
import { setPlanChosen } from './day.js';
import { moved } from './rev.js';

function startingOver(plan, userId) {
    const was = plan.participants.find((p) => p.userId === userId);
    return { ...freshParticipant(userId), ...(was && { cardMessageId: was.cardMessageId, dmsClosed: was.dmsClosed }) };
}

export async function setMade(plan, form, by = null) {
    const { planId } = plan;
    const repeatWeeks = (form.set && form.repeatWeeks) || null;
    const res = await col(collections.plans).updateOne(
        { planId, status: 'interest' },
        moved({
            $set: {
                status: 'collecting',
                fromInterest: true,
                name: form.name,
                description: form.description,
                hostIds: form.hostIds,
                participants: form.participantIds.map((id) => startingOver(plan, id)),
                dateRange: form.set ? { start: form.date, end: form.date } : form.window,
                allowedWeekdays: form.allowedWeekdays || null,
                timeOfDay: form.timeOfDay || 'any',
                repeatWeeks,
                repeatBy: repeatWeeks ? by : null
            }
        }, by)
    );
    if (!res.matchedCount) return null;
    return form.set ? setPlanChosen(planId, form.date, form.time, null, by) : getPlan(planId);
}
