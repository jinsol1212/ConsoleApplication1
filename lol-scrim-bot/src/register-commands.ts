import { REST, Routes } from 'discord.js';
import { config } from './config.js';
import { commands } from './commands/index.js';

const body = commands.map((c) => c.data.toJSON());
const rest = new REST({ version: '10' }).setToken(config.token);

async function main() {
  if (config.guildId) {
    const data = await rest.put(Routes.applicationGuildCommands(config.clientId, config.guildId), {
      body,
    });
    console.log(`Guild commands registered: ${(data as unknown[]).length} @ ${config.guildId}`);
  } else {
    const data = await rest.put(Routes.applicationCommands(config.clientId), { body });
    console.log(`Global commands registered: ${(data as unknown[]).length}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
