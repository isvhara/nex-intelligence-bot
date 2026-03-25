// ============================================================
//   gateway.js v8 — RamxPay Payment Gateway
//   Fix:
//     • Semua kemungkinan status sukses (paid/settlement/complete)
//     • Raw response debug logging
//     • Timeout 10 menit, auto-expire QRIS
//     • Nama metode dari env (bukan dari API)
//     • Custom TRX prefix
// ============================================================
require("dotenv").config();

const APIKEY_PG        = process.env.APIKEY_PG           || "";
const PG_BASE_URL      = (process.env.PG_BASE_URL        || "https://pg.ramxpremium.com").replace(/\/$/, "");
const POLL_INTERVAL    = parseInt(process.env.PG_POLL_INTERVAL   || "8000",   10); // 8 detik
const EXPIRE_MINUTES   = parseInt(process.env.PG_EXPIRE_MINUTES  || "10",     10); // 10 menit
const POLL_TIMEOUT     = EXPIRE_MINUTES * 60 * 1000; // derived dari EXPIRE_MINUTES
const LIMIT_PRICE      = parseInt(process.env.LIMIT_PRICE        || "1000",   10);
const MIN_TOPUP_LIMIT  = parseInt(process.env.MIN_TOPUP_LIMIT    || "50",     10);
const TRX_PREFIX       = process.env.TRX_PREFIX                  || "";
const PAYMENT_METHOD_NAME = process.env.PAYMENT_METHOD_NAME      || "QRIS";

// Semua status yang dianggap SUKSES (RamxPay bisa return berbeda-beda)
const SUCCESS_STATUSES = (process.env.PG_SUCCESS_STATUSES || "success,paid,settlement,complete,completed")
  .split(",").map(s => s.trim().toLowerCase());
// Semua status yang dianggap GAGAL
const FAILED_STATUSES  = ["failed", "failure", "cancel", "cancelled", "canceled", "reject", "rejected"];
// Semua status yang dianggap EXPIRED
const EXPIRED_STATUSES = ["expired", "expire", "timeout"];

console.log(`[GW] Config: expire=${EXPIRE_MINUTES}min, poll=${POLL_INTERVAL}ms, method=${PAYMENT_METHOD_NAME}, prefix=${TRX_PREFIX||"(none)"}`);
console.log(`[GW] Success statuses: ${SUCCESS_STATUSES.join(", ")}`);

const SEWA_PAKET = {
  "7d":  { days: 7,  price: parseInt(process.env.SEWA_7D_PRICE  || "50000",  10), label: "Sewa 7 Hari"  },
  "30d": { days: 30, price: parseInt(process.env.SEWA_30D_PRICE || "150000", 10), label: "Sewa 30 Hari" },
  "90d": { days: 90, price: parseInt(process.env.SEWA_90D_PRICE || "300000", 10), label: "Sewa 90 Hari" },
};

const { escMD, SEP }                = require("./config");
const { addLimit, addSewa, getSewaInfo,
        popReferralNotif, getUser } = require("./userStore");

// ─────────────────────────────────────────
//  In-memory pending transactions
// ─────────────────────────────────────────
const pendingTx = new Map();

// ─────────────────────────────────────────
//  Helper: format TRX ID untuk tampilan
// ─────────────────────────────────────────
function formatTrxId(reff_id) {
  if (!TRX_PREFIX) return reff_id;
  // Hindari double-prefix jika sudah ada
  if (reff_id.startsWith(TRX_PREFIX + "-")) return reff_id;
  return `${TRX_PREFIX}-${reff_id}`;
}

// ─────────────────────────────────────────
//  HTTP helper — POST JSON ke RamxPay
// ─────────────────────────────────────────
async function pgPost(path, body) {
  const url = `${PG_BASE_URL}${path}`;
  try {
    const res = await fetch(url, {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({ api_key: APIKEY_PG, ...body }),
    });
    const text = await res.text();
    // Log raw untuk debug
    console.log(`[GW] ${path} → HTTP ${res.status} | ${text.slice(0, 300)}`);
    try {
      return JSON.parse(text);
    } catch (_) {
      return { status: false, message: `Non-JSON response: ${text.slice(0, 100)}` };
    }
  } catch (err) {
    console.error(`[GW] ${path} error:`, err.message);
    return { status: false, message: err.message };
  }
}

