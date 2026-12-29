const missKey = (planId: string) => `miss:${planId}`;

export function recallMiss(planId: string, max: number): number {
    try {
        const miss = Number(localStorage.getItem(missKey(planId)));
        if (!Number.isFinite(miss)) return 0;
        return Math.min(Math.max(Math.round(miss), 0), Math.max(max, 0));
    } catch {
        return 0;
    }
}

export function rememberMiss(planId: string, miss: number): void {
    try {
        localStorage.setItem(missKey(planId), String(miss));
    } catch {
        //Storage is turned off
    }
}
