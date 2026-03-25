// ============================================================
//   admin.js v5
//   Tambahan: /addsewa, unlimited owner, referral notif
// ============================================================
const { isOwner, isOwnerById, escMD, SEP, REFERRAL_BONUS } = require("./config");
const { getLimit, setLimit, getAllLimits, isHidden, toggleHidden, getAllHidden } = require("./limitStore");
const { OSINT_MENU }                                        = require("./osint");
const { CSINT_MENU }                                        = require("./csint");
const { BUGWA_FEATURE }                                     = require("./bugwa");
const {
  getAllUsers, addLimit, reduceLimit, getUser, addSewa, getSewaInfo,
  getTotalUsers, getActiveUsers, getSetting, setSetting, isUnlimited,
} = require("./userStore");

const adminState    = {};
const USERS_PER_PAGE = 10;

// ─────────────────────────────────────────
//  Keyboard Admin Utama
// ─────────────────────────────────────────
function getAdminKeyboard() {
  return {
    inline_keyboard: [
      [{ text: "📢 Broadcast Pesan",      callback_data: "adm_broadcast"     }],
      [
        { text: "🔍 Label OSINT",          callback_data: "adm_show_osint"    },
        { text: "🔒 Label CSINT",          callback_data: "adm_show_csint"    },
      ],
      [{ text: "⚙️ Set Limit Fitur",       callback_data: "adm_setlimit_menu"  }],
      [{ text: "🔧 Toggle Maintenance",    callback_data: "adm_toggle_menu"    }],
      [{ text: "📊 Lihat Semua Limit",     callback_data: "adm_alllimits"      }],
      [{ text: "👥 List User",             callback_data: "adm_userlist_0"    }],
      [{ text: "🎁 Set Bonus Referral",    callback_data: "adm_set_refbonus"  }],
      [{ text: "💳 Profil RamxPay",         callback_data: "adm_pg_profile"    }],
      [{ text: "🏠 Kembali Menu Utama",    callback_data: "back_main"         }],
    ],
  };
}

// ─────────────────────────────────────────
//  /adminmenu
// ─────────────────────────────────────────
async function handleAdminMenu(bot, msg) {
  const chatId = msg.chat.id;
  if (!isOwner(msg)) {
    return bot.sendMessage(chatId, `❌ *Akses Ditolak\\!*\nKamu bukan admin bot\\.`, { parse_mode: "MarkdownV2" });
  }
  const total  = getTotalUsers();
  const active = getActiveUsers();
  const text =
    `🛡️ *PANEL ADMIN*\n\n${SEP}\n` +
    `👤 *${escMD(msg.from.first_name)}* \\| ID: \`${escMD(String(msg.from.id))}\`\n` +
    `👥 Total User: *${escMD(String(total))}* \\| Aktif: *${escMD(String(active))}*\n` +
    `${SEP}\n\nPilih menu admin:`;
  return bot.sendMessage(chatId, text, { parse_mode: "MarkdownV2", reply_markup: getAdminKeyboard() });
}

// ─────────────────────────────────────────
//  /addlimit <id> <jumlah>
// ─────────────────────────────────────────
async function handleAddLimit(bot, msg, args) {
  const chatId = msg.chat.id;
  if (!isOwner(msg)) return bot.sendMessage(chatId, `❌ *Akses Ditolak\\!*`, { parse_mode: "MarkdownV2" });

  const [targetId, amountStr] = args;
  const amount = parseInt(amountStr, 10);
  if (!targetId || isNaN(amount) || amount < 1) {
    return bot.sendMessage(chatId,
      `⚠️ *Format Salah\\!*\n\nGunakan: \`/addlimit <id> <jumlah>\`\nContoh: \`/addlimit 123456789 50\``,
      { parse_mode: "MarkdownV2" }
    );
  }

  const user = getUser(Number(targetId));
  if (!user) {
    return bot.sendMessage(chatId, `❌ User ID \`${escMD(targetId)}\` tidak ditemukan\\.`, { parse_mode: "MarkdownV2" });
  }

  const updated = addLimit(Number(targetId), amount);

  await bot.sendMessage(chatId,
    `✅ *Limit berhasil ditambahkan\\!*\n\n` +
    `👤 *${escMD(user.name)}* \\(@${escMD(user.username || "\\-")}\\)\n` +
    `ID: \`${escMD(String(targetId))}\`\n` +
    `➕ Ditambahkan: *${escMD(String(amount))} Limit*\n` +
    `💳 Limit baru: *${escMD(String(updated.limit))} Limit*`,
    { parse_mode: "MarkdownV2" }
  );
  try {
    await bot.sendMessage(Number(targetId),
      `🎉 *Limit kamu bertambah\\!*\n\n${SEP}\n` +
      `➕ *\\+${escMD(String(amount))} Limit* ditambahkan oleh admin\n` +
      `💳 Limit sekarang: *${escMD(String(updated.limit))} Limit*\n${SEP}`,
      { parse_mode: "MarkdownV2" }
    );
  } catch (_) {}
}

