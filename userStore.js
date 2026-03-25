// ============================================================
//   userStore.js (SQLite version)
// ============================================================
const { NEW_USER_LIMIT, OWNER_IDS, OWNER_USERNAMES } = require("./config");
const db = require("./db");

const INVITE_THRESHOLD    = 1;
const TOPUP_THRESHOLD     = 10;
const BONUS_PER_MILESTONE = 30;

function isOwnerUser(userId, username) {
  return (
    OWNER_IDS.includes(Number(userId)) ||
    OWNER_USERNAMES.includes(((username) || "").toLowerCase().replace(/^@/, ""))
  );
}

function hasActiveSewa(user) {
  if (!user || !user.sewaExpired) return false;
  return new Date(user.sewaExpired) > new Date();
}

function isUnlimited(userId, username) {
  if (isOwnerUser(userId, username || "")) return true;
  const user = getUser(userId);
  return hasActiveSewa(user);
}

function parseUser(row) {
  if (!row) return null;
  return {
    ...row,
    referralList: JSON.parse(row.referralList || '[]'),
    _pendingReferralNotif: row._pendingReferralNotif ? JSON.parse(row._pendingReferralNotif) : null
  };
}

function getUser(userId) {
  const row = db.prepare("SELECT * FROM users WHERE id = ?").get(String(userId));
  return parseUser(row);
}

