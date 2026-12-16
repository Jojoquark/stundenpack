#!/bin/sh
# Holt die Schulmanager-API (GPL-3.0) in einer festen Version und installiert die Pakete.
set -e
cd "$(dirname "$0")"
LIB_COMMIT=dbde00e4e36f5513b397447ef0707bbbbd1e8d48
if [ ! -d Schulmanager-API ]; then
  git clone -q https://github.com/SchmueI/Schulmanager-API.git
fi
git -C Schulmanager-API checkout -q "$LIB_COMMIT"
python3 -m venv .venv
.venv/bin/pip install -q -r requirements.txt
echo "Fertig. Starten mit: ./run.sh"