// ─────────────────────────────────────────
//  API Wrappers
// ─────────────────────────────────────────
async function getProfile()                        { return pgPost("/api/profile", {}); }
async function createTransaction(amount, desc, code = "qris") {
  return pgPost("/api/transaction/create", { code, amount, description: desc });
}
async function getTransactionStatus(reff_id)       { return pgPost("/api/transaction/status", { reff_id }); }
async function listTransactions(status, code) {
  const body = {};
  if (status) body.status = status;
  if (code)   body.code   = code;
  return pgPost("/api/transaction/list", body);
}

// ─────────────────────────────────────────
//  Classify status dari response
// ─────────────────────────────────────────
function classifyStatus(rawStatus) {
  if (!rawStatus) return "unknown";
  const s = String(rawStatus).toLowerCase().trim();
  if (SUCCESS_STATUSES.includes(s)) return "success";
  if (FAILED_STATUSES.includes(s))  return "failed";
  if (EXPIRED_STATUSES.includes(s)) return "expired";
  return "pending"; // default
}

// ─────────────────────────────────────────
//  Format Rupiah
// ─────────────────────────────────────────
function fmtRp(amount) {
  return "Rp " + Number(amount || 0).toLocaleString("id-ID");
}


// Extra-safe escape: strip semua karakter MarkdownV2 berbahaya dari data API external
// Digunakan untuk data yang datang dari API pihak ketiga
function safeEsc(text) {
  if (text === null || text === undefined) return "\\-";
  return String(text)
    .replace(/[_*[\]()~`>#+\-=|{}.!\\]/g, "\\$&")
    .substring(0, 200); // limit panjang untuk safety
}

// ─────────────────────────────────────────
//  Keyboard menu topup
// ─────────────────────────────────────────
function getGatewayTopupKeyboard() {
  return {
    inline_keyboard: [
      [{ text: "💳 Topup Limit Kustom",                                callback_data: "gw_topup_custom" }],
      [{ text: `📅 Sewa 7 Hari  (${fmtRp(SEWA_PAKET["7d"].price)})`,  callback_data: "gw_sewa_7d"      }],
      [{ text: `📅 Sewa 30 Hari (${fmtRp(SEWA_PAKET["30d"].price)})`, callback_data: "gw_sewa_30d"     }],
      [{ text: `📅 Sewa 90 Hari (${fmtRp(SEWA_PAKET["90d"].price)})`, callback_data: "gw_sewa_90d"     }],
      [{ text: "📋 Riwayat Transaksi",                                  callback_data: "gw_history"      }],
      [{ text: "↩️ Kembali",                                            callback_data: "topup"           }],
    ],
  };
}

// ─────────────────────────────────────────
//  Kirim menu gateway
// ─────────────────────────────────────────
async function sendGatewayMenu(bot, chatId) {
  const user    = getUser(chatId);
  const sewa    = getSewaInfo(chatId);
  const limitStr = user ? String(user.limit) : "0";
  const sewaStr  = sewa
    ? `♾️ Sewa aktif — sisa *${escMD(String(sewa.daysLeft))} hari*`
    : `❌ Tidak ada sewa aktif`;

  const text =
    `💳 *TOPUP OTOMATIS*\n\n${SEP}\n` +
    `📊 *Status Akun:*\n• Limit: *${escMD(limitStr)}*\n• ${sewaStr}\n\n` +
    `${SEP}\n\n` +
    `💡 *Harga Limit Kustom:*\n` +
    `• Min ${escMD(String(MIN_TOPUP_LIMIT))} limit \\= ${escMD(fmtRp(MIN_TOPUP_LIMIT * LIMIT_PRICE))}\n` +
    `• Kelipatan ${escMD(String(MIN_TOPUP_LIMIT))}\n\n` +
    `📅 *Paket Sewa Unlimited:*\n` +
    `• 7 Hari \\= ${escMD(fmtRp(SEWA_PAKET["7d"].price))}\n` +
    `• 30 Hari \\= ${escMD(fmtRp(SEWA_PAKET["30d"].price))}\n` +
    `• 90 Hari \\= ${escMD(fmtRp(SEWA_PAKET["90d"].price))}\n\n` +
    `${SEP}\n` +
    `💳 Pembayaran via *${escMD(PAYMENT_METHOD_NAME)}*\n` +
    `⏰ Batas waktu pembayaran: *${escMD(String(EXPIRE_MINUTES))} menit*\n\n` +
    `Pilih paket di bawah:`;

  return bot.sendMessage(chatId, text, {
    parse_mode: "MarkdownV2",
    reply_markup: getGatewayTopupKeyboard(),
  });
}

// ─────────────────────────────────────────
//  State sementara
// ─────────────────────────────────────────
const gwState = {};

// ─────────────────────────────────────────
//  Handle callback gateway
// ─────────────────────────────────────────
async function handleGatewayCallback(bot, query) {
  const chatId = query.message.chat.id;
  const data   = query.data;

  if (data === "gw_topup_custom") {
    await bot.answerCallbackQuery(query.id);
    gwState[chatId] = { step: "awaiting_limit_amount" };
    return bot.sendMessage(chatId,
      `💳 *TOPUP LIMIT KUSTOM*\n\n${SEP}\n` +
      `Minimal: *${escMD(String(MIN_TOPUP_LIMIT))} limit* \\= ${escMD(fmtRp(MIN_TOPUP_LIMIT * LIMIT_PRICE))}\n\n` +
      `Ketik jumlah limit \\(kelipatan ${escMD(String(MIN_TOPUP_LIMIT))}\\):\n` +
      `Atau pilih cepat \\| /cancel untuk batal\\.`,
      {
        parse_mode: "MarkdownV2",
        reply_markup: { inline_keyboard: [
          [
            { text: "50",   callback_data: "gw_custom_50"   },
            { text: "100",  callback_data: "gw_custom_100"  },
            { text: "200",  callback_data: "gw_custom_200"  },
          ],
          [
            { text: "500",  callback_data: "gw_custom_500"  },
            { text: "1000", callback_data: "gw_custom_1000" },
          ],
          [{ text: "❌ Batal", callback_data: "gw_menu" }],
        ]},
      }
    );
  }

  if (data.startsWith("gw_custom_")) {
    const amount = parseInt(data.replace("gw_custom_", ""), 10);
    await bot.answerCallbackQuery(query.id);
    delete gwState[chatId];
    return _initiateTopupLimit(bot, chatId, amount);
  }

  if (data.startsWith("gw_sewa_")) {
    const key   = data.replace("gw_sewa_", "");
    const paket = SEWA_PAKET[key];
    if (!paket) return bot.answerCallbackQuery(query.id);
    await bot.answerCallbackQuery(query.id);
    return _initiateSewa(bot, chatId, key, paket);
  }

  if (data === "gw_history") {
    await bot.answerCallbackQuery(query.id);
    return _sendHistory(bot, chatId);
  }

  if (data === "gw_menu") {
    await bot.answerCallbackQuery(query.id);
    delete gwState[chatId];
    return sendGatewayMenu(bot, chatId);
  }

  if (data.startsWith("gw_cekstatus_")) {
    await bot.answerCallbackQuery(query.id, { text: "🔄 Mengecek status..." });
    const reff_id = data.replace("gw_cekstatus_", "");
    return _checkAndSendStatus(bot, chatId, reff_id);
  }

  if (data.startsWith("gw_cancel_")) {
    await bot.answerCallbackQuery(query.id);
    const reff_id = data.replace("gw_cancel_", "");
    _cancelPolling(reff_id);
    delete gwState[chatId];
    return bot.sendMessage(chatId,
      `❌ *Transaksi dibatalkan\\.*\n\nID: \`${escMD(formatTrxId(reff_id))}\``,
      { parse_mode: "MarkdownV2", reply_markup: { inline_keyboard: [[{ text: "↩️ Kembali", callback_data: "gw_menu" }]] } }
    );
  }

  return false;
}

