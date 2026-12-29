//Discord has no bulk DM or bulk thread add, so a plan of 200 is 200 calls

export const FAN_OUT = 5;

export async function fanOut(items, worker, limit = FAN_OUT) {
    let next = 0;
    const runner = async () => {
        while (next < items.length) {
            const i = next++;
            await worker(items[i], i);
        }
    };

    const runners = [];
    for (let i = 0; i < Math.min(limit, items.length); i++) runners.push(runner());

    const results = await Promise.allSettled(runners);
    const failed = results.find((r) => r.status === 'rejected');
    if (failed) throw failed.reason;
}
