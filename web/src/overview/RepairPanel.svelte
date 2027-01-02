<script lang="ts">
    import { api } from '../site/api.js';
    import Status from '../site/Status.svelte';
    import { Panel } from './panel.svelte.js';

    let { planId }: { planId: string } = $props();

    const panel = new Panel();

    async function repair() {
        await panel.run(async () => {
            const res = await api<{ cards: number; holders: number; thread: boolean }>(`/plans/${planId}/repair`, { method: 'POST' });
            const thread = res.thread ? 'Pinned post put right. ' : '';
            if (!res.holders) return `${thread}Nobody is holding a DM about this plan, so there was none to correct.`;
            const missed = res.holders - res.cards;
            return `${thread}Corrected ${res.cards} of ${res.holders} DMs.` +
                (missed ? ` ${missed} could not be reached, which usually means they deleted theirs or have DMs off.` : '');
        });
    }
</script>

<p class="ui-quiet-text repair">
    Something missing in Discord?
    <button class="ui-button" data-variant="link" onclick={repair} disabled={panel.busy}>{panel.busy ? 'Putting it back...' : 'Put it back'}</button>
</p>
<Status class="status small" msg={panel.msg} error={panel.failed} />
