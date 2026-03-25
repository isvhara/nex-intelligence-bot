# 🤖 Intelligence Bot — OSINT & CSINT

Bot Telegram dengan dua menu terpisah: **OSINT** (data arsip) dan **CSINT** (data realtime), menggunakan ADX7 API.

---

## 📁 Struktur File

```
nexosint-bot/
├── bot.js          ← File utama (entry point)
├── osint.js        ← Modul menu OSINT (12 fitur)
├── csint.js        ← Modul menu CSINT (15 fitur)
├── .env            ← Konfigurasi rahasia (JANGAN di-share!)
├── .env.example    ← Template konfigurasi
├── package.json    ← Dependencies
└── README.md       ← Panduan ini
```

---

## ⚙️ Konfigurasi (.env)

```env
BOT_TOKEN=TOKEN_BOT_TELEGRAM_ANDA
APIKEY=API_KEY_ADX7_ANDA
BASE_URL=https://api.adx7.pro/
```

> ⚠️ **JANGAN** commit file `.env` ke GitHub/repository publik!

---

## 🚀 Cara Install & Jalankan

```bash
# 1. Masuk ke folder
cd nexosint-bot

# 2. Install dependencies
npm install

# 3. Jalankan bot
node bot.js

# Atau dengan auto-restart:
npm run dev
```

---

## 🔘 Fitur Bot

### Menu Utama (/start)
- Tombol **🔍 OSINT** → Masuk ke menu OSINT
- Tombol **🔒 CSINT** → Masuk ke menu CSINT
- Tombol **💰 Top Up / Beli Paket**

### 🔍 OSINT (12 Fitur — Data Arsip)
| Perintah | Fitur |
|---|---|
| `/osint_nomorhp <query>` | Nomor HP |
| `/osint_nik <query>` | NIK / KTP |
| `/osint_email <query>` | Email |
| `/osint_whatsapp <query>` | WhatsApp |
| `/osint_sosmed <query>` | Sosial Media |
| `/osint_idline <query>` | ID Line |
| `/osint_idtelegram <query>` | ID Telegram |
| `/osint_cekpulsa <query>` | Cek Pulsa |
| `/osint_cekno <query>` | Cek Nomor |
| `/osint_ceknama <query>` | Cek Nama |
| `/osint_catatan <query>` | Catatan |
| `/osint_cekkartu <query>` | Cek Kartu |

### 🔒 CSINT (15 Fitur — Data Realtime)
| Perintah | Fitur | Limit |
|---|---|---|
| `/csint_lacak <query>` | Lacak | 15 |
| `/csint_bpjs <query>` | BPJS | 5 |
| `/csint_rekening <query>` | Rekening | 5 |
| `/csint_dukcapil <query>` | Dukcapil | 10 |
| `/csint_lacaknomor <query>` | Lacak Nomor | 5 |
| `/csint_callsign <query>` | Call Sign | 10 |
| `/csint_osintlite <query>` | OSINT Lite | 10 |
| `/csint_crawl <query>` | Crawl | 10 |
| `/csint_camera <query>` | Camera | 10 |
| `/csint_ceknama2 <query>` | Cek Nama | 10 |
| `/csint_sipdis <query>` | SIPDIS | 25 |
| `/csint_sipnakes <query>` | SIPNAKES | 15 |
| `/csint_nakes <query>` | Nakes | 30 |
| `/csint_idnakes <query>` | ID Nakes | 30 |
| `/csint_keluarga <query>` | Data Keluarga | 30 |

---

## 🛠️ Cara Menambah/Edit Fitur

### Tambah fitur OSINT baru (di `osint.js`):
```js
{ id: "osint_namabaru", emoji: "🔎", label: "Nama Fitur", endpoint: "endpoint-api", param: "query", hint: "Petunjuk penggunaan" },
```

### Tambah fitur CSINT baru (di `csint.js`):
```js
{ id: "csint_namabaru", emoji: "🔒", label: "Nama Fitur", endpoint: "endpoint-api", limit: 10, param: "query", hint: "Petunjuk penggunaan" },
```

---

© INTELLIGENCE BOT - Hak Cipta Dilindungi
