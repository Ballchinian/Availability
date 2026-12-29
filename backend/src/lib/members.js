import { fanOut } from './fanout.js';

export async function memberOf(guild, id) {
    if (typeof id !== 'string') return null;
    return guild.members.fetch(id).catch(() => null);
}

export async function realMembers(guild, given) {
    //members.fetch reads an object as options, and an empty one asks for the whole server
    const ids = [...new Set(given)].filter((id) => typeof id === 'string');
    const kept = new Array(ids.length).fill(null);

    await fanOut(ids, async (id, i) => {
        const member = guild.members.cache.get(id) || (await guild.members.fetch(id).catch(() => null));
        if (member && !member.user.bot) kept[i] = id;
    });

    return kept.filter(Boolean);
}

export async function namesFor(guild, ids) {
    const names = {};
    await fanOut([...new Set(ids)], async (id) => {
        const member = guild.members.cache.get(id) || (await guild.members.fetch(id).catch(() => null));
        if (member) names[id] = member.displayName;
    });
    return names;
}

const memberCache = new Map();
const memberInFlight = new Map();
const MEMBER_TTL_MS = 60 * 1000;

function shapeMembers(collection) {
    return collection
        .filter((m) => !m.user.bot)
        .map((m) => ({
            id: m.id,
            username: m.user.username,
            displayName: m.displayName,
            avatarUrl: m.displayAvatarURL({ size: 64 })
        }))
        .sort((a, b) => a.displayName.localeCompare(b.displayName));
}

//Discord rate limits the full member fetch hard, and says how long to wait
async function fetchMembersFresh(guild) {
    try {
        return shapeMembers(await guild.members.fetch());
    } catch (err) {
        const retryAfter = err?.data?.retry_after;
        if (!retryAfter) throw err;
        await new Promise((resolve) => setTimeout(resolve, Math.min(retryAfter * 1000 + 250, 12000)));
        return shapeMembers(await guild.members.fetch());
    }
}

export async function listMembers(guild) {
    const cached = memberCache.get(guild.id);
    if (cached && Date.now() - cached.at < MEMBER_TTL_MS) return cached.list;

    //With the GuildMembers intent a small server arrives fully cached
    if (guild.members.cache.size > 0 && guild.members.cache.size >= guild.memberCount) {
        const list = shapeMembers(guild.members.cache);
        memberCache.set(guild.id, { at: Date.now(), list });
        return list;
    }

    if (memberInFlight.has(guild.id)) return memberInFlight.get(guild.id);

    const work = (async () => {
        try {
            const list = await fetchMembersFresh(guild);
            memberCache.set(guild.id, { at: Date.now(), list });
            return list;
        } catch (err) {
            if (cached) return cached.list;
            if (guild.members.cache.size > 1) return shapeMembers(guild.members.cache);
            throw err;
        }
    })();

    memberInFlight.set(guild.id, work);
    try {
        return await work;
    } finally {
        memberInFlight.delete(guild.id);
    }
}
