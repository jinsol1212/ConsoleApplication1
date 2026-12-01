import {
  SlashCommandBuilder,
  EmbedBuilder,
  type ChatInputCommandInteraction,
  MessageFlags,
} from 'discord.js';
import { store } from '../lib/db.js';

export const data = new SlashCommandBuilder()
  .setName('전적')
  .setDescription('저장된 내전 전적')
  .addUserOption((o) => o.setName('유저').setDescription('볼 사람 (기본: 나)').setRequired(false));

export async function execute(interaction: ChatInputCommandInteraction) {
  if (!interaction.guildId) {
    await interaction.reply({ content: '서버에서만 가능', flags: MessageFlags.Ephemeral });
    return;
  }

  const user = interaction.options.getUser('유저') ?? interaction.user;
  const s = store.playerStats(interaction.guildId, user.id);
  const games = s.games || 0;
  if (!games) {
    await interaction.reply({
      content: `<@${user.id}> 저장된 경기 없음. \`/연동\` 후 \`/경기저장\` 필요.`,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const wins = s.wins || 0;
  const kills = s.kills || 0;
  const deaths = s.deaths || 0;
  const assists = s.assists || 0;
  const wr = ((wins / games) * 100).toFixed(1);
  const kda = deaths === 0 ? (kills + assists).toFixed(2) : ((kills + assists) / deaths).toFixed(2);

  const embed = new EmbedBuilder()
    .setColor(0x3498db)
    .setTitle(`${user.displayName} 내전 전적`)
    .setDescription(
      [
        `게임 **${games}** · 승 **${wins}** · 패 **${games - wins}** · 승률 **${wr}%**`,
        `KDA **${kda}** (${kills}/${deaths}/${assists})`,
        `CS 합 **${s.cs || 0}**`,
      ].join('\n'),
    );

  await interaction.reply({ embeds: [embed] });
}
