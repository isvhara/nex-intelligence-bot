// ============================================================
//   csint.js — Menu CSINT (15 Fitur)
//   Data bersifat REALTIME langsung dari sumber
//   Update: button 2 kolom, delete pesan saat kembali, logs
// ============================================================
require("dotenv").config();
const axios = require("axios");
const { escMD, SEP } = require("./config");
const { getLimit, isHidden } = require("./limitStore");
const log = require("./logger");
const { formatResponse, buildErrorMsg } = require("./utils");

const APIKEY = process.env.APIKEY;
const BASE_URL = process.env.BASE_URL;

// ─────────────────────────────────────────
//  15 Fitur CSINT
// ─────────────────────────────────────────
const CSINT_MENU = [
  { id: "c_leakosint", emoji: "🔒", label: "LeakOsint", endpoint: "leakosint", hint: "Masukkan nomor/target\nContoh: /csint_leakosint 08xxxxxxxxxx" },
  { id: "c_ewallet", emoji: "💳", label: "E-Wallet", endpoint: "ewallet", hint: "Masukkan nomor e-wallet\nContoh: /csint_ewallet 08xxxxxxxxxx" },
  { id: "c_rekening", emoji: "🏦", label: "Rekening", endpoint: "rekening", hint: "Masukkan nomor rekening\nContoh: /csint_rekening 1234567890" },
  { id: "c_dataguru", emoji: "👤", label: "DataGuru", endpoint: "dataguru", hint: "Masukkan nama/NUPTK\nContoh: /csint_dataguru Budi Santoso" },
  { id: "c_datamahasiswa", emoji: "🎓", label: "DataMahasiswa", endpoint: "datamahasiswa", hint: "Masukkan nama/NIM\nContoh: /csint_datamahasiswa Budi Santoso" },
  { id: "c_cptelkom", emoji: "📞", label: "CPTelkom", endpoint: "cptelkom", hint: "Masukkan nomor/target\nContoh: /csint_cptelkom 08xxxxxxxxxx" },
  { id: "c_cekpln", emoji: "💡", label: "CekPLN", endpoint: "cekpln", hint: "Masukkan ID pelanggan PLN\nContoh: /csint_cekpln 123456789012" },
  { id: "c_cekmigrasi", emoji: "🔵", label: "CekMigrasi", endpoint: "cekmigrasi", hint: "Masukkan nomor/NIK\nContoh: /csint_cekmigrasi 3273xxxxxxxxxxxxxxxx" },
  { id: "c_cekpertamina", emoji: "🔴", label: "CekPertamina", endpoint: "cekpertamina", hint: "Masukkan target\nContoh: /csint_cekpertamina target" },
  { id: "c_cekvaksin", emoji: "💉", label: "CekVaksin", endpoint: "cekvaksin", hint: "Masukkan NIK\nContoh: /csint_cekvaksin 3273xxxxxxxxxxxxxxxx" },
  { id: "c_sipbpjs", emoji: "🏥", label: "SIPBPJS", endpoint: "sipbpjs", hint: "Masukkan NIK/nomor BPJS\nContoh: /csint_sipbpjs 3273xxxxxxxxxxxxxxxx" },
  { id: "c_simrsbpjs", emoji: "🩺", label: "SIMRSBPJS", endpoint: "simrsbpjs", hint: "Masukkan data target\nContoh: /csint_simrsbpjs target" },
  { id: "c_namadpt", emoji: "👤", label: "NAMADPT", endpoint: "namadpt", hint: "Masukkan nama lengkap\nContoh: /csint_namadpt Budi Santoso" },
  { id: "c_nikdpt", emoji: "🪪", label: "NIKDPT", endpoint: "nikdpt", hint: "Masukkan NIK 16 digit\nContoh: /csint_nikdpt 3273xxxxxxxxxxxxxxxx" },
  { id: "c_kkdpt", emoji: "👥", label: "KKDPT", endpoint: "kkdpt", hint: "Masukkan nomor KK\nContoh: /csint_kkdpt 3273xxxxxxxxxxxxxxxx" },
  { id: "c_datasiswa", emoji: "🎒", label: "DataSiswa", endpoint: "datasiswa", hint: "Masukkan nama/NISN\nContoh: /csint_datasiswa Budi Santoso" },
  { id: "c_cekesamsat", emoji: "🚗", label: "CekEsamsat", endpoint: "cekesamsat", hint: "Masukkan nomor polisi kendaraan\nContoh: /csint_cekesamsat B1234XYZ" },
  { id: "c_edabubpjs", emoji: "🏦", label: "EDABUBPJS", endpoint: "edabubpjs", hint: "Masukkan NIK/nomor BPJS\nContoh: /csint_edabubpjs 3273xxxxxxxxxxxxxxxx" },
];

