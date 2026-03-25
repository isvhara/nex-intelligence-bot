// ============================================================
//   rateLimiter.js — Anti-Spam Helper
// ============================================================
const { isOwnerUser } = require("./userStore");

const userCooldowns = new Map();
const COOLDOWN_MS = 3000; // 3 seconds

function isRateLimited(userId, username) {
  if (isOwnerUser(userId, username)) return false;

  const now = Date.now();
  if (userCooldowns.has(userId)) {
    const lastTap = userCooldowns.get(userId);
    if (now - lastTap < COOLDOWN_MS) {
      return true; // Still on cooldown
    }
  }
  
  userCooldowns.set(userId, now);
  
  // Basic memory management (prevent memory leak if hundreds of thousands of users type once)
  if (userCooldowns.size > 5000) {
    userCooldowns.clear();
  }
  return false;
}

module.exports = { isRateLimited };
