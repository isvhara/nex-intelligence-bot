#!/bin/bash
# ============================================================
#   update.sh — Auto-Update Bot dari GitHub
#   Cara pakai: ketik "bash update.sh" di Terminal Panel
# ============================================================
echo "⏳ Mengambil update terbaru dari GitHub..."
git pull origin main

echo "📦 Menginstall dependencies baru (jika ada)..."
npm install

echo "✅ Update selesai! Restart bot sekarang."
