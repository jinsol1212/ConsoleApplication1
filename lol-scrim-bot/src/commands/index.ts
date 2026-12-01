import type {
  ChatInputCommandInteraction,
  SlashCommandBuilder,
  SlashCommandOptionsOnlyBuilder,
  SlashCommandSubcommandsOnlyBuilder,
} from 'discord.js';
import * as scrim from './내전.js';
import * as link from './연동.js';
import * as saveMatch from './경기저장.js';
import * as stats from './전적.js';
import * as rank from './랭킹.js';

export type Command = {
  data: SlashCommandBuilder | SlashCommandOptionsOnlyBuilder | SlashCommandSubcommandsOnlyBuilder;
  execute: (interaction: ChatInputCommandInteraction) => Promise<void>;
};

export const commands: Command[] = [scrim, link, saveMatch, stats, rank];

export const commandMap = new Map(commands.map((c) => [c.data.name, c]));
