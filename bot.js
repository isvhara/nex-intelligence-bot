// ============================================================
//   bot.js — Intelligence Bot v5
//   Tambahan: owner unlimited, /addsewa, /ref baru,
//             notif referral milestone, sewa unlimited
//   Update: logger, button 2 kolom, delete menu, back_main fix
// ============================================================
require("dotenv").config();
const TelegramBot = require("node-telegram-bot-api");
const log         = require("./logger");

const BOT_TOKEN = process.env.BOT_TOKEN;
const APIKEY    = process.env.APIKEY;
const BASE_URL  = process.env.BASE_URL;

if (!BOT_TOKEN || !APIKEY || !BASE_URL) {
  console.error("Pastikan .env sudah diisi: BOT_TOKEN, APIKEY, BASE_URL");
  process.exit(1);
}

const { isRateLimited } = require("./rateLimiter");
const { isOwner, escMD, SEP, NEW_USER_LIMIT } = require("./config");
const {
  registerUser, getUser, touchUser, updateUser,
  findByReferralCode, getSetting,
  getReferralStats, popReferralNotif,
  isUnlimited, isOwnerUser, getSewaInfo,
  getAllUsers,
  INVITE_THRESHOLD, TOPUP_THRESHOLD, BONUS_PER_MILESTONE,
} = require("./userStore");
const { OSINT_MENU, sendOsintMenu, handleOsintCallback, searchOsint } = require("./osint");
const { BUGWA_FEATURE, sendBugWaInfo, searchBugWa }                           = require("./bugwa");
const { CSINT_MENU, sendCsintMenu, handleCsintCallback, searchCsint } = require("./csint");
const { sendTopupMenu, handleTopupCallback }                           = require("./topup");
const {
  handleAdminMenu, handleAddLimit, handleMinLimit, handleAddSewa,
  handleAdminCallback, handleAdminMessage, handleBroadcastConfirm, adminState,
} = require("./admin");
const {
  sendGatewayMenu, handleGatewayCallback, handleGatewayMessage,
  sendPGProfile, gwState,
} = require("./gateway");

const bot      = new TelegramBot(BOT_TOKEN, { polling: true });
const allUsers = new Set();
let   BOT_USERNAME = "";

// Ambil username bot saat start & tampilkan banner
bot.getMe().then((me) => {
  BOT_USERNAME = me.username;
  const ownerIds = process.env.OWNER_IDS || process.env.OWNER_ID || "-";
  log.banner(me.first_name, me.username, me.id, ownerIds);
  log.system("Intelligence Bot v5 Sedang Berjalan...");
  log.db("File 'users.json' dimuat");
});

// ─────────────────────────────────────────
//  Helpers
// ─────────────────────────────────────────
function getMainKeyboard() {
  return {
    inline_keyboard: [
      [
        { text: "🤖 Menu Bot",        callback_data: "menu_bot"       },
        { text: "📦 Langganan Bot",   callback_data: "menu_langganan" },
      ],
    ],
  };
}

// Keyboard sub-menu bot (OSINT & CSINT)
function getMenuBotKeyboard() {
  const { isHidden } = require("./limitStore");
  const rows = [
    [
      { text: "🔍 OSINT", callback_data: "osint_menu" },
      { text: "🔒 CSINT", callback_data: "csint_menu" },
    ],
  ];
  // Bug WA hanya tampil jika tidak maintenance
  if (!isHidden("bugwa")) {
    rows.push([{ text: "💥 Bug WA", callback_data: "bugwa_info" }]);
  }
  rows.push([{ text: "↩️ Kembali ke Menu Utama", callback_data: "back_main" }]);
  return { inline_keyboard: rows };
}

function trackUser(msg) {
  if (msg?.chat?.id) allUsers.add(msg.chat.id);
}

