"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.config = void 0;
const dotenv_1 = __importDefault(require("dotenv"));
dotenv_1.default.config();
exports.config = {
    botToken: process.env.BOT_TOKEN ?? "",
    databaseUrl: process.env.DATABASE_URL ?? "file:./dev.db",
    nodeEnv: process.env.NODE_ENV ?? "development",
};
if (!exports.config.botToken) {
    throw new Error("BOT_TOKEN topilmadi. .env faylni tekshiring.");
}
//# sourceMappingURL=config.js.map