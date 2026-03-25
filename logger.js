// ============================================================
//   logger.js — Sistem Log Terminal Intelligence Bot
//   Warna & format rapi seperti contoh di screenshot
// ============================================================

// ANSI color codes
const C = {
  reset:   "\x1b[0m",
  bright:  "\x1b[1m",
  dim:     "\x1b[2m",

  // Teks
  white:   "\x1b[37m",
  gray:    "\x1b[90m",
  cyan:    "\x1b[36m",
  green:   "\x1b[32m",
  yellow:  "\x1b[33m",
  red:     "\x1b[31m",
  blue:    "\x1b[34m",
  magenta: "\x1b[35m",

  // Background
  bgGreen:  "\x1b[42m",
  bgRed:    "\x1b[41m",
  bgYellow: "\x1b[43m",
  bgBlue:   "\x1b[44m",
  bgCyan:   "\x1b[46m",
};

// Format timestamp [HH.MM.SS]
function timestamp() {
  const now = new Date();
  const hh  = String(now.getHours()).padStart(2, "0");
  const mm  = String(now.getMinutes()).padStart(2, "0");
  const ss  = String(now.getSeconds()).padStart(2, "0");
  return `${C.gray}[${hh}.${mm}.${ss}]${C.reset}`;
}

// Format tag dengan warna & background
function tag(label, color, bg) {
  const padded = label.padEnd(8);
  return `${C.bright}${bg}${color} ${padded} ${C.reset}`;
}

const log = {
  // ✅ SUCCESS — hijau
  success(module, message) {
    console.log(
      `${timestamp()} ${tag("SUCCESS", C.white, C.bgGreen)} ${C.green}${C.bright}${module}${C.reset} ${C.white}${message}${C.reset}`
    );
  },

  // ℹ️ INFO — biru
  info(module, message) {
    console.log(
      `${timestamp()} ${tag("INFO", C.white, C.bgBlue)} ${C.cyan}${C.bright}${module}${C.reset} ${C.white}${message}${C.reset}`
    );
  },

  // ⚠️ WARN — kuning
  warn(module, message) {
    console.log(
      `${timestamp()} ${tag("WARN", C.white, C.bgYellow)} ${C.yellow}${C.bright}${module}${C.reset} ${C.white}${message}${C.reset}`
    );
  },

  // ❌ ERROR — merah
  error(module, message) {
    console.log(
      `${timestamp()} ${tag("ERROR", C.white, C.bgRed)} ${C.red}${C.bright}${module}${C.reset} ${C.white}${message}${C.reset}`
    );
  },

  // 🔵 COMMAND — cyan (user mengirim command)
  command(module, message) {
    console.log(
      `${timestamp()} ${tag("COMMAND", C.white, C.bgCyan)} ${C.cyan}${C.bright}${module}${C.reset} ${C.white}${message}${C.reset}`
    );
  },

  // 🟣 SYSTEM — magenta
  system(message) {
    console.log(
      `${timestamp()} ${tag("SYSTEM", C.white, "\x1b[45m")} ${C.magenta}${C.bright}${message}${C.reset}`
    );
  },

  // 👤 USER — abu
  user(message) {
    console.log(
      `${timestamp()} ${tag("USER", C.white, "\x1b[100m")} ${C.white}${message}${C.reset}`
    );
  },

  // 🗄️ DB — abu tua
  db(message) {
    console.log(
      `${timestamp()} ${tag("DB", C.white, "\x1b[100m")} ${C.gray}${message}${C.reset}`
    );
  },

  // ─── Separator / banner
  banner(botName, botUsername, botId, ownerIds) {
    const line = "═".repeat(52);
    console.log(`\n${C.cyan}${C.bright}${line}${C.reset}`);
    console.log(`${C.cyan}${C.bright}  INTELLIGENCE BOT — Terminal Logger${C.reset}`);
    console.log(`${C.cyan}${C.bright}${line}${C.reset}`);
    console.log(`${C.gray}  Bot Name     : ${C.white}${botName}${C.reset}`);
    console.log(`${C.gray}  Bot Username : ${C.white}@${botUsername}${C.reset}`);
    console.log(`${C.gray}  Bot ID       : ${C.white}${botId}${C.reset}`);
    console.log(`${C.gray}  Owner IDs    : ${C.white}${ownerIds}${C.reset}`);
    console.log(`${C.cyan}${C.bright}${line}${C.reset}\n`);
  },
};

module.exports = log;