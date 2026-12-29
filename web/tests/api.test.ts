import { describe, it, expect, vi, afterEach } from 'vitest';
import { api, ApiError, errorText, isAuthError, planMembers } from '../src/site/api.js';

const reply = (status: number, body: unknown) =>
    vi.stubGlobal('fetch', async () => ({
        ok: status >= 200 && status < 300,
        status,
        statusText: 'Whatever',
        headers: { get: () => 'application/json' },
        json: async () => body
    }));

afterEach(() => vi.unstubAllGlobals());

describe('isAuthError', () => {
    it('is the logged out and the not allowed', () => {
        expect(isAuthError(new ApiError('gone', 401))).toBe(true);
        expect(isAuthError(new ApiError('not yours', 403))).toBe(true);
    });

    it('is nothing else, including the ones that read like a refusal', () => {
        for (const status of [400, 404, 409, 429, 500]) {
            expect(isAuthError(new ApiError('no', status))).toBe(false);
        }
    });

    it('is not fooled by a plain error or a thrown string', () => {
        expect(isAuthError(new Error('gone'))).toBe(false);
        expect(isAuthError('401')).toBe(false);
        expect(isAuthError(null)).toBe(false);
    });
});

describe('api', () => {
    it('throws the status alongside the message the server sent', async () => {
        reply(403, { error: 'You need the planner role.' });
        const err = (await api('/plans/x/compare').catch((e) => e)) as ApiError;
        expect(err).toBeInstanceOf(ApiError);
        expect(err.status).toBe(403);
        expect(err.message).toBe('You need the planner role.');
        expect(isAuthError(err)).toBe(true);
    });

    it('hands the body back when it worked', async () => {
        reply(200, { ok: true });
        expect(await api('/me')).toEqual({ ok: true });
    });
});

describe('the member list for a plan', () => {
    const ann = { id: 'a', username: 'ann', displayName: 'Ann', avatarUrl: '' };
    const server = (answers: Record<string, [number, unknown]>) => {
        const asked: string[] = [];
        vi.stubGlobal('fetch', async (url: string) => {
            asked.push(url);
            const [status, body] = answers[url] ?? [500, { error: 'not stubbed' }];
            return { ok: status === 200, status, statusText: 'Whatever', headers: { get: () => 'application/json' }, json: async () => body };
        });
        return asked;
    };

    it('is asked for through the plan', async () => {
        const asked = server({ '/api/plans/p1/members': [200, { members: [ann] }] });
        expect(await planMembers('p1', 'g1')).toEqual([ann]);
        expect(asked).toEqual(['/api/plans/p1/members']);
    });

    it('falls back to the server list on a backend from before that route', async () => {
        const asked = server({
            '/api/plans/p1/members': [404, { error: 'No such endpoint.' }],
            '/api/guilds/g1/members': [200, { members: [ann] }]
        });
        expect(await planMembers('p1', 'g1')).toEqual([ann]);
        expect(asked).toEqual(['/api/plans/p1/members', '/api/guilds/g1/members']);
    });

    it('passes a refusal on rather than trying the other way round it', async () => {
        const asked = server({ '/api/plans/p1/members': [403, { error: 'Only whoever runs this plan can do that.' }] });
        const err = await planMembers('p1', 'g1').catch((e) => e);
        expect(errorText(err)).toBe('Only whoever runs this plan can do that.');
        expect(asked).toHaveLength(1);
    });
});
