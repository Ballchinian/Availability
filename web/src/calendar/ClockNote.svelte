<script lang="ts">
    import { browserZone, clocksAgree, describeZone, planInstant, wallTime } from './zone.js';
    import { formatTime } from '../site/format.js';

    let {
        zone = '',
        what = 'These times',
        date = '',
        time = ''
    }: { zone?: string; what?: string; date?: string | null; time?: string | null } = $props();

    const mine = browserZone();
    const at = $derived(zone ? planInstant(zone, date, time) : null);
    const differs = $derived(Boolean(zone && mine && !clocksAgree(zone, mine, at ?? undefined)));
</script>

{#if differs}
    {#if at}
        <p class="ui-quiet-text">
            That is {formatTime(time)} on <strong>{describeZone(zone, at)}</strong>. For you, on {describeZone(mine, at)}, it is
            <strong>{wallTime(mine, at)}</strong>.
        </p>
    {:else}
        <p class="ui-quiet-text">{what} are on <strong>{describeZone(zone)}</strong>, and you are on {describeZone(mine)}.</p>
    {/if}
{/if}
