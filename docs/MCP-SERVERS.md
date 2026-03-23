# MCP Server Setup

MCP (Model Context Protocol) servers give Claude Code access to external tools like Notion, Gmail, and web search. Each skill lists its required and optional MCP servers.

## Required Servers

### Notion MCP

**Used by**: All skills.

The Notion MCP server connects Claude Code to your Notion workspace, enabling reading and writing to databases.

**Setup:**
1. Get a Notion API key from [Notion Integrations](https://www.notion.so/my-integrations)
2. Create an integration and grant it access to your pipeline databases
3. Add to your Claude Code MCP config:

```json
{
  "mcpServers": {
    "notion": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@notionhq/notion-mcp-server"],
      "env": {
        "NOTION_API_KEY": "your_notion_api_key"
      }
    }
  }
}
```

The MCP config lives in `~/.claude.json` (for MCP servers) or `~/.claude/settings.json` (for permissions).

### Gmail MCP

**Used by**: pipeline-update, target-map, outreach, recruiter-screening.

Enables reading and sending email through your Gmail account.

**Setup:**
1. Set up a Google Cloud project with Gmail API enabled
2. Create OAuth credentials (Desktop app type)
3. Install: `npm install -g gmail-mcp`
4. Add to MCP config:

```json
{
  "mcpServers": {
    "gmail": {
      "type": "stdio",
      "command": "gmail-mcp",
      "env": {
        "GOOGLE_CLIENT_ID": "your_client_id",
        "GOOGLE_CLIENT_SECRET": "your_client_secret"
      }
    }
  }
}
```

### Exa MCP

**Used by**: job-board, recruiter-screening, outreach, target-map.

Exa provides AI-powered web search, company research, and people search.

**Setup:**
1. Get an API key from [Exa](https://exa.ai)
2. Add as a hosted MCP server:

```json
{
  "mcpServers": {
    "exa": {
      "type": "http",
      "url": "https://mcp.exa.ai/mcp?exaApiKey=YOUR_API_KEY"
    }
  }
}
```

## Optional Servers

### WhatsApp MCP

**Used by**: pipeline-update, target-map.

Enables reading WhatsApp messages for pipeline intelligence.

**Setup:** Requires a WhatsApp bridge service. See [whatsapp-mcp](https://github.com/nichochar/whatsapp-mcp) for one option. Configuration varies by implementation.

**Limitation:** Most WhatsApp bridges only index incoming messages and messages sent via the bridge, not messages sent from the phone app.

### Granola MCP

**Used by**: pipeline-update, target-map, recruiter-screening.

Accesses meeting transcripts and notes from Granola.

**Setup:**
```json
{
  "mcpServers": {
    "granola": {
      "type": "http",
      "url": "https://mcp.granola.ai/mcp"
    }
  }
}
```

### Google Calendar MCP

**Used by**: pipeline-update, target-map, recruiter-screening.

Enables reading and creating calendar events.

**Setup:**
1. Use the same Google Cloud project as Gmail
2. Enable Google Calendar API
3. Install: `npm install -g google-calendar-mcp`
4. Add to MCP config:

```json
{
  "mcpServers": {
    "google-calendar": {
      "type": "stdio",
      "command": "google-calendar-mcp",
      "env": {
        "GOOGLE_OAUTH_KEYS_PATH": "~/.gcp-oauth.keys.json"
      }
    }
  }
}
```

## Firecrawl CLI

**Used by**: job-board, recruiter-screening, outreach, crm.

Firecrawl is a web scraping tool, not an MCP server. It runs as a CLI command.

**Setup:**
1. Get an API key from [Firecrawl](https://firecrawl.dev)
2. Install: `npm install -g firecrawl`
3. Set the API key: `export FIRECRAWL_API_KEY=your_key` (add to `~/.zshrc` or `~/.bashrc`)

**Commands:**
- `firecrawl scrape <url>` — Scrape a single page
- `firecrawl search <query>` — Search and scrape results
- `firecrawl crawl <url>` — Crawl an entire site

## Deepline CLI (for Outreach)

**Used by**: outreach (optional, for Apollo/HeyReach enrichment).

**Setup:**
1. Install: `pip install deepline`
2. Set API key in config: `$CONFIG.outreach.deepline_api_key`

## GitHub MCP (optional)

Not required for any skill, but useful if you want Claude Code to manage the gtm-agent-os repo itself.

**Setup:** Follow the [GitHub MCP server](https://github.com/github/github-mcp-server) instructions.

## Verifying MCP Servers

After configuring, restart Claude Code and check that servers are connected:

```bash
claude
# Then check available tools — you should see notion-fetch, gmail_search_messages, web_search_exa, etc.
```

If a server isn't connecting, check:
1. The command/URL is correct in your MCP config
2. API keys are valid
3. For stdio servers: the binary is in your PATH
4. For http servers: the URL is accessible
