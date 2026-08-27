#!/usr/bin/env bash

# Directorio del script (raíz de NexxusDeck)
PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$PROJECT_DIR" || exit 1

echo "=================================================="
echo "          🚀 INICIANDO NEXUSDECK                 "
echo "=================================================="
echo ""

# 1. Levantar PostgreSQL en Docker si no está activo
echo "📦 [1/3] Verificando Base de Datos PostgreSQL..."
docker compose up -d

# 2. Abrir el navegador automáticamente en segundo plano tras unos segundos
(
  sleep 4
  echo "🌐 Abriendo navegador en http://localhost:5173..."
  xdg-open "http://localhost:5173" >/dev/null 2>&1 || sensible-browser "http://localhost:5173" >/dev/null 2>&1
) &

# 3. Iniciar servidores (NestJS Backend + Vite Frontend)
echo ""
echo "⚡ [2/3] Iniciando Backend (NestJS :3000) y Frontend (Vite :5173)..."
echo "💡 Presiona Ctrl+C en esta terminal para detener la aplicación."
echo "=================================================="
echo ""

npm run dev
