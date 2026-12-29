<script lang="ts">
    import { isoFromNow } from '../calendar/calendar.js';
    import DayCompare from '../overview/DayCompare.svelte';
    import { invalidIf } from '../site/Status.svelte';
    import type { CompareScreen } from '../site/types.js';

    let { date = $bindable(''), time = $bindable(''), data = null, fault = '', errorId = '' }: {
        date?: string;
        time?: string;
        data?: CompareScreen | null;
        fault?: string;
        errorId?: string;
    } = $props();

    const todayIso = isoFromNow(0, 'day');
    const maxDate = isoFromNow(2, 'year');
</script>

<div class="field range">
    <div>
        <label for="setdate">Date</label>
        <input id="setdate" type="date" bind:value={date} min={todayIso} max={maxDate} {...invalidIf(fault === 'date', errorId)} />
    </div>
    <div>
        <label for="settime">Time (optional)</label>
        <input id="settime" type="time" bind:value={time} />
    </div>
</div>

{#if data && data.confirmedCount > 0}
    <div class="field">
        <span class="group-label">Who is free when?</span>
        <DayCompare
            planId={data.plan.planId}
            start={data.plan.start}
            end={data.plan.end}
            allowedWeekdays={data.plan.allowedWeekdays}
            freeByDate={data.freeByDate}
            participants={data.participants}
            totalParticipants={data.totalParticipants}
            timeZone={data.plan.timeZone}
            chosen={data.plan.chosenDate ? { date: data.plan.chosenDate, time: '', note: '' } : null}
            readOnly
            level={2}
            bind:selectedDate={date}
            onsaved={async () => {}}
        />
    </div>
{/if}