// ─────────────────────────────────────────
//  Handle pesan teks (input jumlah limit)
// ─────────────────────────────────────────
async function handleGatewayMessage(bot, msg) {
  const chatId = msg.chat.id;
  const state  = gwState[chatId];
  if (!state) return false;

  if (msg.text === "/cancel") {
    delete gwState[chatId];
    await bot.sendMessage(chatId, `✅ Dibatalkan\\.`, { parse_mode: "MarkdownV2" });
    return true;
  }

  if (state.step === "awaiting_limit_amount") {
    const amount = parseInt(msg.text, 10);
    if (isNaN(amount) || amount < MIN_TOPUP_LIMIT || amount % MIN_TOPUP_LIMIT !== 0) {
      await bot.sendMessage(chatId,
        `⚠️ Jumlah tidak valid\\!\n\n• Minimal: *${escMD(String(MIN_TOPUP_LIMIT))} limit*\n• Harus kelipatan *${escMD(String(MIN_TOPUP_LIMIT))}*\n\nCoba lagi atau /cancel\\.`,
        { parse_mode: "MarkdownV2" }
      );
      return true;
    }
    delete gwState[chatId];
    await _initiateTopupLimit(bot, chatId, amount);
    return true;
  }

  return false;
}

// ─────────────────────────────────────────
//  Internal: Buat transaksi topup limit
// ─────────────────────────────────────────
async function _initiateTopupLimit(bot, chatId, limitAmount) {
  const totalRp = limitAmount * LIMIT_PRICE;
  const desc    = `Topup ${limitAmount} Limit - ID ${chatId}`;

  const loadMsg = await bot.sendMessage(chatId, `⏳ *Membuat transaksi\\.\\.\\.*`, { parse_mode: "MarkdownV2" });
  const res     = await createTransaction(totalRp, desc, "qris");
  await bot.deleteMessage(chatId, loadMsg.message_id).catch(() => {});

  if (!res.status || !res.data) {
    return bot.sendMessage(chatId,
      `❌ *Gagal membuat transaksi\\!*\n\n${escMD(res.message || "Unknown error")}`,
      { parse_mode: "MarkdownV2", reply_markup: { inline_keyboard: [[{ text: "↩️ Kembali", callback_data: "gw_menu" }]] } }
    );
  }

  await _sendQrisInvoice(bot, chatId, res.data, {
    type: "limit", value: limitAmount,
    label: `${limitAmount} Limit`, totalRp,
  });
}

