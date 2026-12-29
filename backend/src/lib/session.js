import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { isMongoReady } from '../db/mongo.js';
import { getTokenVersion } from '../db/users.js';

const COOKIE = 'sid';
const MAX_AGE_DAYS = 30;
const MAX_AGE_MS = MAX_AGE_DAYS * 24 * 60 * 60 * 1000;

const secure = config.baseUrl.startsWith('https');

export function issueSession(res, user, tokenVersion = 0) {
    const token = jwt.sign(
        { uid: user.id, username: user.username, displayName: user.displayName, avatar: user.avatar, tv: tokenVersion },
        config.sessionSecret,
        { expiresIn: `${MAX_AGE_DAYS}d` }
    );
    res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure, maxAge: MAX_AGE_MS });
}

export function clearSession(res) {
    res.clearCookie(COOKIE, { httpOnly: true, sameSite: 'lax', secure });
}

function readToken(req) {
    const token = req.cookies?.[COOKIE];
    if (!token) return null;
    try {
        return jwt.verify(token, config.sessionSecret);
    } catch {
        return null;
    }
}

//A cookie signed in practice mode carries the planner in real, and can last MAX_AGE_DAYS
function asUser(p) {
    const who = p.real ?? { id: p.uid, username: p.username, displayName: p.displayName, avatar: p.avatar };
    return { id: who.id, username: who.username, displayName: who.displayName, avatar: who.avatar };
}

export function getSessionUser(req) {
    const p = readToken(req);
    return p ? asUser(p) : null;
}

//Cleanup deletes people who share no server with the bot, so having no record is not a logout
export async function loadSessionUser(req) {
    const p = readToken(req);
    if (!p) return null;
    const user = asUser(p);
    if (!isMongoReady()) return user;

    const current = await getTokenVersion(user.id);
    if (current !== null && current !== (p.tv || 0)) return null;
    return user;
}

export async function requireUser(req, res, next) {
    const user = await loadSessionUser(req);
    if (!user) return res.status(401).json({ error: 'You need to log in first.' });
    req.user = user;
    next();
}
