import { SlashCommandBuilder, PermissionFlagsBits } from 'discord.js';
import { config } from '../config.js';

function zoneOption(option) {
    return option.setName('timezone').setDescription('The clock this server runs on, like Europe/London').setAutocomplete(true);
}

export const commands = [
    new SlashCommandBuilder()
        .setName('setup')
        .setDescription('Set up the bot: makes a read-only info channel and sorts the planner role')
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
        .addStringOption(zoneOption)
        .toJSON(),
    new SlashCommandBuilder()
        .setName('timezone')
        .setDescription("Show or change the clock this server's plans run on")
        .addStringOption(zoneOption)
        .toJSON(),
    new SlashCommandBuilder()
        .setName('overview')
        .setDescription("Get the overview link for the plan in this thread")
        .toJSON(),
    new SlashCommandBuilder()
        .setName('free')
        .setDescription('Tick the days you are free, without leaving Discord')
        .toJSON(),
    new SlashCommandBuilder()
        .setName('mylink')
        .setDescription('List your links for the plans you are in here')
        .toJSON(),
    new SlashCommandBuilder()
        .setName('mycalendar')
        .setDescription('Get the link to your calendar')
        .toJSON(),
    new SlashCommandBuilder()
        .setName('cancel')
        .setDescription('Call off the plan in this thread')
        .toJSON()
];

//Global commands can take Discord an hour to spread, one server's show at once
export async function registerCommands(client) {
    if (config.discord.devGuildId) {
        const guild = await client.guilds.fetch(config.discord.devGuildId).catch(() => null);
        if (guild) {
            await guild.commands.set(commands);
            console.log(`[bot] registered ${commands.length} command(s) to dev guild ${guild.name}`);
            return;
        }
        console.warn('[bot] DISCORD_DEV_GUILD_ID set but the bot is not in that guild, falling back to global');
    }
    await client.application.commands.set(commands);
    console.log(`[bot] registered ${commands.length} global command(s)`);
}