// ─────────────────────────────────────────
//  Internal: Buat transaksi sewa
// ─────────────────────────────────────────
async function _initiateSewa(bot, chatId, key, paket) {
  const desc = `Sewa ${paket.label} - ID ${chatId}`;

  const loadMsg = await bot.sendMessage(chatId, `⏳ *Membuat transaksi\\.\\.\\.*`, { parse_mode: "MarkdownV2" });
  const res     = await createTransaction(paket.price, desc, "qris");
  await bot.deleteMessage(chatId, loadMsg.message_id).catch(() => {});

  if (!res.status || !res.data) {
    return bot.sendMessage(chatId,
      `❌ *Gagal membuat transaksi\\!*\n\n${escMD(res.message || "Unknown error")}`,
      { parse_mode: "MarkdownV2", reply_markup: { inline_keyboard: [[{ text: "↩️ Kembali", callback_data: "gw_menu" }]] } }
    );
  }

  await _sendQrisInvoice(bot, chatId, res.data, {
    type: "sewa", value: paket.days,
    label: paket.label, totalRp: paket.price,
  });
}

// ─────────────────────────────────────────
//  Internal: Kirim invoice QRIS ke user
// ─────────────────────────────────────────
async function _sendQrisInvoice(bot, chatId, tx, meta) {
  const realReffId    = tx.reff_id;
  const displayReffId = formatTrxId(realReffId);
  let expStr;
  try {
    expStr = tx.expired_at ? safeEsc(new Date(tx.expired_at).toLocaleString("id-ID")) : `${escMD(String(EXPIRE_MINUTES))} menit dari sekarang`;
  } catch(_) {
    expStr = safeEsc(tx.expired_at || `${EXPIRE_MINUTES} menit`);
  }

  const caption =
    `✅ *Invoice Berhasil Dibuat\\!*\n\n${SEP}\n` +
    `📋 *Detail Transaksi:*\n` +
    `• ID: \`${escMD(displayReffId)}\`\n` +
    `• Paket: *${escMD(meta.label)}*\n` +
    `• Jumlah: *${escMD(fmtRp(tx.get_amount))}*\n` +
    `• Fee: *${escMD(fmtRp(tx.fee || 0))}*\n` +
    `• Total Bayar: *${escMD(fmtRp(tx.amount))}*\n` +
    `• Metode: *${escMD(PAYMENT_METHOD_NAME)}*\n` +
    `• Status: ⏳ *Menunggu Pembayaran*\n` +
    `• Berlaku hingga: ${expStr}\n\n` +
    `${SEP}\n` +
    `⏰ *QRIS otomatis kedaluwarsa dalam ${escMD(String(EXPIRE_MINUTES))} menit\\!*\n` +
    `📱 ${safeEsc(tx.instructions || "Scan QR dengan aplikasi e-wallet Anda")}`;

  const keyboard = {
    inline_keyboard: [
      [{ text: "🔄 Cek Status Pembayaran", callback_data: `gw_cekstatus_${realReffId}` }],
      [{ text: "❌ Batalkan",               callback_data: `gw_cancel_${realReffId}`    }],
    ],
  };

  let invoiceMsgId = null;
  try {
    if (tx.qr_image) {
      const sentMsg = await bot.sendPhoto(chatId, tx.qr_image, {
        caption, parse_mode: "MarkdownV2", reply_markup: keyboard,
      });
      invoiceMsgId = sentMsg.message_id;
    } else throw new Error("no image");
  } catch (_) {
    const sentMsg = await bot.sendMessage(chatId, caption, {
      parse_mode: "MarkdownV2", reply_markup: keyboard,
    });
    invoiceMsgId = sentMsg.message_id;
  }

  // Simpan entry dengan reff_id ASLI sebagai key
  pendingTx.set(realReffId, {
    userId:       chatId,
    type:         meta.type,
    value:        meta.value,
    label:        meta.label,
    totalRp:      meta.totalRp,
    reff_id:      realReffId,
    displayId:    displayReffId,
    invoiceMsgId,
    startedAt:    Date.now(),
    expireAt:     Date.now() + POLL_TIMEOUT,
  });

  _startPolling(bot, realReffId);
}

