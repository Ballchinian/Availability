import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder } from 'discord.js';
import { guildContext } from '../api/context.js';
import { makeAPlan } from '../api/makeAPlan.js';
import { getPlan } from '../db/plans/index.js';
import { hostIdsOf } from '../lib/hosts.js';
import { PLAN_FULL } from '../lib/limits.js';
import { cardFor, linkButton, markInterest, takeOffRow } from './plans/index.js';
import { replyAlone } from './private.js';
import { askedFor, spanPart, timePart } from './start.js';
import { editUrl } from './util.js';

const NOT_YOURS = 'Only whoever runs this can make it a plan.';

function stopped(plan) {
    if (!plan) return 'That plan is no longer around.';
    if (plan.status === 'cancelled') return `"${plan.name}" was called off.`;
    return plan.status === 'interest' ? null : `"${plan.name}" is a plan now.`;
}

const say = (interaction, content) =>
    interaction.inGuild() ? replyAlone(interaction, { content }) : interaction.update({ content, components: [] });

async function sayStopped(interaction, plan, aside) {
    const me = plan?.participants.find((p) => p.userId === interaction.user.id);
    if (!me || interaction.inGuild() || plan.status === 'cancelled') return say(interaction, aside);
    return interaction.update(await cardFor(plan, me, { aside }));
}

const question = (plan) => ({
    content: `**${plan.name}**\nDo you have a date yet?`,
    components: [new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`interest|find|${plan.planId}`).setLabel('No, find one').setStyle(ButtonStyle.Primary),
        linkButton('Yes, we have a date', `${editUrl(plan.planId)}?day`)
    )]
});

const whenBox = (plan) =>
    new ModalBuilder().setCustomId(`makeplan|${plan.planId}`).setTitle('Make it a plan').addLabelComponents(spanPart(), timePart());

export async function handleInterest(interaction) {
    const [, step, planId] = interaction.customId.split('|');
    const plan = await getPlan(planId);
    const over = stopped(plan);
    if (over) return sayStopped(interaction, plan, over);

    if (step === 'yes' || step === 'no') return answer(interaction, plan, step === 'yes');
    if (!hostIdsOf(plan).includes(interaction.user.id)) return say(interaction, NOT_YOURS);
    return step === 'find' ? interaction.showModal(whenBox(plan)) : interaction.update(question(plan));
}

async function answer(interaction, plan, interested) {
    const { user } = interaction;
    const inGuild = interaction.inGuild();
    const on = plan.participants.some((p) => p.userId === user.id);
    if (!on && !(interested && inGuild)) return say(interaction, `You're not on "${plan.name}".`);

    const updated = await markInterest(plan, user.id, interaction.member?.displayName, interested, { card: inGuild });
    if (!updated) return say(interaction, PLAN_FULL);
    if (!inGuild) return interaction.update(await cardFor(updated, updated.participants.find((p) => p.userId === user.id)));
    if (interested) return replyAlone(interaction, { content: "You're down as interested.", components: [takeOffRow(plan)] });
    return interaction.update({ content: "You're off the list.", components: [] });
}

export async function handleMakeForm(interaction) {
    await interaction.deferUpdate();
    const { user, fields } = interaction;
    const plan = await getPlan(interaction.customId.split('|')[1]);
    const over = stopped(plan);
    if (over) return interaction.editReply({ content: over, components: [] });

    const ctx = await guildContext(plan.guildId, user.id);
    if (ctx.error) return interaction.editReply({ content: ctx.message, components: [] });
    if (!ctx.isMember || !hostIdsOf(plan).includes(user.id)) return interaction.editReply({ content: NOT_YOURS, components: [] });

    const { status, error } = await makeAPlan(ctx, plan, user.id, askedFor(fields, ctx.cfg.timeZone));
    if (error) return interaction.editReply(status === 409 ? { content: error, components: [] } : { ...question(plan), content: error });
    //The new DM takes this message down, and can get there first
    return interaction.editReply({ content: `**${plan.name}** is a plan now.`, components: [] }).catch(() => {});
}
