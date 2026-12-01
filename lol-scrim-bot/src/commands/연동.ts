import {
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
  MessageFlags,
} from 'discord.js';
import { store } from '../lib/db.js';
import { resolvePuuid } from '../lib/riot.js';
import { config } from '../config.js';

export const data = new SlashCommandBuilder()
  .setName('연동')
  .setDescription('디스코드 ↔ 롤 닉네임 연동 (경기결과 자동 매칭)')
  .addStringOption((o) =>
    o.setName('라이엇id').setDescription('예: Hide on bush#KR1').setRequired(true),
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  if (!interaction.guildId) {
    await interaction.reply({ content: '서버에서만 가능', flags: MessageFlags.Ephemeral });
    return;
  }

  const raw = interaction.options.getString('라이엇id', true).trim();
  const parts = raw.split('#');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    await interaction.reply({
      content: '형식: `게임이름#태그` (예: `Faker#KR1`)',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }
  const [gameName, tagLine] = parts;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  let puuid: string | undefined;
  if (config.riotApiKey) {
    try {
      puuid = await resolvePuuid(gameName, tagLine);
    } catch (e) {
      await interaction.editReply(`연동 저장은 함. Riot 조회 실패: ${(e as Error).message}`);
      store.linkRiot(interaction.guildId, interaction.user.id, gameName, tagLine);
      return;
    }
  }

  store.linkRiot(interaction.guildId, interaction.user.id, gameName, tagLine, puuid);
  await interaction.editReply(`연동 완료: **${gameName}#${tagLine}**${puuid ? ' (puuid OK)' : ''}`);
}