// ─────────────────────────────────────────
//  /minlimit <id> <jumlah>
// ─────────────────────────────────────────
async function handleMinLimit(bot, msg, args) {
  const chatId = msg.chat.id;
  if (!isOwner(msg)) return bot.sendMessage(chatId, `❌ *Akses Ditolak\\!*`, { parse_mode: "MarkdownV2" });

  const [targetId, amountStr] = args;
  const amount = parseInt(amountStr, 10);
  if (!targetId || isNaN(amount) || amount < 1) {
    return bot.sendMessage(chatId,
      `⚠️ *Format Salah\\!*\n\nGunakan: \`/minlimit <id> <jumlah>\`\nContoh: \`/minlimit 123456789 20\``,
      { parse_mode: "MarkdownV2" }
    );
  }

  const user = getUser(Number(targetId));
  if (!user) return bot.sendMessage(chatId, `❌ User ID \`${escMD(targetId)}\` tidak ditemukan\\.`, { parse_mode: "MarkdownV2" });

  const before  = user.limit;
  const updated = reduceLimit(Number(targetId), amount);
  const actual  = before - updated.limit;

  await bot.sendMessage(chatId,
    `✅ *Limit berhasil dikurangi\\!*\n\n` +
    `👤 *${escMD(user.name)}* \\(@${escMD(user.username || "\\-")}\\)\n` +
    `ID: \`${escMD(String(targetId))}\`\n` +
    `➖ Dikurangi: *${escMD(String(actual))} Limit*\n` +
    `💳 Limit baru: *${escMD(String(updated.limit))} Limit*`,
    { parse_mode: "MarkdownV2" }
  );
  try {
    await bot.sendMessage(Number(targetId),
      `⚠️ *Limit kamu dikurangi oleh admin\\.*\n\n${SEP}\n` +
      `➖ *\\-${escMD(String(actual))} Limit* dikurangi\n` +
      `💳 Limit sekarang: *${escMD(String(updated.limit))} Limit*\n${SEP}`,
      { parse_mode: "MarkdownV2" }
    );
  } catch (_) {}
}

// ─────────────────────────────────────────
//  /addsewa <id> <durasi_hari>
//  Contoh: /addsewa 123456789 30
// ─────────────────────────────────────────
async function handleAddSewa(bot, msg, args) {
  const chatId = msg.chat.id;
  if (!isOwner(msg)) return bot.sendMessage(chatId, `❌ *Akses Ditolak\\!*`, { parse_mode: "MarkdownV2" });

  const [targetId, daysStr] = args;
  const days = parseInt(daysStr, 10);
  if (!targetId || isNaN(days) || days < 1) {
    return bot.sendMessage(chatId,
      `⚠️ *Format Salah\\!*\n\n` +
      `Gunakan: \`/addsewa <id> <durasi\\_hari>\`\n` +
      `Contoh:\n` +
      `\`/addsewa 123456789 30\` \\— sewa 30 hari\n` +
      `\`/addsewa 123456789 7\`  \\— sewa 7 hari\n` +
      `\`/addsewa 123456789 90\` \\— sewa 90 hari`,
      { parse_mode: "MarkdownV2" }
    );
  }

  let user = getUser(Number(targetId));
  if (!user) return bot.sendMessage(chatId, `❌ User ID \`${escMD(targetId)}\` tidak ditemukan\\.`, { parse_mode: "MarkdownV2" });

  const updated  = addSewa(Number(targetId), days);
  const sewaInfo = getSewaInfo(Number(targetId));
  const expStr   = sewaInfo ? sewaInfo.expired.toLocaleDateString("id-ID", { day: "2-digit", month: "long", year: "numeric" }) : "-";

  // Notif ke admin
  await bot.sendMessage(chatId,
    `✅ *Sewa berhasil ditambahkan\\!*\n\n` +
    `👤 *${escMD(user.name)}* \\(@${escMD(user.username || "\\-")}\\)\n` +
    `ID: \`${escMD(String(targetId))}\`\n` +
    `📅 Durasi ditambahkan: *${escMD(String(days))} hari*\n` +
    `⏳ Aktif hingga: *${escMD(expStr)}*\n` +
    `♾️ Status: *UNLIMITED selama masa sewa*`,
    { parse_mode: "MarkdownV2" }
  );

  // Notif ke user
  try {
    await bot.sendMessage(Number(targetId),
      `🎉 *Akses Unlimited Aktif\\!*\n\n${SEP}\n` +
      `♾️ Kamu mendapatkan akses *UNLIMITED* dari admin\\!\n` +
      `📅 Durasi: *${escMD(String(days))} hari*\n` +
      `⏳ Berlaku hingga: *${escMD(expStr)}*\n\n` +
      `Nikmati semua fitur tanpa batas\\! 🚀\n${SEP}`,
      { parse_mode: "MarkdownV2" }
    );
  } catch (_) {}
}