function registerUser(userId, firstName, username, referredBy) {
  let user = getUser(userId);
  if (user) return user;

  const key   = String(userId);
  const refCode = "REF" + key.toUpperCase().slice(-4) + Math.random().toString(16).slice(2, 8).toUpperCase();

  db.prepare(`
    INSERT INTO users (id, name, username, "limit", bonusReferral, referralCode, referredBy, status, joinedAt, lastSeen)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    key, firstName || "User", username || "", NEW_USER_LIMIT, 0, refCode, referredBy || null,
    "active", new Date().toISOString(), new Date().toISOString()
  );

  if (referredBy) _processReferralInvite(referredBy, userId, firstName, username);
  return getUser(userId);
}

function updateUser(userId, fields) {
  const user = getUser(userId);
  if (!user) return null;

  const updates = { ...user, ...fields, lastSeen: new Date().toISOString() };
  
  db.prepare(`
    UPDATE users SET name=?, username=?, status=?, lastSeen=? WHERE id=?
  `).run(updates.name, updates.username, updates.status, updates.lastSeen, String(userId));

  return getUser(userId);
}

function addLimit(userId, amount) {
  const row = db.prepare("UPDATE users SET \"limit\" = \"limit\" + ?, lastSeen = ? WHERE id = ? RETURNING *").get(Number(amount), new Date().toISOString(), String(userId));
  if (!row) return null;
  _checkReferralTopupMilestone(userId, Number(amount));
  return parseUser(row);
}

function reduceLimit(userId, amount) {
  // Use MAX logic via JS or SQL, but SQL MAX() is safer
  const row = db.prepare("UPDATE users SET \"limit\" = MAX(0, \"limit\" - ?), lastSeen = ? WHERE id = ? RETURNING *").get(Number(amount), new Date().toISOString(), String(userId));
  return parseUser(row);
}

function hasEnoughLimit(userId, required, username) {
  if (required === 0) return true;
  if (isUnlimited(userId, username || "")) return true;
  const user = getUser(userId);
  if (!user) return false;
  return user.limit >= required;
}

// ─── SEWA ────────────────────────────────
function addSewa(userId, durationDays) {
  const user = getUser(userId);
  if (!user) return null;
  const now  = new Date();
  const base = user.sewaExpired && new Date(user.sewaExpired) > now ? new Date(user.sewaExpired) : now;
  base.setDate(base.getDate() + Number(durationDays));
  
  db.prepare("UPDATE users SET sewaExpired = ?, sewaDuration = ?, lastSeen = ? WHERE id = ?")
    .run(base.toISOString(), durationDays + "d", now.toISOString(), String(userId));
  return getUser(userId);
}

function getSewaInfo(userId) {
  const user = getUser(userId);
  if (!user || !user.sewaExpired) return null;
  const exp = new Date(user.sewaExpired);
  if (exp <= new Date()) return null;
  const diffMs   = exp - new Date();
  const diffDays = Math.floor(diffMs / 86400000);
  const diffHrs  = Math.floor((diffMs % 86400000) / 3600000);
  return { expired: exp, daysLeft: diffDays, hoursLeft: diffHrs };
}

// ─── REFERRAL SISTEM ─────────────────────
function _processReferralInvite(referrerId, invitedId, firstName, username) {
  const referrer = getUser(referrerId);
  if (!referrer) return;
  
  const exists = referrer.referralList.find((r) => String(r.userId) === String(invitedId));
  if (!exists) {
    referrer.referralList.push({
      userId: invitedId, name: firstName || "User",
      username: username || "", hasTopup: false,
      topupTotal: 0, joinedAt: new Date().toISOString(),
    });
    db.prepare("UPDATE users SET referralList = ?, referralCount = referralCount + 1 WHERE id = ?")
      .run(JSON.stringify(referrer.referralList), String(referrerId));
  }
}

function _checkReferralTopupMilestone(userId, amount) {
  // Find referrer who has this user in their list
  // Doing it by fetching the referrer id from the user's row
  const user = getUser(userId);
  if (!user || !user.referredBy) return;
  
  const referrer = getUser(user.referredBy);
  if (!referrer) return;

  const entry = referrer.referralList.find((r) => String(r.userId) === String(userId));
  if (!entry) return;

  entry.topupTotal = (entry.topupTotal || 0) + amount;
  let newReferralTopup = referrer.referralTopup;
  
  if (!entry.hasTopup && entry.topupTotal >= TOPUP_THRESHOLD) {
    entry.hasTopup = true;
    newReferralTopup += 1;
  }

  const qualifiedInvites  = referrer.referralList.filter((r) => r.hasTopup).length;
  const milestoneAchieved = Math.floor(qualifiedInvites / INVITE_THRESHOLD);
  const currentMilestone  = Math.floor((referrer.referralLimitGot || 0) / BONUS_PER_MILESTONE);

  let updates = {
    referralList: JSON.stringify(referrer.referralList),
    referralTopup: newReferralTopup,
    limit: referrer.limit,
    bonusReferral: referrer.bonusReferral,
    referralLimitGot: referrer.referralLimitGot,
    _pendingReferralNotif: referrer._pendingReferralNotif ? JSON.stringify(referrer._pendingReferralNotif) : null
  };

  if (milestoneAchieved > currentMilestone) {
    const bonusToAdd = (milestoneAchieved - currentMilestone) * BONUS_PER_MILESTONE;
    updates.limit += bonusToAdd;
    updates.bonusReferral += bonusToAdd;
    updates.referralLimitGot += bonusToAdd;
    updates._pendingReferralNotif = JSON.stringify({
      bonus: bonusToAdd, milestone: milestoneAchieved,
      qualifiedInvites, totalLimit: updates.limit,
    });
  }

  db.prepare(`
    UPDATE users SET 
      referralList = ?, referralTopup = ?, "limit" = ?, 
      bonusReferral = ?, referralLimitGot = ?, _pendingReferralNotif = ?
    WHERE id = ?
  `).run(updates.referralList, updates.referralTopup, updates.limit, updates.bonusReferral, updates.referralLimitGot, updates._pendingReferralNotif, String(referrer.id));
}

function popReferralNotif(referrerId) {
  const user = getUser(referrerId);
  if (!user || !user._pendingReferralNotif) return null;
  const notif = user._pendingReferralNotif;
  db.prepare("UPDATE users SET _pendingReferralNotif = NULL WHERE id = ?").run(String(referrerId));
  return notif;
}

function getReferralStats(userId) {
  const user = getUser(userId);
  if (!user) return null;
  const list          = user.referralList || [];
  const totalInvite   = list.length;
  const totalTopup    = list.filter((r) => r.hasTopup).length;
  const limitGot      = user.referralLimitGot || 0;
  const nextMilestone = Math.ceil((totalTopup + 1) / INVITE_THRESHOLD) * INVITE_THRESHOLD;
  const needMore      = nextMilestone - totalTopup;
  return {
    totalInvite, totalTopup, limitGot,
    needMore, nextMilestone,
    referralCode: user.referralCode,
    INVITE_THRESHOLD, TOPUP_THRESHOLD, BONUS_PER_MILESTONE,
  };
}

function findByReferralCode(code) {
  const row = db.prepare("SELECT * FROM users WHERE referralCode = ?").get(code);
  return parseUser(row);
}

function getAllUsers()  {
  const rows = db.prepare("SELECT * FROM users").all();
  return rows.map(parseUser);
}

function touchUser(userId) {
  db.prepare("UPDATE users SET lastSeen = ? WHERE id = ?").run(new Date().toISOString(), String(userId));
}

function addReferralBonus(referrerUserId, bonus) {
  const row = db.prepare(`
    UPDATE users SET bonusReferral = bonusReferral + ?, "limit" = "limit" + ?, referralCount = referralCount + 1 
    WHERE id = ? RETURNING *
  `).get(bonus, bonus, String(referrerUserId));
  return parseUser(row);
}

function getTotalUsers()  {
  return db.prepare("SELECT COUNT(*) as count FROM users").get().count;
}
function getActiveUsers() {
  return db.prepare("SELECT COUNT(*) as count FROM users WHERE status = 'active'").get().count;
}

function getSetting(key, defaultVal) {
  const row = db.prepare("SELECT value FROM settings WHERE key = ?").get(key);
  try {
    return row ? JSON.parse(row.value) : defaultVal;
  } catch(e) {
    return defaultVal;
  }
}

function setSetting(key, value) {
  db.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, JSON.stringify(value));
}

module.exports = {
  getUser, registerUser, updateUser,
  addLimit, reduceLimit, hasEnoughLimit,
  isUnlimited, isOwnerUser, hasActiveSewa,
  addSewa, getSewaInfo,
  addReferralBonus, findByReferralCode,
  getReferralStats, popReferralNotif,
  INVITE_THRESHOLD, TOPUP_THRESHOLD, BONUS_PER_MILESTONE,
  getAllUsers, touchUser,
  getSetting, setSetting,
  getTotalUsers, getActiveUsers,
};