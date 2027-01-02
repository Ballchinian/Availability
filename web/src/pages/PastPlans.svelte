<script lang="ts">
    import { onMount } from 'svelte';
    import { api, errorText } from '../site/api.js';
    import { auth, loadMe } from '../site/auth.svelte.js';
    import PlanCards from '../my-plans/PlanCards.svelte';
    import type { UserPlan } from '../site/types.js';
    import Screen from '../ui/Screen.svelte';

    let loading = $state(true);
    let loadError = $state('');
    let past = $state<UserPlan[]>([]);

    onMount(async () => {
        await loadMe();
        if (!auth.user) {
            loading = false;
            return;
        }
        try {
            past = (await api<{ past: UserPlan[] }>('/me/plans')).past;
        } catch (err) {
            loadError = errorText(err);
        }
        loading = false;
    });
</script>

<svelte:head><title>Past plans</title></svelte:head>

<Screen>
    <h1>Past plans</h1>

    {#if loading}
        <p class="ui-quiet-text">Loading your past plans...</p>
    {:else if !auth.user}
        <p class="ui-quiet-text">Log in above to see your past plans.</p>
    {:else if loadError}
        <p class="ui-form-error">{loadError}</p>
    {:else if past.length === 0}
        <p class="ui-quiet-text">Nothing here yet. A plan moves here once it is over.</p>
    {:else}
        <PlanCards plans={past} over />
    {/if}
</Screen>
