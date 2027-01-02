<script lang="ts">
    import { api, errorText } from '../site/api.js';
    import { refocus } from '../site/focus.js';
    import type { Answer, LeftPlan, Voted } from '../site/types.js';
    import Status from '../site/Status.svelte';
    import { Panel } from './panel.svelte.js';

    let { planId, vote = null, invited = true, joining = false, repeats = false, onanswered, onleft }: {
        planId: string;
        vote?: Answer | null;
        invited?: boolean;
        joining?: boolean;
        repeats?: boolean;
        onanswered: () => Promise<void>;
        onleft: (heard: LeftPlan) => void;
    } = $props();

    const panel = new Panel();
    const uid = $props.id();

    let declining = $state(false);
    let reason = $state('');
    let heard = $state<LeftPlan | null>(null);

    let line = $state<HTMLElement>();
    let noButton = $state<HTMLButtonElement>();

    function decline() {
        declining = true;
        refocus(() => document.getElementById(`${uid}-reason`));
    }

    function back() {
        declining = false;
        refocus(() => noButton);
    }

    async function answer(to: Answer) {
        await panel.run(async () => {
            const res = await api<Voted>(`/plans/${planId}/vote`, {
                method: 'POST',
                body: JSON.stringify({ vote: to, reason: to === 'no' ? reason : null })
            });
            heard = to === 'no' ? { told: res.told ?? [], missed: res.missed ?? [] } : null;
            declining = false;
            reason = '';
            await onanswered();
        });
        refocus(() => line);
    }

    let leaveArmed = $state(false);
    let leaving = $state(false);
    let leaveError = $state('');
    let leaveButton = $state<HTMLButtonElement>();
    let keepButton = $state<HTMLButtonElement>();

    function askToLeave() {
        leaveArmed = true;
        refocus(() => keepButton);
    }

    function keep() {
        leaveArmed = false;
        refocus(() => leaveButton);
    }

    async function leave() {
        leaveError = '';
        leaving = true;
        try {
            const res = await api<Partial<LeftPlan>>(`/plans/${planId}/leave`, { method: 'POST' });
            onleft({ told: res.told ?? [], missed: res.missed ?? [] });
        } catch (err) {
            leaveError = errorText(err);
        }
        leaving = false;
    }
</script>

{#if invited}
    <div class="ask">
        <p tabindex="-1" bind:this={line}>
            {vote === 'yes' ? "You're down as coming." : vote === 'no' ? "You're down as not coming." : 'Can you make it?'}
            {#if heard?.told.length}I DMed {heard.told.join(', ')} to say so.{/if}
            {#if heard?.missed.length}I could not DM {heard.missed.join(', ')}, so let them know yourself.{/if}
        </p>
        <div class="ui-button-row">
            {#if vote !== 'yes' && !declining}
                <button class="ui-button" onclick={() => answer('yes')} disabled={panel.busy}>I'm coming</button>
            {/if}
            {#if vote !== 'no' && !joining}
                {#if !declining}
                    <button class="ui-button" data-variant="danger" onclick={decline} disabled={panel.busy} bind:this={noButton}>Can't make it</button>
                {:else}
                    <form
                        class="confirm"
                        onsubmit={(e) => {
                            e.preventDefault();
                            answer('no');
                        }}
                    >
                        <div class="field ui-field">
                            <label class="ui-field-label" for="{uid}-reason">Why not? (optional)</label>
                            <input class="ui-field-control" id="{uid}-reason" type="text" maxlength="200" bind:value={reason} aria-describedby="{uid}-who" />
                        </div>
                        <p class="ui-quiet-text" id="{uid}-who">Only whoever runs the plan sees this.</p>
                        <div class="ui-button-row">
                            <button class="ui-button" data-variant="danger" data-size="small" disabled={panel.busy}>{panel.busy ? 'Saving...' : "Can't make it"}</button>
                            <button type="button" class="ui-button" data-variant="secondary" data-size="small" onclick={back}>Back</button>
                        </div>
                    </form>
                {/if}
            {/if}
        </div>
    </div>
    <Status class="status" msg={panel.msg} error={panel.failed} />
{:else}
    <p class="ui-quiet-text">You are not on the list for this day.</p>
{/if}

{#if !joining}
    <div class="ui-button-row danger">
        {#if !leaveArmed}
            <button class="ui-button" data-variant="link" onclick={askToLeave} bind:this={leaveButton}>Leave this plan</button>
        {:else}
            <span class="small">
                Leave this plan? You come off its guest list{repeats ? ', so it will not ask you when it comes round again' : ''}, and I'll DM whoever runs it.
            </span>
            <button class="ui-button" data-variant="danger" data-size="small" onclick={leave} disabled={leaving}>{leaving ? 'Leaving...' : 'Yes, leave it'}</button>
            <button class="ui-button" data-variant="secondary" data-size="small" onclick={keep} bind:this={keepButton}>No</button>
        {/if}
    </div>
    <Status class="status" msg={leaveError} error />
{/if}
