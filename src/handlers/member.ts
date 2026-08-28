import { Context } from "grammy";
import { prisma } from "../database";
import { logger } from "../utils/logger";
import { scheduleDeletion } from "../services/deletion";

const processedUpdateIds = new Set<number>();
const CLEANUP_INTERVAL_MS = 60_000;

setInterval(() => {
  if (processedUpdateIds.size > 10_000) {
    processedUpdateIds.clear();
  }
}, CLEANUP_INTERVAL_MS);

async function ensureUserExists(telegramUserId: bigint, groupId: bigint, requiredAdds: number): Promise<void> {
  await prisma.user.upsert({
    where: {
      telegramUserId_groupId: { telegramUserId, groupId },
    },
    create: {
      telegramUserId,
      groupId,
      requiredAdds,
      currentAdds: 0,
    },
    update: {},
  });
}

async function sendReadyMessage(
  ctx: Context,
  chatId: number,
  chatIdBig: bigint,
  adderUserId: bigint
): Promise<void> {
  try {
    const member = await ctx.api.getChatMember(chatId, Number(adderUserId));
    const name = member.user.first_name;

    const sent = await ctx.api.sendMessage(
      chatId,
      `🎉 Xayrli kun, ${name}!\n\n` +
      `✅ Siz kerakli a'zolarni qo'shdiz!\n` +
      `✍️ Endi guruhda <b>bemalol yozishingiz</b> mumkin.\n\n` +
      `👏 Tabriklaymiz, endi kun tartibi siz tomonda! 🚀`,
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

    logger.info(`Yetdi: ${adderUserId} (${chatIdBig}) — tabrik yuborildi`);
  } catch (err: any) {
    if (err?.error_code === 429) {
      const retryAfter = (err.parameters?.retry_after as number) ?? 5;
      logger.warn(`Flood limit (tabrik): ${retryAfter}s kutish kerak`);
      await new Promise((r) => setTimeout(r, retryAfter * 1000));
    } else {
      logger.error(`Tabrik xabarini yuborish xatosi: chat=${chatId}`, err);
    }
  }
}

export async function handleChatMember(ctx: Context): Promise<void> {
  if (!ctx.chatMember) return;

  const update = ctx.chatMember;
  const updateId = ctx.update.update_id;

  if (processedUpdateIds.has(updateId)) return;
  processedUpdateIds.add(updateId);

  const chatId = update.chat.id;
  const chatIdBig = typeof chatId === "string" ? BigInt(chatId) : BigInt(chatId);

  const fromId = BigInt(update.from.id);
  const newMemberId = BigInt(update.new_chat_member.user.id);
  const newMemberStatus = update.new_chat_member.status;
  const oldMemberStatus = update.old_chat_member.status;

  const group = await prisma.group.upsert({
    where: { telegramGroupId: chatIdBig },
    create: {
      telegramGroupId: chatIdBig,
      title: update.chat.title ?? "Unknown",
      requiredAdds: 3,
    },
    update: {
      title: update.chat.title ?? "Unknown",
    },
  });

  if (newMemberStatus === "member" && (oldMemberStatus === "left" || oldMemberStatus === "kicked")) {
    await ensureUserExists(newMemberId, chatIdBig, group.requiredAdds);

    if (fromId !== newMemberId) {
      await ensureUserExists(fromId, chatIdBig, group.requiredAdds);

      const existingAdded = await prisma.addedMember.findFirst({
        where: {
          addedUserId: newMemberId,
          groupId: chatIdBig,
          adderId: fromId,
        },
      });

      if (!existingAdded) {
        await prisma.addedMember.create({
          data: {
            adderId: fromId,
            addedUserId: newMemberId,
            groupId: chatIdBig,
            status: "ACTIVE",
          },
        });

        const updatedAdder = await prisma.user.update({
          where: {
            telegramUserId_groupId: {
              telegramUserId: fromId,
              groupId: chatIdBig,
            },
          },
          data: { currentAdds: { increment: 1 } },
        });

        logger.info(`Qo'shildi: ${fromId} -> ${newMemberId} (${chatIdBig})`);

        if (updatedAdder.currentAdds >= updatedAdder.requiredAdds) {
          await sendReadyMessage(ctx, chatId, chatIdBig, fromId);
        }
      }
    }
  }

  if (newMemberStatus === "left" || newMemberStatus === "kicked") {
    const addedMembers = await prisma.addedMember.findMany({
      where: {
        addedUserId: newMemberId,
        groupId: chatIdBig,
        status: "ACTIVE",
      },
    });

    for (const addedMember of addedMembers) {
      await prisma.addedMember.update({
        where: { id: addedMember.id },
        data: { status: "LEFT" },
      });

      await prisma.user.updateMany({
        where: {
          telegramUserId: addedMember.adderId,
          groupId: chatIdBig,
        },
        data: { currentAdds: { decrement: 1 } },
      });

      logger.info(`Tark etdi: ${newMemberId} (${chatIdBig}), ${addedMember.adderId} hisobidan -1`);
    }
  }
}
