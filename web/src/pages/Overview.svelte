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
            still = data !== null;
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

<section class="screen slim">
    <h1 bind:this={heading}>{name || 'Overview'}</h1>

    {#if loading}
        <p class="muted">Loading the plan...</p>
    {:else if !auth.user}
        <PlanLogin planId={params.planId} action="see everyone's answers" bind:name={publicName} />
    {:else if loadError}
        <p class="status error">{loadError}</p>
    {:else if left}
        <p class="prompt good" bind:this={leftLine}>
            You have left this plan.
            {#if left.told.length}I DMed {left.told.join(', ')} to say so.{/if}
            {#if left.missed.length}I could not DM {left.missed.join(', ')}, so let them know yourself.{/if}
        </p>
    {:else if offer}
        <p class="muted">{offer.plan.guildName}</p>
        <p class="muted small">
            You are not on this plan.
            {offer.hosts.length ? `It is run by ${listNames(offer.hosts)}.` : 'Nobody who runs it is still in the server.'}
        </p>
        <TakeOn planId={params.planId} ontaken={taken} />
    {:else if data}
        <PlanOverview planId={params.planId} {data} onrefresh={refresh} onleft={gone} />
    {:else}
        <p class="status error">Could not load this plan.</p>
    {/if}
</section>
