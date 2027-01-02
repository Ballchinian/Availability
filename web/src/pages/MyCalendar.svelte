<script lang="ts">
    import { onMount, tick } from 'svelte';
    import { api, errorText } from '../site/api.js';
    import { auth, loadMe } from '../site/auth.svelte.js';
    import { countDays, daysSince, isoFromNow, nextDay } from '../calendar/calendar.js';
    import { describeZone } from '../calendar/zone.js';
    import { guardUnsaved, selectionKey } from '../site/unsaved.js';
    import { measureBar } from '../site/actionbar.js';
    import { refocus } from '../site/focus.js';
    import type { SavedTimetable, TimetableScreen } from '../site/types.js';
    import DayGrid from '../calendar/DayGrid.svelte';
    import PlanList from '../calendar/PlanList.svelte';
    import Status, { invalidIf } from '../site/Status.svelte';
    import Screen from '../ui/Screen.svelte';
    import Message from '../ui/Message.svelte';

    let loading = $state(true);
    let loadError = $state('');
    let lastFilled = $state<string | null>(null);
    let lastUpdatedAt = $state<string | null>(null);

    let displayStart = $state(isoFromNow(0, 'day'));
    let displayEnd = $state(isoFromNow(3, 'month'));
    const minStart = isoFromNow(0, 'day');
    const maxDate = isoFromNow(2, 'year');

    let selection = $state<Record<string, number[]>>({});
    let savedDays = $state<Record<string, number[]>>({});
    let coveredUntil = $state('');
    let coveredOwn = $state(false);
    const coveredShown = $derived(coveredOwn ? coveredUntil : displayEnd);
    let timeZone = $state('');
    let saving = $state(false);
    let saved = $state<SavedTimetable | null>(null);
    let saveError = $state('');
    let endAtFault = $state(false);
    let saveLine = $state<Status>();

    function fail(msg: string) {
        saveError = msg;
        tick().then(() => saveLine?.focus());
    }

    const newFrom = $derived.by(() => {
        if (!lastFilled || lastFilled >= displayEnd) return null;
        const nd = nextDay(lastFilled);
        return nd > displayStart ? nd : displayStart;
    });

    const stale = $derived(lastUpdatedAt ? daysSince(lastUpdatedAt) >= 30 : false);

    const freeCount = $derived(Object.keys(selection).filter((d) => d >= displayStart && d <= displayEnd).length);
    const totalDays = $derived(countDays(displayStart, displayEnd));

    const unsaved = $derived(selectionKey(selection) !== selectionKey(savedDays));
    guardUnsaved(() => unsaved);

    onMount(async () => {
        await loadMe();
        if (!auth.user) {
            loading = false;
            return;
        }
        try {
            const res = await api<TimetableScreen>(`/availability?start=${minStart}&end=${maxDate}`);
            const obj: Record<string, number[]> = {};
            for (const a of res.availability) obj[a.date] = a.hours || [];
            selection = obj;
            savedDays = { ...obj };
            lastFilled = res.lastFilled;
            lastUpdatedAt = res.lastUpdatedAt;
            coveredUntil = res.coveredUntil || '';
            coveredOwn = Boolean(res.coveredUntil);
            timeZone = res.timeZone || '';
        } catch (err) {
            loadError = errorText(err);
        }
        loading = false;
    });

    function setCovered(date: string) {
        coveredUntil = date;
        coveredOwn = true;
    }

    function clearCovered() {
        setCovered('');
        refocus(() => document.getElementById('covered'));
    }

    async function save() {
        saveError = '';
        saved = null;
        endAtFault = displayEnd < displayStart;
        if (endAtFault) return fail('The end is before the start.');
        saving = true;
        try {
            const days = Object.entries(selection)
                .filter(([date]) => date >= displayStart && date <= displayEnd)
                .map(([date, hours]) => ({ date, hours }));
            saved = await api<SavedTimetable>('/availability', {
                method: 'POST',
                body: JSON.stringify({ start: displayStart, end: displayEnd, days, coveredUntil: coveredShown || null })
            });
            setCovered(coveredShown);
            const mirror = { ...savedDays };
            for (const date of Object.keys(mirror)) {
                if (date >= displayStart && date <= displayEnd) delete mirror[date];
            }
            for (const d of days) mirror[d.date] = d.hours;
            savedDays = mirror;
            lastFilled = days.length ? days.map((d) => d.date).sort().at(-1) ?? lastFilled : lastFilled;
            lastUpdatedAt = new Date().toISOString();
        } catch (err) {
            fail(errorText(err));
        }
        saving = false;
    }
</script>

<svelte:head><title>My calendar</title></svelte:head>

{#snippet savedLine()}
    {#if saved}
        Saved {saved.savedDays} day{saved.savedDays === 1 ? '' : 's'}.
        {#if saved.answers?.length}Your calendar now answers <PlanList plans={saved.answers} />.{/if}
    {/if}
{/snippet}

<Screen>
    <h1>My calendar</h1>

    {#if loading}
        <p class="ui-quiet-text">Loading your calendar...</p>
    {:else if !auth.user}
        <p class="ui-quiet-text">Log in above to fill in your calendar.</p>
    {:else if loadError}
        <p class="ui-form-error">{loadError}</p>
    {:else}
        <p class="ui-quiet-text">Mark when you are free ahead of time. It carries into any plan you are part of.</p>

        {#if stale}
            <Message>It has been over a month since you last updated this, so it is worth a fresh look.</Message>
        {/if}

        <div class="field range">
            <div class="ui-field">
                <label class="ui-field-label" for="start">From</label>
                <input class="ui-field-control" id="start" type="date" bind:value={displayStart} min={minStart} max={maxDate} />
            </div>
            <div class="ui-field">
                <label class="ui-field-label" for="end">To</label>
                <input class="ui-field-control" id="end" type="date" bind:value={displayEnd} min={displayStart} max={maxDate} {...invalidIf(endAtFault, 'save-line')} />
            </div>
        </div>

        <p class="ui-quiet-text">Press and drag to mark several days.</p>
        {#if timeZone}
            <p class="ui-quiet-text">Times are {describeZone(timeZone)}.</p>
        {/if}

        <DayGrid start={displayStart} end={displayEnd} highlightFrom={newFrom} coveredUntil={coveredShown || null} bind:selection />

        <div class="horizon">
            <div class="horizon-row">
                <label class="ui-field-label" for="covered">Take my calendar as my answer up to</label>
                <input class="ui-field-control" id="covered" type="date" bind:value={() => coveredShown, setCovered} min={minStart} max={maxDate} />
                {#if coveredShown}<button class="ui-button" data-variant="link" onclick={clearCovered}>clear</button>{/if}
            </div>
            <p class="ui-quiet-text">These will be counted as your answers on any plan this window covers.</p>
        </div>

        <div class="actionbar" {@attach measureBar}>
            <div class="bar-row">
                <p class="status">{freeCount} of {totalDays} day{totalDays === 1 ? '' : 's'} marked free.</p>
                <button class="ui-button" onclick={save} disabled={saving}>
                    {saving ? 'Saving...' : 'Save availability'}
                </button>
            </div>
            <Status
                class="status msg {saved ? 'good' : ''}"
                id="save-line"
                msg={saveError}
                error={Boolean(saveError)}
                children={saved ? savedLine : undefined}
                bind:this={saveLine}
            />
        </div>
    {/if}
</Screen>