// Cek dan kirim notif referral milestone jika ada
async function checkAndSendReferralNotif(bot, referrerId) {
  try {
    const notif = popReferralNotif(referrerId);
    if (!notif) return;
    await bot.sendMessage(referrerId,
      `🎉 *Bonus Referral Milestone\\!*\n\n${SEP}\n` +
      `♾️ Milestone ke\\-*${escMD(String(notif.milestone))}* tercapai\\!\n` +
      `👥 Teman yang topup: *${escMD(String(notif.qualifiedInvites))}* orang\n` +
      `➕ Bonus diterima: *\\+${escMD(String(notif.bonus))} Limit*\n` +
      `💳 Total limit sekarang: *${escMD(String(notif.totalLimit))} Limit*\n${SEP}`,
      { parse_mode: "MarkdownV2" }
    );
  } catch (_) {}
}

// ─────────────────────────────────────────
//  /start [referral_code]
// ─────────────────────────────────────────
bot.onText(/\/start(?:\s+(.+))?/, async (msg, match) => {
  const chatId    = msg.chat.id;
  const firstName = msg.from.first_name || "User";
  const username  = msg.from.username   || "";
  const refParam  = match[1]?.trim() || null;
  trackUser(msg);

  // Update username jika berubah
  const existingUser = getUser(chatId);
  if (existingUser && existingUser.username !== username) {
    updateUser(chatId, { name: firstName, username });
  }

  let referredById = null;
  if (refParam && refParam.startsWith("REF")) {
    const referrer = findByReferralCode(refParam);
    if (referrer && referrer.id !== chatId) referredById = referrer.id;
  }

  const isNew = !existingUser;
  registerUser(chatId, firstName, username, referredById);

  // Log user activity
  if (isNew) {
    log.user(`User baru terdaftar: ${chatId} (@${username || "-"})`);
  } else {
    log.command("START", `@${username || chatId} membuka bot`);
  }

  // Notif referrer jika user baru via link referral
  if (isNew && referredById) {
    try {
      await bot.sendMessage(referredById,
        `🎉 *Referral baru\\!*\n\n${SEP}\n` +
        `👤 *${escMD(firstName)}* bergabung dengan kode referral kamu\\!\n` +
        `📌 Minta mereka topup ≥ *${escMD(String(TOPUP_THRESHOLD))} limit* untuk kamu dapat bonus\\.\n${SEP}`,
        { parse_mode: "MarkdownV2" }
      );
    } catch (_) {}
  }

  const hour = new Date().getHours();
  let salam  = "Selamat malam";
  if (hour >= 5  && hour < 12) salam = "Selamat pagi";
  else if (hour >= 12 && hour < 15) salam = "Selamat siang";
  else if (hour >= 15 && hour < 18) salam = "Selamat sore";

  // Data user & bot stats
  const userObj    = getUser(chatId);
  const unlim      = isUnlimited(chatId, username);
  const ownerTag   = isOwnerUser(chatId, username);
  const sewaInfo   = getSewaInfo(chatId);

  // Role label
  let roleLabel = "User / Member";
  if (ownerTag) roleLabel = "Owner";
  else if (sewaInfo) roleLabel = "Unlimited Sewa";

  // Limit display
  const limitDisplay = unlim ? "Unlimited" : String(userObj?.limit ?? 0);

  // Total topup user (akumulasi semua topup)
  const userTopupTotal = userObj?.topupTotal ?? 0;
  const topupDisplay   = userTopupTotal > 0
    ? `Rp ${userTopupTotal.toLocaleString("id-ID")}`
    : `Rp 0`;

  // Bot stats
  const allUsersList  = getAllUsers();
  const totalPengguna = allUsersList.length.toLocaleString("id-ID");
  const totalPemakaianBot = getSetting("totalPemakaian", 0);

  const caption =
    `Halo *${escMD(firstName)}*, ${escMD(salam)} 👋\n\n` +
    `${SEP}\n` +
    `📋 *Informasi Pengguna:*\n` +
    `🆔 ID: \`${escMD(String(chatId))}\`\n` +
    `👤 Nama Pengguna: ${username ? `@${escMD(username)}` : `\\-`}\n` +
    `💰 Total Transaksi: ${escMD(topupDisplay)}\n` +
    `🎖️ Role: *${escMD(roleLabel)}*\n` +
    `💳 Limit: *${escMD(limitDisplay)}*\n` +
    `${SEP}\n` +
    `📊 *Statistik Bot:*\n` +
    `🔢 Total Pemakaian: *${escMD(String(totalPemakaianBot))}*\n` +
    `👥 Total Pengguna: *${escMD(totalPengguna)}*\n` +
    `${SEP}\n` +
    `📌 Silahkan Pilih Menu Dibawah:`;

  try {
    await bot.sendPhoto(chatId,
      "https://deposit.pictures/p/f73b487dcd734fde9d4bcc7bcaf15ef2",
      { caption, parse_mode: "MarkdownV2", reply_markup: getMainKeyboard() }
    );
  } catch (_) {
    await bot.sendMessage(chatId, caption, { parse_mode: "MarkdownV2", reply_markup: getMainKeyboard() });
  }

  if (isNew && referredById) {
    setTimeout(async () => {
      try {
        await bot.sendMessage(chatId,
          `🎁 Kamu bergabung via link referral\\.\nMinta referrer kamu untuk top up jika belum\\. Ketik /ref untuk info sistem referral\\.`,
          { parse_mode: "MarkdownV2" }
        );
      } catch (_) {}
    }, 1500);
  }
});

