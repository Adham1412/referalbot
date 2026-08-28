"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const grammy_1 = require("grammy");
const config_1 = require("./config");
const database_1 = require("./database");
const logger_1 = require("./utils/logger");
const message_1 = require("./handlers/message");
const member_1 = require("./handlers/member");
const admin_1 = require("./handlers/admin");
const deletion_1 = require("./services/deletion");
const PID_FILE = path.join(process.cwd(), "bot.pid");
function acquirePidLock() {
    if (fs.existsSync(PID_FILE)) {
        const existingPid = parseInt(fs.readFileSync(PID_FILE, "utf-8").trim(), 10);
        if (!isNaN(existingPid)) {
            try {
                process.kill(existingPid, 0);
                console.error(`Bot allaqachon ishlayapti (PID: ${existingPid}). Yangi nusxa ishga tushirilmadi.`);
                return false;
            }
            catch {
                // PID mavjud emas — eski faylni yangilaymiz
            }
        }
    }
    fs.writeFileSync(PID_FILE, process.pid.toString(), "utf-8");
    return true;
}
function releasePidLock() {
    try {
        if (fs.existsSync(PID_FILE)) {
            const pid = parseInt(fs.readFileSync(PID_FILE, "utf-8").trim(), 10);
            if (pid === process.pid) {
                fs.unlinkSync(PID_FILE);
            }
        }
    }
    catch {
        // xavfsiz o'chirish
    }
}
async function main() {
    if (!acquirePidLock()) {
        process.exit(1);
    }
    process.on("SIGINT", () => {
        logger_1.logger.info("SIGINT qabul qilindi, tozalanmoqda...");
        cleanup();
        process.exit(0);
    });
    process.on("SIGTERM", () => {
        logger_1.logger.info("SIGTERM qabul qilindi, tozalanmoqda...");
        cleanup();
        process.exit(0);
    });
    await (0, database_1.connectDatabase)();
    logger_1.logger.info("Database ulandi.");
    const bot = new grammy_1.Bot(config_1.config.botToken);
    (0, deletion_1.setBotInstance)(bot);
    bot.use(async (ctx, next) => {
        if (ctx.chatMember) {
            await (0, member_1.handleChatMember)(ctx);
        }
        if (ctx.message && ctx.message.text) {
            if (ctx.message.text.startsWith("/admin")) {
                await (0, admin_1.handleAdmin)(ctx);
            }
            else {
                await (0, message_1.handleMessage)(ctx);
            }
        }
        if (ctx.callbackQuery && ctx.callbackQuery.data?.startsWith("admin_")) {
            await (0, admin_1.handleAdminCallback)(ctx);
        }
        else if (ctx.callbackQuery && ctx.callbackQuery.data === "member_add_guide") {
            await (0, message_1.handleMemberAddGuide)(ctx);
        }
        await next();
    });
    bot.catch((err) => {
        const ctx = err.ctx;
        logger_1.logger.error(`Xato update ${ctx.update.update_id} ishlashda:`, err);
        const e = err.error;
        if (e instanceof grammy_1.GrammyError) {
            logger_1.logger.error(`Grammy xatosi: ${e.description}`);
        }
        else if (e instanceof grammy_1.HttpError) {
            logger_1.logger.error(`HTTP xatosi:`, e);
        }
        else {
            logger_1.logger.error("Noma'lum xato:", e);
        }
    });
    await (0, deletion_1.recoverPendingDeletions)();
    (0, deletion_1.startCleanupInterval)();
    logger_1.logger.info(`Bot ishga tushdi: @${(await bot.api.getMe()).username}`);
    bot.start({
        allowed_updates: ["chat_member", "message", "callback_query"],
        drop_pending_updates: config_1.config.nodeEnv !== "production",
    });
}
function cleanup() {
    (0, deletion_1.stopCleanupInterval)();
    releasePidLock();
    (0, database_1.disconnectDatabase)().catch(() => { });
}
main().catch((err) => {
    logger_1.logger.error("Bot ishga tushmadi:", err);
    releasePidLock();
    process.exit(1);
});
//# sourceMappingURL=index.js.map