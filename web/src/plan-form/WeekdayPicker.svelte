<script module lang="ts">
    export function chosenDays(dayOn: boolean[]): number[] {
        return dayOn.map((on, i) => (on ? i : -1)).filter((i) => i >= 0);
    }
</script>

<script lang="ts">
    import { WEEKDAYS } from '../calendar/calendar.js';
    import { describeWeekdays, WEEKDAY_NAMES } from '../site/format.js';

    let { dayOn = $bindable([true, true, true, true, true, true, true]) }: {
        dayOn?: boolean[];
    } = $props();

    const ORDER = [1, 2, 3, 4, 5, 6, 0];

    const chosen = $derived(chosenDays(dayOn));
    const hint = $derived.by(() => {
        if (chosen.length === 0) return 'Pick at least one day people can mark.';
        if (chosen.length === 7) return '';
        return `Everything but ${describeWeekdays(chosen)} is greyed out on their calendar.`;
    });

    function setWeekends() {
        dayOn = [true, false, false, false, false, false, true];
    }
    function setEveryDay() {
        dayOn = [true, true, true, true, true, true, true];
    }
    function toggle(i: number) {
        dayOn = dayOn.map((v, idx) => (idx === i ? !v : v));
    }
</script>

<div class="quick-row">
    <button type="button" class="quick" onclick={setWeekends}>Weekends</button>
    <button type="button" class="quick" onclick={setEveryDay}>Every day</button>
</div>
<div class="wdays">
    {#each ORDER as i (i)}
        <button type="button" class="wday" class:on={dayOn[i]} aria-label={WEEKDAY_NAMES[i]} aria-pressed={dayOn[i]} onclick={() => toggle(i)}>{WEEKDAYS[i]}</button>
    {/each}
</div>
{#if hint}<p class="muted small">{hint}</p>{/if}
