const SWEEP_AT = 5000;

export function ipLimit({ limit, windowMs, message }) {
    const hits = new Map();

    return function limiter(req, res, next) {
        const now = Date.now();
        const cutoff = now - windowMs;

        if (hits.size > SWEEP_AT) {
            for (const [key, times] of hits) {
                if (times[times.length - 1] <= cutoff) hits.delete(key);
            }
        }

        const key = req.ip || 'unknown';
        const recent = (hits.get(key) || []).filter((t) => t > cutoff);

        if (recent.length >= limit) {
            res.set('Retry-After', String(Math.ceil((recent[0] + windowMs - now) / 1000)));
            return res.status(429).type('text').send(message);
        }

        recent.push(now);
        hits.set(key, recent);
        next();
    };
}
