import { MessageFlags, ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { getPlan, getPlanByThread } from '../../db/plans/index.js';
import { formatDate } from '../../lib/dates.js';
import { dayHasPassed } from '../../lib/zones.js';
import { hostIdsOf } from '../../lib/hosts.js';
import { overviewRow } from './cards.js';
import { cancelPlan } from './announce.js';

export async function handleOverview(interaction) {
    if (!interaction.inGuild()) {
        return interaction.reply({ content: 'Run this inside a server.', flags: MessageFlags.Ephemeral });
    }

    const plan = await getPlanByThread(interaction.channelId);
    if (!plan) {
        return interaction.reply({ content: "Run this inside a plan's thread to get its overview.", flags: MessageFlags.Ephemeral });
    }

    return interaction.reply({
        content: `**${plan.name}**`,
        components: [overviewRow(plan)],
        flags: MessageFlags.Ephemeral
    });
}

function cancelRefusal(plan, userId) {
    if (!plan) return 'That plan is no longer around.';
    if (!hostIdsOf(plan).includes(userId)) return 'Only whoever runs this plan can call it off.';
    if (plan.status === 'cancelled') return 'It was already called off, so I left everyone be.';
    if (dayHasPassed(plan)) return `"${plan.name}" was on ${formatDate(plan.chosenDate)}, so there is nothing left to call off.`;
    return null;
}

export async function handleCancel(interaction) {
    if (!interaction.inGuild()) {
        return interaction.reply({ content: 'Run this inside a plan thread.', flags: MessageFlags.Ephemeral });
    }

    const plan = await getPlanByThread(interaction.channelId);
    if (!plan) return interaction.reply({ content: 'Run this inside a plan thread to call it off.', flags: MessageFlags.Ephemeral });

    const refusal = cancelRefusal(plan, interaction.user.id);
    if (refusal) return interaction.reply({ content: refusal, flags: MessageFlags.Ephemeral });

    const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`cancel|yes|${plan.planId}`).setLabel('Yes, call it off').setStyle(ButtonStyle.Danger),
        new ButtonBuilder().setCustomId('cancel|no').setLabel('Keep it').setStyle(ButtonStyle.Secondary)
    );
    return interaction.reply({
        content: `Call off **${plan.name}**${plan.repeatWeeks ? ', and stop it coming round again' : ''}? Everyone gets told, and the thread stays until you delete it by hand.`,
        components: [row],
        flags: MessageFlags.Ephemeral
    });
}

export async function handlePlanComponent(interaction) {
    const [, action, planId] = interaction.customId.split('|');

    if (action === 'no') return interaction.update({ content: 'Kept it.', components: [] });

    await interaction.update({ content: 'Calling it off...', components: [] });
    const plan = await getPlan(planId);
    const refusal = cancelRefusal(plan, interaction.user.id);
    if (refusal) return interaction.editReply({ content: refusal });

    const actorName = interaction.member?.displayName || interaction.user.username;
    if (!(await cancelPlan(plan, interaction.user.id, actorName))) {
        return interaction.editReply({ content: 'It was already called off, so I left everyone be.' });
    }
    return interaction.editReply({ content: 'Done, everyone has been told. Delete this thread when you are ready to clear the plan for good.' });
}
