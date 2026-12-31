import { PermissionsBitField, PermissionFlagsBits as P } from 'discord.js';

//Discord split Pin Messages out of Manage Messages, and without it pinning quietly fails
export const requiredPermissions = new PermissionsBitField([
    P.ViewChannel,
    P.SendMessages,
    P.SendMessagesInThreads,
    P.CreatePublicThreads,
    P.CreatePrivateThreads,
    P.ManageThreads,
    P.ManageChannels,
    P.PinMessages,
    P.ManageRoles,
    P.ReadMessageHistory,
    P.EmbedLinks
]);

export function canPlan(member, cfg) {
    return member.permissions.has(P.ManageGuild) || member.roles.cache.has(cfg.plannerRoleId);
}

export function inviteUrl(clientId) {
    return `https://discord.com/oauth2/authorize?client_id=${clientId}&permissions=${requiredPermissions.bitfield}&scope=bot%20applications.commands`;
}
