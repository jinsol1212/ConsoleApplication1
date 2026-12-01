import {
  MessageFlags,
  type ButtonInteraction,
  type InteractionReplyOptions,
} from 'discord.js';
import { store } from '../lib/db.js';
import { buildScrimComponents, buildScrimEmbed, parseScrimCustomId } from '../lib/scrim-ui.js';

async function refreshScrimMessage(interaction: ButtonInteraction, scrimId: number) {
  const scrim = store.getScrim(scrimId);
  if (!scrim) return;
  const players = store.listPlayers(scrimId);
  const payload = {
    embeds: [buildScrimEmbed(scrim, players)],
    components: buildScrimComponents(scrim),
  };
  if (interaction.message.editable) {
    await interaction.message.edit(payload);
  }
}

export async function handleScrimButton(interaction: ButtonInteraction) {
  const parsed = parseScrimCustomId(interaction.customId);
  if (!parsed) return false;

  const { action, scrimId } = parsed;
  const scrim = store.getScrim(scrimId);
  if (!scrim || scrim.guild_id !== interaction.guildId) {
    await interaction.reply({ content: '내전 없음', flags: MessageFlags.Ephemeral });
    return true;
  }

  const ephemeral = (content: string): InteractionReplyOptions => ({
    content,
    flags: MessageFlags.Ephemeral,
  });

  if (action === 'join') {
    const r = store.joinScrim(
      scrimId,
      interaction.user.id,
      interaction.member && 'displayName' in interaction.member
        ? String(interaction.member.displayName)
        : interaction.user.displayName,
    );
    if (!r.ok) {
      await interaction.reply(ephemeral(r.reason));
      return true;
    }
    await interaction.reply(ephemeral('참가 완료'));
    await refreshScrimMessage(interaction, scrimId);
    return true;
  }

  if (action === 'leave') {
    const ok = store.leaveScrim(scrimId, interaction.user.id);
    await interaction.reply(ephemeral(ok ? '나감' : '참가 중이 아님'));
    if (ok) await refreshScrimMessage(interaction, scrimId);
    return true;
  }

  if (action === 'shuffle') {
    if (interaction.user.id !== scrim.host_id && !interaction.memberPermissions?.has('ManageEvents')) {
      await interaction.reply(ephemeral('주최자만 팀 섞기 가능'));
      return true;
    }
    const players = store.listPlayers(scrimId);
    if (players.length < 2) {
      await interaction.reply(ephemeral('최소 2명 필요'));
      return true;
    }
    store.shuffleTeams(scrimId);
    await interaction.reply(ephemeral('팀 섞음'));
    await refreshScrimMessage(interaction, scrimId);
    return true;
  }

  if (action === 'close') {
    if (interaction.user.id !== scrim.host_id && !interaction.memberPermissions?.has('ManageEvents')) {
      await interaction.reply(ephemeral('주최자만 마감 가능'));
      return true;
    }
    store.closeScrim(scrimId);
    await interaction.reply(ephemeral('모집 마감'));
    await refreshScrimMessage(interaction, scrimId);
    return true;
  }

  return false;
}
