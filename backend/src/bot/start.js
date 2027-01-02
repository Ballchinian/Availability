import {
    ActionRowBuilder, ButtonBuilder, ButtonStyle, LabelBuilder, ModalBuilder, RadioGroupBuilder,
    TextInputBuilder, TextInputStyle, UserSelectMenuBuilder
} from 'discord.js';
import { config } from '../config.js';
import { guildContext } from '../api/context.js';
import { startPlan } from '../api/startPlan.js';
import { shiftDate, PLAN_SPANS, TIMES_OF_DAY } from '../lib/dates.js';
import { todayIn } from '../lib/zones.js';
import { linkButton } from './plans/cards.js';
import { replyAlone } from './private.js';
import { createUrl, editUrl } from './util.js';

const row = (...buttons) => new ActionRowBuilder().addComponents(buttons);
const press = (id, label, style) => new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);

export function infoPost() {
    return {
        content: "Pick who's coming and I'll find a day you can all make.",
        components: [row(press('start|open', 'Start a plan', ButtonStyle.Primary), linkButton('My plans', `${config.baseUrl}/#/`))]
    };
}

const question = (guildId) => ({
    content: 'Do you have a date yet?',
    components: [row(
        press('start|find', 'No, find one', ButtonStyle.Primary),
        linkButton('Yes, we have a date', `${createUrl(guildId)}?day`),
        linkButton('Use the website', createUrl(guildId))
    )]
});

const refusal = (cfg) => ({
    content: `Ask an admin for the <@&${cfg.plannerRoleId}> role to start a plan.`,
    components: [],
    allowedMentions: { parse: [] }
});

export async function handleStart(interaction) {
    const { guildId, user } = interaction;
    if (interaction.customId === 'start|find') return interaction.showModal(planBox(user.id));

    const ctx = await guildContext(guildId, user.id);
    if (ctx.error) return replyAlone(interaction, { content: ctx.message });
    return replyAlone(interaction, ctx.isPlanner ? question(guildId) : refusal(ctx.cfg));
}

function planBox(userId) {
    const ask = (label) => new LabelBuilder().setLabel(label);
    const text = (id, style, max) => new TextInputBuilder().setCustomId(id).setStyle(style).setMaxLength(max);
    //Discord takes at most 25 people in a list
    const people = new UserSelectMenuBuilder().setCustomId('who').setMinValues(1).setMaxValues(25).setDefaultUsers(userId);
    const choose = (id, options) => new RadioGroupBuilder().setCustomId(id).setOptions(options);
    const spans = PLAN_SPANS.map(({ label, days }) => ({ label, value: String(days), default: days === 28 }));
    const times = TIMES_OF_DAY.map((time) => ({ ...time, default: time.value === 'any' }));

    //Discord takes at most five parts in a form
    return new ModalBuilder()
        .setCustomId('startform')
        .setTitle('Start a plan')
        .addLabelComponents(
            ask('What are you planning?').setTextInputComponent(text('name', TextInputStyle.Short, 90)),
            ask("Who's coming?").setUserSelectMenuComponent(people),
            ask('When?').setRadioGroupComponent(choose('when', spans)),
            ask('What time of day?').setRadioGroupComponent(choose('timeOfDay', times)),
            ask('Anything they should know?').setTextInputComponent(text('about', TextInputStyle.Paragraph, 280).setRequired(false))
        );
}

export async function handleStartForm(interaction) {
    await interaction.deferUpdate();
    const { guildId, user, fields } = interaction;
    const ctx = await guildContext(guildId, user.id);
    if (ctx.error) return interaction.editReply({ content: ctx.message, components: [] });
    if (!ctx.isPlanner) return interaction.editReply(refusal(ctx.cfg));

    const today = todayIn(ctx.cfg.timeZone);
    const name = fields.getTextInputValue('name');
    const { error, planId, dropped } = await startPlan(ctx, user.id, {
        name,
        description: fields.getTextInputValue('about'),
        participantIds: [...fields.getSelectedUsers('who').keys()],
        start: shiftDate(today, 1),
        end: shiftDate(today, Number(fields.getRadioGroup('when'))),
        timeOfDay: fields.getRadioGroup('timeOfDay')
    });
    if (error) return interaction.editReply({ ...question(guildId), content: error });

    const left = dropped ? `\nI can't invite bots, so I left out ${dropped}.` : '';
    return interaction.editReply({
        content: `**${name.trim()}** is up.${left}`,
        components: [row(linkButton('Change something', editUrl(planId)))],
        allowedMentions: { parse: [] }
    });
}
