import { safeZone as safe, instantToWall } from '../../../shared/zones.js';
import { config } from '../config.js';
import { LAPSE_DAYS, shiftDate } from './dates.js';

export {
    isValidZone,
    instantToWall,
    wallToInstant,
    clocksAgree,
    zoneOffsetLabel,
    retimeDay,
    planInstant
} from '../../../shared/zones.js';

export function safeZone(zone) {
    return safe(zone, config.defaultTimeZone);
}

export function todayIn(zone) {
    return instantToWall(safeZone(zone), new Date()).date;
}

export function dayHasPassed(plan) {
    return Boolean(plan.chosenDate) && todayIn(plan.timeZone) > plan.chosenDate;
}

export function hasLapsed(plan) {
    return plan.status === 'collecting' && plan.dateRange.end < shiftDate(todayIn(plan.timeZone), -LAPSE_DAYS);
}

export function discordStamp(instant, style = 'F') {
    return `<t:${Math.floor(instant.getTime() / 1000)}:${style}>`;
}
