<script module lang="ts">
    import type { PlanScreen } from '../site/types.js';

    export function belongsOnOverview(screen: PlanScreen): boolean {
        return screen.plan.status === 'closed';
    }
</script>

<script lang="ts">
    import { onMount, tick } from 'svelte';
    import { replace } from 'svelte-spa-router';
    import { api, errorText } from '../site/api.js';
    import { auth, loadMe } from '../site/auth.svelte.js';
    import { formatDate, describeTimeOfDay } from '../site/format.js';
    import { isWeekdayAllowed } from '../calendar/calendar.js';
    import { browserZone, clocksAgree } from '../calendar/zone.js';
    import { guardUnsaved, selectionKey } from '../site/unsaved.js';
    import { measureBar } from '../site/actionbar.js';
    import { refocus } from '../site/focus.js';
    import type { SavedForPlan, LeftPlan, Joined } from '../site/types.js';
    import DayGrid from '../calendar/DayGrid.svelte';
    import PlanList from '../calendar/PlanList.svelte';
    import ClockNote from '../calendar/ClockNote.svelte';
    import PlanLogin from '../site/PlanLogin.svelte';
    import Status from '../site/Status.svelte';
    import Screen from '../ui/Screen.svelte';
    import Message from '../ui/Message.svelte';

    let { params = {} }: { params?: Record<string, string> } = $props();

    let loading = $state(true);
    let data = $state<PlanScreen | null>(null);
    let loadError = $state('');

    let publicName = $state('');
    const planName = $derived(data?.plan.name || publicName);

    let selection = $state<Record<string, number[]>>({});
    let savedKey = $state('');
    let submitting = $state(false);
    let saved = $state<SavedForPlan | null>(null);
    let saveError = $state('');
    let saveLine = $state<Status>();

    let answering = $state(false);
    let answerError = $state('');
    let outArmed = $state(false);
    let reason = $state('');
    let outTold = $state<LeftPlan | null>(null);

    const unsaved = $derived(selectionKey(selection) !== savedKey);
    guardUnsaved(() => unsaved);

    const mine = browserZone();
    const clocksDiffer = $derived(Boolean(data && mine && !clocksAgree(data.plan.timeZone, mine)));

    const allowedWeekdays = $derived<number[] | null>(data?.plan.allowedWeekdays ?? null);

    const joined = $derived(data ? (data.in !== undefined ? data.in : data.confirmed ? true : null) : null);

    onMount(async () => {
        await loadMe();
        if (!auth.user) {
            loading = false;
            return;
        }
        try {
            const screen = await api<PlanScreen>(`/plans/${params.planId}`);
            if (belongsOnOverview(screen)) return replace(`/plan/${params.planId}/overview`);
            data = screen;
            const obj: Record<string, number[]> = {};
            for (const a of data.availability) obj[a.date] = a.hours || [];
            selection = obj;
            savedKey = selectionKey(obj);
        } catch (err) {
            loadError = errorText(err);
        }
        loading = false;
    });

    async function confirm() {
        saveError = '';
        saved = null;
        submitting = true;
        try {
            const days = Object.entries(selection)
                .filter(([date]) => isWeekdayAllowed(date, allowedWeekdays))
                .map(([date, hours]) => ({ date, hours }));
            saved = await api<SavedForPlan>(`/plans/${params.planId}/availability`, {
                method: 'POST',
                body: JSON.stringify({ days })
            });
            savedKey = selectionKey(selection);
            if (data) Object.assign(data, { canJoin: false, confirmed: true, in: saved.in ?? true, ask: saved.ask ?? '', toFill: saved.toFill ?? [] });
        } catch (err) {
            saveError = errorText(err);
            tick().then(() => saveLine?.focus());
        }
        submitting = false;
    }

    let answerLine = $state<HTMLElement>();
    let outButton = $state<HTMLButtonElement>();

    function armOut() {
        outArmed = true;
        refocus(() => document.getElementById('reason'));
    }

    function keepOn() {
        outArmed = false;
        refocus(() => outButton);
    }

    async function answer(value: boolean) {
        answerError = '';
        answering = true;
        try {
            const res = await api<Joined>(`/plans/${params.planId}/join`, {
                method: 'POST',
                body: JSON.stringify({ in: value, reason: value ? null : reason })
            });
            if (data) Object.assign(data, { in: res.in, ask: res.ask, toFill: res.toFill });
            outTold = value ? null : { told: res.told, missed: res.missed };
            outArmed = false;
            reason = '';
            refocus(() => answerLine);
        } catch (err) {
            answerError = errorText(err);
        }
        answering = false;
    }
