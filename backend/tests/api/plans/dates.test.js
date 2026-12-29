import { describe, it, expect, beforeEach, vi } from 'vitest';
import { session, plans, guest, plan, ahead, inWindow, post } from './server.js';
import * as db from '../../../src/db/plans/index.js';
import { answersMoved } from '../../../src/bot/plans/index.js';
import { addAnswered, setCoveredUntil, getPlanningPrefs } from '../../../src/db/users.js';

describe('times and days on the plan clock', () => {
    it('refuses a time that is not one', async () => {
        const res = await post('/ab12cd34ef/choose', { date: inWindow, time: '25:99' });
        expect(res.status).toBe(400);
        expect((await res.json()).error).toMatch(/between 00:00 and 23:59/);
        expect(db.setPlanChosen).not.toHaveBeenCalled();
    });

    //1pm UTC on the 26th, which is the 27th in Auckland and still the 26th nearly everywhere else
    it('reads today as the date where the server is when the day is picked off the grid', async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-09-26T13:00:00Z'));
        try {
            const on = (timeZone) => plans.set('ab12cd34ef', plan({ timeZone, dateRange: { start: '2026-09-20', end: '2026-10-10' } }));

            on('Pacific/Auckland');
            const there = await post('/ab12cd34ef/choose', { date: '2026-09-26' });
            expect(there.status).toBe(400);
            expect((await there.json()).error).toMatch(/in the past/);
            expect(db.setPlanChosen).not.toHaveBeenCalled();

            on('Europe/London');
            const here = await post('/ab12cd34ef/choose', { date: '2026-09-26' });
            expect(here.status).toBe(200);
        } finally {
            vi.useRealTimers();
        }
    });
});

describe('saving dates on the plan page', () => {
    beforeEach(() => (session.user = guest));

    //What answers every other plan over the same days, pinned weekdays and all
    it('records the plan window as answered', async () => {
        plans.set('ab12cd34ef', plan({ allowedWeekdays: [0, 6] }));
        db.confirmParticipant.mockResolvedValueOnce(plans.get('ab12cd34ef'));

        const res = await post('/ab12cd34ef/availability', { days: [] });

        expect(res.status).toBe(200);
        expect(addAnswered).toHaveBeenCalledWith('guest', { start: ahead(1), end: ahead(14), allowedWeekdays: [0, 6] });
    });

    it('saves the date their calendar answers up to, and clears it when told to', async () => {
        db.confirmParticipant.mockResolvedValue(plans.get('ab12cd34ef'));

        await post('/ab12cd34ef/availability', { days: [], coveredUntil: ahead(30) });
        expect(setCoveredUntil).toHaveBeenLastCalledWith('guest', ahead(30));

        await post('/ab12cd34ef/availability', { days: [], coveredUntil: null });
        expect(setCoveredUntil).toHaveBeenLastCalledWith('guest', null);
    });

    //A page from before the field sends none, and must not wipe the one they have
    it('leaves it alone when the save says nothing about it', async () => {
        db.confirmParticipant.mockResolvedValueOnce(plans.get('ab12cd34ef'));
        await post('/ab12cd34ef/availability', { days: [], sureUntil: ahead(30), autoConfirm: true });
        expect(setCoveredUntil).not.toHaveBeenCalled();
    });

    it('names the other plans the save answered, and never this one', async () => {
        const other = plan({ planId: 'zz98yx76wv', name: 'Pub quiz', dateRange: { start: ahead(3), end: ahead(5) } });
        db.getCollectingPlansForUser.mockResolvedValueOnce([plans.get('ab12cd34ef'), other]);
        getPlanningPrefs.mockResolvedValueOnce({}).mockResolvedValueOnce({ guest: { coveredUntil: ahead(20), answered: [], timeZone: 'Europe/London' } });
        db.confirmParticipant.mockResolvedValueOnce(plans.get('ab12cd34ef'));

        const body = await (await post('/ab12cd34ef/availability', { days: [], coveredUntil: ahead(20) })).json();
        expect(body.answers).toEqual([{ planId: 'zz98yx76wv', name: 'Pub quiz' }]);
    });

    //Every card they hold says how much is left, and a plan it finished may now be all in
    it('brings this plan and every other one they are finding a day for up to date', async () => {
        db.getCollectingPlansForUser.mockResolvedValueOnce([plans.get('ab12cd34ef'), plan({ planId: 'zz98yx76wv' })]);
        db.confirmParticipant.mockResolvedValueOnce(plans.get('ab12cd34ef'));
        await post('/ab12cd34ef/availability', { days: [] });
        expect(answersMoved).toHaveBeenCalledWith('guest', ['ab12cd34ef', 'zz98yx76wv']);
    });
});
