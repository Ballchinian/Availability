import 'dotenv/config';
import { safeZone } from '../../shared/zones.js';

//The Netlify domain people visit. The Railway one behind it breaks every link the bot posts
const baseUrl = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');

const DEFAULT_SESSION_SECRET = 'dev-secret-change-me';

export const config = {
    port: Number(process.env.PORT) || 3000,
    baseUrl,

    mongoUri: process.env.MONGODB_URI || '',
    mongoDb: process.env.MONGODB_DB || 'availability',

    discord: {
        token: process.env.DISCORD_BOT_TOKEN || '',
        clientId: process.env.DISCORD_CLIENT_ID || '',
        clientSecret: process.env.DISCORD_CLIENT_SECRET || '',
        redirectUri: process.env.DISCORD_OAUTH_REDIRECT || `${baseUrl}/api/auth/callback`,
        //Discord shows one server's commands at once, and can take an hour over global ones
        devGuildId: process.env.DISCORD_DEV_GUILD_ID || ''
    },

    sessionSecret: process.env.SESSION_SECRET || DEFAULT_SESSION_SECRET,

    corsOrigin: process.env.CORS_ORIGIN || baseUrl,

    defaultTimeZone: safeZone(process.env.DEFAULT_TIME_ZONE, 'Europe/London'),

    //Live sits behind two proxies, Netlify and then Railway
    trustProxy: Number(process.env.TRUST_PROXY ?? 2)
};

export function missingConfig() {
    const gaps = [];
    if (!config.mongoUri) gaps.push('MONGODB_URI');
    if (!config.discord.token) gaps.push('DISCORD_BOT_TOKEN');
    if (!config.discord.clientId) gaps.push('DISCORD_CLIENT_ID');
    if (!config.discord.clientSecret) gaps.push('DISCORD_CLIENT_SECRET');
    if (config.sessionSecret === DEFAULT_SESSION_SECRET) gaps.push('SESSION_SECRET (using insecure default)');
    if (process.env.DEFAULT_TIME_ZONE && process.env.DEFAULT_TIME_ZONE !== config.defaultTimeZone) {
        gaps.push(`DEFAULT_TIME_ZONE (${process.env.DEFAULT_TIME_ZONE} is not a zone, using ${config.defaultTimeZone})`);
    }
    return gaps;
}

export function fatalConfig() {
    if (process.env.NODE_ENV !== 'production') return null;
    if (config.sessionSecret === DEFAULT_SESSION_SECRET) {
        return 'SESSION_SECRET is still the built in default, which anyone could forge a login with. Set a long random value.';
    }
    if (!baseUrl.startsWith('https://')) {
        return `BASE_URL is ${baseUrl}, which is not https, so sessions would travel unprotected and the bot would post links there. Set it to the public https domain.`;
    }
    return null;
}