// ─────────────────────────────────────────
//  Polling — cek status setiap POLL_INTERVAL
// ─────────────────────────────────────────
function _startPolling(bot, reff_id) {
  const entry = pendingTx.get(reff_id);
  if (!entry) return;

  const expireAt = entry.expireAt;
  console.log(`[GW] ▶ Polling START: ${reff_id} | expire: ${new Date(expireAt).toLocaleTimeString("id-ID")}`);

  const timer = setInterval(async () => {
    const entry = pendingTx.get(reff_id);
    if (!entry) { clearInterval(timer); return; }

    // Cek apakah sudah melewati batas waktu
    if (Date.now() >= expireAt) {
      clearInterval(timer);
      pendingTx.delete(reff_id);
      console.log(`[GW] ⏰ EXPIRED (timeout): ${reff_id}`);
      await _onPaymentExpired(bot, entry);
      return;
    }

    try {
      const res = await getTransactionStatus(reff_id);

      // Log raw status untuk debug
      const rawStatus  = res?.data?.status;
      const classified = classifyStatus(rawStatus);
      console.log(`[GW] Poll ${reff_id} | raw="${rawStatus}" | classified="${classified}" | sisa=${Math.round((expireAt - Date.now()) / 1000)}s`);

      if (!res.status) {
        // API error, skip dan coba lagi
        console.warn(`[GW] API error: ${res.message}`);
        return;
      }

      if (!res.data) {
        console.warn(`[GW] No data in response`);
        return;
      }

      if (classified === "success") {
        clearInterval(timer);
        pendingTx.delete(reff_id);
        console.log(`[GW] ✅ SUCCESS: ${reff_id}`);
        await _onPaymentSuccess(bot, entry, res.data);

      } else if (classified === "failed") {
        clearInterval(timer);
        pendingTx.delete(reff_id);
        console.log(`[GW] ❌ FAILED: ${reff_id}`);
        await _onPaymentFailed(bot, entry, rawStatus);

      } else if (classified === "expired") {
        clearInterval(timer);
        pendingTx.delete(reff_id);
        console.log(`[GW] ⏰ EXPIRED (from API): ${reff_id}`);
        await _onPaymentExpired(bot, entry);
      }
      // "pending" atau "unknown" → lanjut polling

    } catch (err) {
      console.error(`[GW] Poll error ${reff_id}:`, err.message);
    }
  }, POLL_INTERVAL);

  // Simpan timer reference
  const e2 = pendingTx.get(reff_id);
  if (e2) { e2.pollTimer = timer; pendingTx.set(reff_id, e2); }
}

