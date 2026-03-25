// ============================================================
//   config.js — Shared helpers & config
// ============================================================
require("dotenv").config();

// ─────────────────────────────────────────
//  Owner/Admin IDs dari .env
// ─────────────────────────────────────────
const OWNER_IDS = (process.env.OWNER_ID || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean)
  .map(Number);

const OWNER_USERNAMES = (process.env.OWNER_USERNAME || "")
  .split(",")
  .map((s) => s.trim().replace(/^@/, "").toLowerCase())
  .filter(Boolean);

function isOwner(msg) {
  const userId   = msg?.from?.id;
  const username = (msg?.from?.username || "").toLowerCase();
  return OWNER_IDS.includes(userId) || OWNER_USERNAMES.includes(username);
}

function isOwnerById(userId, username = "") {
  return (
    OWNER_IDS.includes(Number(userId)) ||
    OWNER_USERNAMES.includes((username || "").toLowerCase().replace(/^@/, ""))
  );
}

// ─────────────────────────────────────────
//  Escape MarkdownV2 (fix error parse_entities)
//  Gunakan parse_mode: "MarkdownV2" di semua sendMessage
// ─────────────────────────────────────────
function escMD(text) {
  return String(text).replace(/[_*[\]()~`>#+\-=|{}.!\\]/g, "\\$&");
}

// Bold helper
function bold(text) { return `*${escMD(text)}*`; }
// Code helper
function code(text) { return `\`${escMD(text)}\``; }
// Pre block helper
function pre(text) { return `\`\`\`\n${text}\n\`\`\``; }
// Line separator
const SEP = "━━━━━━━━━━━━━━━━━━━━━━";

module.exports = {
  OWNER_IDS,
  OWNER_USERNAMES,
  isOwner,
  isOwnerById,
  escMD,
  bold,
  code,
  pre,
  SEP,
};