// ─────────────────────────────────────────
//  /ref — Info & statistik referral
// ─────────────────────────────────────────
bot.onText(/\/ref/, async (msg) => {
  const chatId = msg.chat.id;
  trackUser(msg);

  const user = getUser(chatId) || registerUser(chatId, msg.from.first_name, msg.from.username);
  const stats = getReferralStats(chatId);
  if (!stats) return;

  const botUser = BOT_USERNAME || (await bot.getMe()).username;
  const refLink = `https://t.me/${botUser}?start=${stats.referralCode}`;

  const needMoreText = stats.needMore <= 0
    ? `✅ Semua milestone sudah tercapai\\!`
    : `📌 Butuh *${escMD(String(stats.needMore))} invite* lagi \\+ topup untuk bonus limit berikutnya`;

  const text =
    `🎁 *Sistem Referral*\n\n` +
    `Dapatkan *${escMD(String(BONUS_PER_MILESTONE))} Limit GRATIS* dengan mengundang teman\\!\n\n` +
    `📋 *Syarat:*\n` +
    `• Undang *${escMD(String(INVITE_THRESHOLD))}* orang teman \\(harus punya username\\)\n` +
    `• Minimal *${escMD(String(INVITE_THRESHOLD))}* dari mereka topup ≥ *${escMD(String(TOPUP_THRESHOLD))} limit*\n` +
    `• Bonus: *${escMD(String(BONUS_PER_MILESTONE))} limit gratis* untuk kamu\\!\n\n` +
    `🔄 *Bonus berulang setiap kelipatan ${escMD(String(INVITE_THRESHOLD))}:*\n` +
    `• 1 invite \\+ ${escMD(String(TOPUP_THRESHOLD))} limit \\= Bonus ${escMD(String(BONUS_PER_MILESTONE))} Limit\n` +
    `• 2 invite \\+ ${escMD(String(TOPUP_THRESHOLD * 2))} limit \\= Bonus ${escMD(String(BONUS_PER_MILESTONE * 2))} Limit\n` +
    `• dst\\.\\.\\.\n\n` +
    `${SEP}\n` +
    `📊 *Statistik Referralmu:*\n` +
    `👥 Total Invite: *${escMD(String(stats.totalInvite))}*\n` +
    `💳 Yang Topup: *${escMD(String(stats.totalTopup))}*\n` +
    `🎁 Limit Didapat: *${escMD(String(stats.limitGot))}*\n` +
    `${needMoreText}\n` +
    `${SEP}\n` +
    `🔗 *Link Referralmu:*\n` +
    `${escMD(refLink)}\n` +
    `📤 Bagikan link di atas ke temanmu\\!`;

  await bot.sendMessage(chatId, text, {
    parse_mode: "MarkdownV2",
    reply_markup: {
      inline_keyboard: [
        [{ text: "🔗 Bagikan Link Referral", url: refLink }],
        [{ text: "🏠 Menu Utama", callback_data: "back_main" }],
      ],
    },
  });
});

