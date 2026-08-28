import { prisma } from "../database";
import { logger } from "../utils/logger";
import type { Bot } from "grammy";

let botInstance: Bot<any> | null = null;
const cleanupTimers = new Map<string, ReturnType<typeof setTimeout>>();

export function setBotInstance(bot: Bot<any>): void {
  botInstance = bot;
}

async function doDelete(chatId: string, messageId: string): Promise<void> {
  if (!botInstance) return;

  try {
    await botInstance.api.deleteMessage(chatId, Number(messageId));
    logger.debug(`O'chirildi: chat=${chatId}, msg=${messageId}`);
  } catch (err: any) {
    if (err?.error_code === 400) {
      logger.debug(`Xabar topilmadi (allaqachon o'chirilgan): chat=${chatId}, msg=${messageId}`);
    } else {
      logger.error(`deleteMessage xatosi: chat=${chatId}, msg=${messageId}`, err);
    }
  }

  try {
    await prisma.scheduledDeletion.deleteMany({
      where: { chatId, messageId },
    });
  } catch {
    // DB'dan o'chirish xatosi muhim emas
  }
}

export function scheduleDeletion(chatId: bigint, messageId: bigint, deleteAt: Date): void {
  const chatIdStr = chatId.toString();
  const messageIdStr = messageId.toString();
  const key = `${chatIdStr}:${messageIdStr}`;

  const now = Date.now();
  const delay = deleteAt.getTime() - now;

  if (delay <= 0) {
    doDelete(chatIdStr, messageIdStr).catch(() => {});
    return;
  }

  const timer = setTimeout(async () => {
    cleanupTimers.delete(key);
    await doDelete(chatIdStr, messageIdStr);
  }, delay);

  cleanupTimers.set(key, timer);
}

export async function recoverPendingDeletions(): Promise<void> {
  const now = new Date();

  const expired = await prisma.scheduledDeletion.findMany({
    where: { deleteAt: { lte: now } },
  });

  for (const entry of expired) {
    await doDelete(entry.chatId, entry.messageId);
  }

  const pending = await prisma.scheduledDeletion.findMany({
    where: { deleteAt: { gt: now } },
  });

  for (const entry of pending) {
    scheduleDeletion(
      BigInt(entry.chatId),
      BigInt(entry.messageId),
      entry.deleteAt
    );
  }

  logger.info(`Recovery: ${expired.length} muddati o'tgan, ${pending.length} kutilayotgan o'chirish.`);
}

export async function cleanupExpiredDeletions(): Promise<void> {
  const now = new Date();

  const expired = await prisma.scheduledDeletion.findMany({
    where: { deleteAt: { lte: now } },
  });

  for (const entry of expired) {
    await doDelete(entry.chatId, entry.messageId);
  }
}

let cleanupInterval: ReturnType<typeof setInterval> | null = null;

export function startCleanupInterval(): void {
  cleanupInterval = setInterval(async () => {
    try {
      await cleanupExpiredDeletions();
    } catch (err) {
      logger.error("Cleanup interval xatosi:", err);
    }
  }, 5000);
}

export function stopCleanupInterval(): void {
  if (cleanupInterval) {
    clearInterval(cleanupInterval);
    cleanupInterval = null;
  }

  for (const timer of cleanupTimers.values()) {
    clearTimeout(timer);
  }
  cleanupTimers.clear();
}
