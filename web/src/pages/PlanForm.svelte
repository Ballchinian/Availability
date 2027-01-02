<script lang="ts">
    import { onMount, tick } from 'svelte';
    import { push, router } from 'svelte-spa-router';
    import { api, errorText, planMembers } from '../site/api.js';
    import { refocus } from '../site/focus.js';
    import { auth, loadMe } from '../site/auth.svelte.js';
    import { isoFromNow } from '../calendar/calendar.js';
    import { formatDate } from '../site/format.js';
    import { guardUnsaved } from '../site/unsaved.js';
    import { todayIn } from '../calendar/zone.js';
    import type { CompareScreen, EditPreview, GuildInfo, Member, PlanTemplate, TakeOnOffer } from '../site/types.js';
    import EditReview from '../plan-form/EditReview.svelte';
    import MemberPicker from '../plan-form/MemberPicker.svelte';
    import RangeField from '../plan-form/RangeField.svelte';
    import RepeatField from '../plan-form/RepeatField.svelte';
    import WeekdayPicker from '../plan-form/WeekdayPicker.svelte';
    import WhenField from '../plan-form/WhenField.svelte';
    import { PlanDraft } from '../plan-form/draft.svelte.js';
    import Status, { invalidIf } from '../site/Status.svelte';
    import Screen from '../ui/Screen.svelte';
    import Message from '../ui/Message.svelte';
    import Fold from '../ui/Fold.svelte';

    let { params = {} }: { params?: Record<string, string> } = $props();
    const editing = $derived(Boolean(params.planId));

    let loading = $state(true);
    let guildInfo = $state<GuildInfo | null>(null);
    let members = $state<Member[]>([]);
    let loadError = $state('');

    const draft = new PlanDraft();
    const peopleLabel = $derived.by(() => {
        if (!editing && draft.isPublic) return 'Who should I notify?';
        return draft.mode === 'interest' ? 'Who should I ask?' : "Who's coming?";
    });
    const others = $derived(members.filter((m) => m.id !== auth.user?.id));
    let moreOpen = $state(false);

    let submitting = $state(false);
    let formError = $state('');
    let fault = $state('');
    let errorLine = $state<Status>();

    let editData = $state<CompareScreen | null>(null);
    const editPlan = $derived(editData?.plan ?? null);
    const making = $derived(editPlan?.status === 'interest');
    const title = $derived(making ? 'Make it a plan' : editing ? 'Edit plan' : 'Start a plan');
    let review = $state<EditPreview | null>(null);
    let reviewing = $state(false);
    let saving = $state<'' | 'loud' | 'quiet'>('');
    let saveError = $state('');
    let reviewButton = $state<HTMLButtonElement>();

    const lockedHosts = $derived(
        editPlan?.createdBy && editPlan.createdBy !== auth.user?.id && (editData?.hostIds ?? []).includes(editPlan.createdBy)
            ? [editPlan.createdBy]
            : []
    );
    const todayIso = isoFromNow(0, 'day');
    const minStart = isoFromNow(1, 'day');
    const rangeMin = $derived(editing && !making ? (editPlan && !editPlan.chosenDate && editPlan.start && editPlan.start < todayIso ? editPlan.start : todayIso) : minStart);

    let opened = $state('');
    let saved = false;
    guardUnsaved(() => editing && !saved && opened !== '' && draft.key() !== opened, 'You have changes to this plan that have not been saved. Leave without saving them?');

    const query = new URLSearchParams(router.querystring || '');
    const likeId = query.get('like');
    let likeName = $state('');

    async function prefillFrom(planId: string) {
        let from: PlanTemplate;
        try {
            from = await api<PlanTemplate>(`/plans/${planId}/template`);
        } catch {
            return;
        }
        draft.copy(from, members.map((m) => m.id), auth.user?.id);
        likeName = from.name;
    }

    function shut(data: CompareScreen | TakeOnOffer): string {
        if (data.role === null || data.role === 'guest') return 'Only whoever runs this plan can change it.';
        if (data.plan.status === 'cancelled') return 'This plan was called off, so there is nothing left to change.';
        if (data.plan.chosenDate && data.plan.chosenDate < todayIn(data.plan.timeZone)) {
            return `This plan was on ${formatDate(data.plan.chosenDate)}, so nothing about it can change now.`;
        }
        return '';
    }

    async function openPlan(planId: string) {
        try {
            const data = await api<CompareScreen | TakeOnOffer>(`/plans/${planId}/compare`);
            loadError = shut(data);
            if (loadError || data.role === null) return;
            members = await planMembers(planId, data.plan.guildId);
            editData = data;
            if (data.plan.status === 'interest') draft.openInterest(data, auth.user?.id);
            else draft.open(data, auth.user?.id);
            if (making && query.has('day')) draft.mode = 'announce';
            opened = draft.key();
            moreOpen = draft.usesMore;
        } catch (err) {
            loadError = errorText(err);
        }
    }

    async function openServer(guildId: string) {
        try {
            guildInfo = await api<GuildInfo>(`/guilds/${guildId}`);
            if (guildInfo.isPlanner) {
                const res = await api<{ members: Member[] }>(`/guilds/${guildId}/members`);
                members = res.members;
            }
        } catch (err) {
            loadError = errorText(err);
        }
        draft.ask(28);
        if (query.has('day')) draft.mode = 'announce';
        draft.isPublic = !query.has('private');
        draft.guestIds = members.filter((m) => m.id === auth.user?.id).map((m) => m.id);
        if (likeId && guildInfo?.isPlanner) await prefillFrom(likeId);
        moreOpen = draft.usesMore;
    }

    onMount(async () => {
        await loadMe();
        if (auth.user && params.planId) await openPlan(params.planId);
        else if (auth.user && params.guildId) await openServer(params.guildId);
        loading = false;
    });

    function fail(field: string, msg: string) {
        fault = field;
        if (['start', 'end', 'days'].includes(field)) moreOpen = true;
        formError = msg;
        tick().then(() => errorLine?.focus());
    }

    function missing(): boolean {
        formError = '';
        fault = '';
        const gap = draft.missing();
        if (gap) fail(gap.field, gap.msg);
        return Boolean(gap);
    }

    async function submit() {
        if (missing()) return;

        submitting = true;
        try {
            const { planId } = await api<{ planId?: string }>(making ? `/plans/${params.planId}/make` : `/guilds/${params.guildId}/plans`, {
                method: 'POST',
                body: JSON.stringify(draft.body())
            });
            saved = true;
            push(`/plan/${planId ?? params.planId}/overview`);
        } catch (err) {
            fail('', errorText(err));
        }
        submitting = false;
    }

    const editBody = (extra: Record<string, unknown>) => JSON.stringify({ ...draft.body(), rev: editPlan?.rev ?? 0, ...extra });

    async function reviewChanges() {
        if (missing()) return;
        reviewing = true;
        saveError = '';
        try {
            review = await api<EditPreview>(`/plans/${params.planId}/edit`, { method: 'POST', body: editBody({ preview: true }) });
        } catch (err) {
            fail('', errorText(err));
        }
        reviewing = false;
    }

    function backToEditing() {
        review = null;
        saveError = '';
        refocus(() => reviewButton);
    }

    async function save(quiet: boolean) {
        saving = quiet ? 'quiet' : 'loud';
        saveError = '';
        try {
            await api(`/plans/${params.planId}/edit`, { method: 'POST', body: editBody({ quiet }) });
            saved = true;
            push(`/plan/${params.planId}/overview`);
            return;
        } catch (err) {
            saveError = errorText(err);
        }
        saving = '';
    }
