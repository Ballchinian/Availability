<script lang="ts">
    import { api } from '../site/api.js';
    import { formatDay } from '../site/format.js';
    import Status from '../site/Status.svelte';
    import { Panel } from './panel.svelte.js';

    let { planId, date, onsaved }: { planId: string; date: string; onsaved: () => Promise<void> } = $props();

    const panel = new Panel();
    const uid = $props.id();
    let time = $state('');

    async function setDay() {
        await panel.run(async () => {
            await api(`/plans/${planId}/choose`, { method: 'POST', body: JSON.stringify({ date, time: time || null }) });
            await onsaved();
        });
    }
</script>

<div class="field ui-field set-day">
    <label class="ui-field-label" for="{uid}-time">Time (optional)</label>
    <input class="ui-field-control" id="{uid}-time" type="time" bind:value={time} />
    <button class="ui-button" onclick={setDay} disabled={panel.busy}>{panel.busy ? 'Setting it...' : `Set it to ${formatDay(date)}`}</button>
    <Status class="status" msg={panel.msg} error={panel.failed} />
</div>
