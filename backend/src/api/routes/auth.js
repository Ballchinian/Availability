import { Router } from 'express';
import crypto from 'crypto';
import { config } from '../../config.js';
import { buildAuthorizeUrl, exchangeCode, fetchDiscordUser } from '../../lib/discordOauth.js';
import { issueSession, clearSession, getSessionUser, loadSessionUser } from '../../lib/session.js';
import { upsertUser, setUserGuilds, revokeSessions } from '../../db/users.js';
import { computeUserGuilds } from '../../bot/cleanup.js';
import { ipLimit } from '../../lib/iplimit.js';

const router = Router();

const STATE_COOKIE = 'oauth_state';
const stateSecure = config.baseUrl.startsWith('https');

const limitLogin = ipLimit({
    limit: 60,
    windowMs: 10 * 60 * 1000,
    message: 'That is a lot of login attempts from one place. Give it ten minutes and try again.'
});

function makeState(returnTo) {
    const nonce = crypto.randomBytes(16).toString('hex');
    const state = Buffer.from(JSON.stringify({ n: nonce, r: returnTo })).toString('base64url');
    return { nonce, state };
}

function parseState(state) {
    try {
        return JSON.parse(Buffer.from(String(state), 'base64url').toString());
    } catch {
        return null;
    }
}

function safePath(p) {
    return typeof p === 'string' && p.startsWith('/') ? p : '/';
}

router.get('/login', limitLogin, (req, res) => {
    const returnTo = safePath(req.query.returnTo);
    const { nonce, state } = makeState(returnTo);
    res.cookie(STATE_COOKIE, nonce, { httpOnly: true, sameSite: 'lax', secure: stateSecure, maxAge: 10 * 60 * 1000 });
    res.redirect(buildAuthorizeUrl(state));
});

router.get('/callback', limitLogin, async (req, res) => {
    const { code, state } = req.query;
    const parsed = parseState(state);
    const cookieNonce = req.cookies?.[STATE_COOKIE];
    res.clearCookie(STATE_COOKIE, { httpOnly: true, sameSite: 'lax', secure: stateSecure });

    if (!code || !parsed || !cookieNonce || parsed.n !== cookieNonce) {
        return res.status(400).send('Login did not go through. Head back and try again.');
    }

    try {
        const tokens = await exchangeCode(code);
        const user = await fetchDiscordUser(tokens.access_token);

        let tokenVersion = 0;
        try {
            const row = await upsertUser(user);
            tokenVersion = row?.tokenVersion || 0;
            await setUserGuilds(user.id, await computeUserGuilds(user.id));
        } catch (err) {
            console.warn('[auth] could not save user:', err.message);
        }

        issueSession(res, user, tokenVersion);
        res.redirect(`${config.baseUrl}/#${safePath(parsed.r)}`);
    } catch (err) {
        console.error('[auth] callback failed:', err);
        res.status(500).send('Login did not go through. Head back and try again.');
    }
});

router.post('/logout', async (req, res) => {
    const user = getSessionUser(req);
    clearSession(res);

    if (user) {
        try {
            await revokeSessions(user.id);
        } catch (err) {
            console.warn('[auth] could not revoke sessions:', err.message);
        }
    }

    res.json({ ok: true });
});

router.get('/me', async (req, res) => {
    res.json({ user: await loadSessionUser(req) });
});

export default router;