// ─────────────────────────────────────────
//  /myprofile
// ─────────────────────────────────────────
bot.onText(/\/myprofile/, async (msg) => {
  const chatId   = msg.chat.id;
  const username = msg.from.username || "";
  trackUser(msg);

  const user     = getUser(chatId) || registerUser(chatId, msg.from.first_name, username);
  const unlim    = isUnlimited(chatId, username);
  const ownerTag = isOwnerUser(chatId, username);
  const sewaInfo = getSewaInfo(chatId);
  const botUser  = BOT_USERNAME || (await bot.getMe()).username;
  const refLink  = `https://t.me/${botUser}?start=${user.referralCode}`;

  let statusLine = "";
  if (ownerTag) {
    statusLine = `♾️ *Owner — Unlimited Selamanya*`;
  } else if (sewaInfo) {
    statusLine = `♾️ *Unlimited Sewa* — Aktif s/d ${escMD(sewaInfo.expired.toLocaleDateString("id-ID"))}\n` +
                 `⏳ Sisa: *${escMD(String(sewaInfo.daysLeft))} hari ${escMD(String(sewaInfo.hoursLeft))} jam*`;
  } else {
    statusLine = `🟢 *${escMD(user.status)}*`;
  }

  const limitDisplay = unlim ? `♾️ Unlimited` : escMD(String(user.limit));

  const text =
    `👤 *Profil Anda*\n\n${SEP}\n` +
    `Nama: *${escMD(user.name)}*\n` +
    `Username: @${escMD(user.username || "\\-")}\n` +
    `ID: \`${escMD(String(user.id))}\`\n` +
    `💳 Limit: *${limitDisplay}*\n` +
    `🎁 Bonus Referral: *${escMD(String(user.bonusReferral || 0))}*\n` +
    `🔗 Kode Referral: \`${escMD(user.referralCode)}\`\n` +
    `👥 Total Referral: *${escMD(String(user.referralCount || 0))}* orang\n` +
    `Status: ${statusLine}\n` +
    `${SEP}`;

  await bot.sendMessage(chatId, text, {
    parse_mode: "MarkdownV2",
    reply_markup: {
      inline_keyboard: [
        [{ text: "🔗 Bagikan Link Referral", url: refLink }],
        [{ text: "🎁 Info Referral",          callback_data: "ref_info"  }],
        [{ text: "💰 Top Up / Beli Paket",    callback_data: "topup"     }],
        [{ text: "🏠 Menu Utama",              callback_data: "back_main" }],
      ],
    },
  });
});

// ─────────────────────────────────────────
//  /adminmenu
// ─────────────────────────────────────────
bot.onText(/\/adminmenu/, async (msg) => {
  trackUser(msg);
  await handleAdminMenu(bot, msg);
});

// ─────────────────────────────────────────
//  /addlimit <id> <jumlah>
// ─────────────────────────────────────────
bot.onText(/\/addlimit(?:\s+(.+))?/, async (msg, match) => {
  trackUser(msg);
  const args = (match[1] || "").trim().split(/\s+/);
  await handleAddLimit(bot, msg, args);
  // Cek referral notif untuk target
  if (args[0]) setTimeout(() => checkAndSendReferralNotif(bot, Number(args[0])), 500);
});

// ─────────────────────────────────────────
//  /minlimit <id> <jumlah>
// ─────────────────────────────────────────
bot.onText(/\/minlimit(?:\s+(.+))?/, async (msg, match) => {
  trackUser(msg);
  const args = (match[1] || "").trim().split(/\s+/);
  await handleMinLimit(bot, msg, args);
});

// ─────────────────────────────────────────
//  /addsewa <id> <durasi_hari>
// ─────────────────────────────────────────
bot.onText(/\/addsewa(?:\s+(.+))?/, async (msg, match) => {
  trackUser(msg);
  const args = (match[1] || "").trim().split(/\s+/);
  await handleAddSewa(bot, msg, args);
});

