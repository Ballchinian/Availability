import { hostIdsOf } from '../lib/hosts.js';
import { realMembers } from '../lib/members.js';

export async function hostsAfter(plan, guild, wanted, userId) {
    const listed = hostIdsOf(plan);
    const here = await realMembers(guild, listed);
    if (here.includes(plan.createdBy) && plan.createdBy !== userId && !wanted.includes(plan.createdBy)) {
        return { error: 'Only whoever made this plan can stop running it.' };
    }
    const staying = here.filter((id) => id === userId || wanted.includes(id));
    return { here, hostIds: [...staying, ...(await realMembers(guild, wanted.filter((id) => !listed.includes(id))))] };
}