// ─────────────────────────────────────────
//  Build keyboard 2 kolom dengan limit dinamis
// ─────────────────────────────────────────
function getCsintKeyboard() {
  const rows = [];
  // Filter fitur yang sedang hidden (maintenance)
  const visibleMenu = CSINT_MENU.filter((f) => !isHidden(f.endpoint));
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
//  Kirim menu CSINT
// ─────────────────────────────────────────
async function sendCsintMenu(bot, chatId, deleteMessageId = null) {
  // Hapus pesan sebelumnya jika ada
  if (deleteMessageId) {
    await bot.deleteMessage(chatId, deleteMessageId).catch(() => { });
  }

  const text =
    `🔒 *MENU CSINT*\n\n` +
    `${SEP}\n` +
    `⚡ Data CSINT rata\\-rata bersifat *realtime*\\.\n` +
    `Sistem mengambil data langsung dari sumber saat query dijalankan\\.\n` +
    `${SEP}\n\n` +
    `Pilih fitur di bawah ini:`;

  return bot.sendMessage(chatId, text, {
    parse_mode: "MarkdownV2",
    reply_markup: getCsintKeyboard(),
  });
}

// ─────────────────────────────────────────
//  Handle callback tombol CSINT
// ─────────────────────────────────────────
async function handleCsintCallback(bot, query) {
  const chatId = query.message.chat.id;
  const msgId = query.message.message_id;
  const data = query.data;
  const feature = CSINT_MENU.find((f) => f.id === data);
  if (!feature) return false;

  await bot.answerCallbackQuery(query.id);

  const limitVal = getLimit(feature.endpoint);
  const hintEsc = escMD(feature.hint);
  const username = query.from?.username || String(chatId);

  log.command("CSINT", `@${username} membuka fitur: ${feature.label}`);

  const text =
    `🔒 *${escMD(feature.label)}*\n` +
    `💰 Biaya: *${escMD(String(limitVal))} Limit*\n\n` +
    `${SEP}\n` +
    `📝 ${hintEsc}\n` +
    `${SEP}\n\n` +
    `Gunakan perintah:\n` +
    `\`/csint\\_${escMD(feature.endpoint)} <query>\``;

  // Hapus pesan menu sebelumnya, kirim detail fitur
  await bot.deleteMessage(chatId, msgId).catch(() => { });
  await bot.sendMessage(chatId, text, {
    parse_mode: "MarkdownV2",
    reply_markup: {
      inline_keyboard: [
        [
          { text: "↩️ Kembali ke CSINT", callback_data: "csint_menu" },
          { text: "🏠 Menu Utama", callback_data: "back_main" },
        ],
      ],
    },
  });
  return true;
}

// ─────────────────────────────────────────
//  Eksekusi pencarian ke API
// ─────────────────────────────────────────
async function searchCsint(bot, chatId, endpoint, queryStr, username = "") {
  const feature = CSINT_MENU.find((f) => f.endpoint === endpoint);
  const limitVal = getLimit(endpoint);

  const loadingMsg = await bot.sendMessage(
    chatId,
    `⏳ Memproses pencarian CSINT\\.\\.\\.\n🔍 Query: \`${escMD(queryStr)}\`\n💰 ${escMD(String(limitVal))} Limit`,
    { parse_mode: "MarkdownV2" }
  );

  log.info("CSINT", `@${username || chatId} → ${endpoint} | query: ${queryStr}`);

  try {
    const url = `${BASE_URL}${endpoint}?apikey=${APIKEY}&query=${encodeURIComponent(queryStr)}`;
    const response = await axios.get(url, {
      timeout: 20000,
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36" }
    });
    const data = response.data;

    await bot.deleteMessage(chatId, loadingMsg.message_id).catch(() => { });

    let body = formatResponse(data);
    let resultText =
      `✅ *HASIL CSINT*\n` +
      `🔍 Query: \`${escMD(queryStr)}\`\n` +
      `⚡ Fitur: *${escMD(feature ? feature.label : endpoint)}*\n` +
      `💰 Biaya: *${escMD(String(limitVal))} Limit*\n` +
      `${SEP}\n\n` +
      body +
      `\n${SEP}\n` +
      `© INTELLIGENCE BOT`;

    if (resultText.length > 4000) resultText = resultText.substring(0, 3990) + "\n\\.\\.\\.\\(terpotong\\)";

    log.success("CSINT", `@${username || chatId} → ${endpoint} | Berhasil`);

    await bot.sendMessage(chatId, resultText, {
      parse_mode: "MarkdownV2",
      reply_markup: {
        inline_keyboard: [
          [
            { text: "↩️ Kembali ke CSINT", callback_data: "csint_menu" },
            { text: "🏠 Menu Utama", callback_data: "back_main" },
          ],
        ],
      },
    });
  } catch (error) {
    await bot.deleteMessage(chatId, loadingMsg.message_id).catch(() => { });
    log.error("CSINT", `@${username || chatId} → ${endpoint} | ${error.message}`);
    await bot.sendMessage(chatId, buildErrorMsg(error), { parse_mode: "MarkdownV2" });
  }
}

module.exports = { CSINT_MENU, getCsintKeyboard, sendCsintMenu, handleCsintCallback, searchCsint };
