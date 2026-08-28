# TOPSHIRIQ Bot

Guruhda **N ta odam qo'sh — shundagina yozishing o'chirilmaydi** Telegram boti.

## Qanday ishlaydi?

1. Admin `/admin` buyrug'i orqali "kerakli son"ni belgilaydi (masalan: 3).
2. Bot guruhga kim qo'shilishini `chat_member` update orqali kuzatadi.
3. Kerakli sonni bajarmagan odam xabar yozsa — **xabari o'chiriladi** va holati aytiladi.
4. Kerakli songa yetgan zahoti — xabarlari o'chirilmaydi.

> **DIQQAT:** Bu bot `restrictChatMember` ishlatmaydi. Hech qanday bloklash yo'q.
> Faqat `deleteMessage` orqali xabarlar nazorat qilinadi.

## Kerakli admin huquqlari

Bot guruhda quyidagi huquqlar bilan **administrator** bo'lishi shart:

| Huquq | Majburiy? | Sabab |
|-------|-----------|-------|
| **Delete messages** | HA (SHART) | Xabarlarni o'chirish uchun |
| Manage members | HA | `chat_member` update olish uchun |
| Send messages | HA | Status xabarlarini yuborish uchun |

## O'rnatish

```bash
# 1. O'rnating
npm install

# 2. .env faylini yarating
cp .env.example .env
# BOT_TOKEN ni kiriting

# 3. Database yarating
npx prisma generate
npx prisma db push

# 4. Botni ishga tushiring
npm run build
npm start

# Yoki development rejimida:
npm run dev
```

## .env fayl

```
BOT_TOKEN=123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11
DATABASE_URL="file:./dev.db"
NODE_ENV=development
```

## Buyruqlar

| Buyruq | Kim ishlatadi | Maqsad |
|--------|---------------|--------|
| `/admin` | Guruh adminlari | Kerakli sonni belgilash |

## Texnik talablar — qayerda hal qilingan

| Talab | Tavsif | Fayl |
|-------|--------|------|
| 3.1 Bitta jarayon kafolati | PID-lock fayli, SIGINT/SIGTERM tozalash | `src/index.ts:19-48` |
| 3.2 Bot xabarlari — 20s auto-delete | ScheduledDeletion DB + setTimeout + 5s cleanup interval + recovery | `src/services/deletion.ts` + `src/handlers/message.ts:109-117` |
| 3.3 Flood/rate-limit himoyasi | editMessageText bilan mavjudni yangilash + 429 retry | `src/handlers/message.ts:93-130` |
| 3.4 `chat_member` update | `left`/`kicked` → `member` tekshiruvi, `allowed_updates` | `src/handlers/member.ts:58` + `src/index.ts:111` |
| 3.5 Race condition & idempotentlik | `processedUpdateIds` Set + DB unique constraint + upsert | `src/handlers/message.ts:23-25` + `prisma/schema.prisma:38` |
| 3.6 BigInt xavfsiz logging | Winston custom formatter | `src/utils/logger.ts:8` |

## restrictChatMember ishlatilganmi?

**YO'Q.** Bu kodda `restrictChatMember` chaqiruvi **umuman yo'q.**
Bot faqat `deleteMessage` orqali xabarlarni o'chiradi va status xabarlarini yuboradi.
Hech qanday Telegram-darajasidagi bloklash qo'yilmaydi.

## Loyiha tuzilishi

```
botimcha/
├── .env                    # Environment variables
├── package.json
├── tsconfig.json
├── prisma/
│   └── schema.prisma       # Database modeli
└── src/
    ├── index.ts            # Kirish nuqtasi, PID-lock, bot startup
    ├── config.ts           # Konfiguratsiya
    ├── database.ts         # Prisma client
    ├── handlers/
    │   ├── message.ts      # Xabarlar tekshirish + o'chirish
    │   ├── member.ts       # A'zolar kuzatish (chat_member)
    │   └── admin.ts        # Admin panel (/admin)
    ├── services/
    │   └── deletion.ts     # Rejalashtirilgan o'chirish xizmati
    └── utils/
        └── logger.ts       # BigInt-xavfsiz logger
```
