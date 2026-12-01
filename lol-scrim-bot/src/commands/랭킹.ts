import {
  SlashCommandBuilder,
  EmbedBuilder,
  type ChatInputCommandInteraction,
  MessageFlags,
} from 'discord.js';
import { store } from '../lib/db.js';

export const data = new SlashCommandBuilder()
  .setName('랭킹')
  .setDescription('서버 내전 승수 랭킹');

export async function execute(interaction: ChatInputCommandInteraction) {
  if (!interaction.guildId) {
    await interaction.reply({ content: '서버에서만 가능', flags: MessageFlags.Ephemeral });
    return;
  }

  const rows = store.leaderboard(interaction.guildId, 10);
  if (!rows.length) {
    await interaction.reply({ content: '아직 데이터 없음', flags: MessageFlags.Ephemeral });
    return;
  }

  const lines = rows.map((r, i) => {
    const wr = ((r.wins / r.games) * 100).toFixed(0);
    const kda =
      r.deaths === 0
        ? (r.kills + r.assists).toFixed(1)
        : ((r.kills + r.assists) / r.deaths).toFixed(1);
    return `**${i + 1}.** <@${r.user_id}> — ${r.wins}승/${r.games}판 (${wr}%) · KDA ${kda}`;
  });

  const embed = new EmbedBuilder()
    .setColor(0xe67e22)
    .setTitle('내전 랭킹')
    .setDescription(lines.join('\n'));

  await interaction.reply({ embeds: [embed] });
}
