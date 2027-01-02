import {
    ActionRowBuilder, ButtonBuilder, ButtonStyle, LabelBuilder, ModalBuilder, RadioGroupBuilder,
    StringSelectMenuBuilder, TextInputBuilder, TextInputStyle, UserSelectMenuBuilder
} from 'discord.js';
import { config } from '../config.js';
import { guildContext } from '../api/context.js';
import { startPlan } from '../api/startPlan.js';
import { shiftDate, PLAN_SPANS, TIMES_OF_DAY } from '../lib/dates.js';
import { todayIn } from '../lib/zones.js';
import { linkButton } from './plans/cards.js';
import { replyAlone } from './private.js';
import { createUrl, editUrl, overviewUrl } from './util.js';

const row = (...buttons) => new ActionRowBuilder().addComponents(buttons);
const press = (id, label, style) => new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);

export function infoPost() {
    return {
        content: "Pick who's coming and I'll find a day you can all make.",
        components: [row(press('start|open', 'Start a plan', ButtonStyle.Primary), linkButton('My plans', `${config.baseUrl}/#/`))]
    };
}

const seenBy = (isPublic) => (isPublic ? 'public' : 'private');

function question(guildId, isPublic) {
    const website = (...query) => {
        const all = [...query, !isPublic && 'private'].filter(Boolean);
        return createUrl(guildId) + (all.length ? `?${all.join('&')}` : '');
    };
    const see = new StringSelectMenuBuilder().setCustomId('start|see').addOptions(
        { label: 'Everyone here can see it', value: 'public', default: isPublic },
        { label: 'Only people I pick can see it', value: 'private', default: !isPublic }
    );
    return {
        content: 'Do you have a date yet?',
        components: [row(see), row(
            press(`start|find|${seenBy(isPublic)}`, 'No, find one', ButtonStyle.Primary),
            linkButton('Yes, we have a date', website('day')),
            press(`start|interest|${seenBy(isPublic)}`, "Just see who's interested", ButtonStyle.Secondary),
            linkButton('Use the website', website())
        )]
    };
}

const refusal = (cfg) => ({
    content: `Ask an admin for the <@&${cfg.plannerRoleId}> role to start a plan.`,
    components: [],
    allowedMentions: { parse: [] }
});

export async function handleStart(interaction) {
    const { guildId, user } = interaction;
    const [, step, seen] = interaction.customId.split('|');
    if (step === 'find') return interaction.showModal(planBox(user.id, seen === 'public'));
    if (step === 'interest') return interaction.showModal(interestBox(user.id, seen === 'public'));
    if (step === 'see') return interaction.update(question(guildId, interaction.values[0] === 'public'));

    const ctx = await guildContext(guildId, user.id);
    if (ctx.error) return replyAlone(interaction, { content: ctx.message });
    return replyAlone(interaction, ctx.isPlanner ? question(guildId, true) : refusal(ctx.cfg));
}

const ask = (label) => new LabelBuilder().setLabel(label);
const text = (id, style, max) => new TextInputBuilder().setCustomId(id).setStyle(style).setMaxLength(max);
const choose = (id, options) => new RadioGroupBuilder().setCustomId(id).setOptions(options);

const namePart = () => ask('What are you planning?').setTextInputComponent(text('name', TextInputStyle.Short, 90));
const aboutPart = () => ask('Anything they should know?').setTextInputComponent(text('about', TextInputStyle.Paragraph, 280).setRequired(false));
//Discord takes at most 25 people in a list
const peoplePart = (label, userId) =>
    ask(label).setUserSelectMenuComponent(new UserSelectMenuBuilder().setCustomId('who').setMinValues(1).setMaxValues(25).setDefaultUsers(userId));

export const spanPart = () =>
    ask('When?').setRadioGroupComponent(choose('when', PLAN_SPANS.map(({ label, days }) => ({ label, value: String(days), default: days === 28 }))));
export const timePart = () =>
    ask('What time of day?').setRadioGroupComponent(choose('timeOfDay', TIMES_OF_DAY.map((time) => ({ ...time, default: time.value === 'any' }))));

//Discord takes at most five parts in a form
const planBox = (userId, isPublic) =>
    new ModalBuilder()
        .setCustomId(`startform|${seenBy(isPublic)}`)
        .setTitle('Start a plan')
        .addLabelComponents(namePart(), peoplePart(isPublic ? 'Who should I notify?' : "Who's coming?", userId), spanPart(), timePart(), aboutPart());

const interestBox = (userId, isPublic) =>
    new ModalBuilder()
        .setCustomId(`interestform|${seenBy(isPublic)}`)
        .setTitle("See who's interested")
        .addLabelComponents(namePart(), peoplePart(isPublic ? 'Who should I notify?' : 'Who should I ask?', userId), aboutPart());

export function askedFor(fields, zone) {
    const today = todayIn(zone);
    return {
        start: shiftDate(today, 1),
        end: shiftDate(today, Number(fields.getRadioGroup('when'))),
        timeOfDay: fields.getRadioGroup('timeOfDay')
    };
}

export async function handleStartForm(interaction) {
    await interaction.deferUpdate();
    const { guildId, user, fields } = interaction;
    const ctx = await guildContext(guildId, user.id);
    if (ctx.error) return interaction.editReply({ content: ctx.message, components: [] });
    if (!ctx.isPlanner) return interaction.editReply(refusal(ctx.cfg));

    const [kind, seen] = interaction.customId.split('|');
    const [interest, isPublic] = [kind === 'interestform', seen === 'public'];
    const participantIds = [...fields.getSelectedUsers('who').keys()];
    const name = fields.getTextInputValue('name');
    const { error, planId, dropped } = await startPlan(ctx, user.id, {
        name,
        description: fields.getTextInputValue('about'),
        participantIds,
        isPublic,
        ...(interest ? { interest } : askedFor(fields, ctx.cfg.timeZone))
    });
    if (error) return interaction.editReply({ ...question(guildId, isPublic), content: error });

    const justThem = isPublic && !interest && participantIds.every((id) => id === user.id);
    const ready = justThem ? " Pick a day whenever you're ready." : '';
    const left = dropped ? `\nI can't invite bots, so I left out ${dropped}.` : '';
    return interaction.editReply({
        content: `**${name.trim()}** is up.${ready}${left}`,
        components: [row(interest ? linkButton("See who's interested", overviewUrl(planId)) : linkButton('Change something', editUrl(planId)))],
        allowedMentions: { parse: [] }
    });
}
