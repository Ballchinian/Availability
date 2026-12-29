export const FALLBACK_ZONE = 'UTC';

export function isValidZone(zone) {
    if (typeof zone !== 'string' || !zone) return false;
    try {
        new Intl.DateTimeFormat('en-GB', { timeZone: zone });
        return true;
    } catch {
        return false;
    }
}

export function safeZone(zone, fallback = FALLBACK_ZONE) {
    return isValidZone(zone) ? zone : fallback;
}

//Building an Intl formatter is slow, and a compare reads the same few thousands of times
const formatters = new Map();
function formatterFor(zone) {
    let f = formatters.get(zone);
    if (!f) {
        f = new Intl.DateTimeFormat('en-GB', {
            timeZone: zone,
            hourCycle: 'h23',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit'
        });
        formatters.set(zone, f);
    }
    return f;
}

export function instantToWall(zone, instant) {
    const parts = {};
    for (const p of formatterFor(zone).formatToParts(instant)) parts[p.type] = p.value;
    return {
        date: `${parts.year}-${parts.month}-${parts.day}`,
        //Some runtimes give 24 for midnight, even with h23
        hour: Number(parts.hour) % 24,
        minute: Number(parts.minute)
    };
}

function offsetAt(zone, instant) {
    const w = instantToWall(zone, instant);
    const [y, m, d] = w.date.split('-').map(Number);
    return Date.UTC(y, m - 1, d, w.hour, w.minute) - Math.floor(instant.getTime() / 60000) * 60000;
}

//Two passes, since near a clock change the first offset can be the one from the other side of it
export function wallToInstant(zone, date, hour = 0, minute = 0) {
    const [y, m, d] = date.split('-').map(Number);
    const target = Date.UTC(y, m - 1, d, hour, minute);
    let guess = target;
    for (let pass = 0; pass < 2; pass++) guess = target - offsetAt(zone, new Date(guess));
    return new Date(guess);
}

export function clocksAgree(a, b, instant = new Date()) {
    return offsetAt(a, instant) === offsetAt(b, instant);
}

export function zoneOffsetLabel(zone, instant = new Date()) {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: zone, timeZoneName: 'shortOffset' }).formatToParts(instant);
    const label = parts.find((p) => p.type === 'timeZoneName')?.value || '';
    //Newer ICU writes a zero offset as "GMT+0", older ICU as "GMT"
    return label === 'GMT+0' ? 'GMT' : label;
}

function hourIndex(date, hour) {
    const [y, m, d] = date.split('-').map(Number);
    return Date.UTC(y, m - 1, d) / 3600000 + hour;
}

function fromHourIndex(index) {
    const iso = new Date(index * 3600000).toISOString();
    return { date: iso.slice(0, 10), hour: Number(iso.slice(11, 13)) };
}

function shiftAt(fromZone, toZone, date, hour) {
    const there = instantToWall(toZone, wallToInstant(fromZone, date, hour));
    return hourIndex(there.date, there.hour) - hourIndex(date, hour);
}

const WHOLE_DAY = Array.from({ length: 24 }, (_, h) => h);

export function retimeDay(fromZone, toZone, date, hours = []) {
    const narrowed = Boolean(hours && hours.length);
    const wanted = narrowed ? [...hours].sort((a, b) => a - b) : WHOLE_DAY;

    const first = shiftAt(fromZone, toZone, date, 0);
    const last = shiftAt(fromZone, toZone, date, 23);
    const steady = first === last;

    if (steady && first === 0) return [{ date, hours: narrowed ? wanted : [] }];

    const byDate = new Map();
    for (const h of wanted) {
        const shift = steady ? first : shiftAt(fromZone, toZone, date, h);
        const { date: d, hour } = fromHourIndex(hourIndex(date, h) + shift);
        if (!byDate.has(d)) byDate.set(d, new Set());
        byDate.get(d).add(hour);
    }

    return [...byDate.keys()]
        .sort()
        .map((d) => ({ date: d, hours: [...byDate.get(d)].sort((a, b) => a - b) }));
}

export function planInstant(zone, date, time) {
    if (!date || !time || !/^\d{2}:\d{2}$/.test(time)) return null;
    const [h, m] = time.split(':').map(Number);
    return wallToInstant(zone, date, h, m);
}