function _cancelPolling(reff_id) {
  const entry = pendingTx.get(reff_id);
  if (entry?.pollTimer) clearInterval(entry.pollTimer);
  pendingTx.delete(reff_id);
  console.log(`[GW] 🚫 CANCELLED: ${reff_id}`);
}

// ─────────────────────────────────────────
//  Event: Pembayaran SUKSES → aktivasi
// ─────────────────────────────────────────
async function _onPaymentSuccess(bot, entry, txData) {
  const { userId, type, value, label, displayId } = entry;
  let successText = "";

  if (type === "limit") {
    const updated  = addLimit(userId, value);
    const newLimit = updated?.limit ?? value;
    successText =
      `🎉 *Pembayaran Berhasil\\!*\n\n${SEP}\n` +
      `✅ *${escMD(String(value))} Limit* telah ditambahkan\\!\n` +
      `💳 Limit sekarang: *${escMD(String(newLimit))} Limit*\n` +
      `📋 ID: \`${escMD(displayId)}\`\n` +
      `💰 Dibayar: *${escMD(fmtRp(txData.get_amount || txData.amount))}*\n${SEP}`;

    // Cek referral milestone
    setTimeout(async () => {
      try {
        const notif = popReferralNotif(userId);
        if (notif) {
          await bot.sendMessage(userId,
            `🎁 *Bonus Referral Milestone\\!*\n\n${SEP}\n` +
            `➕ Bonus: *\\+${escMD(String(notif.bonus))} Limit*\n` +
            `💳 Total: *${escMD(String(notif.totalLimit))}*\n${SEP}`,
            { parse_mode: "MarkdownV2" }
          );
        }
      } catch (_) {}
    }, 1000);

  } else if (type === "sewa") {
    addSewa(userId, value);
    const sewaInfo = require("./userStore").getSewaInfo(userId);
    const expStr   = sewaInfo
      ? sewaInfo.expired.toLocaleDateString("id-ID", { day: "2-digit", month: "long", year: "numeric" })
      : "-";
    successText =
      `🎉 *Pembayaran Berhasil\\!*\n\n${SEP}\n` +
      `♾️ *Paket ${escMD(label)}* aktif\\!\n` +
      `📅 Hingga: *${escMD(expStr)}*\n` +
      `⏳ Sisa: *${escMD(String(sewaInfo?.daysLeft ?? value))} hari*\n` +
      `📋 ID: \`${escMD(displayId)}\`\n` +
      `💰 Dibayar: *${escMD(fmtRp(txData.get_amount || txData.amount))}*\n` +
      `${SEP}\nNikmati akses *UNLIMITED*\\! 🚀`;
  }

  try {
    await bot.sendMessage(userId, successText, {
      parse_mode: "MarkdownV2",
      reply_markup: { inline_keyboard: [
        [{ text: "🔍 OSINT", callback_data: "osint_menu" }, { text: "🔒 CSINT", callback_data: "csint_menu" }],
        [{ text: "👤 Profil",   callback_data: "ref_info" }, { text: "💳 Topup Lagi", callback_data: "gw_menu" }],
      ]},
    });
  } catch (_) {}
}

// ─────────────────────────────────────────
//  Event: Pembayaran GAGAL
// ─────────────────────────────────────────
async function _onPaymentFailed(bot, entry, rawStatus) {
  const { userId, displayId, label } = entry;
  try {
    await bot.sendMessage(userId,
      `❌ *Transaksi Gagal\\!*\n\n${SEP}\nPaket: *${escMD(label)}*\nID: \`${escMD(displayId)}\`\nStatus: *${escMD(rawStatus || "failed")}*\n\nSilakan coba lagi\\.`,
      { parse_mode: "MarkdownV2", reply_markup: { inline_keyboard: [[{ text: "🔄 Coba Lagi", callback_data: "gw_menu" }]] } }
    );
  } catch (_) {}
}

