<script module lang="ts">
    export function chosenDays(dayOn: boolean[]): number[] {
        return dayOn.map((on, i) => (on ? i : -1)).filter((i) => i >= 0);
    }
</script>

<script lang="ts">
    import { WEEKDAYS } from '../calendar/calendar.js';
    import { WEEKDAY_NAMES } from '../site/format.js';

    let { dayOn = $bindable() }: { dayOn: boolean[] } = $props();

    const ORDER = [1, 2, 3, 4, 5, 6, 0];

    function toggle(i: number) {
        dayOn = dayOn.map((v, idx) => (idx === i ? !v : v));
    }
</script>

<div class="ui-choices" data-variant="outline">
    {#each ORDER as i (i)}
        <label class="ui-choice"><input type="checkbox" checked={dayOn[i]} aria-label={WEEKDAY_NAMES[i]} onchange={() => toggle(i)} />{WEEKDAYS[i]}</label>
    {/each}
</div>