// ─────────────────────────────────────────
//  List User (pagination)
// ─────────────────────────────────────────
async function sendUserList(bot, chatId, page) {
  const users     = getAllUsers().sort((a, b) => new Date(b.joinedAt) - new Date(a.joinedAt));
  const total     = users.length;
  const totalPages = Math.ceil(total / USERS_PER_PAGE) || 1;
  const start     = page * USERS_PER_PAGE;
  const slice     = users.slice(start, start + USERS_PER_PAGE);

  let text = `👥 *LIST USER* \\(Hal ${escMD(String(page + 1))}/${escMD(String(totalPages))}\\)\n`;
  text    += `Total: *${escMD(String(total))} user*\n${SEP}\n\n`;

  slice.forEach((u, i) => {
    const unlim    = isUnlimited(u.id, u.username);
    const sewaInfo = getSewaInfo(u.id);
    const statusBadge = unlim
      ? (sewaInfo ? `♾️ Sewa \\~${escMD(String(sewaInfo.daysLeft))}hr` : "♾️ Owner")
      : (u.status === "active" ? "🟢" : "🔴");

    text +=
      `${escMD(String(start + i + 1))}\\. *${escMD(u.name)}*\n` +
      `   ID: \`${escMD(String(u.id))}\` \\| @${escMD(u.username || "\\-")}\n` +
      `   💳 Limit: *${escMD(String(u.limit))}* \\| ${statusBadge}\n` +
      `   📅 Join: ${escMD(new Date(u.joinedAt).toLocaleDateString("id-ID"))}\n\n`;
  });

  const navRow = [];
  if (page > 0)              navRow.push({ text: "◀️ Sebelumnya", callback_data: `adm_userlist_${page - 1}` });
  if (page < totalPages - 1) navRow.push({ text: "Berikutnya ▶️", callback_data: `adm_userlist_${page + 1}` });

  const keyboard = { inline_keyboard: [] };
  if (navRow.length) keyboard.inline_keyboard.push(navRow);
  keyboard.inline_keyboard.push([{ text: "↩️ Kembali ke Admin", callback_data: "adm_back" }]);

  return bot.sendMessage(chatId, text, { parse_mode: "MarkdownV2", reply_markup: keyboard });
}

// ─────────────────────────────────────────
//  Keyboard set limit fitur
// ─────────────────────────────────────────
function getSetLimitKeyboard() {
  const osintRows = OSINT_MENU.map((f) => [{
    text: `🔍 ${f.label} — ${getLimit(f.endpoint) === 0 ? "GRATIS" : getLimit(f.endpoint) + " Limit"}`,
    callback_data: `adm_sl_${f.endpoint}`,
  }]);
  const csintRows = CSINT_MENU.map((f) => [{
    text: `🔒 ${f.label} — ${getLimit(f.endpoint) === 0 ? "GRATIS" : getLimit(f.endpoint) + " Limit"}`,
    callback_data: `adm_sl_${f.endpoint}`,
  }]);
  return {
    inline_keyboard: [
      ...osintRows, ...csintRows,
      [{ text: "↩️ Kembali ke Admin", callback_data: "adm_back" }],
    ],
  };
}

