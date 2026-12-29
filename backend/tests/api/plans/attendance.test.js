import { describe, it, expect, beforeEach } from 'vitest';
import { plans, plan, inWindow, post } from './server.js';
import * as db from '../../../src/db/plans/index.js';
import { announceAfter } from '../../../src/api/announce.js';
import { applyAttendanceMove, askAgain } from '../../../src/bot/plans/index.js';

describe('asking one person again', () => {
    const queue = () => announceAfter.mockImplementationOnce(async (planId, label, run) => run(plans.get(planId)));

    beforeEach(() =>
        plans.set('ab12cd34ef', plan({ participants: [{ userId: 'ann', in: true }, { userId: 'di', in: null }, { userId: 'cy', in: false }] }))
    );

    //Their calendar stops answering, so they go over their dates again
    it('sends back someone in, and DMs them', async () => {
        queue();
        askAgain.mockResolvedValueOnce(true);
        const res = await post('/ab12cd34ef/askagain', { userId: 'ann' });

        expect(await res.json()).toEqual({ ok: true, dm: true });
        expect(db.setAskedAgain).toHaveBeenCalledWith('ab12cd34ef', 'ann', expect.objectContaining({ byName: 'Ali', was: { in: true } }));
        expect(askAgain).toHaveBeenCalledWith(expect.objectContaining({ planId: 'ab12cd34ef' }), 'ann', 'Ali');
    });

    it('asks someone who has not said without sending them back', async () => {
        const res = await post('/ab12cd34ef/askagain', { userId: 'di' });
        expect(await res.json()).toEqual({ ok: true, dm: false });
        expect(db.setAskedAgain).toHaveBeenCalledWith('ab12cd34ef', 'di', null);
    });

    it('never DMs someone who said it was not for them', async () => {
        const res = await post('/ab12cd34ef/askagain', { userId: 'cy' });
        expect(res.status).toBe(400);
        expect(db.setAskedAgain).not.toHaveBeenCalled();
    });

    it('asks each person once a day at most', async () => {
        plans.set('ab12cd34ef', plan({ participants: [{ userId: 'ann', in: true, askedAgainAt: new Date(Date.now() - 3 * 3600000) }] }));
        const res = await post('/ab12cd34ef/askagain', { userId: 'ann' });
        expect(res.status).toBe(429);
        expect((await res.json()).error).toMatch(/in 21 hours/);
    });

    it('points a set day at the board', async () => {
        plans.set('ab12cd34ef', plan({ status: 'closed', chosenDate: inWindow, participants: [{ userId: 'ann', in: true }] }));
        const res = await post('/ab12cd34ef/askagain', { userId: 'ann' });
        expect(res.status).toBe(409);
    });
});

describe('the attendance board', () => {
    const set = (participants) =>
        plans.set('ab12cd34ef', plan({ status: 'closed', chosenDate: inWindow, probeActive: true, participants }));
    //The queue run for real, so the route sees what the announcement handed back
    const queue = () => announceAfter.mockImplementationOnce(async (planId, label, run) => run(plans.get(planId)));

    beforeEach(() => set([{ userId: 'ann', invited: false }, { userId: 'bo', invited: true }]));

    it('invites someone left off the day with no answer, and says the DM landed', async () => {
        queue();
        applyAttendanceMove.mockResolvedValueOnce(true);
        const res = await post('/ab12cd34ef/attendance', { userId: 'ann', status: 'invite' });

        expect(await res.json()).toEqual({ ok: true, dm: true });
        expect(db.setAttendanceOverride).toHaveBeenCalledWith('ab12cd34ef', 'ann', null, { reinvite: true });
        expect(applyAttendanceMove).toHaveBeenCalledWith(expect.objectContaining({ planId: 'ab12cd34ef' }), 'invite', 'ann', 'Ali', { rewrite: false });
    });

    //The queue swallows a failure and hands back nothing
    it('does not claim one when sending it fell over', async () => {
        const res = await post('/ab12cd34ef/attendance', { userId: 'ann', status: 'invite' });
        expect(await res.json()).toEqual({ ok: true, dm: false });
    });

    //A planner's yes standing in for an answer nobody was ever asked for
    it('no longer lets someone in by marking them as coming', async () => {
        const res = await post('/ab12cd34ef/attendance', { userId: 'ann', status: 'coming' });

        expect(res.status).toBe(400);
        expect(db.setAttendanceOverride).not.toHaveBeenCalled();
    });

    it('refuses to invite someone already invited', async () => {
        const res = await post('/ab12cd34ef/attendance', { userId: 'bo', status: 'invite' });

        expect(res.status).toBe(400);
        expect(db.setAttendanceOverride).not.toHaveBeenCalled();
    });

    it('still moves someone invited without inviting anyone', async () => {
        const res = await post('/ab12cd34ef/attendance', { userId: 'bo', status: 'coming' });

        expect(await res.json()).toEqual({ ok: true });
        expect(db.setAttendanceOverride).toHaveBeenCalledWith('ab12cd34ef', 'bo', 'yes', { reinvite: false });
    });

    describe('sending someone back', () => {
        const yes = { vote: 'yes', voteReason: null, votedAt: null, override: null };
        const back = { byName: 'Ali', at: new Date().toISOString(), was: yes };

        it('keeps what they said and clears it, rewriting their card', async () => {
            set([{ userId: 'bo', invited: true, vote: 'yes' }]);
            queue();
            await post('/ab12cd34ef/attendance', { userId: 'bo', status: 'waiting' });

            expect(db.setSentBack).toHaveBeenCalledWith('ab12cd34ef', 'bo', expect.objectContaining({ byName: 'Ali', was: yes }), null);
            expect(applyAttendanceMove.mock.calls[0][4]).toEqual({ rewrite: true });
        });

        it('turns away someone already waiting', async () => {
            const res = await post('/ab12cd34ef/attendance', { userId: 'bo', status: 'waiting' });
            expect(res.status).toBe(400);
            expect(db.setSentBack).not.toHaveBeenCalled();
        });

        it('puts back exactly what they had when moved to the column they left', async () => {
            set([{ userId: 'bo', invited: true, sentBack: back }]);
            await post('/ab12cd34ef/attendance', { userId: 'bo', status: 'coming' });
            expect(db.setSentBack).toHaveBeenCalledWith('ab12cd34ef', 'bo', null, yes);
            expect(db.setAttendanceOverride).not.toHaveBeenCalled();
        });

        //Their own yes stays under the call, so the board can still say what they said
        it('lays the new column over what they had anywhere else', async () => {
            set([{ userId: 'bo', invited: true, sentBack: back }]);
            await post('/ab12cd34ef/attendance', { userId: 'bo', status: 'cant' });
            expect(db.setSentBack).toHaveBeenCalledWith('ab12cd34ef', 'bo', null, { ...yes, override: 'no' });
        });
    });
});
