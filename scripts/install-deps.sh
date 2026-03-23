#!/bin/bash
set -e

echo "Installing gtm-agent-os dependencies..."

# npm dependencies (playwright)
echo "Installing npm packages..."
npm install

# Playwright browser
echo "Installing Playwright Chromium..."
npx playwright install chromium

# Python dependencies
echo "Installing Python dependencies..."
pip3 install --user python-docx 2>/dev/null || pip install --user python-docx

# Create directory structure
DATA_DIR="${HOME}/.gtm-agent-os"
mkdir -p "$DATA_DIR/crm"
mkdir -p "$DATA_DIR/job-board"

echo ""
echo "Dependencies installed:"
echo "  - playwright (npm)"
echo "  - Chromium browser (playwright)"
echo "  - python-docx (pip)"
echo "  - Data directories at $DATA_DIR"
echo ""
echo "Done."
