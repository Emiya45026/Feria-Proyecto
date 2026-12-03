#!/usr/bin/env bash
# Autor: Cesar Valenzuela
set -euo pipefail

pkill -f "cejjas-monitor" 2>/dev/null || true
pkill -f "cejjas-backend" 2>/dev/null || true
pkill -f "cejjas-engine" 2>/dev/null || true
echo "CEJJAS Monitor processes stopped."
