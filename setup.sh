#!/bin/bash
set -e

echo "=================================="
echo "  gtm-agent-os setup"
echo "=================================="
echo ""

# Color codes
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

check_pass() { echo -e "  ${GREEN}[OK]${NC} $1"; }
check_fail() { echo -e "  ${RED}[MISSING]${NC} $1"; }
check_warn() { echo -e "  ${YELLOW}[WARN]${NC} $1"; }

ERRORS=0

# 1. Check Node.js
echo "Checking prerequisites..."
if command -v node &> /dev/null; then
    NODE_VERSION=$(node -v | sed 's/v//' | cut -d. -f1)
    if [ "$NODE_VERSION" -ge 18 ]; then
        check_pass "Node.js $(node -v)"
    else
        check_fail "Node.js >= 18 required (found $(node -v))"
        ERRORS=$((ERRORS + 1))
    fi
else
    check_fail "Node.js not found (>= 18 required)"
    ERRORS=$((ERRORS + 1))
fi

# 2. Check Python
if command -v python3 &> /dev/null; then
    PY_VERSION=$(python3 -c 'import sys; print(f"{sys.version_info.major}.{sys.version_info.minor}")')
    PY_MAJOR=$(echo "$PY_VERSION" | cut -d. -f1)
    PY_MINOR=$(echo "$PY_VERSION" | cut -d. -f2)
    if [ "$PY_MAJOR" -ge 3 ] && [ "$PY_MINOR" -ge 9 ]; then
        check_pass "Python $PY_VERSION"
    else
        check_fail "Python >= 3.9 required (found $PY_VERSION)"
        ERRORS=$((ERRORS + 1))
    fi
else
    check_fail "Python 3 not found (>= 3.9 required)"
    ERRORS=$((ERRORS + 1))
fi

# 3. Check Claude Code
if command -v claude &> /dev/null; then
    check_pass "Claude Code CLI"
else
    check_warn "Claude Code CLI not found — install from https://docs.anthropic.com/en/docs/claude-code"
fi

if [ "$ERRORS" -gt 0 ]; then
    echo ""
    echo -e "${RED}$ERRORS prerequisite(s) missing. Fix them and re-run.${NC}"
    exit 1
fi

echo ""

# 4. Install npm dependencies
echo "Installing npm dependencies..."
npm install --quiet
check_pass "npm packages installed"

# 5. Install Playwright Chromium
echo "Installing Playwright Chromium browser..."
npx playwright install chromium --quiet 2>/dev/null || npx playwright install chromium
check_pass "Playwright Chromium installed"

# 6. Create data directory
DATA_DIR="${HOME}/.gtm-agent-os"
mkdir -p "$DATA_DIR/crm"
mkdir -p "$DATA_DIR/job-board"
check_pass "Data directory created at $DATA_DIR"

# 7. Initialize SQLite database
echo "Initializing SQLite CRM database..."
python3 "$(dirname "$0")/scripts/sqlite_helper.py" init
check_pass "SQLite CRM database ready at $DATA_DIR/crm/contacts.db"

# 8. Check config.json
echo ""
if [ -f "config/config.json" ]; then
    check_pass "config/config.json exists"
else
    check_warn "config/config.json not found"
    echo ""
    read -p "  Create config.json from example? (y/n) " -n 1 -r
    echo ""
    if [[ $REPLY =~ ^[Yy]$ ]]; then
        cp config/config.example.json config/config.json
        check_pass "config/config.json created — edit it with your values"
    else
        echo "  Skipped. Copy manually: cp config/config.example.json config/config.json"
    fi
fi

# 9. MCP server status
echo ""
echo "=================================="
echo "  MCP Server Setup"
echo "=================================="
echo ""
echo "The following MCP servers power the skills. Install them in your Claude Code config:"
echo ""
echo "  REQUIRED:"
echo "  - Notion MCP     Used by: all skills"
echo "  - Gmail MCP      Used by: pipeline-update, target-map, outreach, recruiter-screening"
echo "  - Exa MCP        Used by: job-board, recruiter-screening, outreach, target-map"
echo ""
echo "  OPTIONAL (enhances capabilities):"
echo "  - WhatsApp MCP   Used by: pipeline-update, target-map"
echo "  - Granola MCP    Used by: pipeline-update, target-map, recruiter-screening"
echo "  - Google Calendar Used by: pipeline-update, target-map, recruiter-screening"
echo ""
echo "  See docs/MCP-SERVERS.md for installation instructions."

# 10. Summary
echo ""
echo "=================================="
echo "  Next Steps"
echo "=================================="
echo ""
echo "  1. Edit config/config.json with your Notion database IDs, API keys, etc."
echo "  2. Install required MCP servers (see docs/MCP-SERVERS.md)"
echo "  3. Copy skills to Claude Code:"
echo "     cp -r skills/* ~/.claude/skills/"
echo "  4. Copy helper scripts:"
echo "     cp scripts/sqlite_helper.py ~/.gtm-agent-os/"
echo "     cp scripts/nextplay-scraper.js ~/.gtm-agent-os/"
echo "  5. Try it: claude and then type /job-board or /crm stats"
echo ""
echo -e "${GREEN}Setup complete.${NC}"
