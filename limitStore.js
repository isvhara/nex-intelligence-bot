// ============================================================
//   limitStore.js (SQLite version - no circular deps)
// ============================================================
const db = require("./db");

const DEFAULT_LIMITS = {
  // OSINT
  truecaller:        5,
  nameleak:          1,
  emailleak:         5,
  whatsappleak:      5,
  stealerlogs:       10,
  ceknik:            5,
  nikkpu:            5,
  cekprabayarthree:  5,
  cekprabayarxl:     5,
  cekimei:           5,
  cekskk:            5,
  cekpaysignal:      5,
  dbnomordukcapil:   10,
  dbnamadukcapil:    10,
  dbnikdukcapil:     10,
  bpjspasien:        15,
  bpjspersonil:      15,
  bugwa:             5,
  // CSINT
  leakosint:         15,
  ewallet:           5,
  rekening:          5,
  dataguru:          10,
  datasiswa:         20,
  datamahasiswa:     5,
  cptelkom:          10,
  cekpln:            10,
  cekmigrasi:        5,
  cekpertamina:      10,
  cekvaksin:         10,
  sipbpjs:           25,
  simrsbpjs:         15,
  cekesamsat:        15,
  edabubpjs:         35,
  namadpt:           30,
  nikdpt:            30,
  kkdpt:             30,
};

// ─── Helpers ────────────────────────────────
function _getSetting(key, defaultVal) {
  const row = db.prepare("SELECT value FROM settings WHERE key = ?").get(key);
  try { return row ? JSON.parse(row.value) : defaultVal; } catch(e) { return defaultVal; }
}
function _setSetting(key, value) {
  db.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, JSON.stringify(value));
}

// ─── Limit CRUD ─────────────────────────────
function getLimit(endpoint) {
  const limits = _getSetting("limitStore", {});
  return limits[endpoint] ?? DEFAULT_LIMITS[endpoint] ?? 5;
}

function setLimit(endpoint, value) {
  const limits = _getSetting("limitStore", {});
  limits[endpoint] = Number(value);
  _setSetting("limitStore", limits);
}

function getAllLimits() {
  return { ...DEFAULT_LIMITS, ..._getSetting("limitStore", {}) };
}

// ─── Hidden features storage ─────────────────
function isHidden(endpoint) {
  return (_getSetting("hiddenStore", {}))[endpoint] === true;
}

function toggleHidden(endpoint) {
  const h = _getSetting("hiddenStore", {});
  h[endpoint] = !h[endpoint];
  _setSetting("hiddenStore", h);
  return h[endpoint];
}

function setHidden(endpoint, value) {
  const h = _getSetting("hiddenStore", {});
  h[endpoint] = Boolean(value);
  _setSetting("hiddenStore", h);
}

function getAllHidden() {
  return _getSetting("hiddenStore", {});
}

module.exports = {
  getLimit, setLimit, getAllLimits, DEFAULT_LIMITS,
  isHidden, toggleHidden, setHidden, getAllHidden,
};