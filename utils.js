// ============================================================
//   utils.js — Utility Functions (Formatter & Error Builder)
// ============================================================
const { escMD } = require("./config");

/**
 * Format payload object to MarkdownV2
 */
function formatResponse(data) {
  if (typeof data === "string") return escMD(data);
  if (typeof data !== "object" || data === null) return escMD(String(data));

  const isSuccess = data.status === true || data.status === "true" || data.success === true;
  const errMsg    = data.message || data.msg || data.error || null;
  const payload   = data.result ?? data.data ?? data.results ?? null;

  if ((data.status === false || data.status === "false") && errMsg) {
    return "❌ " + escMD(String(errMsg));
  }

  function flatten(obj, indent) {
    indent = indent || 0;
    if (obj === null || obj === undefined) return escMD("-");
    if (typeof obj !== "object") return escMD(String(obj));
    if (Array.isArray(obj)) {
      if (obj.length === 0) return escMD("[]");
      return obj.map(function(item, idx) {
        if (typeof item === "object" && item !== null) {
          return "\n*\\#" + (idx + 1) + ":*\n" + flatten(item, indent + 1);
        }
        return escMD(String(item));
      }).join("\n");
    }
    var out = "";
    var entries = Object.entries(obj);
    for (var i = 0; i < entries.length; i++) {
      var key = entries[i][0];
      var val = entries[i][1];
      var prefix = indent > 0 ? "  ".repeat(indent) + "└ " : "📌 ";
      if (typeof val === "object" && val !== null) {
        if (Array.isArray(val) && val.length === 0) {
          out += prefix + "*" + escMD(key) + ":* \\-\n";
        } else if (Array.isArray(val)) {
          out += prefix + "*" + escMD(key) + ":*\n" + flatten(val, indent + 1) + "\n";
        } else {
          out += prefix + "*" + escMD(key) + ":*\n" + flatten(val, indent + 1) + "\n";
        }
      } else {
        out += prefix + "*" + escMD(key) + ":* " + escMD(val === null || val === undefined ? "-" : String(val)) + "\n";
      }
    }
    return out;
  }

  if (payload !== null) return flatten(payload);
  return flatten(data);
}

/**
 * Build error message from axios/telegram error object safely
 */
function buildErrorMsg(error) {
  let msg = "❌ *Terjadi Kesalahan*\n\n";

  if (error.response) {
    const status  = error.response.status || error.response.statusCode;
    const resData = error.response.data || error.response.body;
    let detail    = "Unknown error";

    if (typeof resData === "string" && resData.length > 0) {
      const titleMatch = resData.match(/<title[^>]*>([^<]+)<\/title>/i);
      if (titleMatch) {
        detail = titleMatch[1].trim().substring(0, 120);
      } else {
        detail = resData
          .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, " ")
          .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, " ")
          .replace(/<[^>]+>/g, " ")
          .replace(/\s+/g, " ")
          .trim()
          .substring(0, 120) || "Unknown error";
      }
    } else if (typeof resData === "object" && resData !== null) {
      let extracted = resData.message || resData.msg || resData.error || resData.reason || resData.description || resData;
      if (typeof extracted === "object" && extracted !== null) {
        detail = JSON.stringify(extracted).substring(0, 120);
      } else {
        detail = String(extracted).substring(0, 120);
      }
    }

    const statusHint = {
      400: "Bad Request",
      401: "Unauthorized \\- API Key tidak valid",
      403: "Forbidden \\- Akses ditolak \\(Cloudflare / IP block\\)",
      404: "Not Found \\- Endpoint tidak ditemukan",
      429: "Too Many Requests \\- Rate limit tercapai",
      500: "Internal Server Error",
      502: "Bad Gateway \\- Server API sedang down",
      503: "Service Unavailable \\- Server maintenance",
      530: "Server Error \\- Koneksi ke origin gagal",
    }[status];

    msg += "🔢 Status: `" + escMD(String(status)) + "`";
    if (statusHint) msg += " \\(" + statusHint + "\\)";
    msg += "\n";
    if (detail && detail !== "Unknown error") {
      msg += "📄 Pesan: " + escMD(String(detail)) + "\n";
    }
    msg += "\n⚠️ _Kemungkinan API sedang down atau query tidak valid\\._";
  } else if (error.request) {
    msg += "🌐 Tidak bisa terhubung ke server API\\.\nPastikan koneksi internet dan API Key valid\\.";
  } else {
    msg += escMD(error.message);
  }

  return msg;
}

module.exports = {
  formatResponse,
  buildErrorMsg,
};
