<script lang="ts">
    import { formatDate, formatLong } from '../site/format.js';
    import { DAY_HOURS, HOUR_COUNT, hourLabel, formatHours, hoursOf, storedHours, withHour } from './hours.js';
    import { Press, fromKeyboard } from './paint.svelte.js';

    let { date = '', hours = $bindable([]), onclose }: {
        date?: string;
        hours?: number[];
        onclose?: (empty: boolean) => void;
    } = $props();

    let dialog: HTMLDialogElement;

    let none = $state(false);
    const lit = $derived(none ? [] : hoursOf(hours));

    $effect(() => {
        dialog.showModal();
    });

    function light(next: number[]) {
        none = next.length === 0;
        if (!none) hours = storedHours(next);
    }

    function hoursBetween(a: number, b: number) {
        const i = DAY_HOURS.indexOf(a);
        const j = DAY_HOURS.indexOf(b);
        return DAY_HOURS.slice(Math.min(i, j), Math.max(i, j) + 1);
    }

    const press = new Press({
        isOn: (h: number) => lit.includes(h),
        set: (h: number, on: boolean) => {
            if (lit.includes(h) !== on) light(withHour(lit, h, on));
        },
        between: hoursBetween,
        save: () => lit,
        restore: light
    });

    const summary = $derived(
        none
            ? 'No hours left. Done takes this day off.'
            : lit.length === HOUR_COUNT
              ? 'Free all day. Tap or drag across hours to take them off.'
              : `Free ${formatHours(lit)}.`
    );
</script>

<svelte:window onpointermove={press.move} onpointerup={press.up} onpointercancel={press.cancel} />

<dialog
    class="ui-dialog time-card"
    bind:this={dialog}
    aria-label={`Times free on ${formatLong(date)}`}
    onclose={() => onclose?.(none)}
    oncancel={(e) => {
        if (press.revert()) e.preventDefault();
    }}
    onclick={(e) => {
        if (e.target === dialog) dialog.close();
    }}
>
    <div class="time-body">
        <header>
            <h2 class="ui-dialog-title">Times free on {formatDate(date)}</h2>
            <button class="ui-button" data-variant="link" onclick={() => dialog.close()}>Done</button>
        </header>

        <p class="ui-quiet-text" aria-live="polite">{summary}</p>

        <div class="hours" class:painting={press.phase === 'painting'} {@attach press.stopScroll}>
            {#each DAY_HOURS as h (h)}
                <button
                    class="hour"
                    class:on={lit.includes(h)}
                    aria-pressed={lit.includes(h)}
                    onpointerdown={(e) => press.down(h, e)}
                    onpointerenter={() => press.enter(h)}
                    onclick={(e) => fromKeyboard(e) && press.key(h, e.shiftKey)}
                >{hourLabel(h)}</button>
            {/each}
        </div>

        <button class="ui-button" data-variant="link" onclick={() => light(DAY_HOURS)}>Reset to all day</button>
    </div>
</dialog>
