<script lang="ts">
    import { api } from '../site/api.js';
    import { refocus } from '../site/focus.js';
    import Status from '../site/Status.svelte';
    import { Panel } from './panel.svelte.js';

    let { planId, repeats = false, oncancelled }: {
        planId: string;
        repeats?: boolean;
        oncancelled: () => void;
    } = $props();

    const panel = new Panel();
    let keepButton = $state<HTMLButtonElement>();

    function ask() {
        panel.show();
        refocus(() => keepButton);
    }

    async function doCancel() {
        await panel.run(async () => {
            await api(`/plans/${planId}/cancel`, { method: 'POST' });
            oncancelled();
        });
    }
</script>

<div class="ui-button-row danger">
    {#if !panel.open}
        <button class="ui-button" data-variant="danger" data-size="small" onclick={ask} {@attach panel.opener}>Call it off</button>
    {:else}
        <div class="confirm">
            <p class="small">Call this plan off{repeats ? ', and stop it coming round again' : ''}? I'll DM everyone, and the thread stays until you delete it by hand in Discord.</p>
            <div class="ui-button-row">
                <button class="ui-button" data-variant="danger" data-size="small" onclick={doCancel} disabled={panel.busy}>
                    {panel.busy ? 'Calling it off...' : 'Yes, call it off'}
                </button>
                <button class="ui-button" data-variant="secondary" data-size="small" onclick={() => panel.close()} bind:this={keepButton}>No</button>
            </div>
        </div>
    {/if}
</div>
<Status class="status" msg={panel.msg} error={panel.failed} />
