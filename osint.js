// ============================================================
//   osint.js — Menu OSINT (12 Fitur)
//   Data bersifat ARSIP / tidak selalu realtime
//   Update: button 2 kolom, delete pesan saat kembali, logs
// ============================================================
require("dotenv").config();
const axios        = require("axios");
const { escMD, SEP } = require("./config");
const { getLimit, isHidden } = require("./limitStore");
const log          = require("./logger");
const { formatResponse, buildErrorMsg } = require("./utils");

const APIKEY   = process.env.APIKEY;
const BASE_URL = process.env.BASE_URL;

// ─────────────────────────────────────────
//  12 Fitur OSINT
//  endpoint = path setelah BASE_URL
// ─────────────────────────────────────────
const OSINT_MENU = [
  { id: "o_truecaller",       emoji: "📞", label: "TrueCaller",         endpoint: "truecaller",       hint: "Masukkan nomor HP\nContoh: /osint_truecaller 08xxxxxxxxxx" },
  { id: "o_nameleak",         emoji: "🔍", label: "NameLeak",           endpoint: "nameleak",         hint: "Masukkan nama\nContoh: /osint_nameleak Budi Santoso" },
  { id: "o_emailleak",        emoji: "📧", label: "EmailLeak",          endpoint: "emailleak",        hint: "Masukkan email\nContoh: /osint_emailleak user@gmail.com" },
  { id: "o_whatsappleak",     emoji: "📱", label: "WhatsAppLeak",       endpoint: "whatsappleak",     hint: "Masukkan nomor WA\nContoh: /osint_whatsappleak 08xxxxxxxxxx" },
  { id: "o_stealerlogs",      emoji: "🖥️", label: "StealerLogs",        endpoint: "stealerlogs",      hint: "Masukkan email/domain\nContoh: /osint_stealerlogs user@gmail.com" },
  { id: "o_ceknik",           emoji: "🪪", label: "CekNIK",             endpoint: "ceknik",           hint: "Masukkan NIK 16 digit\nContoh: /osint_ceknik 3273xxxxxxxxxxxxxxxx" },
  { id: "o_nikkpu",           emoji: "🪪", label: "NIKKPU",             endpoint: "nikkpu",           hint: "Masukkan NIK\nContoh: /osint_nikkpu 3273xxxxxxxxxxxxxxxx" },
  { id: "o_cekprabayarthree", emoji: "📲", label: "CekPrabayarTHREE",   endpoint: "cekprabayarthree", hint: "Masukkan nomor THREE\nContoh: /osint_cekprabayarthree 08xxxxxxxxxx" },
  { id: "o_cekprabayarxl",    emoji: "📲", label: "CekPrabayarXL",      endpoint: "cekprabayarxl",    hint: "Masukkan nomor XL\nContoh: /osint_cekprabayarxl 08xxxxxxxxxx" },
  { id: "o_cekimei",          emoji: "📱", label: "CekIMEI",            endpoint: "cekimei",          hint: "Masukkan nomor IMEI\nContoh: /osint_cekimei 35xxxxxxxxxxxxxx" },
  { id: "o_cekskk",           emoji: "📋", label: "CekSKK",             endpoint: "cekskk",           hint: "Masukkan nomor SKK\nContoh: /osint_cekskk nomor" },
  { id: "o_cekpaysignal",     emoji: "💳", label: "CekPaySignal",       endpoint: "cekpaysignal",     hint: "Masukkan nomor/target\nContoh: /osint_cekpaysignal target" },
  { id: "o_dbnomordukcapil",  emoji: "📞", label: "DBNomorDukcapil",     endpoint: "dbnomordukcapil",  hint: "Masukkan nomor HP\nContoh: /osint_dbnomordukcapil 08xxxxxxxxxx" },
  { id: "o_dbnamadukcapil",   emoji: "🔍", label: "DBNamaDukcapil",      endpoint: "dbnamadukcapil",   hint: "Masukkan nama lengkap\nContoh: /osint_dbnamadukcapil Budi Santoso" },
  { id: "o_dbnikdukcapil",    emoji: "🪪", label: "DBNikDukcapil",       endpoint: "dbnikdukcapil",    hint: "Masukkan NIK 16 digit\nContoh: /osint_dbnikdukcapil 3273xxxxxxxxxxxxxxxx" },
  { id: "o_bpjspasien",       emoji: "🏥", label: "BPJSPasien",          endpoint: "bpjspasien",       hint: "Masukkan NIK/nomor BPJS\nContoh: /osint_bpjspasien 3273xxxxxxxxxxxxxxxx" },
  { id: "o_bpjspersonil",     emoji: "👤", label: "BPJSPersonil",        endpoint: "bpjspersonil",     hint: "Masukkan nama/NIP\nContoh: /osint_bpjspersonil Budi Santoso" },
];

// ─────────────────────────────────────────
//  Build keyboard 2 kolom dengan limit dinamis
// ─────────────────────────────────────────
function getOsintKeyboard() {
  const rows = [];
  // Filter fitur yang sedang hidden (maintenance)
  const visibleMenu = OSINT_MENU.filter((f) => !isHidden(f.endpoint));
  for (let i = 0; i < visibleMenu.length; i += 2) {
    const a = visibleMenu[i];
    const b = visibleMenu[i + 1];
    const row = [
      { text: a.emoji + " " + a.label + " (" + getLimit(a.endpoint) + " Limit)", callback_data: a.id },
    ];
    if (b) row.push({ text: b.emoji + " " + b.label + " (" + getLimit(b.endpoint) + " Limit)", callback_data: b.id });
    rows.push(row);
  }
  rows.push([{ text: "↩️ Kembali ke Menu Utama", callback_data: "back_main" }]);
  return { inline_keyboard: rows };
}

