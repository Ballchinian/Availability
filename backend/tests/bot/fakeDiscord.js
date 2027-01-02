import { Collection, PermissionFlagsBits, PermissionsBitField } from 'discord.js';

export const PLANNER_ROLE = 'planners';
export const names = {};
export const planners = new Set();
export const messages = new Map();
export const sent = [];
export const inThread = [];
let made = 0;

const unknown = (code, what) => Object.assign(new Error(`Unknown ${what}`), { code });
const asPayload = (payload) => (typeof payload === 'string' ? { content: payload } : payload);

function checked(payload) {
    if (payload.content?.length > 2000) throw Object.assign(new Error('Invalid Form Body'), { code: 50035 });
    return payload;
}

const handle = (id) => ({
    id,
    pin: async () => {},
    edit: async (payload) => edit(id, payload),
    delete: async () => {
        if (!messages.delete(id)) throw unknown(10008, 'Message');
    }
});

export function put(id, where, payload = {}) {
    messages.set(id, { content: '', components: [], ...checked(asPayload(payload)), id, where });
    return handle(id);
}

export function edit(id, payload) {
    if (!messages.has(id)) throw unknown(10008, 'Message');
    Object.assign(messages.get(id), checked(asPayload(payload)));
    return handle(id);
}

const channelAt = (where) => ({
    id: where,
    send: async (payload) => {
        const message = put(`new${++made}`, where, payload);
        sent.push({ ...messages.get(message.id) });
        return message;
    },
    messages: {
        fetch: async (id) => {
            if (messages.get(id)?.where !== where) throw unknown(10008, 'Message');
            return handle(id);
        }
    }
});

const thread = {
    ...channelAt('t1'),
    name: 'Camping',
    archived: false,
    parentId: 'c1',
    members: {
        add: async (id) => inThread.push(id),
        remove: async (id) => inThread.splice(0, inThread.length, ...inThread.filter((m) => m !== id))
    },
    setName: async () => {},
    setArchived: async () => {}
};

const plansChannel = { ...channelAt('c1'), threads: { create: async () => thread } };

export const memberOf = (id) => ({
    id,
    displayName: names[id],
    displayAvatarURL: () => '',
    user: { id, username: id, bot: false },
    permissions: new PermissionsBitField(PermissionFlagsBits.SendMessages),
    roles: { cache: new Collection(planners.has(id) ? [[PLANNER_ROLE, { id: PLANNER_ROLE }]] : []) }
});

export const guild = {
    id: 'g1',
    name: 'The server',
    members: {
        cache: new Map(),
        fetch: async (id) => {
            if (!names[id]) throw unknown(10007, 'Member');
            return memberOf(id);
        }
    },
    channels: { cache: new Map([['c1', plansChannel]]), fetch: async () => plansChannel }
};

export const client = {
    user: { id: 'bot' },
    guilds: { cache: new Map([['g1', guild]]), fetch: async () => guild },
    channels: {
        fetch: async (id) => {
            if (id !== 't1') throw unknown(10003, 'Channel');
            return thread;
        }
    },
    users: { fetch: async (id) => ({ id, send: channelAt(`dm ${id}`).send, createDM: async () => channelAt(`dm ${id}`) }) }
};

export function clearDiscord() {
    for (const id of Object.keys(names)) delete names[id];
    Object.assign(names, { ali: 'Ali', bo: 'Bo', cy: 'Cy', di: 'Di', eve: 'Eve' });
    planners.clear();
    planners.add('ali');
    messages.clear();
    sent.length = 0;
    inThread.length = 0;
}
