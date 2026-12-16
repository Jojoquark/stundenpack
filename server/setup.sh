#!/bin/sh
# Installiert die Python-Pakete. Chrome lädt Selenium beim ersten Login selbst.
set -e
cd "$(dirname "$0")"
python3 -m venv .venv
.venv/bin/pip install -q -r requirements.txt
echo "Fertig. Starten mit: ./run.sh"
