import dotenv from "dotenv";
dotenv.config();

export const config = {
  botToken: process.env.BOT_TOKEN ?? "",
  databaseUrl: process.env.DATABASE_URL ?? "file:./dev.db",
  nodeEnv: process.env.NODE_ENV ?? "development",
} as const;

if (!config.botToken) {
  throw new Error("BOT_TOKEN topilmadi. .env faylni tekshiring.");
}
