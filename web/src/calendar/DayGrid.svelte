<script lang="ts">
    import { fillTextStyle, headingColor } from './heatmap.js';
    import { buildMonths, isoOf, isoFromNow, stepDay, WEEKDAYS, isWeekdayAllowed, type Month } from './calendar.js';
    import { formatLong } from '../site/format.js';
    import { HOUR_COUNT, formatHours } from './hours.js';
    import { refocus } from '../site/focus.js';
    import { Press, fromKeyboard } from './paint.svelte.js';
    import { Brush } from './brush.svelte.js';
    import Status from '../site/Status.svelte';
    import TimePicker from './TimePicker.svelte';

    let { start, end, selection = $bindable({}), highlightFrom = null, toFill = null, allowedWeekdays = null, coveredUntil = null, readOnly = false }: {
        start: string;
        end: string;
        selection?: Record<string, number[]>;
        highlightFrom?: string | null;
        toFill?: string[] | null;
        allowedWeekdays?: number[] | null;
        coveredUntil?: string | null;
        readOnly?: boolean;
    } = $props();

    const unanswered = $derived(new Set(toFill ?? []));

    let editingDate = $state('');

    const months = $derived(buildMonths(start, end));

    function monthKey(m: Month) {
        return `${m.year}-${m.month}`;
    }

    const names = $derived.by(() => {
        const map: Record<string, string> = {};
        for (const month of months) {
            for (const cell of month.cells) {
                if (cell && cell.inRange) map[cell.date] = formatLong(cell.date);
            }
        }
        return map;
    });

    const today = isoFromNow(0, 'day');

    function selectable(date: string) {
        return date >= today && isWeekdayAllowed(date, allowedWeekdays);
    }

    function isFree(date: string) {
        return date in selection && selectable(date);
    }

    const brush = new Brush();
    let brushSaid = $state('');

    function markFree(date: string) {
        selection = brush.mark(selection, date);
    }
    function unmark(date: string) {
        if (date in selection) {
            const { [date]: _removed, ...rest } = selection;
            selection = rest;
        }
    }

    function datesBetween(a: string, b: string) {
        const [from, to] = a <= b ? [a, b] : [b, a];
        const dates: string[] = [];
        const d = new Date(`${from}T00:00:00`);
        const last = new Date(`${to}T00:00:00`);
        while (d <= last) {
            dates.push(isoOf(d));
            d.setDate(d.getDate() + 1);
        }
        return dates;
    }

    const press = new Press({
        isOn: isFree,
        set: (date: string, on: boolean) => {
            if (!selectable(date)) return;
            if (on) markFree(date);
            else unmark(date);
        },
        between: datesBetween,
        save: () => selection,
        restore: (saved) => (selection = saved)
    });

    function keyToggle(e: MouseEvent, date: string) {
        if (fromKeyboard(e) && selectable(date)) press.key(date, e.shiftKey);
    }

    function dayStyle(date: string) {
        const h = selection[date];
        const count = h && h.length ? h.length : HOUR_COUNT;
        return fillTextStyle(count, HOUR_COUNT);
    }

    function hourBadge(hours: number[]) {
        return !hours.length || hours.length === HOUR_COUNT ? '' : `${hours.length}h`;
    }

    function clockLabel(date: string) {
        const badge = hourBadge(selection[date]);
        const rest = `hours for ${names[date]}, free ${formatHours(selection[date])}`;
        return badge ? `${badge}, set ${rest}` : `Set ${rest}`;
    }

    function pastCovered(date: string) {
        return Boolean(coveredUntil && date > coveredUntil);
    }

    function dayLabel(date: string) {
        if (unanswered.has(date)) return `${names[date]}, still to answer`;
        return pastCovered(date) ? `${names[date]}, not counted as your answer` : names[date];
    }

    const view = $derived.by(() => {
        const days: Record<string, { selectable: boolean; free: boolean; far: boolean; style: string; label: string }> = {};
        const tallies: Record<string, { filled: number; asked: number }> = {};
        for (const month of months) {
            let filled = 0;
            let asked = 0;
            for (const cell of month.cells) {
                if (!cell || !cell.inRange) continue;
                const can = selectable(cell.date);
                const free = isFree(cell.date);
                if (can) asked += 1;
                if (free) filled += 1;
                days[cell.date] = {
                    selectable: can,
                    free,
                    far: pastCovered(cell.date),
                    style: free ? dayStyle(cell.date) : '',
                    label: dayLabel(cell.date)
                };
            }
            tallies[monthKey(month)] = { filled, asked };
        }
        return { days, tallies };
    });

    let focusDate = $state('');
    const stop = $derived(
        view.days[focusDate]?.selectable ? focusDate : (Object.keys(view.days).find((d) => view.days[d].selectable) ?? '')
    );
    let wrap: HTMLDivElement;
    const uid = $props.id();

    function allDay() {
        brushSaid = brush.reset();
        refocus(() => wrap.querySelector<HTMLElement>(`[data-date="${stop}"]`));
    }

    function arrow(e: KeyboardEvent, date: string) {
        if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
        const next = stepDay(date, e.key, (d) => Boolean(view.days[d]?.selectable), start, end);
        if (next === null) return;
        e.preventDefault();
        focusDate = next;
        wrap.querySelector<HTMLElement>(`[data-date="${next}"]`)?.focus();
    }