// ─────────────────────────────────────────
//  /help
// ─────────────────────────────────────────
bot.onText(/\/help/, async (msg) => {
  trackUser(msg);
  const chatId = msg.chat.id;
  const osintList = OSINT_MENU.map((f) => `🔍 \`/osint\\_${escMD(f.endpoint)} <query>\` — ${escMD(f.label)}`).join("\n");
  const csintList = CSINT_MENU.map((f) => `🔒 \`/csint\\_${escMD(f.endpoint)} <query>\` — ${escMD(f.label)}`).join("\n");
  await bot.sendMessage(chatId,
    `📖 *PANDUAN INTELLIGENCE BOT*\n\n${SEP}\n` +
    `*Perintah Dasar:*\n` +
    `🏠 /start — Menu utama\n` +
    `👤 /myprofile — Profil & limit\n` +
    `🎁 /ref — Info & link referral\n` +
    `❓ /help — Panduan ini\n\n` +
    `${SEP}\n*🔍 OSINT \\(Arsip\\):*\n${osintList}\n\n` +
    `${SEP}\n*🔒 CSINT \\(Realtime\\):*\n${csintList}\n\n` +
    `${SEP}\n© INTELLIGENCE BOT \\- Hak Cipta Dilindungi`,
    {
      parse_mode: "MarkdownV2",
      reply_markup: { inline_keyboard: [[{ text: "🏠 Menu Utama", callback_data: "back_main" }]] },
    }
  );
});

// ─────────────────────────────────────────
//  /bugwa <query>
// ─────────────────────────────────────────
bot.onText(/\/bugwa(?:\s+(.+))?/, async (msg, match) => {
  trackUser(msg);
  if (isRateLimited(msg.chat.id, msg.from.username || "")) {
    return bot.sendMessage(msg.chat.id, "⏳ *Tunggu 3 detik!*\\nJangan spam perintah bot yaa\\.", { parse_mode: "MarkdownV2" }).then(m => setTimeout(()=>bot.deleteMessage(msg.chat.id, m.message_id).catch(()=>{}), 2000));
  }
  if (!getUser(msg.chat.id)) registerUser(msg.chat.id, msg.from.first_name, msg.from.username);
  const { isHidden } = require("./limitStore");
  const { hasEnoughLimit, reduceLimit } = require("./userStore");

  if (isHidden("bugwa")) {
    return bot.sendMessage(msg.chat.id,
      "🔧 *Fitur Bug WA sedang maintenance\.* Silahkan coba lagi nanti\.",
      { parse_mode: "MarkdownV2" }
    );
  }

  const query = match[1]?.trim();
  if (!query) {
    return bot.sendMessage(msg.chat.id,
      "⚠️ *Format Salah\\!*\n\n📝 " + escMD(BUGWA_FEATURE.hint),
      { parse_mode: "MarkdownV2" }
    );
  }

  const username = msg.from.username || "";
  const limitVal = require("./limitStore").getLimit("bugwa");
  const user     = getUser(msg.chat.id);
  const unlim    = require("./userStore").isUnlimited(msg.chat.id, username);

  if (!unlim && (user?.limit ?? 0) < limitVal) {
    return bot.sendMessage(msg.chat.id,
      "❌ *Limit tidak cukup\\!*\n\nKamu butuh *" + escMD(String(limitVal)) + " Limit* untuk fitur ini\.\nLimit kamu: *" + escMD(String(user?.limit ?? 0)) + "*",
      { parse_mode: "MarkdownV2" }
    );
  }

  if (!unlim) {
    require("./userStore").reduceLimit(msg.chat.id, limitVal);
    require("./userStore").setSetting("totalPemakaian", (require("./userStore").getSetting("totalPemakaian", 0) || 0) + 1);
  }

  await searchBugWa(bot, msg.chat.id, query, username);
  setTimeout(() => checkAndSendReferralNotif(bot, msg.chat.id), 500);
});