// ─────────────────────────────────────────
//  Main callback handler
// ─────────────────────────────────────────
async function handleAdminCallback(bot, query, allUsers) {
  const chatId   = query.message.chat.id;
  const userId   = query.from.id;
  const username = query.from.username || "";
  const data     = query.data;

  if (!isOwnerById(userId, username)) {
    return bot.answerCallbackQuery(query.id, { text: "❌ Akses ditolak!", show_alert: true });
  }
  await bot.answerCallbackQuery(query.id);

  if (data === "adm_back") {
    return bot.sendMessage(chatId, `🛡️ *PANEL ADMIN*\n\n${SEP}\nPilih menu:`,
      { parse_mode: "MarkdownV2", reply_markup: getAdminKeyboard() });
  }

  if (data === "adm_broadcast") {
    adminState[chatId] = { step: "awaiting_broadcast" };
    return bot.sendMessage(chatId,
      `📢 *BROADCAST*\n\n${SEP}\nKirim pesan yang ingin di\\-broadcast\\.\nKetik /cancel untuk batal\\.`,
      { parse_mode: "MarkdownV2", reply_markup: { inline_keyboard: [[{ text: "❌ Batal", callback_data: "adm_cancel" }]] } }
    );
  }

  if (data === "adm_cancel") {
    delete adminState[chatId];
    return bot.sendMessage(chatId, `✅ Dibatalkan\\.`, { parse_mode: "MarkdownV2", reply_markup: getAdminKeyboard() });
  }

  if (data === "adm_show_osint") {
    let text = `🔍 *DAFTAR LABEL OSINT*\n\n${SEP}\n\n`;
    OSINT_MENU.forEach((f, i) => {
      const lim = getLimit(f.endpoint);
      text += `${i + 1}\\. *${escMD(f.label)}*\n   \`${escMD(f.endpoint)}\` — *${lim === 0 ? "GRATIS" : escMD(String(lim)) + " Limit"}*\n\n`;
    });
    return bot.sendMessage(chatId, text + SEP, {
      parse_mode: "MarkdownV2",
      reply_markup: { inline_keyboard: [[{ text: "↩️ Kembali ke Admin", callback_data: "adm_back" }]] },
    });
  }

  if (data === "adm_show_csint") {
    let text = `🔒 *DAFTAR LABEL CSINT*\n\n${SEP}\n\n`;
    CSINT_MENU.forEach((f, i) => {
      const lim = getLimit(f.endpoint);
      text += `${i + 1}\\. *${escMD(f.label)}*\n   \`${escMD(f.endpoint)}\` — *${lim === 0 ? "GRATIS" : escMD(String(lim)) + " Limit"}*\n\n`;
    });
    return bot.sendMessage(chatId, text + SEP, {
      parse_mode: "MarkdownV2",
      reply_markup: { inline_keyboard: [[{ text: "↩️ Kembali ke Admin", callback_data: "adm_back" }]] },
    });
  }

  if (data === "adm_alllimits") {
    const all    = getAllLimits();
    const hidden = getAllHidden();
    const osint = OSINT_MENU.map((f) => {
      const v = all[f.endpoint] ?? "-";
      const h = hidden[f.endpoint] ? " 🔴" : "";
      return "🔍 " + escMD(f.label) + ": *" + (v === 0 ? "GRATIS" : escMD(String(v))) + "*" + h;
    }).join("\n");
    const csint = CSINT_MENU.map((f) => {
      const v = all[f.endpoint] ?? "-";
      const h = hidden[f.endpoint] ? " 🔴" : "";
      return "🔒 " + escMD(f.label) + ": *" + (v === 0 ? "GRATIS" : escMD(String(v))) + "*" + h;
    }).join("\n");
    const bugwaV = all[BUGWA_FEATURE.endpoint] ?? "-";
    const bugwaH = hidden[BUGWA_FEATURE.endpoint] ? " 🔴" : "";
    const bugwaLine = "💥 " + escMD(BUGWA_FEATURE.label) + ": *" + (bugwaV === 0 ? "GRATIS" : escMD(String(bugwaV))) + "*" + bugwaH;
    return bot.sendMessage(chatId,
      "📊 *SEMUA LIMIT FITUR*\n\n" + SEP + "\n\n" +
      "*OSINT:*\n" + osint + "\n\n" +
      SEP + "\n*CSINT:*\n" + csint + "\n\n" +
      SEP + "\n*LAINNYA:*\n" + bugwaLine + "\n\n" +
      SEP + "\n_🔴 \= sedang maintenance_",
      { parse_mode: "MarkdownV2", reply_markup: { inline_keyboard: [[{ text: "↩️ Kembali ke Admin", callback_data: "adm_back" }]] } }
    );
  }

  if (data === "adm_toggle_menu") {
    const allMenu = [...OSINT_MENU, ...CSINT_MENU, BUGWA_FEATURE];
    const rows = [];
    for (let i = 0; i < allMenu.length; i += 2) {
      const a = allMenu[i];
      const b = allMenu[i + 1];
      const aHidden = isHidden(a.endpoint);
      const row = [
        { text: (aHidden ? "🔴 " : "🟢 ") + a.label, callback_data: "adm_tg_" + a.endpoint },
      ];
      if (b) {
        const bHidden = isHidden(b.endpoint);
        row.push({ text: (bHidden ? "🔴 " : "🟢 ") + b.label, callback_data: "adm_tg_" + b.endpoint });
      }
      rows.push(row);
    }
    rows.push([{ text: "↩️ Kembali ke Admin", callback_data: "adm_back" }]);
    return bot.sendMessage(chatId,
      "🔧 *TOGGLE MAINTENANCE FITUR*\n\n" + SEP + "\n" +
      "🟢 \= Aktif \\| 🔴 \= Maintenance \\(hidden\\)\n\n" +
      "Klik fitur untuk toggle status:",
      { parse_mode: "MarkdownV2", reply_markup: { inline_keyboard: rows } }
    );
  }

  if (data.startsWith("adm_tg_")) {
    const endpoint = data.replace("adm_tg_", "");
    const allMenu  = [...OSINT_MENU, ...CSINT_MENU, BUGWA_FEATURE];
    const feature  = allMenu.find((f) => f.endpoint === endpoint);
    const nowHidden = toggleHidden(endpoint);
    const status    = nowHidden ? "🔴 MAINTENANCE \(disembunyikan\)" : "🟢 AKTIF \(ditampilkan\)";
    return bot.sendMessage(chatId,
      "✅ *Status Fitur Diperbarui\\!*\n\n" + SEP + "\n" +
      "Fitur: *" + escMD(feature ? feature.label : endpoint) + "*\n" +
      "Status: " + status,
      { parse_mode: "MarkdownV2", reply_markup: { inline_keyboard: [
        [{ text: "🔧 Toggle Lain",       callback_data: "adm_toggle_menu" }],
        [{ text: "↩️ Kembali ke Admin",  callback_data: "adm_back"        }],
      ]}},
    );
  }

  if (data === "adm_setlimit_menu") {
    return bot.sendMessage(chatId,
      `⚙️ *SET LIMIT FITUR*\n\n${SEP}\nPilih fitur \\(0 \\= GRATIS\\):`,
      { parse_mode: "MarkdownV2", reply_markup: getSetLimitKeyboard() }
    );
  }

  if (data.startsWith("adm_sl_")) {
    const endpoint = data.replace("adm_sl_", "");
    const allMenu  = [...OSINT_MENU, ...CSINT_MENU];
    const feature  = allMenu.find((f) => f.endpoint === endpoint);
    if (!feature) return;
    const cur = getLimit(endpoint);
    adminState[chatId] = { step: "awaiting_limit_value", endpoint, featureLabel: feature.label };
    return bot.sendMessage(chatId,
      `⚙️ *SET LIMIT: ${escMD(feature.label)}*\n\n${SEP}\nLimit saat ini: *${cur === 0 ? "GRATIS" : escMD(String(cur)) + " Limit"}*\n\nPilih angka \\(0 \\= GRATIS\\) atau ketik manual:`,
      {
        parse_mode: "MarkdownV2",
        reply_markup: { inline_keyboard: [
          [
            { text: "0 (GRATIS)", callback_data: `adm_lv_${endpoint}_0`  },
            { text: "5",          callback_data: `adm_lv_${endpoint}_5`  },
            { text: "10",         callback_data: `adm_lv_${endpoint}_10` },
            { text: "15",         callback_data: `adm_lv_${endpoint}_15` },
          ],
          [
            { text: "20", callback_data: `adm_lv_${endpoint}_20` },
            { text: "25", callback_data: `adm_lv_${endpoint}_25` },
            { text: "30", callback_data: `adm_lv_${endpoint}_30` },
            { text: "50", callback_data: `adm_lv_${endpoint}_50` },
          ],
          [{ text: "❌ Batal", callback_data: "adm_cancel" }],
        ]},
      }
    );
  }

  if (data.startsWith("adm_lv_")) {
    const parts    = data.replace("adm_lv_", "").split("_");
    const newLimit = Number(parts[parts.length - 1]);
    const endpoint = parts.slice(0, parts.length - 1).join("_");
    const allMenu  = [...OSINT_MENU, ...CSINT_MENU];
    const feature  = allMenu.find((f) => f.endpoint === endpoint);
    setLimit(endpoint, newLimit);
    delete adminState[chatId];
    const displayVal = newLimit === 0 ? "GRATIS ✅" : `${newLimit} Limit`;
    return bot.sendMessage(chatId,
      `✅ *Limit diperbarui\\!*\n\nFitur: *${escMD(feature ? feature.label : endpoint)}*\nLimit baru: *${escMD(displayVal)}*`,
      { parse_mode: "MarkdownV2", reply_markup: { inline_keyboard: [
        [{ text: "⚙️ Set Limit Lain",   callback_data: "adm_setlimit_menu" }],
        [{ text: "↩️ Kembali ke Admin", callback_data: "adm_back"          }],
      ]}},
    );
  }

  if (data.startsWith("adm_userlist_")) {
    const page = parseInt(data.replace("adm_userlist_", ""), 10) || 0;
    return sendUserList(bot, chatId, page);
  }

  if (data === "adm_set_refbonus") {
    const current = getSetting("referralBonus", REFERRAL_BONUS);
    adminState[chatId] = { step: "awaiting_refbonus" };
    return bot.sendMessage(chatId,
      `🎁 *SET BONUS REFERRAL*\n\n${SEP}\nBonus saat ini: *${escMD(String(current))} Limit*\n\nPilih angka atau ketik manual:`,
      { parse_mode: "MarkdownV2", reply_markup: { inline_keyboard: [
        [{ text: "5", callback_data: "adm_rb_5" }, { text: "10", callback_data: "adm_rb_10" },
         { text: "15", callback_data: "adm_rb_15" }, { text: "20", callback_data: "adm_rb_20" }],
        [{ text: "25", callback_data: "adm_rb_25" }, { text: "30", callback_data: "adm_rb_30" },
         { text: "50", callback_data: "adm_rb_50" }, { text: "100",callback_data: "adm_rb_100"}],
        [{ text: "❌ Batal", callback_data: "adm_cancel" }],
      ]}},
    );
  }

  if (data.startsWith("adm_rb_")) {
    const newBonus = parseInt(data.replace("adm_rb_", ""), 10);
    setSetting("referralBonus", newBonus);
    delete adminState[chatId];
    return bot.sendMessage(chatId,
      `✅ *Bonus Referral diperbarui\\!*\n\nBonus baru: *${escMD(String(newBonus))} Limit* per referral`,
      { parse_mode: "MarkdownV2", reply_markup: { inline_keyboard: [[{ text: "↩️ Kembali ke Admin", callback_data: "adm_back" }]] } }
    );
  }

  // PG Profile
  if (data === "adm_pg_profile") {
    const { sendPGProfile } = require("./gateway");
    return sendPGProfile(bot, chatId);
  }

  return false;
}

