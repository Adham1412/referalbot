const adminCache = new Map<string, { isAdmin: boolean; expires: number }>();
const TTL_MS = 5 * 60 * 1000;

const ADMIN_STATUSES = new Set(["creator", "administrator"]);

export async function isAdmin(
  chatId: number,
  userId: number,
  api: any
): Promise<boolean> {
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
  } catch (err: any) {
    if (err?.error_code === 429) {
      const retryAfter = (err.parameters?.retry_after as number) ?? 5;
      return new Promise((resolve) =>
        setTimeout(async () => {
          try {
            const member = await api.getChatMember(chatId, userId);
            const result = ADMIN_STATUSES.has(member.status);
            adminCache.set(key, { isAdmin: result, expires: Date.now() + TTL_MS });
            resolve(result);
          } catch {
            resolve(false);
          }
        }, retryAfter * 1000)
      );
    }
    return false;
  }
}
