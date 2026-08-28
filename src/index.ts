import * as fs from "fs";
import * as path from "path";
import { Bot, GrammyError, HttpError } from "grammy";
import { config } from "./config";
import { connectDatabase, disconnectDatabase } from "./database";
import { logger } from "./utils/logger";
import { handleMessage, handleMemberAddGuide } from "./handlers/message";
import { handleChatMember } from "./handlers/member";
import { handleAdmin, handleAdminCallback } from "./handlers/admin";
import {
  setBotInstance,
  recoverPendingDeletions,
  startCleanupInterval,
  stopCleanupInterval,
} from "./services/deletion";

const PID_FILE = path.join(process.cwd(), "bot.pid");

function acquirePidLock(): boolean {
  if (fs.existsSync(PID_FILE)) {
    const existingPid = parseInt(fs.readFileSync(PID_FILE, "utf-8").trim(), 10);
    if (!isNaN(existingPid)) {
      try {
        process.kill(existingPid, 0);
        console.error(`Bot allaqachon ishlayapti (PID: ${existingPid}). Yangi nusxa ishga tushirilmadi.`);
        return false;
      } catch {
        // PID mavjud emas — eski faylni yangilaymiz
      }
    }
  }

  fs.writeFileSync(PID_FILE, process.pid.toString(), "utf-8");
  return true;
}

function releasePidLock(): void {
  try {
    if (fs.existsSync(PID_FILE)) {
      const pid = parseInt(fs.readFileSync(PID_FILE, "utf-8").trim(), 10);
      if (pid === process.pid) {
        fs.unlinkSync(PID_FILE);
      }
    }
  } catch {
    // xavfsiz o'chirish
  }
}

async function main(): Promise<void> {
  if (!acquirePidLock()) {
    process.exit(1);
  }

  process.on("SIGINT", () => {
    logger.info("SIGINT qabul qilindi, tozalanmoqda...");
    cleanup();
    process.exit(0);
  });

  process.on("SIGTERM", () => {
    logger.info("SIGTERM qabul qilindi, tozalanmoqda...");
    cleanup();
    process.exit(0);
  });

  await connectDatabase();
  logger.info("Database ulandi.");

  const bot = new Bot(config.botToken);

  setBotInstance(bot);

  bot.use(async (ctx, next) => {
    if (ctx.chatMember) {
      await handleChatMember(ctx);
    }
    if (ctx.message && ctx.message.text) {
      if (ctx.message.text.startsWith("/admin")) {
        await handleAdmin(ctx);
      } else {
        await handleMessage(ctx);
      }
    }
    if (ctx.callbackQuery && ctx.callbackQuery.data?.startsWith("admin_")) {
      await handleAdminCallback(ctx);
    } else if (ctx.callbackQuery && ctx.callbackQuery.data === "member_add_guide") {
      await handleMemberAddGuide(ctx);
    }
    await next();
  });

  bot.catch((err) => {
    const ctx = err.ctx;
    logger.error(`Xato update ${ctx.update.update_id} ishlashda:`, err);

    const e = err.error;
    if (e instanceof GrammyError) {
      logger.error(`Grammy xatosi: ${e.description}`);
    } else if (e instanceof HttpError) {
      logger.error(`HTTP xatosi:`, e);
    } else {
      logger.error("Noma'lum xato:", e);
    }
  });

  await recoverPendingDeletions();
  startCleanupInterval();

  logger.info(`Bot ishga tushdi: @${(await bot.api.getMe()).username}`);

  bot.start({
    allowed_updates: ["chat_member", "message", "callback_query"],
    drop_pending_updates: config.nodeEnv !== "production",
  });
}

function cleanup(): void {
  stopCleanupInterval();
  releasePidLock();
  disconnectDatabase().catch(() => {});
}

main().catch((err) => {
  logger.error("Bot ishga tushmadi:", err);
  releasePidLock();
  process.exit(1);
});
