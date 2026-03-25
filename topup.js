// ============================================================
//   topup.js — Menu Langganan Bot
//   Update: Topup Limit Custom + Paket Sewa Unlimited
//           Hapus: button Topup Kustom lama & Unlimited 30 Hari
// ============================================================
require("dotenv").config();
const { escMD, SEP } = require("./config");
const { getUser, getSewaInfo } = require("./userStore");

const SEWA_PAKET = {
  "7d":  { days: 7,  price: parseInt(process.env.SEWA_7D_PRICE  || "500",    10), label: "Sewa 7 Hari"  },
  "30d": { days: 30, price: parseInt(process.env.SEWA_30D_PRICE || "1000",   10), label: "Sewa 30 Hari" },
  "90d": { days: 90, price: parseInt(process.env.SEWA_90D_PRICE || "300000", 10), label: "Sewa 90 Hari" },
};

function fmtRp(n) { return "Rp " + Number(n).toLocaleString("id-ID"); }

function getTopupText(userId) {
  const user          = getUser(userId);
  const limit         = user?.limit ?? 0;
  const sewa          = getSewaInfo(userId);
  const pricePerLimit = parseInt(process.env.PRICE_PER_LIMIT || "100", 10);
  const minTopup      = parseInt(process.env.MIN_TOPUP_LIMIT || "5",   10);

  const voucherActive = process.env.VOUCHER_ACTIVE === "true";
  const voucherName   = process.env.VOUCHER_NAME   || "";
  const voucherBonus  = process.env.VOUCHER_BONUS  || "0";
  const voucherMin    = process.env.VOUCHER_MIN_TOPUP || "0";

  const sewaLine = sewa
    ? "♾️ Sewa aktif \\- sisa *" + escMD(String(sewa.daysLeft)) + " hari*"
    : "❌ Tidak ada sewa aktif";

  let text =
    "📦 *MENU LANGGANAN BOT*\n\n" +
    SEP + "\n\n" +
    "📊 *Status Akun:*\n" +
    "• Limit: *" + escMD(String(limit)) + "*\n" +
    "• " + sewaLine + "\n\n" +
    SEP + "\n\n";

  if (voucherActive && voucherName) {
    text +=
      "🎁 *VOUCHER AKTIF:*\n" +
      "┗ 🟢 *" + escMD(voucherName) + "*\n" +
      "  • Bonus: \\+" + escMD(voucherBonus) + " limit\n" +
      "  • Min Topup: " + escMD(fmtRp(voucherMin)) + "\n" +
      "  • ⚠️ Gunakan sekarang untuk dapat bonus\\!\n\n" +
      SEP + "\n\n";
  }

  text +=
    "💡 *Harga Limit Kustom:*\n" +
    "• Min " + escMD(String(minTopup)) + " limit \\= " + escMD(fmtRp(minTopup * pricePerLimit)) + "\n" +
    "• Kelipatan " + escMD(String(minTopup)) + "\n\n" +
    "📅 *Paket Sewa Unlimited:*\n" +
    "• 7 Hari \\= " + escMD(fmtRp(SEWA_PAKET["7d"].price)) + "\n" +
    "• 30 Hari \\= " + escMD(fmtRp(SEWA_PAKET["30d"].price)) + "\n" +
    "• 90 Hari \\= " + escMD(fmtRp(SEWA_PAKET["90d"].price)) + "\n\n" +
    SEP + "\n" +
    "💳 Pembayaran via *QRIS ALLPAY*\n" +
    "⏰ Batas waktu pembayaran: *10 menit*\n\n" +
    "Pilih opsi di bawah:";

  return text;
}

function getTopupKeyboard() {
  return {
    inline_keyboard: [
      [{ text: "💳 Topup Limit Custom",    callback_data: "gw_topup_custom" }],
      [{ text: "📅 Paket Sewa Unlimited",  callback_data: "topup_sewa_menu" }],
      [{ text: "↩️ Kembali ke Menu Utama", callback_data: "back_main"       }],
    ],
  };
}

function getSewaKeyboard() {
  return {
    inline_keyboard: [
      [{ text: "📅 Sewa 7 Hari  (" + fmtRp(SEWA_PAKET["7d"].price) + ")",  callback_data: "gw_sewa_7d"  }],
      [{ text: "📅 Sewa 30 Hari (" + fmtRp(SEWA_PAKET["30d"].price) + ")", callback_data: "gw_sewa_30d" }],
      [{ text: "📅 Sewa 90 Hari (" + fmtRp(SEWA_PAKET["90d"].price) + ")", callback_data: "gw_sewa_90d" }],
      [{ text: "↩️ Kembali ke Langganan",  callback_data: "topup"           }],
    ],
  };
}

async function sendTopupMenu(bot, chatId, deleteMessageId = null) {
  if (deleteMessageId) {
    await bot.deleteMessage(chatId, deleteMessageId).catch(() => {});
  }
  return bot.sendMessage(chatId, getTopupText(chatId), {
    parse_mode: "MarkdownV2",
    reply_markup: getTopupKeyboard(),
  });
}

async function handleTopupCallback(bot, query) {
  const chatId = query.message.chat.id;
  const msgId  = query.message.message_id;
  const data   = query.data;

  if (data === "topup_sewa_menu") {
    await bot.answerCallbackQuery(query.id);
    await bot.deleteMessage(chatId, msgId).catch(() => {});

    const text =
      "📅 *PAKET SEWA UNLIMITED*\n\n" +
      SEP + "\n\n" +
      "Pilih durasi sewa yang diinginkan:\n\n" +
      "📅 *7 Hari* \\- " + escMD(fmtRp(SEWA_PAKET["7d"].price)) + "\n" +
      "📅 *30 Hari* \\- " + escMD(fmtRp(SEWA_PAKET["30d"].price)) + "\n" +
      "📅 *90 Hari* \\- " + escMD(fmtRp(SEWA_PAKET["90d"].price)) + "\n\n" +
      SEP + "\n" +
      "💳 Pembayaran via *QRIS ALLPAY*\n" +
      "⏰ Batas waktu: *10 menit*";

    return bot.sendMessage(chatId, text, {
      parse_mode: "MarkdownV2",
      reply_markup: getSewaKeyboard(),
    });
  }

  return false;
}

module.exports = { sendTopupMenu, handleTopupCallback, getTopupKeyboard, SEWA_PAKET };