</script>

<svelte:head><title>{planName ? `${planName} · your dates` : 'Your dates'}</title></svelte:head>

{#snippet savedLine()}
    Saved. I'll DM you when a day is picked.
    {#if saved?.answers?.length}Your calendar now answers <PlanList plans={saved.answers} /> too.{/if}
{/snippet}

{#snippet notForMe()}
    {#if !outArmed}
        <button class="ui-button" data-variant="link" onclick={armOut} bind:this={outButton}>Can't make it</button>
    {:else}
        <form
            class="confirm"
            onsubmit={(e) => {
                e.preventDefault();
                answer(false);
            }}
        >
            <div class="field ui-field">
                <label class="ui-field-label" for="reason">Why not? (optional)</label>
                <input class="ui-field-control" id="reason" type="text" maxlength="200" bind:value={reason} aria-describedby="reason-who" />
            </div>
            <p class="ui-quiet-text" id="reason-who">Only whoever runs the plan sees this.</p>
            <div class="ui-button-row">
                <button class="ui-button" data-variant="danger" data-size="small" disabled={answering}>{answering ? 'Saving...' : "Can't make it"}</button>
                <button type="button" class="ui-button" data-variant="secondary" data-size="small" onclick={keepOn}>Back</button>
            </div>
        </form>
    {/if}
{/snippet}

<Screen width="slim">
    <h1>{planName || 'Your dates'}</h1>

    {#if loading}
        <p class="ui-quiet-text">Loading this plan...</p>
    {:else if !auth.user}
        <PlanLogin planId={params.planId} action="add your dates" bind:name={publicName} />
    {:else if loadError || !data}
        <p class="ui-form-error">{loadError || 'Could not load this plan.'}</p>
    {:else if data.plan.status === 'cancelled'}
        <Message>This plan was called off, so there is nothing to fill in. Your group will sort out a new one if they still want to meet.</Message>
    {:else}
        <p class="ui-quiet-text">
            {data.plan.guildName ? `${data.plan.guildName} · ` : ''}{formatDate(data.plan.start)} to {[formatDate(data.plan.end), describeTimeOfDay(data.plan.timeOfDay)].filter(Boolean).join(', ')}
        </p>
        {#if data.plan.description}
            <p>{data.plan.description}</p>
        {/if}

        {#if joined === false}
            <div class="ask">
                <p tabindex="-1" bind:this={answerLine}>
                    You said you can't make it.
                    {#if outTold?.told.length}I DMed {outTold.told.join(', ')} to say so.{/if}
                    {#if outTold?.missed.length}I could not DM {outTold.missed.join(', ')}, so let them know yourself.{/if}
                </p>
                <div class="ui-button-row">
                    <button class="ui-button" onclick={() => answer(true)} disabled={answering}>Count me in</button>
                </div>
            </div>
            <Status class="status" msg={answerError} error />
        {:else}
            <h2 tabindex="-1" bind:this={answerLine}>Which days are you free?</h2>
            {#if data.confirmed && data.ask}<p>{data.ask}</p>{/if}
            {#if clocksDiffer}
                <ClockNote zone={data.plan.timeZone} what={`${data.plan.guildName || 'This server'} plans`} />
            {/if}

            <DayGrid start={data.plan.start} end={data.plan.end} toFill={data.toFill ?? null} {allowedWeekdays} bind:selection />

            <div class="actionbar" {@attach measureBar}>
                <div class="bar-row">
                    <button class="ui-button" onclick={confirm} disabled={submitting}>
                        {submitting ? 'Saving...' : 'Save'}
                    </button>
                </div>
                <Status
                    class="status msg {saved ? 'good' : ''}"
                    msg={saveError}
                    error={Boolean(saveError)}
                    children={saved ? savedLine : undefined}
                    bind:this={saveLine}
                />
            </div>

            <div class="ways">
                {#if !data.canJoin}{@render notForMe()}{/if}
                <a href="#/plan/{params.planId}/overview">See everyone's answers</a>
            </div>
            <Status class="status" msg={answerError} error />
        {/if}
    {/if}
</Screen>
