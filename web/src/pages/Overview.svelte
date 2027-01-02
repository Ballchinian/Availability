<script lang="ts">
    import { untrack } from 'svelte';
    import { api, errorText, isAuthError } from '../site/api.js';
    import { auth, loadMe } from '../site/auth.svelte.js';
    import { listNames } from '../site/format.js';
    import { refocus } from '../site/focus.js';
    import type { CompareScreen, LeftPlan, TakeOnOffer } from '../site/types.js';
    import PlanOverview from '../overview/PlanOverview.svelte';
    import TakeOn from '../overview/TakeOn.svelte';
    import PlanLogin from '../site/PlanLogin.svelte';
    import Screen from '../ui/Screen.svelte';
    import Message from '../ui/Message.svelte';

    let { params = {} }: { params?: Record<string, string> } = $props();

    let loading = $state(true);
    let data = $state<CompareScreen | null>(null);
    let offer = $state<TakeOnOffer | null>(null);
    let loadError = $state('');

    let publicName = $state('');
    const name = $derived(data?.plan.name ?? offer?.plan.name ?? publicName);

    async function fetchPlan() {
        const res = await api<CompareScreen | TakeOnOffer>(`/plans/${params.planId}/compare`);
        if (res.role === null) {
            offer = res;
            data = null;
        } else {
            data = res;
            offer = null;
        }
    }

    async function load() {
        loading = true;
        loadError = '';
        try {
            await fetchPlan();
        } catch (err) {
            loadError = errorText(err);
        }
        loading = false;
    }

    async function refresh() {
        try {
            await fetchPlan();
        } catch (err) {
            if (isAuthError(err)) loadError = errorText(err);
        }
    }

    let heading = $state<HTMLElement>();

    async function taken() {
        await load();
        refocus(() => heading);
    }

    let left = $state<LeftPlan | null>(null);
    let leftLine = $state<HTMLElement>();

    async function gone(heard: LeftPlan) {
        let still = false;
        try {
            await fetchPlan();
            still = data !== null && !data.canJoin;
        } catch {
            //No longer on the plan
        }
        if (still) return;
        left = heard;
        refocus(() => leftLine);
    }

    async function open() {
        loading = true;
        left = null;
        data = null;
        offer = null;
        await loadMe();
        if (!auth.user) {
            loading = false;
            return;
        }
        await load();
    }

    //The router keeps this page up when only the plan in the link changes
    $effect(() => {
        if (params.planId) untrack(open);
    });
</script>

<svelte:head><title>{name ? `${name} · overview` : 'Overview'}</title></svelte:head>

<Screen width="slim">
    <h1 bind:this={heading}>{name || 'Overview'}</h1>

    {#if loading}
        <p class="ui-quiet-text">Loading the plan...</p>
    {:else if !auth.user}
        <PlanLogin planId={params.planId} action="see everyone's answers" bind:name={publicName} />
    {:else if loadError}
        <p class="ui-form-error">{loadError}</p>
    {:else if left}
        <Message tone="good" heading="You have left this plan." bind:element={leftLine}>
            {#if left.told.length}<p>I DMed {left.told.join(', ')} to say so.</p>{/if}
            {#if left.missed.length}<p>I could not DM {left.missed.join(', ')}, so let them know yourself.</p>{/if}
        </Message>
    {:else if offer}
        <p class="ui-quiet-text">{offer.plan.guildName}</p>
        <p class="ui-quiet-text">
            You are not on this plan.
            {offer.hosts.length ? `It is run by ${listNames(offer.hosts)}.` : 'Nobody who runs it is still in the server.'}
        </p>
        <TakeOn planId={params.planId} ontaken={taken} />
    {:else if data}
        <PlanOverview planId={params.planId} {data} onrefresh={refresh} onleft={gone} />
    {:else}
        <p class="ui-form-error">Could not load this plan.</p>
    {/if}
</Screen>
