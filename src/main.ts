import { existsSync } from 'node:fs';
import { createApp } from './bootstrap';
import { readEnvironment } from './config/environment';

async function main() {
  if (existsSync('.env')) process.loadEnvFile('.env');
  const env = readEnvironment(process.env);
  const app = await createApp(env);
  await app.listen(env.PORT, env.HOST);
}
void main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
