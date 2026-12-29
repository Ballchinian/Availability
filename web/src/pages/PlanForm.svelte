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
    import type { CompareScreen, CreatedPlan, EditPreview, GuildInfo, Member, PlanTemplate, TakeOnOffer } from '../site/types.js';
    import DayField from '../plan-form/DayField.svelte';
    import EditReview from '../plan-form/EditReview.svelte';
    import HostsField from '../plan-form/HostsField.svelte';
    import MemberPicker from '../plan-form/MemberPicker.svelte';
    import PlanMade from '../plan-form/PlanMade.svelte';
    import RangeField from '../plan-form/RangeField.svelte';
    import RepeatField from '../plan-form/RepeatField.svelte';
    import WeekdayPicker from '../plan-form/WeekdayPicker.svelte';
    import { PlanDraft } from '../plan-form/draft.svelte.js';
    import Status, { invalidIf } from '../site/Status.svelte';

    let { params = {} }: { params?: Record<string, string> } = $props();
    const editing = $derived(Boolean(params.planId));

    let loading = $state(true);
    let guildInfo = $state<GuildInfo | null>(null);
    let members = $state<Member[]>([]);
    let loadError = $state('');

    const draft = new PlanDraft();
    const others = $derived(members.filter((m) => m.id !== auth.user?.id));
    let hostsOpen = $state(false);

    let submitting = $state(false);
    let formError = $state('');
    let fault = $state('');
    let errorLine = $state<Status>();
    let result = $state<CreatedPlan | null>(null);

    let editData = $state<CompareScreen | null>(null);
    const editPlan = $derived(editData?.plan ?? null);
    let review = $state<EditPreview | null>(null);
    let reviewing = $state(false);
    let saving = $state<'' | 'loud' | 'quiet'>('');
    let saveError = $state('');
    let reviewButton = $state<HTMLButtonElement>();

    const wasKind = $derived(editPlan ? (editPlan.chosenDate ? 'announce' : 'collect') : '');
    const lockedHosts = $derived(
        editPlan?.createdBy && editPlan.createdBy !== auth.user?.id && (editData?.hostIds ?? []).includes(editPlan.createdBy)
            ? [editPlan.createdBy]
            : []
    );
    const todayIso = isoFromNow(0, 'day');
    const minStart = isoFromNow(1, 'day');
    const rangeMin = $derived(editing ? (editPlan && !editPlan.chosenDate && editPlan.start < todayIso ? editPlan.start : todayIso) : minStart);

    let opened = $state('');
    let saved = false;
    guardUnsaved(() => editing && !saved && opened !== '' && draft.key() !== opened, 'You have changes to this plan that have not been saved. Leave without saving them?');

    const likeId = new URLSearchParams(router.querystring || '').get('like');
    let likeName = $state('');

    async function prefillFrom(planId: string) {
        let from: PlanTemplate;
        try {
            from = await api<PlanTemplate>(`/plans/${planId}/template`);
        } catch {
            return;
        }
        draft.copy(from, members.map((m) => m.id), auth.user?.id);
        hostsOpen = draft.hostIds.length > 0;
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
            draft.open(data, auth.user?.id);
            opened = draft.key();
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
        draft.start = minStart;
        if (likeId && guildInfo?.isPlanner) await prefillFrom(likeId);
    }

    onMount(async () => {
        await loadMe();
        if (auth.user && params.planId) await openPlan(params.planId);
        else if (auth.user && params.guildId) await openServer(params.guildId);
        loading = false;
    });

    function fail(field: string, msg: string) {
        fault = field;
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
        result = null;
        if (missing()) return;

        submitting = true;
        try {
            result = await api<CreatedPlan>(`/guilds/${params.guildId}/plans`, {
                method: 'POST',
                body: JSON.stringify(draft.body())
            });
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

    function startAnother() {
        result = null;
        formError = '';
        fault = '';
        likeName = '';
        draft.clear();
        refocus(() => document.getElementById('planName'));
    }
</script>

<svelte:head>
    <title>
        {editing
            ? editPlan
                ? `${editPlan.name} · edit`
                : 'Edit plan'
            : guildInfo?.guildName
              ? `Plan a meetup in ${guildInfo.guildName}`
              : 'Plan a meetup'}
    </title>
</svelte:head>

{#snippet form(guildName: string)}
    <p class="muted">Planning for <strong>{guildName}</strong>.</p>

    {#if likeName}
        <p class="prompt">
            Set up like <strong>{likeName}</strong>, with the same days and everyone from it who is still in the
            server. The dates did not come across, so pick the new window below, and nor did whether it repeats,
            since the one you copied is still doing that on its own.
        </p>
    {/if}

    <div class="field">
        <label for="planName">Plan name</label>
        <input id="planName" type="text" bind:value={draft.name} placeholder="e.g. Camping weekend" maxlength="90" {...invalidIf(fault === 'name', 'form-error')} />
    </div>

    <div class="field">
        <label for="planDescription">What is it about? (optional)</label>
        <textarea id="planDescription" bind:value={draft.description} placeholder="A line or two so people know what they are signing up for." maxlength="280" rows="2"></textarea>
    </div>

    <fieldset class="field">
        <legend class="group-label">What kind of plan?</legend>
        <label class="check">
            <input type="radio" name="mode" value="collect" bind:group={draft.mode} /> Collect availability, find a day that works{wasKind === 'collect' ? ' (what it is now)' : ''}
        </label>
        <label class="check">
            <input type="radio" name="mode" value="announce" bind:group={draft.mode} /> Announce a set plan, you already know the day{wasKind === 'announce' ? ' (what it is now)' : ''}
        </label>
    </fieldset>

    {#if draft.mode === 'collect'}
        <RangeField bind:start={draft.start} bind:end={draft.end} min={rangeMin} {fault} errorId="form-error" />

        <fieldset class="field" {...invalidIf(fault === 'days', 'form-error')}>
            <legend class="group-label">Which days count?</legend>
            <WeekdayPicker bind:dayOn={draft.dayOn} />
        </fieldset>
    {:else}
        <DayField bind:date={draft.date} bind:time={draft.time} data={editData} {fault} errorId="form-error" />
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

    <fieldset class="field" {...invalidIf(fault === 'people', 'form-error')}>
        <legend class="group-label">Who is coming?</legend>
        <MemberPicker {members} bind:selectedIds={draft.guestIds} />
    </fieldset>

    <HostsField members={others} bind:hostIds={draft.hostIds} bind:open={hostsOpen} locked={lockedHosts} />

    <Status class="status" id="form-error" msg={formError} error bind:this={errorLine} />

    {#if editing}
        <div class="btn-row">
            <button class="primary" onclick={reviewChanges} disabled={reviewing} bind:this={reviewButton}>
                {reviewing ? 'Working out what changes...' : 'Review changes'}
            </button>
            <a class="link-btn" href="#/plan/{params.planId}/overview">Cancel</a>
        </div>
    {:else}
        <button class="primary" onclick={submit} disabled={submitting}>
            {#if submitting}Setting it up...{:else if draft.mode === 'announce'}Announce the plan{:else}Create plan{/if}
        </button>
    {/if}
{/snippet}

<section class="screen">
    <h1>{editing ? 'Edit plan' : 'Plan a meetup'}</h1>

    {#if loading}
        <p class="muted">{editing ? 'Loading the plan...' : 'Loading the server...'}</p>
    {:else if !auth.user}
        <p class="muted">{editing ? 'Log in above to change this plan.' : 'Log in above to start a plan.'}</p>
    {:else if editing}
        {#if loadError || !editPlan}
            <p class="status error">{loadError || 'Could not load this plan.'}</p>
            <p class="ways"><a href="#/plan/{params.planId}/overview">Back to the plan</a></p>
        {:else if review}
            <EditReview {review} busy={saving} error={saveError} onsave={save} onback={backToEditing} />
        {:else}
            {@render form(editPlan.guildName)}
        {/if}
    {:else if !params.guildId}
        <p class="muted">I need to know which server this plan is for. <a href="#/">Start one from My plans</a>.</p>
    {:else if loadError}
        <p class="status">Could not load this server: {loadError}</p>
    {:else if !guildInfo?.isMember}
        <p class="muted">You are not in that server.</p>
    {:else if !guildInfo?.isPlanner}
        <p class="muted">You need the planner role in {guildInfo.guildName} to start a plan. Ask an admin to give it to you.</p>
    {:else if result}
        <PlanMade {result} {draft} onanother={startAnother} />
    {:else}
        {@render form(guildInfo.guildName)}
    {/if}
</section>
