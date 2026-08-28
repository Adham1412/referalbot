"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.setBotInstance = setBotInstance;
exports.scheduleDeletion = scheduleDeletion;
exports.recoverPendingDeletions = recoverPendingDeletions;
exports.cleanupExpiredDeletions = cleanupExpiredDeletions;
exports.startCleanupInterval = startCleanupInterval;
exports.stopCleanupInterval = stopCleanupInterval;
const database_1 = require("../database");
const logger_1 = require("../utils/logger");
let botInstance = null;
const cleanupTimers = new Map();
function setBotInstance(bot) {
    botInstance = bot;
}
async function doDelete(chatId, messageId) {
    if (!botInstance)
        return;
    try {
        await botInstance.api.deleteMessage(chatId, Number(messageId));
        logger_1.logger.debug(`O'chirildi: chat=${chatId}, msg=${messageId}`);
    }
    catch (err) {
        if (err?.error_code === 400) {
            logger_1.logger.debug(`Xabar topilmadi (allaqachon o'chirilgan): chat=${chatId}, msg=${messageId}`);
        }
        else {
            logger_1.logger.error(`deleteMessage xatosi: chat=${chatId}, msg=${messageId}`, err);
        }
    }
    try {
        await database_1.prisma.scheduledDeletion.deleteMany({
            where: { chatId, messageId },
        });
    }
    catch {
        // DB'dan o'chirish xatosi muhim emas
    }
}
function scheduleDeletion(chatId, messageId, deleteAt) {
    const chatIdStr = chatId.toString();
    const messageIdStr = messageId.toString();
    const key = `${chatIdStr}:${messageIdStr}`;
    const now = Date.now();
    const delay = deleteAt.getTime() - now;
    if (delay <= 0) {
        doDelete(chatIdStr, messageIdStr).catch(() => { });
        return;
    }
    const timer = setTimeout(async () => {
        cleanupTimers.delete(key);
        await doDelete(chatIdStr, messageIdStr);
    }, delay);
    cleanupTimers.set(key, timer);
}
async function recoverPendingDeletions() {
    const now = new Date();
    const expired = await database_1.prisma.scheduledDeletion.findMany({
        where: { deleteAt: { lte: now } },
    });
    for (const entry of expired) {
        await doDelete(entry.chatId, entry.messageId);
    }
    const pending = await database_1.prisma.scheduledDeletion.findMany({
        where: { deleteAt: { gt: now } },
    });
    for (const entry of pending) {
        scheduleDeletion(BigInt(entry.chatId), BigInt(entry.messageId), entry.deleteAt);
    }
    logger_1.logger.info(`Recovery: ${expired.length} muddati o'tgan, ${pending.length} kutilayotgan o'chirish.`);
}
async function cleanupExpiredDeletions() {
    const now = new Date();
    const expired = await database_1.prisma.scheduledDeletion.findMany({
        where: { deleteAt: { lte: now } },
    });
    for (const entry of expired) {
        await doDelete(entry.chatId, entry.messageId);
    }
}
let cleanupInterval = null;
function startCleanupInterval() {
    cleanupInterval = setInterval(async () => {
        try {
            await cleanupExpiredDeletions();
        }
        catch (err) {
            logger_1.logger.error("Cleanup interval xatosi:", err);
        }
    }, 5000);
}
function stopCleanupInterval() {
    if (cleanupInterval) {
        clearInterval(cleanupInterval);
        cleanupInterval = null;
    }
    for (const timer of cleanupTimers.values()) {
        clearTimeout(timer);
    }
    cleanupTimers.clear();
}
//# sourceMappingURL=deletion.js.map