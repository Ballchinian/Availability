<script lang="ts">
    import { api } from '../site/api.js';
    import Status from '../site/Status.svelte';
    import { Panel } from './panel.svelte.js';

    let { planId, ontaken }: {
        planId: string;
        ontaken: () => Promise<void>;
    } = $props();

    const panel = new Panel();

    async function take() {
        await panel.run(async () => {
            await api(`/plans/${planId}/takeon`, { method: 'POST' });
            await ontaken();
        });
    }
</script>

<div class="ui-button-row">
    <button class="ui-button" data-variant="secondary" data-size="small" onclick={take} disabled={panel.busy}>{panel.busy ? 'Taking it on...' : 'Take it on'}</button>
    <span class="muted small">Makes you one of the people who run it, and its history says so.</span>
</div>
<Status class="status small" msg={panel.msg} error={panel.failed} />