// ─────────────────────────────────────────
//  /bayar — Menu topup otomatis via gateway
// ─────────────────────────────────────────
bot.onText(/\/bayar/, async (msg) => {
  trackUser(msg);
  if (isRateLimited(msg.chat.id, msg.from.username || "")) {
    return bot.sendMessage(msg.chat.id, "⏳ *Tunggu 3 detik!*\\nJangan spam perintah bot yaa\\.", { parse_mode: "MarkdownV2" }).then(m => setTimeout(()=>bot.deleteMessage(msg.chat.id, m.message_id).catch(()=>{}), 2000));
  }
  if (!getUser(msg.chat.id)) registerUser(msg.chat.id, msg.from.first_name, msg.from.username);
  await sendGatewayMenu(bot, msg.chat.id);
});

// ─────────────────────────────────────────
//  CALLBACK QUERY
// ─────────────────────────────────────────
bot.on("callback_query", async (query) => {
  const chatId   = query.message.chat.id;
  const username = query.from.username || "";
  allUsers.add(chatId);
  const data = query.data;

  if (data === "menu_bot") {
    await bot.answerCallbackQuery(query.id);
    log.command("MENU", `@${username || chatId} membuka Menu Bot`);
    await bot.deleteMessage(chatId, query.message.message_id).catch(() => {});
    return bot.sendMessage(chatId,
      `🤖 *MENU BOT*

${SEP}
Pilih fitur yang ingin digunakan:`,
      { parse_mode: "MarkdownV2", reply_markup: getMenuBotKeyboard() }
    );
  }
  if (data === "menu_langganan") {
    await bot.answerCallbackQuery(query.id);
    log.command("LANGGANAN", `@${username || chatId} membuka Menu Langganan`);
    await bot.deleteMessage(chatId, query.message.message_id).catch(() => {});
    return sendTopupMenu(bot, chatId);
  }
  if (data === "bugwa_info") {
    await bot.answerCallbackQuery(query.id);
    log.command("BUGWA", "@" + (username || chatId) + " membuka info Bug WA");
    return sendBugWaInfo(bot, chatId, query.message.message_id);
  }
  if (data === "osint_menu") {
    await bot.answerCallbackQuery(query.id);
    log.command("OSINT", `@${username || chatId} membuka menu OSINT`);
    return sendOsintMenu(bot, chatId, query.message.message_id);
  }
  if (data === "csint_menu") {
    await bot.answerCallbackQuery(query.id);
    log.command("CSINT", `@${username || chatId} membuka menu CSINT`);
    return sendCsintMenu(bot, chatId, query.message.message_id);
  }
  if (data === "topup") {
    await bot.answerCallbackQuery(query.id);
    log.command("LANGGANAN", `@${username || chatId} membuka menu langganan`);
    return sendTopupMenu(bot, chatId, query.message.message_id);
  }
  if (data === "back_main") {
    await bot.answerCallbackQuery(query.id);
    // Hapus pesan menu yang sedang aktif
    await bot.deleteMessage(chatId, query.message.message_id).catch(() => {});

    const uname   = query.from?.username || "";
    const fname   = query.from?.first_name || "User";
    const hour2   = new Date().getHours();
    let   salam2  = "Selamat malam";
    if (hour2 >= 5  && hour2 < 12) salam2 = "Selamat pagi";
    else if (hour2 >= 12 && hour2 < 15) salam2 = "Selamat siang";
    else if (hour2 >= 15 && hour2 < 18) salam2 = "Selamat sore";

    const userObj2    = getUser(chatId);
    const unlim2      = isUnlimited(chatId, uname);
    const ownerTag2   = isOwnerUser(chatId, uname);
    const sewaInfo2   = getSewaInfo(chatId);

    let roleLabel2 = "User / Member";
    if (ownerTag2) roleLabel2 = "Owner";
    else if (sewaInfo2) roleLabel2 = "Unlimited Sewa";

    const limitDisplay2    = unlim2 ? "Unlimited" : String(userObj2?.limit ?? 0);
    const userTopupTotal2  = userObj2?.topupTotal ?? 0;
    const topupDisplay2    = userTopupTotal2 > 0
      ? `Rp ${userTopupTotal2.toLocaleString("id-ID")}`
      : `Rp 0`;

    const allUsersList2  = getAllUsers();
    const totalPengguna2 = allUsersList2.length.toLocaleString("id-ID");
    const totalPemakaianBot2 = getSetting("totalPemakaian", 0);

    const caption2 =
      `Halo *${escMD(fname)}*, ${escMD(salam2)} 👋

` +
      `${SEP}
` +
      `📋 *Informasi Pengguna:*
` +
      `🆔 ID: \`${escMD(String(chatId))}\`
` +
      `👤 Nama Pengguna: ${uname ? `@${escMD(uname)}` : `\-`}
` +
      `💰 Total Transaksi: ${escMD(topupDisplay2)}
` +
      `🎖️ Role: *${escMD(roleLabel2)}*
` +
      `💳 Limit: *${escMD(limitDisplay2)}*
` +
      `${SEP}
` +
      `📊 *Statistik Bot:*
` +
      `🔢 Total Pemakaian: *${escMD(String(totalPemakaianBot2))}*
` +
      `👥 Total Pengguna: *${escMD(totalPengguna2)}*
` +
      `${SEP}
` +
      `📌 Silahkan Pilih Menu Dibawah:`;

    log.command("BACK", `@${uname || chatId} kembali ke menu utama`);

    // Coba kirim dengan foto, fallback ke teks jika gagal (async-safe)
    const photoSent = await bot.sendPhoto(chatId,
      "https://deposit.pictures/p/f73b487dcd734fde9d4bcc7bcaf15ef2",
      { caption: caption2, parse_mode: "MarkdownV2", reply_markup: getMainKeyboard() }
    ).catch(() => null);

    if (!photoSent) {
      await bot.sendMessage(chatId, caption2, {
        parse_mode: "MarkdownV2",
        reply_markup: getMainKeyboard(),
      }).catch((err) => log.error("BACK", `Gagal kirim menu utama: ${err.message}`));
    }
    return;
  }
  if (data === "ref_info") {
    await bot.answerCallbackQuery(query.id);
    // Simulasi /ref command
    const fakeMsg = { chat: { id: chatId }, from: query.from };
    const stats  = getReferralStats(chatId);
    if (!stats) return;
    const botUser = BOT_USERNAME || (await bot.getMe()).username;
    const refLink = `https://t.me/${botUser}?start=${stats.referralCode}`;
    const needMoreText = stats.needMore <= 0
      ? `✅ Semua milestone sudah tercapai\\!`
      : `📌 Butuh *${escMD(String(stats.needMore))} invite* lagi \\+ topup untuk bonus berikutnya`;
    return bot.sendMessage(chatId,
      `🎁 *Sistem Referral*\n\n` +
      `${SEP}\n` +
      `📊 *Statistik Referralmu:*\n` +
      `👥 Total Invite: *${escMD(String(stats.totalInvite))}*\n` +
      `💳 Yang Topup: *${escMD(String(stats.totalTopup))}*\n` +
      `🎁 Limit Didapat: *${escMD(String(stats.limitGot))}*\n` +
      `${needMoreText}\n` +
      `${SEP}\n` +
      `🔗 *Link Referralmu:*\n${escMD(refLink)}\n` +
      `📤 Bagikan link di atas ke temanmu\\!`,
      {
        parse_mode: "MarkdownV2",
        reply_markup: { inline_keyboard: [
          [{ text: "🔗 Bagikan Link Referral", url: refLink }],
          [{ text: "↩️ Kembali",               callback_data: "back_main" }],
        ]},
      }
    );
  }

  if (data === "adm_broadcast_confirm") return handleBroadcastConfirm(bot, query, allUsers);

  // Gateway callbacks
  if (data === "gw_menu") {
    await bot.answerCallbackQuery(query.id);
    return sendGatewayMenu(bot, chatId);
  }
  if (data.startsWith("gw_")) {
    const handled = await handleGatewayCallback(bot, query);
    if (handled !== false) return;
  }

  if (data === "topup_custom" || data === "topup_unlimited" || data === "topup_sewa_menu") {
    const handled = await handleTopupCallback(bot, query);
    if (handled !== false) return;
  }

  if (data.startsWith("adm_")) return handleAdminCallback(bot, query, allUsers);

  const osintHandled = await handleOsintCallback(bot, query);
  if (osintHandled) return;

  const csintHandled = await handleCsintCallback(bot, query);
  if (csintHandled) return;
});

