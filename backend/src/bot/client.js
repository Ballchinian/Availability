import { Client, GatewayIntentBits } from 'discord.js';
import { config } from '../config.js';
import { attachEvents } from './events.js';

//GuildMembers is privileged, so it has to be switched on in Discord's developer portal too
export const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMembers
    ]
});

let started = false;

export async function startBot() {
    if (!config.discord.token) {
        console.warn('[bot] no DISCORD_BOT_TOKEN set, running the api without the bot');
        return null;
    }
    if (started) return client;

    attachEvents(client);

    await client.login(config.discord.token);
    started = true;
    return client;
}
