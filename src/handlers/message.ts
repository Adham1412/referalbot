import { Context, InlineKeyboard } from "grammy";
import { prisma } from "../database";
import { logger } from "../utils/logger";
import {
  scheduleDeletion,
} from "../services/deletion";
import { isAdmin } from "../utils/adminCheck";

const processedUpdateIds = new Set<number>();
const CLEANUP_INTERVAL_MS = 60_000;

setInterval(() => {
  if (processedUpdateIds.size > 10_000) {
    processedUpdateIds.clear();
  }
}, CLEANUP_INTERVAL_MS);

const userNotificationMap = new Map<string, number>();

export async function handleMessage(ctx: Context): Promise<void> {
  if (!ctx.message || !ctx.chat) return;
  if (ctx.message.chat.type !== "supergroup" && ctx.message.chat.type !== "group") return;

  const updateId = ctx.update.update_id;
  if (processedUpdateIds.has(updateId)) return;
  processedUpdateIds.add(updateId);

  const userId = ctx.message.from?.id;
  if (!userId) return;

  if (ctx.message.from?.is_bot) return;

  const chatId = ctx.chat.id;
  const chatIdBig = typeof chatId === "string" ? BigInt(chatId) : BigInt(chatId);

  const admin = await isAdmin(chatId, userId, ctx.api);
  if (admin) return;

  const group = await prisma.group.upsert({
    where: { telegramGroupId: chatIdBig },
    create: {
      telegramGroupId: chatIdBig,
      title: ctx.chat.title ?? "Unknown",
      requiredAdds: 3,
    },
    update: {
      title: ctx.chat.title ?? "Unknown",
    },
  });

  let user = await prisma.user.findUnique({
    where: {
      telegramUserId_groupId: {
        telegramUserId: BigInt(userId),
        groupId: chatIdBig,
      },
    },
  });

  if (!user) {
    user = await prisma.user.create({
      data: {
        telegramUserId: BigInt(userId),
        groupId: chatIdBig,
        requiredAdds: group.requiredAdds,
        currentAdds: 0,
      },
    });
  }

  if (user.currentAdds >= user.requiredAdds) {
    userNotificationMap.delete(`${chatId}:${userId}`);
    return;
  }

  const notifKey = `${chatId}:${userId}`;

  try {
    await ctx.api.deleteMessage(chatId, ctx.message.message_id);
  } catch (err: any) {
    if (err?.error_code === 400) {
      logger.debug(`Xabar topilmadi: chat=${chatId}, msg=${ctx.message.message_id}`);
    } else if (err?.error_code === 403) {
      logger.warn(`deleteMessage taqiqlangan (botda "Delete messages" huquqi yo'q): chat=${chatId}`);
    } else {
      logger.error(`deleteMessage xatosi: chat=${chatId}`, err);
    }
  }

  const remaining = user.requiredAdds - user.currentAdds;
  const first = ctx.message.from.first_name;

  const text = user.currentAdds === 0
    ? `👋 Salom, ${first}!\n\n` +
      `😔 Afsuski, hozircha guruhda yozishimizga ruxsat yo'q.\n\n` +
      `📋 <b>Shart:</b> Guruhda yozish uchun <b>${user.requiredAdds} ta a'zo</b> qo'shishingiz kerak.\n\n` +
      `📊 Sizning holatingiz: <b>0 / ${user.requiredAdds}</b> 🙁\n\n` +
      `✨ Pastdagi tugmani bosib, qanday qo'shish kerakligini ko'ring. Omad! 🍀`
    : `👋 Salom, ${first}!\n\n` +
      `😔 Afsuski, hali ham guruhda yozishga ruxsat yo'q.\n\n` +
      `📋 <b>Shart:</b> Guruhda yozish uchun <b>${user.requiredAdds} ta a'zo</b> qo'shishingiz kerak.\n\n` +
      `📊 Sizning holatingiz: <b>${user.currentAdds} / ${user.requiredAdds}</b> 👍\n\n` +
      `➡️ Yana <b>${remaining} ta a'zo</b> qo'shsangiz, yozishingiz mumkin bo'ladi! 🎯\n\n` +
      `✨ Pastdagi tugmani bosib, qanday qo'shish kerakligini ko'ring. Sizga omad! 🍀`;

  const keyboard = new InlineKeyboard().text("➕ A'zo qo'shish", "member_add_guide");

  let attempts = 0;
  const maxAttempts = 3;

  while (attempts < maxAttempts) {
    try {
      const existingMsgId = userNotificationMap.get(notifKey);

      if (existingMsgId) {
        try {
          await ctx.api.editMessageText(chatId, existingMsgId, text, {
            parse_mode: "HTML",
            reply_markup: keyboard,
          });
          return;
        } catch {
          // Eski xabar allaqachon yo'q — yangi yuboramiz
        }
      }

      const sent = await ctx.api.sendMessage(chatId, text, {
        parse_mode: "HTML",
        reply_markup: keyboard,
      });
      userNotificationMap.set(notifKey, sent.message_id);

      const deleteAt = new Date(Date.now() + 20_000);
      await prisma.scheduledDeletion.create({
        data: {
          chatId: chatId.toString(),
          messageId: sent.message_id.toString(),
          deleteAt,
        },
      });
      scheduleDeletion(chatIdBig, BigInt(sent.message_id), deleteAt);
      return;
    } catch (err: any) {
      if (err?.error_code === 429) {
        const retryAfter = (err.parameters?.retry_after as number) ?? 5;
        logger.warn(`Flood limit: ${retryAfter}s kutish kerak, qayta urinish ${attempts + 1}/${maxAttempts}`);
        await new Promise((r) => setTimeout(r, retryAfter * 1000));
        attempts++;
      } else {
        logger.error("Notification yuborish xatosi:", err);
        return;
      }
    }
  }

  logger.warn(`Notification yuborish ${maxAttempts} marta urinildi, to'xtatildi: chat=${chatId}, user=${userId}`);
}

export async function handleMemberAddGuide(ctx: Context): Promise<void> {
  if (!ctx.callbackQuery || !ctx.callbackQuery.data) return;
  if (ctx.callbackQuery.data !== "member_add_guide") return;

  await ctx.answerCallbackQuery("👌 Yo'riqnoma");

  const chatId = ctx.callbackQuery.message?.chat.id;
  if (!chatId) return;

  const chatIdBig = typeof chatId === "string" ? BigInt(chatId) : BigInt(chatId);
  const sent = await ctx.reply(
    `📖 <b>A'zo qo'shish yo'riqnomasi</b>\n\n` +
    `1️⃣ Guruhni oching\n` +
    `2️⃣ Yuqoridagi <b>▾ sarlavha</b> yoki guruh nomi yonidagi belgini bosing\n` +
    `3️⃣ <b>Add Members</b> yoki <b>➕</b> tugmasini tanlang\n` +
    `4️⃣ Kontaktlaringizni belgilab <b>qo'shish</b> tugmasini bosing\n\n` +
    `Bajarilgach hisobingiz avtomatik yangilanadi. 🎉\n\n` +
    `⚠️ <i>Siz qo'shgan a'zo guruhdan chiqib ketsa, sizning hisobingizdan ayriladi.</i>`,
    { parse_mode: "HTML" }
  );

  const deleteAt = new Date(Date.now() + 20_000);
  await prisma.scheduledDeletion.create({
    data: {
      chatId: chatId.toString(),
      messageId: sent.message_id.toString(),
      deleteAt,
    },
  });
  scheduleDeletion(chatIdBig, BigInt(sent.message_id), deleteAt);
}