// ─────────────────────────────────────────
//  DYNAMIC OSINT COMMANDS
// ─────────────────────────────────────────
for (const feature of OSINT_MENU) {
  bot.onText(
    new RegExp(`^\\/osint_${feature.endpoint}(?:\\s+(.+))?$`, "i"),
    async (msg, match) => {
      trackUser(msg);
  if (isRateLimited(msg.chat.id, msg.from.username || "")) {
    return bot.sendMessage(msg.chat.id, "⏳ *Tunggu 3 detik!*\\nJangan spam perintah bot yaa\\.", { parse_mode: "MarkdownV2" }).then(m => setTimeout(()=>bot.deleteMessage(msg.chat.id, m.message_id).catch(()=>{}), 2000));
  }
  if (!getUser(msg.chat.id)) registerUser(msg.chat.id, msg.from.first_name, msg.from.username);
      const query = match[1]?.trim();
      if (!query) return bot.sendMessage(msg.chat.id,
        `⚠️ *Format Salah\\!*\n\n📝 ${escMD(feature.hint)}`, { parse_mode: "MarkdownV2" });
      await searchOsint(bot, msg.chat.id, feature.endpoint, query, msg.from.username);
      // Cek referral milestone notif
      setTimeout(() => checkAndSendReferralNotif(bot, msg.chat.id), 500);
    }
  );
}

