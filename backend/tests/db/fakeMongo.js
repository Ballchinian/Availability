export const rows = [];

const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date);
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

function reach(value, keys) {
    if (!keys.length) return Array.isArray(value) ? [value, ...value] : [value];
    if (Array.isArray(value)) return value.flatMap((item) => reach(item, keys));
    return reach(value?.[keys[0]], keys.slice(1));
}

const ordered = (check) => (have, want) => have.some((v) => v != null && typeof v === typeof want && check(v, want));
const tests = {
    $eq: (have, want) => have.some((v) => same(v, want)),
    $ne: (have, want) => !have.some((v) => same(v, want)),
    $in: (have, want) => want.some((w) => have.some((v) => same(v, w))),
    $nin: (have, want) => !want.some((w) => have.some((v) => same(v, w))),
    $gt: ordered((a, b) => a > b),
    $gte: ordered((a, b) => a >= b),
    $lt: ordered((a, b) => a < b),
    $lte: ordered((a, b) => a <= b),
    $exists: (have, want) => have.some((v) => v !== undefined) === Boolean(want),
    $size: (have, want) => have.some((v) => Array.isArray(v) && v.length === want),
    $elemMatch: (have, want) => have.some((v) => isPlain(v) && matches(v, want)),
    $not: (have, want) => !holds(have, want)
};

function holds(have, want) {
    const isOperators = isPlain(want) && Object.keys(want).some((k) => k.startsWith('$'));
    if (!isOperators) return tests.$eq(have, want);
    return Object.entries(want).every(([op, value]) => {
        if (!tests[op]) throw new Error(`The fake database has no ${op}`);
        return tests[op](have, value);
    });
}

const groups = {
    $and: (doc, list) => list.every((f) => matches(doc, f)),
    $or: (doc, list) => list.some((f) => matches(doc, f)),
    $nor: (doc, list) => !list.some((f) => matches(doc, f))
};

function matches(doc, filter = {}) {
    return Object.entries(filter).every(([key, want]) => {
        if (groups[key]) return groups[key](doc, want);
        if (key.startsWith('$')) throw new Error(`The fake database has no ${key}`);
        return holds(reach(doc, key.split('.')), want);
    });
}

function picked(list, key, trail, { filter, arrayFilters = [], found }) {
    const every = list.map((_, i) => i);
    if (key === '$[]') return every;
    if (key !== '$') {
        const name = key.slice(2, -1);
        const wanted = arrayFilters.find((f) => Object.keys(f).some((k) => k === name || k.startsWith(`${name}.`)));
        return every.filter((i) => matches({ [name]: list[i] }, wanted));
    }
    if (trail in found) return found[trail];
    const conditions = Object.entries(filter).filter(([k]) => k === trail || k.startsWith(`${trail}.`));
    const at = list.findIndex((item) => conditions.every(([k, want]) => matches({ [trail]: [item] }, { [k]: want })));
    if (at < 0 || !conditions.length) throw new Error(`Nothing in the filter says which of ${trail} to change`);
    return (found[trail] = [at]);
}

function change(target, keys, query, edit, trail = '') {
    const [key, ...rest] = keys;
    const step = (at) => (rest.length ? change(target[at], rest, query, edit, `${trail}.${key}`.replace(/^\./, '')) : edit(target, at));
    if (key.startsWith('$')) return picked(target, key, trail, query).forEach(step);
    if (rest.length) target[key] ??= {};
    step(key);
}

const added = (value) => (isPlain(value) && '$each' in value ? value.$each : [value]);
const edits = {
    $set: (value) => (o, k) => (o[k] = value),
    $unset: () => (o, k) => delete o[k],
    $inc: (value) => (o, k) => (o[k] = (o[k] ?? 0) + value),
    $push: (value) => (o, k) => {
        o[k] = [...(o[k] ?? []), ...added(value)];
        if (value?.$slice < 0) o[k] = o[k].slice(value.$slice);
    },
    $addToSet: (value) => (o, k) => {
        o[k] ??= [];
        for (const item of added(value)) if (!o[k].some((v) => same(v, item))) o[k].push(item);
    },
    $pull: (want) => (o, k) => (o[k] = (o[k] ?? []).filter((item) => !(isPlain(item) ? matches(item, want) : holds([item], want))))
};

function apply(doc, update, query) {
    const before = JSON.stringify(doc);
    const once = { ...query, found: {} };
    for (const [op, fields] of Object.entries(structuredClone(update))) {
        if (op === '$setOnInsert') continue;
        if (!edits[op]) throw new Error(`The fake database has no ${op}`);
        for (const [path, value] of Object.entries(fields)) change(doc, path.split('.'), once, edits[op](value));
    }
    return JSON.stringify(doc) === before ? 0 : 1;
}

function updateWhere(found, filter, update, options) {
    const modifiedCount = found.reduce((n, doc) => n + apply(doc, update, { ...options, filter }), 0);
    return { acknowledged: true, matchedCount: found.length, modifiedCount, upsertedCount: 0 };
}

const all = (filter) => rows.filter((doc) => matches(doc, filter));
const first = (filter) => all(filter).slice(0, 1);

const collection = {
    findOne: async (filter) => structuredClone(first(filter)[0] ?? null),
    find: (filter) => {
        const cursor = { sort: () => cursor, limit: () => cursor, project: () => cursor, toArray: async () => structuredClone(all(filter)) };
        return cursor;
    },
    countDocuments: async (filter) => all(filter).length,
    insertOne: async (doc) => {
        rows.push(structuredClone(doc));
        return { acknowledged: true, insertedId: rows.length };
    },
    updateOne: async (filter, update, options) => updateWhere(first(filter), filter, update, options),
    updateMany: async (filter, update, options) => updateWhere(all(filter), filter, update, options),
    findOneAndUpdate: async (filter, update, options = {}) => {
        const found = first(filter);
        const before = structuredClone(found[0] ?? null);
        updateWhere(found, filter, update, options);
        return options.returnDocument === 'after' ? structuredClone(found[0] ?? null) : before;
    },
    bulkWrite: async (ops) => {
        for (const op of ops) {
            const [[kind, { filter, update, ...options }]] = Object.entries(op);
            await collection[kind](filter, update, options);
        }
    }
};

export const mongo = { col: () => collection, isMongoReady: () => true };
