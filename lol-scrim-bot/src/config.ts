import 'dotenv/config';

function requireEnv(name: string): string {
  const v = process.env[name]?.trim();
  if (!v) throw new Error(`Missing env: ${name}`);
  return v;
}

export const config = {
  token: requireEnv('DISCORD_TOKEN'),
  clientId: requireEnv('DISCORD_CLIENT_ID'),
  guildId: process.env.DISCORD_GUILD_ID?.trim() || '',
  riotApiKey: process.env.RIOT_API_KEY?.trim() || '',
  riotPlatform: (process.env.RIOT_PLATFORM || 'kr').toLowerCase(),
  riotRegion: (process.env.RIOT_REGION || 'asia').toLowerCase(),
};
