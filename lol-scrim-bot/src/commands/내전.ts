import {
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
  MessageFlags,
} from 'discord.js';
import { store } from '../lib/db.js';
import { buildScrimComponents, buildScrimEmbed } from '../lib/scrim-ui.js';

export const data = new SlashCommandBuilder()
  .setName('내전')
  .setDescription('롤 내전 인원 모집')
  .addSubcommand((s) =>
    s
      .setName('모집')
      .setDescription('내전 모집글 만들기')
      .addStringOption((o) => o.setName('제목').setDescription('내전 이름').setRequired(false))
      .addIntegerOption((o) =>
        o
          .setName('인원')
          .setDescription('모집 인원 (기본 10)')
          .setMinValue(2)
          .setMaxValue(20)
          .setRequired(false),
      ),
  )
  .addSubcommand((s) =>
    s
      .setName('현황')
      .setDescription('내전 현황 보기')
      .addIntegerOption((o) =>
        o.setName('번호').setDescription('내전 #ID').setRequired(true).setMinValue(1),
      ),
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  const sub = interaction.options.getSubcommand();
  if (!interaction.guildId || !interaction.channelId) {
    await interaction.reply({ content: '서버 채널에서만 가능', flags: MessageFlags.Ephemeral });
    return;
  }

  if (sub === '모집') {
    const title = interaction.options.getString('제목') || '롤 내전';
    const capacity = interaction.options.getInteger('인원') || 10;
    const scrim = store.createScrim({
      guildId: interaction.guildId,
      channelId: interaction.channelId,
      hostId: interaction.user.id,
      title,
      capacity,
    });
    const players = store.listPlayers(scrim.id);
    const msg = await interaction.reply({
      embeds: [buildScrimEmbed(scrim, players)],
      components: buildScrimComponents(scrim),
      fetchReply: true,
    });
    store.setScrimMessage(scrim.id, msg.id);
    return;
  }

  if (sub === '현황') {
    const id = interaction.options.getInteger('번호', true);
    const scrim = store.getScrim(id);
    if (!scrim || scrim.guild_id !== interaction.guildId) {
      await interaction.reply({ content: '내전 없음', flags: MessageFlags.Ephemeral });
      return;
    }
    const players = store.listPlayers(id);
    await interaction.reply({
      embeds: [buildScrimEmbed(scrim, players)],
      components: scrim.status === 'open' ? buildScrimComponents(scrim) : [],
      flags: MessageFlags.Ephemeral,
    });
  }
}