// ─────────────────────────────────────────
//  Handle pesan teks saat admin dalam state
// ─────────────────────────────────────────
async function handleAdminMessage(bot, msg, allUsersSet) {
  const chatId = msg.chat.id;
  const state  = adminState[chatId];
  if (!state || !isOwner(msg)) return false;

  if (msg.text === "/cancel") {
    delete adminState[chatId];
    await bot.sendMessage(chatId, `✅ Dibatalkan\\.`, { parse_mode: "MarkdownV2", reply_markup: getAdminKeyboard() });
    return true;
  }

  if (state.step === "awaiting_broadcast") {
    const broadcastText = msg.text || "";
    if (!broadcastText) { await bot.sendMessage(chatId, `⚠️ Pesan tidak boleh kosong\\.`, { parse_mode: "MarkdownV2" }); return true; }
    adminState[chatId] = { step: "confirm_broadcast", text: broadcastText };
    return bot.sendMessage(chatId,
      `📢 *PREVIEW BROADCAST:*\n\n${SEP}\n${escMD(broadcastText)}\n${SEP}\n\nKonfirmasi kirim?`,
      { parse_mode: "MarkdownV2", reply_markup: { inline_keyboard: [[
        { text: "✅ Kirim Sekarang", callback_data: "adm_broadcast_confirm" },
        { text: "❌ Batal",          callback_data: "adm_cancel"            },
      ]]}},
    );
  }

  if (state.step === "awaiting_limit_value") {
    const val = parseInt(msg.text, 10);
    if (isNaN(val) || val < 0) { await bot.sendMessage(chatId, `⚠️ Masukkan angka valid \\(min 0\\)\\.`, { parse_mode: "MarkdownV2" }); return true; }
    setLimit(state.endpoint, val);
    delete adminState[chatId];
    const displayVal = val === 0 ? "GRATIS ✅" : `${val} Limit`;
    await bot.sendMessage(chatId,
      `✅ *Limit diperbarui\\!*\n\nFitur: *${escMD(state.featureLabel)}*\nLimit baru: *${escMD(displayVal)}*`,
      { parse_mode: "MarkdownV2", reply_markup: { inline_keyboard: [
        [{ text: "⚙️ Set Limit Lain",   callback_data: "adm_setlimit_menu" }],
        [{ text: "↩️ Kembali ke Admin", callback_data: "adm_back"          }],
      ]}},
    );
    return true;
  }

  if (state.step === "awaiting_refbonus") {
    const val = parseInt(msg.text, 10);
    if (isNaN(val) || val < 0) { await bot.sendMessage(chatId, `⚠️ Masukkan angka valid\\.`, { parse_mode: "MarkdownV2" }); return true; }
    setSetting("referralBonus", val);
    delete adminState[chatId];
    await bot.sendMessage(chatId,
      `✅ *Bonus Referral diperbarui\\!*\n\nBonus baru: *${escMD(String(val))} Limit* per referral`,
      { parse_mode: "MarkdownV2", reply_markup: { inline_keyboard: [[{ text: "↩️ Kembali ke Admin", callback_data: "adm_back" }]] } }
    );
    return true;
  }

  return false;
}

