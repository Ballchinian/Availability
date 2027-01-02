<script module lang="ts">
    import PlanCards, { stepFor } from '../my-plans/PlanCards.svelte';
    import type { UserGuild, UserPlan } from '../site/types.js';

    export function sortPlans(plans: UserPlan[]): UserPlan[] {
        const rank = (p: UserPlan) => (stepFor(p).asks ? 0 : p.status === 'closed' ? 2 : 1);
        return [...plans].sort((a, b) => rank(a) - rank(b) || (a.chosenDate || a.start || '').localeCompare(b.chosenDate || b.start || ''));
    }
</script>

<script lang="ts">
    import { onMount } from 'svelte';
    import { api, errorText } from '../site/api.js';
    import { auth, loadMe } from '../site/auth.svelte.js';
    import StartPlan from '../my-plans/StartPlan.svelte';
    import Screen from '../ui/Screen.svelte';

    let loading = $state(true);
    let loadError = $state('');
    let guilds = $state<UserGuild[]>([]);
    let plans = $state<UserPlan[]>([]);

    const sortedPlans = $derived(sortPlans(plans));

    onMount(async () => {
        await loadMe();
        if (!auth.user) {
            loading = false;
            return;
        }
        try {
            const [g, p] = await Promise.all([
                api<{ guilds: UserGuild[] }>('/me/guilds'),
                api<{ plans: UserPlan[] }>('/me/plans')
            ]);
            guilds = g.guilds;
            plans = p.plans;
        } catch (err) {
            loadError = errorText(err);
        }
        loading = false;
    });
</script>

<svelte:head><title>{auth.user ? 'My plans' : 'Plan a meetup'}</title></svelte:head>

<Screen>
    {#if !auth.loaded}
        <p class="ui-quiet-text">Loading your plans...</p>
    {:else if !auth.user}
        <h1>When is everyone free?</h1>
        <p>Work out when a group is actually free, without the twenty message back and forth.</p>
        <p class="ui-quiet-text">
            Log in above to see the plans you are part of. If you have not met the bot yet, someone in your server needs to
            invite it and run <code>/setup</code>.
        </p>
    {:else}
        <h1>My plans</h1>

        {#if loading}
            <p class="ui-quiet-text">Loading your plans...</p>
        {:else if loadError}
            <p class="ui-form-error">{loadError}</p>
        {:else}
            <StartPlan {guilds} />

            {#if plans.length === 0}
                <p class="ui-quiet-text">
                    Nothing on the go. When someone invites you to a plan it turns up here, and you get a DM with the link as well.
                </p>
            {:else}
                <PlanCards plans={sortedPlans} />
            {/if}
        {/if}
    {/if}
</Screen>
