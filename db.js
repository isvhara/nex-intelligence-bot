const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const dbPath = path.join(__dirname, 'bot.db');
const db = new Database(dbPath, { verbose: null });

db.pragma('journal_mode = WAL');

// 1. Setup Tables
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT,
    username TEXT,
    "limit" INTEGER DEFAULT 0,
    bonusReferral INTEGER DEFAULT 0,
    referralCode TEXT,
    referredBy TEXT,
    referralCount INTEGER DEFAULT 0,
    referralTopup INTEGER DEFAULT 0,
    referralLimitGot INTEGER DEFAULT 0,
    referralList TEXT DEFAULT '[]',
    sewaExpired TEXT,
    sewaDuration TEXT,
    status TEXT DEFAULT 'active',
    joinedAt TEXT,
    lastSeen TEXT,
    _pendingReferralNotif TEXT,
    topupTotal INTEGER DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT
  );
`);

// 2. Automated JSON to DB Migration
function migrateJSON() {
  const usersFile = path.join(__dirname, 'users.json');
  const limitsFile = path.join(__dirname, 'limits.json');
  const settingsFile = path.join(__dirname, 'settings.json');

  const checkUsers = db.prepare("SELECT count(*) as count FROM users").get();
  if (checkUsers.count === 0 && fs.existsSync(usersFile)) {
    console.log("[DB] Migrating users.json to SQLite...");
    try {
      const data = JSON.parse(fs.readFileSync(usersFile, 'utf8'));
      const insert = db.prepare(`
        INSERT INTO users (id, name, username, "limit", bonusReferral, referralCode, referredBy, referralCount, referralTopup, referralLimitGot, referralList, sewaExpired, sewaDuration, status, joinedAt, lastSeen, _pendingReferralNotif, topupTotal)
        VALUES (@id, @name, @username, @limit, @bonusReferral, @referralCode, @referredBy, @referralCount, @referralTopup, @referralLimitGot, @referralList, @sewaExpired, @sewaDuration, @status, @joinedAt, @lastSeen, @_pendingReferralNotif, @topupTotal)
      `);
      
      const insertMany = db.transaction((users) => {
        for (const key of Object.keys(users)) {
          const u = users[key];
          insert.run({
            id: String(u.id || key),
            name: u.name || "User",
            username: u.username || "",
            limit: u.limit || 0,
            bonusReferral: u.bonusReferral || 0,
            referralCode: u.referralCode || "",
            referredBy: u.referredBy || null,
            referralCount: u.referralCount || 0,
            referralTopup: u.referralTopup || 0,
            referralLimitGot: u.referralLimitGot || 0,
            referralList: JSON.stringify(u.referralList || []),
            sewaExpired: u.sewaExpired || null,
            sewaDuration: u.sewaDuration || null,
            status: u.status || "active",
            joinedAt: u.joinedAt || new Date().toISOString(),
            lastSeen: u.lastSeen || new Date().toISOString(),
            _pendingReferralNotif: u._pendingReferralNotif ? JSON.stringify(u._pendingReferralNotif) : null,
            topupTotal: u.topupTotal || 0
          });
        }
      });
      insertMany(data);
      console.log("[DB] users.json migrated successfully.");
    } catch (err) {
      console.error("[DB] Failed to migrate users.json:", err.message);
    }
  }

  const checkSettings = db.prepare("SELECT count(*) as count FROM settings").get();
  if (checkSettings.count === 0) {
    console.log("[DB] Migrating settings...");
    const insertSet = db.prepare("INSERT INTO settings (key, value) VALUES (@key, @value)");
    const insertManySet = db.transaction((sets) => {
      for (const [k, v] of Object.entries(sets)) {
        insertSet.run({ key: k, value: JSON.stringify(v) });
      }
    });

    let mergedSettings = {};
    if (fs.existsSync(settingsFile)) {
      try {
        const s = JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
        Object.assign(mergedSettings, s);
      } catch (e) {}
    }
    if (fs.existsSync(limitsFile)) {
      try {
        const l = JSON.parse(fs.readFileSync(limitsFile, 'utf8'));
        mergedSettings["limitStore"] = l;
      } catch (e) {}
    }
    if (Object.keys(mergedSettings).length > 0) {
      insertManySet(mergedSettings);
      console.log("[DB] Settings migrated successfully.");
    }
  }
}

migrateJSON();

module.exports = db;
