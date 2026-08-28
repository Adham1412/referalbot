"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isAdmin = isAdmin;
const adminCache = new Map();
const TTL_MS = 5 * 60 * 1000;
const ADMIN_STATUSES = new Set(["creator", "administrator"]);
async function isAdmin(chatId, userId, api) {
    const key = `${chatId}:${userId}`;
    const cached = adminCache.get(key);
    if (cached && cached.expires > Date.now()) {
        return cached.isAdmin;
    }
    try {
        const member = await api.getChatMember(chatId, userId);
        const result = ADMIN_STATUSES.has(member.status);
        adminCache.set(key, { isAdmin: result, expires: Date.now() + TTL_MS });
        return result;
    }
    catch (err) {
        if (err?.error_code === 429) {
            const retryAfter = err.parameters?.retry_after ?? 5;
            return new Promise((resolve) => setTimeout(async () => {
                try {
                    const member = await api.getChatMember(chatId, userId);
                    const result = ADMIN_STATUSES.has(member.status);
                    adminCache.set(key, { isAdmin: result, expires: Date.now() + TTL_MS });
                    resolve(result);
                }
                catch {
                    resolve(false);
                }
            }, retryAfter * 1000));
        }
        return false;
    }
}
//# sourceMappingURL=adminCheck.js.map