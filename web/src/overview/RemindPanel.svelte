<script lang="ts">
    import { api } from '../site/api.js';
    import Status from '../site/Status.svelte';
    import { Panel } from './panel.svelte.js';

    let { planId }: { planId: string } = $props();

    const panel = new Panel();

    async function remind() {
        await panel.run(async () => {
            const { pinged } = await api<{ pinged: number }>(`/plans/${planId}/remind`, { method: 'POST' });
            return pinged ? `Reminded ${pinged} ${pinged === 1 ? 'person' : 'people'}.` : 'Everyone has already answered.';
        });
    }
</script>

<button class="ui-button" data-variant="secondary" data-size="small" onclick={remind} disabled={panel.busy}>{panel.busy ? 'Reminding...' : 'Remind'}</button>
<Status class="status small" msg={panel.msg} error={panel.failed} />
