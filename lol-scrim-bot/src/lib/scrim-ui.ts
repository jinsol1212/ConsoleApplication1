import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
} from 'discord.js';
import type { Scrim, ScrimPlayer } from './db.js';

export function scrimCustomId(action: string, scrimId: number) {
  return `scrim:${action}:${scrimId}`;
}

export function parseScrimCustomId(id: string): { action: string; scrimId: number } | null {
  const m = id.match(/^scrim:([a-z]+):(\d+)$/);
  if (!m) return null;
  return { action: m[1], scrimId: Number(m[2]) };
}

export function buildScrimEmbed(scrim: Scrim, players: ScrimPlayer[]): EmbedBuilder {
  const team1 = players.filter((p) => p.team === 1);
  const team2 = players.filter((p) => p.team === 2);
  const unassigned = players.filter((p) => p.team == null);

  const lines: string[] = [];
  lines.push(`인원 **${players.length}/${scrim.capacity}** · 상태 \`${scrim.status}\``);
  lines.push('');

  if (team1.length || team2.length) {
    lines.push(`**블루 (팀1)**`);
    lines.push(team1.length ? team1.map((p) => `• <@${p.user_id}>`).join('\n') : '_없음_');
    lines.push('');
    lines.push(`**레드 (팀2)**`);
    lines.push(team2.length ? team2.map((p) => `• <@${p.user_id}>`).join('\n') : '_없음_');
  } else {
    lines.push('**참가자**');
    lines.push(
      unassigned.length
        ? unassigned.map((p, i) => `${i + 1}. <@${p.user_id}>`).join('\n')
        : '_아직 없음 — 참가 눌러_',
    );
  }

  return new EmbedBuilder()
    .setColor(scrim.status === 'open' ? 0x1f8b4c : 0x546e7a)
    .setTitle(`내전 #${scrim.id} · ${scrim.title}`)
    .setDescription(lines.join('\n'))
    .setFooter({ text: `주최자 ID ${scrim.host_id} · 내전 #${scrim.id}` });
}

export function buildScrimComponents(scrim: Scrim) {
  const open = scrim.status === 'open';
  return [
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(scrimCustomId('join', scrim.id))
        .setLabel('참가')
        .setStyle(ButtonStyle.Success)
        .setDisabled(!open),
      new ButtonBuilder()
        .setCustomId(scrimCustomId('leave', scrim.id))
        .setLabel('나가기')
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(!open),
      new ButtonBuilder()
        .setCustomId(scrimCustomId('shuffle', scrim.id))
        .setLabel('팀 섞기')
        .setStyle(ButtonStyle.Primary)
        .setDisabled(!open),
      new ButtonBuilder()
        .setCustomId(scrimCustomId('close', scrim.id))
        .setLabel('마감')
        .setStyle(ButtonStyle.Danger)
        .setDisabled(!open),
    ),
  ];
}
