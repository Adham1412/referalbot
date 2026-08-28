import type { Bot } from "grammy";
export declare function setBotInstance(bot: Bot<any>): void;
export declare function scheduleDeletion(chatId: bigint, messageId: bigint, deleteAt: Date): void;
export declare function recoverPendingDeletions(): Promise<void>;
export declare function cleanupExpiredDeletions(): Promise<void>;
export declare function startCleanupInterval(): void;
export declare function stopCleanupInterval(): void;
//# sourceMappingURL=deletion.d.ts.map