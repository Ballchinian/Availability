import { MessageFlags } from 'discord.js';
import { startSetup, handleSetupComponent } from './setup.js';
import { handleTimeZone, handleZoneAutocomplete } from './timezone.js';
import { handleFree, handleFreeComponent } from './availability.js';
import { handleInterest, handleMakeForm } from './interest.js';
import { handleStart, handleStartForm } from './start.js';
import { handleOverview, handleCancel, handlePlanComponent, handleDrop, handleUndrop, handleJoin, handleJoinModal, handleVote, handleVoteModal, handleBlockDay, handleUnblockDay } from './plans/index.js';

const COMMANDS = new Map([
    ['setup', startSetup],
    ['timezone', handleTimeZone],
    ['overview', handleOverview],
    ['free', handleFree],
    ['cancel', handleCancel]
]);

const MODALS = new Map([
    ['startform', handleStartForm],
    ['interestform', handleStartForm],
    ['makeplan', handleMakeForm],
    ['votemodal', handleVoteModal],
    ['joinmodal', handleJoinModal],
    //Boxes opened before drop out became Not for me still send dropmodal
    ['dropmodal', handleJoinModal]
]);

const COMPONENTS = new Map([
    ['start', handleStart],
    ['interest', handleInterest],
    ['free', handleFreeComponent],
    ['setup', handleSetupComponent],
    ['cancel', handlePlanComponent],
    ['vote', handleVote],
    ['join', handleJoin],
    ['undrop', handleUndrop],
    ['drop', handleDrop],
    ['unblock', handleUnblockDay],
    ['block', handleBlockDay]
]);

function handlerFor(interaction) {
    if (interaction.isAutocomplete()) return handleZoneAutocomplete;
    if (interaction.isChatInputCommand()) return COMMANDS.get(interaction.commandName);
    const kind = interaction.customId?.split('|')[0];
    if (interaction.isModalSubmit()) return MODALS.get(kind);
    if (interaction.isMessageComponent()) return COMPONENTS.get(kind);
    return null;
}

export async function handleInteraction(interaction) {
    try {
        await handlerFor(interaction)?.(interaction);
    } catch (err) {
        console.error('[bot] interaction failed:', err);
        await replyError(interaction);
    }
}

async function replyError(interaction) {
    const body = { content: 'something went wrong on my end, give it another go.', flags: MessageFlags.Ephemeral };
    try {
        if (interaction.deferred || interaction.replied) {
            await interaction.followUp(body);
        } else if (interaction.isRepliable()) {
            await interaction.reply(body);
        }
    } catch {
        //Nothing left to answer
    }
}