// ─────────────────────────────────────────
//  DYNAMIC CSINT COMMANDS
// ─────────────────────────────────────────
for (const feature of CSINT_MENU) {
  bot.onText(
    new RegExp(`^\\/csint_${feature.endpoint}(?:\\s+(.+))?$`, "i"),
    async (msg, match) => {
      trackUser(msg);
  if (isRateLimited(msg.chat.id, msg.from.username || "")) {
    return bot.sendMessage(msg.chat.id, "⏳ *Tunggu 3 detik!*\\nJangan spam perintah bot yaa\\.", { parse_mode: "MarkdownV2" }).then(m => setTimeout(()=>bot.deleteMessage(msg.chat.id, m.message_id).catch(()=>{}), 2000));
  }
  if (!getUser(msg.chat.id)) registerUser(msg.chat.id, msg.from.first_name, msg.from.username);
      const query = match[1]?.trim();
      if (!query) return bot.sendMessage(msg.chat.id,
        `⚠️ *Format Salah\\!*\n\n📝 ${escMD(feature.hint)}`, { parse_mode: "MarkdownV2" });
      await searchCsint(bot, msg.chat.id, feature.endpoint, query, msg.from.username);
      setTimeout(() => checkAndSendReferralNotif(bot, msg.chat.id), 500);
    }
  );
}

// ─────────────────────────────────────────
//  MESSAGE HANDLER (admin state)
// ─────────────────────────────────────────
bot.on("message", async (msg) => {
  trackUser(msg);
  if (isRateLimited(msg.chat.id, msg.from.username || "")) {
    return bot.sendMessage(msg.chat.id, "⏳ *Tunggu 3 detik!*\\nJangan spam perintah bot yaa\\.", { parse_mode: "MarkdownV2" }).then(m => setTimeout(()=>bot.deleteMessage(msg.chat.id, m.message_id).catch(()=>{}), 2000));
  }
  if (!getUser(msg.chat.id)) registerUser(msg.chat.id, msg.from.first_name, msg.from.username);
  if (msg.text?.startsWith("/")) return;
  const chatId = msg.chat.id;
  // Gateway state (user mengetik jumlah limit)
  if (gwState[chatId]) {
    const gwHandled = await handleGatewayMessage(bot, msg);
    if (gwHandled) return;
  }

  if (!adminState[chatId]) return;
  await handleAdminMessage(bot, msg, allUsers);
});

// ─────────────────────────────────────────
//  ERROR HANDLER
// ─────────────────────────────────────────
bot.on("polling_error", (e) => log.error("POLLING", e.message));
process.on("unhandledRejection", (r) => log.error("UNHANDLED", String(r)));