import { MongoClient } from 'mongodb';
import { config } from '../config.js';
import { todayIn, dayHasPassed } from '../lib/zones.js';
import { saveAnswered } from '../lib/answered.js';

let client = null;
let db = null;
let retrying = false;
let shuttingDown = false;

export const collections = {
    guilds: 'guilds',
    users: 'users',
    availability: 'availability',
    plans: 'plans',
    ratelimits: 'ratelimits'
};

export async function connectMongo() {
    if (!config.mongoUri) {
        console.warn('[mongo] no MONGODB_URI set, the database is offline for this run');
        return null;
    }
    if (db) return db;

    const attempt = new MongoClient(config.mongoUri);
    try {
        await attempt.connect();
        const database = attempt.db(config.mongoDb);
        await ensureIndexes(database);
        await askOnSetDays(database).catch((err) => console.error('[mongo] turning on yes/no for set days failed:', err));
        await carryOverAnswers(database).catch((err) => console.error('[mongo] carrying answers over failed:', err));
        await clearPractice(database).catch((err) => console.error('[mongo] clearing practice mode failed:', err));
        client = attempt;
        db = database;
    } catch (err) {
        await attempt.close().catch(() => {});
        throw err;
    }

    console.log(`[mongo] connected to ${config.mongoDb}`);
    return db;
}

const RETRY_START_MS = 1000;
const RETRY_MAX_MS = 60000;

//Without this a blip at startup leaves every route failing until somebody restarts it
export function retryMongo() {
    if (retrying || db || !config.mongoUri) return;
    retrying = true;

    (async () => {
        let wait = RETRY_START_MS;
        while (!db && !shuttingDown) {
            await new Promise((resolve) => setTimeout(resolve, wait));
            if (shuttingDown) break;
            try {
                await connectMongo();
            } catch (err) {
                wait = Math.min(wait * 2, RETRY_MAX_MS);
                console.error(`[mongo] still down (${err.message}), trying again in ${Math.round(wait / 1000)}s`);
            }
        }
        retrying = false;
    })();
}

export function getDb() {
    if (!db) throw new Error('mongo is not connected yet');
    return db;
}

export function col(name) {
    return getDb().collection(name);
}

export function isMongoReady() {
    return Boolean(db);
}

async function ensureIndexes(database) {
    await database.collection(collections.guilds).createIndex({ guildId: 1 }, { unique: true });
    await database.collection(collections.users).createIndex({ userId: 1 }, { unique: true });
    await database.collection(collections.users).createIndex({ guilds: 1 });
    await database.collection(collections.availability).createIndex({ userId: 1, date: 1 }, { unique: true });
    await database.collection(collections.availability).createIndex({ userId: 1, updatedAt: -1 });
    await database.collection(collections.plans).createIndex({ planId: 1 }, { unique: true });
    await database.collection(collections.plans).createIndex({ guildId: 1 });
    await database.collection(collections.plans).createIndex({ threadId: 1 });
    await database.collection(collections.plans).createIndex({ 'participants.userId': 1, status: 1 });
    await database.collection(collections.plans).createIndex({ hostIds: 1, status: 1 });
    await database.collection(collections.plans).createIndex({ createdBy: 1, status: 1 });
    //Partial, not sparse: every plan has a chosenDate, so sparse would index them all
    await database
        .collection(collections.plans)
        .createIndex({ repeatWeeks: 1, repeatedInto: 1, chosenDate: 1 }, { partialFilterExpression: { repeatWeeks: { $gt: 0 } } });
    await database.collection(collections.plans).createIndex({ needsRepair: 1 }, { partialFilterExpression: { needsRepair: true } });
    await database.collection(collections.ratelimits).createIndex({ userId: 1, guildId: 1, action: 1 }, { unique: true });
}

export async function askOnSetDays(database) {
    const plans = database.collection(collections.plans);
    //Nowhere is further behind than UTC-12
    const found = await plans
        .find(
            { status: 'closed', probeActive: { $ne: true }, chosenDate: { $gte: todayIn('Etc/GMT+12') } },
            { projection: { planId: 1, chosenDate: 1, timeZone: 1 } }
        )
        .toArray();
    const due = found.filter((plan) => !dayHasPassed(plan)).map((plan) => plan.planId);
    if (due.length) await plans.updateMany({ planId: { $in: due } }, { $set: { probeActive: true } });
    return due.length;
}

export async function carryOverAnswers(database) {
    const plans = database.collection(collections.plans);
    const today = todayIn('Etc/GMT+12');
    const legacy = { confirmed: true, in: { $exists: false } };

    const open = await plans
        .find(
            { status: 'collecting', 'dateRange.end': { $gte: today }, participants: { $elemMatch: legacy } },
            { projection: { dateRange: 1, allowedWeekdays: 1, participants: 1 } }
        )
        .toArray();
    const byUser = new Map();
    for (const plan of open) {
        const window = { start: plan.dateRange.start, end: plan.dateRange.end, allowedWeekdays: plan.allowedWeekdays || null };
        for (const p of plan.participants) {
            if (!p.confirmed || p.in !== undefined) continue;
            if (!byUser.has(p.userId)) byUser.set(p.userId, []);
            byUser.get(p.userId).push(window);
        }
    }
    const users = database.collection(collections.users);
    for (const [userId, windows] of byUser) await saveAnswered(users, userId, windows, today);

    for (const [field, value] of [['confirmed', true], ['vote', 'yes']]) {
        await plans.updateMany(
            { participants: { $elemMatch: { in: { $exists: false }, [field]: value } } },
            { $set: { 'participants.$[p].in': true } },
            { arrayFilters: [{ 'p.in': { $exists: false }, [`p.${field}`]: value }] }
        );
    }
    return byUser.size;
}

export async function clearPractice(database) {
    const plans = database.collection(collections.plans);
    const planIds = (await plans.find({ practice: { $ne: null } }, { projection: { planId: 1 } }).toArray()).map((p) => p.planId);
    const madeUp = { $regex: '^practice_' };

    await database.collection(collections.ratelimits).deleteMany({ $or: [{ userId: madeUp }, { userId: { $in: planIds } }] });
    if (planIds.length) await plans.deleteMany({ planId: { $in: planIds } });
    const { deletedCount } = await database.collection(collections.users).deleteMany({ userId: madeUp });
    await database.collection(collections.availability).deleteMany({ userId: madeUp });
    //The driver ignores a collection that is not there
    await database.collection('practice').drop();
    await database.collection('practiceOutbox').drop();
    return planIds.length + deletedCount;
}

export async function closeMongo() {
    shuttingDown = true;
    if (client) await client.close();
    client = null;
    db = null;
}
