import { MessageFlags } from 'discord.js';

const lastSeen = new Map();

//Discord lets a private reply be removed for 15 minutes, so an older one stays until they dismiss it
export async function replyAlone(interaction, payload) {
    const last = lastSeen.get(interaction.user.id);
    lastSeen.set(interaction.user.id, interaction);
    await interaction.reply({ ...payload, flags: MessageFlags.Ephemeral });
    last?.deleteReply().catch(() => {});
}
