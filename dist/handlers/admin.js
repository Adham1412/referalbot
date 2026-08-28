"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.handleAdmin = handleAdmin;
exports.handleAdminCallback = handleAdminCallback;
const grammy_1 = require("grammy");
const database_1 = require("../database");
const logger_1 = require("../utils/logger");
const adminSessions = new Map();
const OPTIONS = [1, 2, 3, 5, 10];
function buildKeyboard(requiredAdds) {
    const keyboard = new grammy_1.InlineKeyboard();
    keyboard.text("➕ A'zo qo'shish", "admin_add_member").row();
    for (let i = 0; i < OPTIONS.length; i++) {
        const n = OPTIONS[i];
        const label = n === requiredAdds ? `✅ ${n}` : `${n}`;
        keyboard.text(label, `admin_set_${n}`);
        if (i % 2 === 1)
            keyboard.row();
    }
    return keyboard;
}
function panelText(requiredAdds) {
    return `🔧 <b>Admin Panel</b>\n\n` +
        `📌 Hozirgi kerakli son: <b>${requiredAdds}</b> ta a'zo\n\n` +
        `👉 Pastdagi tugmalardan tanlang:`;
}
async function handleAdmin(ctx) {
    if (!ctx.message || !ctx.chat)
        return;
    if (ctx.chat.type !== "supergroup" && ctx.chat.type !== "group")
        return;
    const userId = ctx.message.from?.id;
    if (!userId)
        return;
    const chatId = ctx.chat.id;
    const chatIdBig = typeof chatId === "string" ? BigInt(chatId) : BigInt(chatId);
    try {
        const member = await ctx.api.getChatMember(chatId, userId);
        if (member.status !== "creator" && member.status !== "administrator") {
            await ctx.reply("🚫 Faqat guruh adminlari bu buyruqdan foydalana oladi.");
            return;
        }
    }
    catch (err) {
        logger_1.logger.error("Admin tekshiruv xatosi:", err);
        return;
    }
    const group = await database_1.prisma.group.upsert({
        where: { telegramGroupId: chatIdBig },
        create: {
            telegramGroupId: chatIdBig,
            title: ctx.chat.title ?? "Unknown",
            requiredAdds: 3,
        },
        update: {},
    });
    adminSessions.set(userId, { chatId: chatIdBig });
    await ctx.reply(panelText(group.requiredAdds), {
        parse_mode: "HTML",
        reply_markup: buildKeyboard(group.requiredAdds),
    });
}
async function handleAdminCallback(ctx) {
    if (!ctx.callbackQuery || !ctx.callbackQuery.data)
        return;
    const data = ctx.callbackQuery.data;
    if (!data.startsWith("admin_"))
        return;
    const userId = ctx.callbackQuery.from.id;
    const chatId = ctx.callbackQuery.message?.chat.id;
    if (!chatId)
        return;
    const session = adminSessions.get(userId);
    if (!session || session.chatId !== BigInt(chatId)) {
        await ctx.answerCallbackQuery("🚫 Bu panel boshqa guruh uchun. Yangi /admin bosing.");
        return;
    }
    const chatIdBig = session.chatId;
    if (data === "admin_add_member") {
        await ctx.answerCallbackQuery("👌 Qo'llanma yuborildi");
        await ctx.reply(`📖 <b>A'zo qo'shish yo'riqnomasi</b>\n\n` +
            `1️⃣ Guruhni oching\n` +
            `2️⃣ Yuqoridan (sarlavha yonidagi) <b>➕</b> yoki <b>🗣 A'zolar</b> tugmasini bosing\n` +
            `3️⃣ <b>Add Members</b> ni tanlang\n` +
            `4️⃣ Kontaktlarni belgilab qo'shing\n\n` +
            `Bajarilgach, a'zolaringiz soni avtomatik hisoblanadi. 🎉`, { parse_mode: "HTML" });
        adminSessions.delete(userId);
        return;
    }
    const match = data.match(/^admin_set_(\d+)$/);
    if (!match)
        return;
    const newValue = parseInt(match[1], 10);
    if (!OPTIONS.includes(newValue))
        return;
    await database_1.prisma.group.update({
        where: { telegramGroupId: chatIdBig },
        data: { requiredAdds: newValue },
    });
    await database_1.prisma.user.updateMany({
        where: { groupId: chatIdBig },
        data: { requiredAdds: newValue },
    });
    await ctx.editMessageText(panelText(newValue), {
        parse_mode: "HTML",
        reply_markup: buildKeyboard(newValue),
    });
    await ctx.answerCallbackQuery(`✅ Kerakli son: ${newValue} ta qilindi.`);
    adminSessions.delete(userId);
    logger_1.logger.info(`Admin o'zgartirdi: chat=${chatIdBig}, yangi qiymat=${newValue}`);
}
//# sourceMappingURL=admin.js.map