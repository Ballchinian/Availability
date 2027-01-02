<script lang="ts">
    import { api } from '../site/api.js';
    import { listNames } from '../site/format.js';
    import { inOf } from '../../../shared/coverage.js';
    import type { CompareScreen } from '../site/types.js';
    import Status from '../site/Status.svelte';
    import { Panel } from './panel.svelte.js';

    let { planId, data, host, onanswered }: {
        planId: string;
        data: CompareScreen;
        host: boolean;
        onanswered: () => Promise<void>;
    } = $props();

    const panel = new Panel();
    const names = $derived(data.participants.filter((p) => inOf(p) === true).map((p) => p.displayName));
    const interested = $derived(Boolean(data.you?.interested));

    function answer() {
        return panel.run(async () => {
            await api(`/plans/${planId}/interest`, { method: 'POST', body: JSON.stringify({ interested: !interested }) });
            await onanswered();
        });
    }
</script>

<section>
    <h2>Interested ({names.length})</h2>
    <p>{names.length ? listNames(names) : 'Nobody yet.'}</p>
    <div class="ui-button-row">
        {#if data.youAreIn || data.canJoin}
            <button class="ui-button" data-variant={interested ? 'secondary' : undefined} onclick={answer} disabled={panel.busy}>
                {interested ? 'Take me off' : "I'm interested"}
            </button>
        {/if}
        {#if host}<a class="ui-button" data-variant={interested ? undefined : 'secondary'} href="#/plan/{planId}/edit">Make it a plan</a>{/if}
    </div>
    <Status class="status" msg={panel.msg} error={panel.failed} />
</section>
