import { safeZone, retimeDay, todayIn } from './zones.js';
import { DAY_HOURS } from './hours.js';
import { answeredOn } from '../../../shared/coverage.js';

export function gatherFreeDays(rows, { userIds, prefs = {}, zone, start, end, answeredOnly = false }) {
    const byUser = new Map();
    for (const r of rows) {
        if (!byUser.has(r.userId)) byUser.set(r.userId, []);
        byUser.get(r.userId).push(r);
    }

    const freeByDate = {};
    for (const userId of userIds) {
        const theirs = safeZone(prefs[userId]?.timeZone);
        const today = todayIn(theirs);
        const gathered = new Map();
        for (const a of byUser.get(userId) || []) {
            if (answeredOnly && a.date >= today && !answeredOn(a.date, prefs[userId])) continue;
            for (const day of retimeDay(theirs, zone, a.date, a.hours || [])) {
                if (day.date < start || day.date > end) continue;
                if (!gathered.has(day.date)) gathered.set(day.date, new Set());
                const set = gathered.get(day.date);
                for (const h of day.hours.length ? day.hours : DAY_HOURS) set.add(h);
            }
        }
        for (const [date, set] of gathered) {
            const hours = set.size === DAY_HOURS.length ? [] : [...set].sort((a, b) => a - b);
            (freeByDate[date] ||= []).push({ userId, hours });
        }
    }

    return freeByDate;
}
