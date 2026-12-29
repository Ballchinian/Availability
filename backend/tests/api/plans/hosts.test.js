import { describe, it, expect, beforeEach } from 'vitest';
import { session, plans, planner, guest, stranger, serverOf, asPlanner, asMember, plan, get, post, runQueued } from './server.js';
import * as db from '../../../src/db/plans/index.js';
import { addHostToThread } from '../../../src/bot/plans/index.js';
import { listMembers } from '../../../src/lib/members.js';

//Adding people to a running plan needs the list, and whoever runs it may hold no planner role
describe('the member list for a plan', () => {
    it('goes to whoever runs it, planner role or not', async () => {
        session.ctx = asMember;
        const res = await get('/ab12cd34ef/members');
        expect(res.status).toBe(200);
        expect((await res.json()).members).toEqual([{ id: 'guest', username: 'bo', displayName: 'Bo', avatarUrl: '' }]);
        expect(listMembers).toHaveBeenCalledWith(asMember.guild);
    });

    it('is kept from a guest, and from a planner who does not run it', async () => {
        session.user = guest;
        expect((await get('/ab12cd34ef/members')).status).toBe(403);
        session.user = stranger;
        expect((await get('/ab12cd34ef/members')).status).toBe(403);
        expect(listMembers).not.toHaveBeenCalled();
    });

    it('says so when Discord will not hand the list over', async () => {
        listMembers.mockRejectedValueOnce(new Error('rate limited'));
        const res = await get('/ab12cd34ef/members');
        expect(res.status).toBe(500);
        expect((await res.json()).error).toMatch(/member list/);
    });
});

/*
    Taking a plan on. Ali made this one and has left the server, so nobody runs it. Cass
    has nothing to do with it but holds the planner role.
*/
describe('taking a plan on', () => {
    const orphaned = { ...asPlanner, guild: serverOf('guest', 'stranger'), member: { displayName: 'Cass' } };

    beforeEach(() => {
        session.user = stranger;
        session.ctx = orphaned;
    });

    it('lets a planner take on a plan nobody is left running, and writes it into the history', async () => {
        const res = await post('/ab12cd34ef/takeon');

        expect(res.status).toBe(200);
        //Ali comes off the list, having left
        expect(db.addHost).toHaveBeenCalledWith('ab12cd34ef', 'stranger', ['planner'], expect.objectContaining({ id: 'stranger' }));
        expect(db.addPlanEvent).toHaveBeenCalledWith('ab12cd34ef', { type: 'tookon', by: 'stranger', byName: 'Cass' });
    });

    it('puts them in the plan thread', async () => {
        await post('/ab12cd34ef/takeon');
        await runQueued();
        expect(addHostToThread).toHaveBeenCalledWith(expect.objectContaining({ planId: 'ab12cd34ef' }), 'stranger');
    });

    it('refuses a planner while someone who runs it is still in the server', async () => {
        session.ctx = { ...orphaned, guild: serverOf('planner', 'stranger') };
        const res = await post('/ab12cd34ef/takeon');
        expect(res.status).toBe(403);
        expect(db.addHost).not.toHaveBeenCalled();
    });

    it('takes the planner role', async () => {
        session.ctx = { ...orphaned, isPlanner: false };
        expect((await post('/ab12cd34ef/takeon')).status).toBe(403);
        expect(db.addHost).not.toHaveBeenCalled();
    });

    //The way in on a plan being misused, so it waits on nobody leaving
    it('lets someone who can manage the server step in on any plan, and leaves whoever runs it on the list', async () => {
        session.ctx = { ...orphaned, isPlanner: false, canManage: true, guild: serverOf('planner', 'stranger') };
        expect((await post('/ab12cd34ef/takeon')).status).toBe(200);
        expect(db.addHost).toHaveBeenCalledWith('ab12cd34ef', 'stranger', [], expect.objectContaining({ id: 'stranger' }));
    });

    it('says yes again to someone who already runs it, and writes nothing', async () => {
        session.user = planner;
        session.ctx = asPlanner;
        expect((await post('/ab12cd34ef/takeon')).status).toBe(200);
        expect(db.addHost).not.toHaveBeenCalled();
        expect(db.addPlanEvent).not.toHaveBeenCalled();
    });

    it('refuses a plan that is over', async () => {
        plans.set('ab12cd34ef', plan({ status: 'cancelled' }));
        expect((await post('/ab12cd34ef/takeon')).status).toBe(409);
        expect(db.addHost).not.toHaveBeenCalled();
    });

    //A stranger who cannot take it on learns nothing about it, called off or not
    it('turns away someone who could not take it on before saying the plan is over', async () => {
        plans.set('ab12cd34ef', plan({ status: 'cancelled' }));
        session.ctx = { ...orphaned, isPlanner: false };
        expect((await post('/ab12cd34ef/takeon')).status).toBe(403);
    });

    describe('on the overview', () => {
        const read = async () => (await get('/ab12cd34ef/compare')).json();

        it('is offered to a planner who is not on the plan, with the name and nothing else of it', async () => {
            const body = await read();
            expect(body).toEqual({ plan: { planId: 'ab12cd34ef', name: 'Board games', guildName: 'The server' }, role: null, canTakeOn: true, hosts: [] });
        });

        it('is offered to a guest who is a planner, on top of what a guest sees', async () => {
            session.user = guest;
            const body = await read();
            expect(body).toMatchObject({ role: 'guest', canTakeOn: true, hosts: [] });
            expect(body.participants).toHaveLength(1);
        });

        it('is not offered while someone still runs it, or to whoever does', async () => {
            session.ctx = { ...orphaned, guild: serverOf('planner', 'guest', 'stranger') };
            expect((await get('/ab12cd34ef/compare')).status).toBe(403);

            session.user = guest;
            expect(await read()).toMatchObject({ canTakeOn: false, hosts: ['PLANNER'] });

            session.user = planner;
            expect(await read()).toMatchObject({ role: 'host', canTakeOn: false });
        });

        it('names who runs it to someone stepping in with manage server', async () => {
            session.ctx = { ...orphaned, isPlanner: false, canManage: true, guild: serverOf('planner', 'stranger') };
            expect(await read()).toMatchObject({ role: null, canTakeOn: true, hosts: ['PLANNER'] });
        });
    });
});