// ─────────────────────────────────────────
//  Kirim menu OSINT
// ─────────────────────────────────────────
async function sendOsintMenu(bot, chatId, deleteMessageId = null) {
  // Hapus pesan sebelumnya jika ada
  if (deleteMessageId) {
    await bot.deleteMessage(chatId, deleteMessageId).catch(() => {});
  }

  const text =
    `🔍 *MENU OSINT*\n\n` +
    `${SEP}\n` +
    `📂 Data OSINT bersumber dari *arsip* atau hasil pengumpulan data sebelumnya\\.\n` +
    `Tidak semua bersifat realtime\\.\n` +
    `${SEP}\n\n` +
    `Pilih fitur di bawah ini:`;

  return bot.sendMessage(chatId, text, {
    parse_mode: "MarkdownV2",
    reply_markup: getOsintKeyboard(),
  });
}

// ─────────────────────────────────────────
//  Handle callback tombol OSINT
// ─────────────────────────────────────────
async function handleOsintCallback(bot, query) {
  const chatId  = query.message.chat.id;
  const msgId   = query.message.message_id;
  const data    = query.data;
  const feature = OSINT_MENU.find((f) => f.id === data);
  if (!feature) return false;

  await bot.answerCallbackQuery(query.id);

  const limitVal = getLimit(feature.endpoint);
  const hintEsc  = escMD(feature.hint);
  const username = query.from?.username || String(chatId);

  log.command("OSINT", `@${username} membuka fitur: ${feature.label}`);

  const text =
    `🔍 *${escMD(feature.label)}*\n` +
    `💰 Biaya: *${escMD(String(limitVal))} Limit*\n\n` +
    `${SEP}\n` +
    `📝 ${hintEsc}\n` +
    `${SEP}\n\n` +
    `Gunakan perintah:\n` +
    `\`/osint\\_${escMD(feature.endpoint)} <query>\``;

  // Hapus pesan menu sebelumnya, kirim detail fitur
  await bot.deleteMessage(chatId, msgId).catch(() => {});
  await bot.sendMessage(chatId, text, {
    parse_mode: "MarkdownV2",
    reply_markup: {
      inline_keyboard: [
        [
          { text: "↩️ Kembali ke OSINT", callback_data: "osint_menu" },
          { text: "🏠 Menu Utama",        callback_data: "back_main"  },
        ],
      ],
    },
  });
  return true;
}

// ─────────────────────────────────────────
//  Eksekusi pencarian ke API
// ─────────────────────────────────────────
async function searchOsint(bot, chatId, endpoint, queryStr, username = "") {
  const loadingMsg = await bot.sendMessage(
    chatId,
    `⏳ Memproses pencarian OSINT\\.\\.\\.\n🔍 Query: \`${escMD(queryStr)}\``,
    { parse_mode: "MarkdownV2" }
  );

  log.info("OSINT", `@${username || chatId} → ${endpoint} | query: ${queryStr}`);

  try {
    const url      = `${BASE_URL}${endpoint}?apikey=${APIKEY}&query=${encodeURIComponent(queryStr)}`;
    const response = await axios.get(url, { 
      timeout: 20000,
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36" }
    });
    const data     = response.data;

    await bot.deleteMessage(chatId, loadingMsg.message_id).catch(() => {});

    const feature  = OSINT_MENU.find((f) => f.endpoint === endpoint);
    const limitVal = getLimit(endpoint);

    let body = formatResponse(data);
    let resultText =
      `✅ *HASIL OSINT*\n` +
      `🔍 Query: \`${escMD(queryStr)}\`\n` +
      `📂 Fitur: *${escMD(feature ? feature.label : endpoint)}*\n` +
      `💰 Biaya: *${escMD(String(limitVal))} Limit*\n` +
      `${SEP}\n\n` +
      body +
      `\n${SEP}\n` +
      `© INTELLIGENCE BOT`;

    if (resultText.length > 4000) resultText = resultText.substring(0, 3990) + "\n\\.\\.\\.\\(terpotong\\)";

    log.success("OSINT", `@${username || chatId} → ${endpoint} | Berhasil`);

    await bot.sendMessage(chatId, resultText, {
      parse_mode: "MarkdownV2",
      reply_markup: {
        inline_keyboard: [
          [
            { text: "↩️ Kembali ke OSINT", callback_data: "osint_menu" },
            { text: "🏠 Menu Utama",        callback_data: "back_main"  },
          ],
        ],
      },
    });
  } catch (error) {
    await bot.deleteMessage(chatId, loadingMsg.message_id).catch(() => {});
    log.error("OSINT", `@${username || chatId} → ${endpoint} | ${error.message}`);
    await bot.sendMessage(chatId, buildErrorMsg(error), { parse_mode: "MarkdownV2" });
  }
}

// ─────────────────────────────────────────
//  Helpers
// ─────────────────────────────────────────
module.exports = { OSINT_MENU, getOsintKeyboard, sendOsintMenu, handleOsintCallback, searchOsint };