import {
  SlashCommandBuilder,
  EmbedBuilder,
  type ChatInputCommandInteraction,
  MessageFlags,
} from 'discord.js';
import { store } from '../lib/db.js';
import { fetchMatch, formatRiotId, normalizeMatchId } from '../lib/riot.js';
import { config } from '../config.js';

export const data = new SlashCommandBuilder()
  .setName('경기저장')
  .setDescription('경기코드(matchId)로 Riot 결과 가져와 저장')
  .addStringOption((o) =>
    o
      .setName('코드')
      .setDescription('예: KR_7123456789')
      .setRequired(true),
  )
  .addIntegerOption((o) =>
    o.setName('내전번호').setDescription('연결할 내전 #ID (선택)').setRequired(false).setMinValue(1),
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  if (!interaction.guildId) {
    await interaction.reply({ content: '서버에서만 가능', flags: MessageFlags.Ephemeral });
    return;
  }
  if (!config.riotApiKey) {
    await interaction.reply({
      content: '`RIOT_API_KEY` 없음. `.env` 설정 후 재시작.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const code = interaction.options.getString('코드', true);
  const scrimId = interaction.options.getInteger('내전번호');
  const matchId = normalizeMatchId(code);

  if (scrimId) {
    const scrim = store.getScrim(scrimId);
    if (!scrim || scrim.guild_id !== interaction.guildId) {
      await interaction.reply({ content: '내전 번호 없음', flags: MessageFlags.Ephemeral });
      return;
    }
  }

  await interaction.deferReply();

  try {
    const match = await fetchMatch(matchId);
    const winTeam = match.info.teams.find((t) => t.win)?.teamId ?? 0;

    const players = match.info.participants.map((p) => {
      const riotId = formatRiotId(p);
      const [gameName, tagLine] = riotId.includes('#')
        ? (riotId.split('#') as [string, string])
        : [riotId, ''];
      const linked = tagLine
        ? store.findDiscordByRiotId(interaction.guildId!, gameName, tagLine)
        : undefined;
      return {
        puuid: p.puuid || null,
        riotId,
        discordUserId: linked?.user_id ?? null,
        champion: p.championName,
        teamId: p.teamId,
        win: p.win,
        kills: p.kills,
        deaths: p.deaths,
        assists: p.assists,
        cs: p.totalMinionsKilled + p.neutralMinionsKilled,
      };
    });

    const saved = store.saveMatch({
      matchId: match.metadata.matchId,
      guildId: interaction.guildId,
      scrimId: scrimId ?? null,
      gameMode: match.info.gameMode,
      durationSec: match.info.gameDuration,
      wonTeam: winTeam,
      rawJson: JSON.stringify(match),
      savedBy: interaction.user.id,
      players,
    });

    if (!saved.ok) {
      await interaction.editReply(saved.reason);
      return;
    }

    const blue = players.filter((p) => p.teamId === 100);
    const red = players.filter((p) => p.teamId === 200);
    const fmt = (list: typeof players) =>
      list
        .map(
          (p) =>
            `${p.win ? '✅' : '❌'} ${p.champion} · ${p.kills}/${p.deaths}/${p.assists} · ${p.riotId}${
              p.discordUserId ? ` (<@${p.discordUserId}>)` : ''
            }`,
        )
        .join('\n');

    const mins = Math.floor(match.info.gameDuration / 60);
    const secs = match.info.gameDuration % 60;
    const embed = new EmbedBuilder()
      .setColor(0xc89b3c)
      .setTitle(`경기 저장 · ${match.metadata.matchId}`)
      .setDescription(
        [
          `모드 \`${match.info.gameMode}\` · ${mins}분 ${secs}초`,
          scrimId ? `내전 #${scrimId} 연결됨` : '내전 미연결',
          '',
          '**블루**',
          fmt(blue) || '_없음_',
          '',
          '**레드**',
          fmt(red) || '_없음_',
        ].join('\n'),
      );

    await interaction.editReply({ embeds: [embed] });
  } catch (e) {
    await interaction.editReply(`저장 실패: ${(e as Error).message}`);
  }
}