// ─────────────────────────────────────────
//  Event: QRIS EXPIRED / Timeout → auto-delete
// ─────────────────────────────────────────
async function _onPaymentExpired(bot, entry) {
  const { userId, displayId, label, invoiceMsgId } = entry;

  // Hapus pesan invoice QRIS jika masih ada
  if (invoiceMsgId) {
    try {
      await bot.deleteMessage(userId, invoiceMsgId);
      console.log(`[GW] 🗑️ Invoice message deleted: ${invoiceMsgId}`);
    } catch (_) {}
  }

  try {
    await bot.sendMessage(userId,
      `⏰ *QRIS Kedaluwarsa\\!*\n\n${SEP}\n` +
      `Paket: *${escMD(label)}*\n` +
      `ID: \`${escMD(displayId)}\`\n\n` +
      `QR Code telah dihapus otomatis karena melewati batas waktu *${escMD(String(EXPIRE_MINUTES))} menit*\\.\n\n` +
      `Silakan buat transaksi baru jika masih ingin melakukan pembayaran\\.`,
      {
        parse_mode: "MarkdownV2",
        reply_markup: { inline_keyboard: [
          [{ text: "🔄 Buat Transaksi Baru", callback_data: "gw_menu" }],
          [{ text: "↩️ Kembali",              callback_data: "topup"   }],
        ]},
      }
    );
  } catch (_) {}
}

// ─────────────────────────────────────────
//  Cek status manual (tombol Refresh)
//  Jika sukses → langsung aktivasi
// ─────────────────────────────────────────
async function _checkAndSendStatus(bot, chatId, reff_id) {
  const pending    = pendingTx.get(reff_id);
  const displayId  = pending?.displayId || formatTrxId(reff_id);

  const res = await getTransactionStatus(reff_id);

  if (!res.status || !res.data) {
    return bot.sendMessage(chatId,
      `❌ Gagal mengambil status\\.\n${escMD(res.message || "Coba lagi")}`,
      { parse_mode: "MarkdownV2" }
    );
  }

  const tx         = res.data;
  const rawStatus  = tx.status;
  const classified = classifyStatus(rawStatus);
  const statusEmoji = { success: "✅", pending: "⏳", failed: "❌", expired: "⏰" }[classified] || "❓";

  // Jika sukses → aktivasi langsung dari tombol refresh juga
  if (classified === "success" && pending) {
    _cancelPolling(reff_id);
    await _onPaymentSuccess(bot, pending, tx);
    return;
  }

  // Jika expired dari API → hapus invoice
  if (classified === "expired" && pending) {
    _cancelPolling(reff_id);
    await _onPaymentExpired(bot, pending);
    return;
  }

  // Hitung sisa waktu jika pending
  const sisaMs  = pending ? Math.max(0, pending.expireAt - Date.now()) : 0;
  const sisaMen = Math.floor(sisaMs / 60000);
  const sisaDet = Math.floor((sisaMs % 60000) / 1000);
  const sisaStr = pending ? ` \\(sisa ${escMD(String(sisaMen))}m ${escMD(String(sisaDet))}s\\)` : "";

  return bot.sendMessage(chatId,
    `${statusEmoji} *Status Transaksi*\n\n${SEP}\n` +
    `• ID: \`${escMD(displayId)}\`\n` +
    `• Metode: *${escMD(PAYMENT_METHOD_NAME)}*\n` +
    `• Jumlah: *${escMD(fmtRp(tx.get_amount || tx.amount))}*\n` +
    `• Status API: *${escMD(rawStatus || "-")}* ${statusEmoji}${sisaStr}\n` +
    `• Dibuat: ${safeEsc(tx.created_at)}\n` +
    `• Expired: ${safeEsc(tx.expired_at)}\n${SEP}`,
    {
      parse_mode: "MarkdownV2",
      reply_markup: classified === "pending"
        ? { inline_keyboard: [
            [{ text: "🔄 Refresh Status", callback_data: `gw_cekstatus_${reff_id}` }],
            [{ text: "❌ Batalkan",        callback_data: `gw_cancel_${reff_id}`    }],
          ]}
        : { inline_keyboard: [[{ text: "↩️ Kembali", callback_data: "gw_menu" }]] },
    }
  );
}

