export function forGuest(p) {
    return {
        ...p,
        inReason: null,
        vote: p.override || p.vote || null,
        voteReason: null,
        override: null,
        coveredUntil: null,
        updatedAt: null,
        dmsClosed: false,
        sentBack: null
    };
}

export function historyForGuest(history) {
    return history.map(({ reason: _reason, ...event }) => event);
}

export function nameless(freeByDate) {
    const out = {};
    for (const [date, free] of Object.entries(freeByDate)) {
        out[date] = free
            .map((f) => f.hours || [])
            .sort((a, b) => a.length - b.length || a.join().localeCompare(b.join()))
            .map((hours, i) => ({ userId: `free${i}`, hours }));
    }
    return out;
}

export function unansweredCounts(toFill, freeByDate) {
    const counts = {};
    for (const [userId, days] of Object.entries(toFill)) {
        for (const d of days) {
            if ((freeByDate[d] || []).some((f) => f.userId === userId)) continue;
            counts[d] = (counts[d] || 0) + 1;
        }
    }
    return counts;
}
