import { contrast } from './contrast.js';

//WCAG 1.4.1: viridis climbs in lightness, so it reads without telling the colours apart
const RAMP: [number, number, number][] = [
    [68, 1, 84],
    [59, 82, 139],
    [33, 145, 140],
    [94, 201, 98],
    [253, 231, 37]
];

const TOP = 0.8;

function ramp(filled: number, total: number): [number, number, number] {
    if (total <= 0) return RAMP[0];
    const factor = Math.max(0, Math.min(1, filled / total)) * TOP;
    const span = (RAMP.length - 1) * factor;
    const i = Math.min(RAMP.length - 2, Math.floor(span));
    const t = span - i;
    const a = RAMP[i];
    const b = RAMP[i + 1];
    return [
        Math.round(a[0] + (b[0] - a[0]) * t),
        Math.round(a[1] + (b[1] - a[1]) * t),
        Math.round(a[2] + (b[2] - a[2]) * t)
    ];
}

export function fillColor(filled: number, total: number): string {
    const [r, g, b] = ramp(filled, total);
    return `rgb(${r},${g},${b})`;
}

//WCAG 1.4.3: whichever of white and black reads better, 4.61:1 at the closest
export function fillTextStyle(filled: number, total: number): string {
    const fill = ramp(filled, total);
    const [r, g, b] = fill;
    if (contrast([255, 255, 255], fill) >= contrast([0, 0, 0], fill)) return `background:rgb(${r},${g},${b})`;
    return `background:rgb(${r},${g},${b});color:#000;text-shadow:none`;
}

export function headingColor(filled: number, total: number): string {
    const [r, g, b] = ramp(filled, total);
    const factor = total <= 0 ? 0 : Math.max(0, Math.min(1, filled / total));
    const lift = 0.55 * (1 - factor);
    const mix = (c: number) => Math.round(c + (255 - c) * lift);
    return `rgb(${mix(r)},${mix(g)},${mix(b)})`;
}