</script>

<svelte:window onpointermove={press.move} onpointerup={press.up} onpointercancel={press.cancel} onkeydown={press.keydown} />

{#if !readOnly}
    <p class="ui-hidden-text" id="{uid}-keys">Arrow keys move between days. Shift+Enter marks the stretch back to the last day you pressed.</p>

    {#if !brush.allDay}
        <p class="brush">New days get {formatHours(brush.hours)} <button class="ui-button" data-variant="outline" data-size="extra-small" aria-label="All day for new days" onclick={allDay}>All day</button></p>
    {/if}
    <Status class="ui-hidden-text" msg={brushSaid} />
{/if}

<div
    class="grid-wrap"
    class:painting={press.phase === 'painting'}
    class:reading={readOnly}
    role={readOnly ? undefined : 'group'}
    aria-describedby={readOnly ? undefined : `${uid}-keys`}
    aria-hidden={readOnly ? 'true' : undefined}
    bind:this={wrap}
    {@attach press.stopScroll}
>
    {#each months as month (monthKey(month))}
        {@const tally = view.tallies[monthKey(month)]}
        <section class="cal">
            <h2 style="color: {headingColor(tally.filled, tally.asked)}">
                {month.label} {month.year} <span class="tally">{tally.filled}/{tally.asked}</span>
            </h2>
            <div class="weekdays">
                {#each WEEKDAYS as w (w)}<span>{w}</span>{/each}
            </div>
            <div class="days with-clocks">
                {#each month.cells as cell, i (i)}
                    {#if !cell}
                        <span class="pad"></span>
                    {:else if !cell.inRange || !view.days[cell.date].selectable}
                        <span class="day out">{cell.day}</span>
                    {:else if readOnly}
                        {@const day = view.days[cell.date]}
                        {@const badge = day.free ? hourBadge(selection[cell.date]) : ''}
                        <span class="cell">
                            <span class="day" class:free={day.free} class:is-new={unanswered.has(cell.date)} style={day.style}>{cell.day}</span>
                            {#if badge}
                                <span class="clock">
                                    <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
                                        <circle cx="8" cy="8" r="6.25" />
                                        <path d="M8 4.5V8l2.5 1.5" />
                                    </svg>{badge}
                                </span>
                            {/if}
                        </span>
                    {:else}
                        {@const day = view.days[cell.date]}
                        <span class="cell">
                            <button
                                class="day"
                                class:free={day.free}
                                class:is-new={(highlightFrom && cell.date >= highlightFrom) || unanswered.has(cell.date)}
                                class:far={day.far}
                                style={day.style}
                                aria-label={day.label}
                                aria-pressed={day.free}
                                tabindex={cell.date === stop ? 0 : -1}
                                data-date={cell.date}
                                onpointerdown={(e) => press.down(cell.date, e)}
                                onpointerenter={() => press.enter(cell.date)}
                                onclick={(e) => keyToggle(e, cell.date)}
                                onkeydown={(e) => arrow(e, cell.date)}
                                onfocus={() => (focusDate = cell.date)}
                            >
                                {cell.day}
                            </button>
                            {#if day.free}
                                <button
                                    class="clock"
                                    aria-label={clockLabel(cell.date)}
                                    tabindex={cell.date === stop ? 0 : -1}
                                    onpointerdown={(e) => e.stopPropagation()}
                                    onpointerenter={() => press.enter(cell.date)}
                                    onclick={() => (editingDate = cell.date)}
                                >
                                    <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
                                        <circle cx="8" cy="8" r="6.25" />
                                        <path d="M8 4.5V8l2.5 1.5" />
                                    </svg>{hourBadge(selection[cell.date])}
                                </button>
                            {/if}
                        </span>
                    {/if}
                {/each}
            </div>
        </section>
    {/each}
</div>

{#if editingDate}
    <TimePicker
        date={editingDate}
        bind:hours={() => selection[editingDate] || [], (v) => (selection = { ...selection, [editingDate]: v })}
        onclose={(empty) => {
            const date = editingDate;
            if (empty) {
                unmark(date);
                refocus(() => wrap.querySelector<HTMLElement>(`[data-date="${date}"]`));
            }
            brushSaid = brush.closed(selection[date], empty) || brushSaid;
            editingDate = '';
        }}
    />
{/if}