// ─────────────────────────────────────────
//  Broadcast confirm
// ─────────────────────────────────────────
async function handleBroadcastConfirm(bot, query, allUsersSet) {
  const chatId   = query.message.chat.id;
  const userId   = query.from.id;
  const username = query.from.username || "";
  if (!isOwnerById(userId, username)) return bot.answerCallbackQuery(query.id, { text: "❌ Akses ditolak!", show_alert: true });
  await bot.answerCallbackQuery(query.id);

  const state = adminState[chatId];
  if (!state || state.step !== "confirm_broadcast") {
    return bot.sendMessage(chatId, `⚠️ Tidak ada broadcast menunggu konfirmasi\\.`, { parse_mode: "MarkdownV2" });
  }
  const broadcastText = state.text;
  delete adminState[chatId];

  const targets = allUsersSet && allUsersSet.size > 0
    ? [...allUsersSet]
    : getAllUsers().map((u) => u.id);

  if (!targets.length) return bot.sendMessage(chatId, `⚠️ Belum ada data pengguna\\.`, { parse_mode: "MarkdownV2" });

  const statusMsg = await bot.sendMessage(chatId,
    `📢 *Memulai broadcast\\.\\.\\.*\nTotal: *${escMD(String(targets.length))} pengguna*`,
    { parse_mode: "MarkdownV2" }
  );

  let success = 0, failed = 0;
  for (const uid of targets) {
    try {
      await bot.sendMessage(uid,
        `📢 *PESAN DARI ADMIN*\n\n${SEP}\n${escMD(broadcastText)}\n${SEP}`,
        { parse_mode: "MarkdownV2" }
      );
      success++;
    } catch (_) { failed++; }
    await new Promise((r) => setTimeout(r, 50));
  }

  return bot.editMessageText(
    `✅ *Broadcast Selesai\\!*\n\n✅ Berhasil: *${escMD(String(success))}*\n❌ Gagal: *${escMD(String(failed))}*`,
    {
      chat_id: chatId, message_id: statusMsg.message_id,
      parse_mode: "MarkdownV2",
      reply_markup: { inline_keyboard: [[{ text: "↩️ Kembali ke Admin", callback_data: "adm_back" }]] },
    }
  );
}

module.exports = {
  handleAdminMenu,
  handleAddLimit,
  handleMinLimit,
  handleAddSewa,
  handleAdminCallback,
  handleAdminMessage,
  handleBroadcastConfirm,
  adminState,
};