</script>

<svelte:head>
    <title>
        {editing
            ? editPlan
                ? `${editPlan.name} · ${making ? 'make it a plan' : 'edit'}`
                : 'Edit plan'
            : guildInfo?.guildName
              ? `Start a plan in ${guildInfo.guildName}`
              : 'Start a plan'}
    </title>
</svelte:head>

{#snippet form(guildName: string)}
    <p class="ui-quiet-text">{guildName}</p>
    {#if likeName}<Message>Set up like <strong>{likeName}</strong>.</Message>{/if}

    <div class="field ui-field">
        <label class="ui-field-label" for="planName">What are you planning?</label>
        <input class="ui-field-control" id="planName" type="text" bind:value={draft.name} placeholder="Camping weekend" maxlength="90" {...invalidIf(fault === 'name', 'form-error')} />
    </div>

    <MemberPicker label={peopleLabel} {members} bind:selectedIds={draft.guestIds} everyone {...invalidIf(fault === 'people', 'form-error')} />

    <WhenField {draft} data={making ? null : editData} {fault} errorId="form-error" canAsk={!editing} />

    <Fold summary="More options" bind:open={moreOpen}>
        <div class="field ui-field">
            <label class="ui-field-label" for="planDescription">Anything they should know?</label>
            <textarea class="ui-field-control ui-text-area" id="planDescription" bind:value={draft.description} maxlength="280" rows="2"></textarea>
        </div>
        {#if !editing}
            <fieldset class="field ui-field">
                <legend class="ui-field-label">Who can see it?</legend>
                <div class="ui-choices" data-variant="outline">
                    <label class="ui-choice"><input type="radio" name="who-sees" value={true} bind:group={draft.isPublic} />Everyone in the server</label>
                    <label class="ui-choice"><input type="radio" name="who-sees" value={false} bind:group={draft.isPublic} />Only people I pick</label>
                </div>
            </fieldset>
        {/if}
        {#if draft.mode === 'collect'}
            <fieldset class="field ui-field" {...invalidIf(fault === 'days', 'form-error')}>
                <legend class="ui-field-label">Only these days</legend>
                <WeekdayPicker bind:dayOn={draft.dayOn} />
            </fieldset>
            <RangeField bind:start={draft.start} bind:end={draft.end} min={rangeMin} {fault} errorId="form-error" />
        {/if}
        {#if draft.mode === 'announce' || draft.wasRepeating}
            <RepeatField
                bind:weeks={draft.repeatWeeks}
                from={draft.mode === 'announce' ? draft.date : null}
                time={draft.time}
                canStart={editData?.isPlanner ?? true}
                was={editPlan?.repeatWeeks ?? null}
                by={editPlan?.repeatBy ?? null}
            />
        {/if}
        <MemberPicker label="Who else runs it?" members={others} bind:selectedIds={draft.hostIds} locked={lockedHosts} lockedName="made the plan" />
    </Fold>

    <Status class="status" id="form-error" msg={formError} error bind:this={errorLine} />

    {#if making}
        <div class="ui-button-row">
            <button class="ui-button" onclick={submit} disabled={submitting}>{submitting ? 'Making it...' : 'Make it a plan'}</button>
            <a class="ui-button" data-variant="link" href="#/plan/{params.planId}/overview">Cancel</a>
        </div>
    {:else if editing}
        <div class="ui-button-row">
            <button class="ui-button" onclick={reviewChanges} disabled={reviewing} bind:this={reviewButton}>
                {reviewing ? 'Working out what changes...' : 'Review changes'}
            </button>
            <a class="ui-button" data-variant="link" href="#/plan/{params.planId}/overview">Cancel</a>
        </div>
    {:else}
        <button class="ui-button" onclick={submit} disabled={submitting}>
            {submitting ? 'Starting it...' : draft.mode === 'interest' ? "See who's interested" : 'Start the plan'}
        </button>
    {/if}
{/snippet}

<Screen width="slim">
    <h1>{title}</h1>

    {#if loading}
        <p class="ui-quiet-text">{editing ? 'Loading the plan...' : 'Loading the server...'}</p>
    {:else if !auth.user}
        <p class="ui-quiet-text">{editing ? 'Log in above to change this plan.' : 'Log in above to start a plan.'}</p>
    {:else if editing}
        {#if loadError || !editPlan}
            <p class="ui-form-error">{loadError || 'Could not load this plan.'}</p>
            <p class="ways"><a href="#/plan/{params.planId}/overview">Back to the plan</a></p>
        {:else if review}
            <EditReview {review} busy={saving} error={saveError} onsave={save} onback={backToEditing} />
        {:else}
            {@render form(editPlan.guildName)}
        {/if}
    {:else if !params.guildId}
        <p class="ui-quiet-text">I need to know which server this plan is for. <a href="#/">Start one from My plans</a>.</p>
    {:else if loadError}
        <p class="status">Could not load this server: {loadError}</p>
    {:else if !guildInfo?.isMember}
        <p class="ui-quiet-text">You are not in that server.</p>
    {:else if !guildInfo?.isPlanner}
        <p class="ui-quiet-text">Ask an admin of {guildInfo.guildName} for the planner role to start a plan.</p>
    {:else}
        {@render form(guildInfo.guildName)}
    {/if}
</Screen>