// ─────────────────────────────────────────
//  Riwayat transaksi
// ─────────────────────────────────────────
async function _sendHistory(bot, chatId) {
  const loadMsg = await bot.sendMessage(chatId, `⏳ Mengambil riwayat\\.\\.\\.`, { parse_mode: "MarkdownV2" });
  const res     = await listTransactions();
  await bot.deleteMessage(chatId, loadMsg.message_id).catch(() => {});

  if (!res.status || !Array.isArray(res.data) || res.data.length === 0) {
    return bot.sendMessage(chatId,
      `📋 *Riwayat Transaksi*\n\n${SEP}\nBelum ada transaksi\\.`,
      { parse_mode: "MarkdownV2", reply_markup: { inline_keyboard: [[{ text: "↩️ Kembali", callback_data: "gw_menu" }]] } }
    );
  }

  const userTxs = res.data.filter((tx) =>
    tx.description && tx.description.includes(`ID ${chatId}`)
  );

  if (!userTxs.length) {
    return bot.sendMessage(chatId,
      `📋 *Riwayat Transaksi*\n\n${SEP}\nBelum ada transaksi untuk akun ini\\.`,
      { parse_mode: "MarkdownV2", reply_markup: { inline_keyboard: [[{ text: "↩️ Kembali", callback_data: "gw_menu" }]] } }
    );
  }

  let text = `📋 *RIWAYAT TRANSAKSI*\n\n${SEP}\n\n`;
  userTxs.slice(0, 10).forEach((tx, i) => {
    const cl = classifyStatus(tx.status);
    const em = { success: "✅", pending: "⏳", failed: "❌", expired: "⏰" }[cl] || "❓";
    text +=
      `${i + 1}\\. ${em} *${escMD(PAYMENT_METHOD_NAME)}*\n` +
      `   ID: \`${escMD(formatTrxId(tx.reff_id))}\`\n` +
      `   Jumlah: *${escMD(fmtRp(tx.get_amount || tx.amount))}*\n` +
      `   Status: *${escMD(tx.status)}*\n` +
      `   Tanggal: ${safeEsc(tx.created_at || tx.updated_at)}\n\n`;
  });

  return bot.sendMessage(chatId, text + SEP, {
    parse_mode: "MarkdownV2",
    reply_markup: { inline_keyboard: [[{ text: "↩️ Kembali", callback_data: "gw_menu" }]] },
  });
}

// ─────────────────────────────────────────
//  Admin: Profil RamxPay
// ─────────────────────────────────────────
async function sendPGProfile(bot, chatId) {
  const loadMsg = await bot.sendMessage(chatId, `⏳ Mengambil profil PG\\.\\.\\.`, { parse_mode: "MarkdownV2" });
  const res     = await getProfile();
  await bot.deleteMessage(chatId, loadMsg.message_id).catch(() => {});

  if (!res.status || !res.data) {
    return bot.sendMessage(chatId,
      `❌ *Gagal\\!*\n\n${escMD(res.message || "Cek APIKEY_PG di .env")}`,
      { parse_mode: "MarkdownV2" }
    );
  }

  const d = res.data;
  return bot.sendMessage(chatId,
    `💳 *PROFIL RAMXPAY*\n\n${SEP}\n` +
    `👤 ${escMD(d.username || "-")} \\| ${escMD(d.name || "-")}\n` +
    `💰 Saldo: *${escMD(fmtRp(d.balance || 0))}*\n` +
    `🔑 Role: *${escMD(d.role || "-")}*\n\n` +
    `${SEP}\n` +
    `🔖 TRX Prefix: *${escMD(TRX_PREFIX || "(none)")}*\n` +
    `💳 Nama Metode: *${escMD(PAYMENT_METHOD_NAME)}*\n` +
    `⏰ Max Bayar: *${escMD(String(EXPIRE_MINUTES))} menit*\n` +
    `✅ Success statuses: \`${escMD(SUCCESS_STATUSES.join(", "))}\``,
    {
      parse_mode: "MarkdownV2",
      reply_markup: { inline_keyboard: [[{ text: "↩️ Kembali ke Admin", callback_data: "adm_back" }]] },
    }
  );
}

module.exports = {
  sendGatewayMenu, handleGatewayCallback, handleGatewayMessage,
  sendPGProfile,
  getProfile, createTransaction, getTransactionStatus, listTransactions,
  gwState, pendingTx, fmtRp, SEWA_PAKET, formatTrxId, PAYMENT_METHOD_NAME,
  classifyStatus, SUCCESS_STATUSES,
};