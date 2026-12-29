import { api } from '../site/api.js';

import { zoneOffsetLabel, safeZone, instantToWall } from '../../../shared/zones.js';
import { formatDate, formatTime } from '../../../shared/dates.js';

export { clocksAgree, planInstant } from '../../../shared/zones.js';

export function todayIn(zone: string): string {
    return instantToWall(safeZone(zone), new Date()).date;
}

export function browserZone(): string {
    try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch {
        return '';
    }
}

const SYNCED = 'zone-synced';

export async function syncZone(): Promise<void> {
    const zone = browserZone();
    if (!zone) return;
    try {
        if (localStorage.getItem(SYNCED) === zone) return;
        localStorage.setItem(SYNCED, zone);
    } catch {
        //Storage is turned off
    }
    await api('/me/timezone', { method: 'PUT', body: JSON.stringify({ timeZone: zone }) }).catch(() => {});
}

export function describeZone(zone: string, instant?: Date): string {
    if (!zone) return '';
    const offset = zoneOffsetLabel(zone, instant);
    return offset ? `${zone} (${offset})` : zone;
}

export function wallTime(zone: string, instant: Date): string {
    const there = instantToWall(safeZone(zone), instant);
    const hhmm = `${String(there.hour).padStart(2, '0')}:${String(there.minute).padStart(2, '0')}`;
    return `${formatTime(hhmm)} on ${formatDate(there.date)}`;
}
