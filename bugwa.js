// ============================================================
//   bugwa.js — Fitur Bug WA
//   API: http://api.adx7.pro/bugwa?apikey=&query=NOMOR
// ============================================================
require("dotenv").config();
const axios      = require("axios");
const { escMD, SEP } = require("./config");
const { getLimit, isHidden } = require("./limitStore");
const log        = require("./logger");
const { formatResponse, buildErrorMsg } = require("./utils");

const APIKEY   = process.env.APIKEY;
const BASE_URL = process.env.BUGWA_BASE_URL || "http://api.adx7.pro/";

const BUGWA_FEATURE = {
  id:       "bw_bugwa",
  emoji:    "💥",
  label:    "Bug WA",
  endpoint: "bugwa",
  hint:     "Masukkan nomor WA target\nContoh: /bugwa 08xxxxxxxxxx",
};

// ─────────────────────────────────────────
//  Send Bug WA menu info
// ─────────────────────────────────────────
async function sendBugWaInfo(bot, chatId, deleteMessageId = null) {
  if (deleteMessageId) {
    await bot.deleteMessage(chatId, deleteMessageId).catch(() => {});
  }

  const limitVal = getLimit(BUGWA_FEATURE.endpoint);
  const hintEsc  = escMD(BUGWA_FEATURE.hint);

  const text =
    "💥 *BUG WA*\n" +
    "💰 Biaya: *" + escMD(String(limitVal)) + " Limit*\n\n" +
    SEP + "\n" +
    "📝 " + hintEsc + "\n" +
    SEP + "\n\n" +
    "Gunakan perintah:\n" +
    "`/bugwa <nomor>`";

  return bot.sendMessage(chatId, text, {
    parse_mode: "MarkdownV2",
    reply_markup: {
      inline_keyboard: [
        [{ text: "↩️ Kembali ke Menu Bot", callback_data: "menu_bot" }],
      ],
    },
  });
}

// ─────────────────────────────────────────
//  Eksekusi Bug WA
// ─────────────────────────────────────────
async function searchBugWa(bot, chatId, queryStr, username = "") {
  const limitVal = getLimit(BUGWA_FEATURE.endpoint);

  const loadingMsg = await bot.sendMessage(
    chatId,
    "⏳ Memproses Bug WA\\.\\.\\.\n🔍 Target: `" + escMD(queryStr) + "`",
    { parse_mode: "MarkdownV2" }
  );

  log.info("BUGWA", "@" + (username || chatId) + " → target: " + queryStr);

  try {
    const url      = BASE_URL + "bugwa?apikey=" + encodeURIComponent(APIKEY) + "&query=" + encodeURIComponent(queryStr);
    const response = await axios.get(url, { 
      timeout: 20000,
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36" }
    });
    const data     = response.data;

    await bot.deleteMessage(chatId, loadingMsg.message_id).catch(() => {});

    let body = formatResponse(data);
    let resultText =
      "✅ *HASIL BUG WA*\n" +
      "🔍 Target: `" + escMD(queryStr) + "`\n" +
      "💰 Biaya: *" + escMD(String(limitVal)) + " Limit*\n" +
      SEP + "\n\n" +
      body +
      "\n" + SEP + "\n" +
      "© INTELLIGENCE BOT";

    if (resultText.length > 4000) resultText = resultText.substring(0, 3990) + "\n\\.\\.\\.\\(terpotong\\)";

    log.success("BUGWA", "@" + (username || chatId) + " → Berhasil");

    await bot.sendMessage(chatId, resultText, {
      parse_mode: "MarkdownV2",
      reply_markup: {
        inline_keyboard: [
          [
            { text: "↩️ Kembali ke Menu Bot", callback_data: "menu_bot"   },
            { text: "🏠 Menu Utama",           callback_data: "back_main" },
          ],
        ],
      },
    });
  } catch (error) {
    await bot.deleteMessage(chatId, loadingMsg.message_id).catch(() => {});
    log.error("BUGWA", "@" + (username || chatId) + " → " + error.message);
    await bot.sendMessage(chatId, buildErrorMsg(error), { parse_mode: "MarkdownV2" });
  }
}

// ─────────────────────────────────────────
//  Helpers
// ─────────────────────────────────────────
module.exports = { BUGWA_FEATURE, sendBugWaInfo, searchBugWa };