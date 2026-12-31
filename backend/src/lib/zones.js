import { safeZone as safe, instantToWall } from '../../../shared/zones.js';
import { config } from '../config.js';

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

export function discordStamp(instant, style = 'F') {
    return `<t:${Math.floor(instant.getTime() / 1000)}:${style}>`;
}
