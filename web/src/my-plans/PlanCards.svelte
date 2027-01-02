<script module lang="ts">
    import { nextStep, type NextStep } from '../../../shared/coverage.js';
    import type { UserPlan } from '../site/types.js';

    export function stepFor(p: UserPlan, over = false): NextStep {
        if (p.role) return nextStep({ ...p, over });
        return nextStep({
            status: p.status,
            over,
            role: p.mine ? 'host' : 'guest',
            onList: p.inIt,
            standing: p.inIt && !p.filledIn ? 'no-dates' : null
        });
    }
</script>

<script lang="ts">
    import { repeatSeries } from '../calendar/calendar.js';
    import { describeRepeat, formatDate, formatTime, listNames } from '../site/format.js';
    import { browserZone, clocksAgree } from '../calendar/zone.js';

    let { plans, over = false }: { plans: UserPlan[]; over?: boolean } = $props();

    const mine = browserZone();

    function planNote(p: UserPlan) {
        const where = p.guildName ? `${p.guildName} · ` : '';
        if (p.status === 'cancelled') return `${where}called off`;
        if (p.status === 'interest') return `${where}seeing who's interested`;
        if (p.status === 'collecting') {
            if (over) return `${where}never got a day`;
            if (p.datesPassed) return `${where}the dates it asked about have passed`;
            return `${where}finding a day, ${formatDate(p.start)} to ${formatDate(p.end)}`;
        }
        const elsewhere = p.chosenTime && mine && !clocksAgree(p.timeZone, mine) ? ` ${p.timeZone}` : '';
        return `${where}${over ? 'was on' : 'set for'} ${formatDate(p.chosenDate)}${p.chosenTime ? ` at ${formatTime(p.chosenTime)}${elsewhere}` : ''}`;
    }

    function repeats(p: UserPlan) {
        const every = `Repeats ${describeRepeat(p.repeatWeeks)}`;
        const [next] = repeatSeries({ repeatWeeks: p.repeatWeeks || 0, dateRange: { start: p.start, end: p.end }, chosenDate: p.chosenDate, chosenTime: p.chosenTime });
        return next ? `${every} · next ${formatDate(next.chosen.date)}` : every;
    }

    function tags(p: UserPlan) {
        const out: string[] = [];
        if (p.role === 'host' && p.hosts?.length) out.push(`${over ? 'You ran this' : 'You run this'} with ${listNames(p.hosts)}`);
        if (p.repeatWeeks && !over) out.push(repeats(p));
        return out;
    }

    function href(p: UserPlan, page: NextStep['page']) {
        if (page === 'plan' || (!p.role && !p.mine)) return `#/plan/${p.planId}`;
        return `#/plan/${p.planId}/${page}`;
    }
</script>

<ul class="cards">
    {#each plans as p (p.planId)}
        {@const step = stepFor(p, over)}
        {@const marks = tags(p)}
        <li class="card">
            <div class="body">
                <a class="name" href={href(p, 'overview')}>{p.name}</a>
                <span class="muted note">{planNote(p)}</span>
                {#if marks.length}
                    <span class="tags">
                        {#each marks as mark (mark)}<span class="ui-badge" data-variant="quiet">{mark}</span>{/each}
                    </span>
                {/if}
            </div>
            <a class="ui-button" data-variant="secondary" data-size="small" href={href(p, step.page)}>{step.label}</a>
        </li>
    {/each}
</ul>
