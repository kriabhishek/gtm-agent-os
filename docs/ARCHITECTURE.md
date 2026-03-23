# Architecture

## System Design

gtm-agent-os is a collection of 7 AI agent skills organized into a 4-layer architecture:

```
DISCOVERY          INTELLIGENCE        EXECUTION           OPTIMIZATION
---------          ------------        ---------           ------------
Job Board          CRM                 Outreach            Feedback Loop
Target Map         Pipeline Update     Resume Tailor
                   Recruiter Screening
```

Each skill is a standalone Claude Code agent instruction file (SKILL.md) that can operate independently or as part of a pipeline.

## Design Principles

### 1. State Management

Skills maintain state in two ways:
- **Notion databases** — the source of truth for pipeline data (companies, contacts, jobs)
- **SQLite database** — local queryable mirror for fast lookups and interaction logging
- **JSON state files** — skill-specific state (e.g., job-board tracks last-scraped editions)

The Notion databases are the canonical source. SQLite is a mirror written to at the same time as Notion (dual-write). JSON state files are local-only and track operational metadata.

### 2. Dual-Write Pattern

Every contact creation or update writes to both:
1. Notion People Pipeline (via Notion MCP)
2. SQLite CRM database (via sqlite_helper.py)

This ensures:
- Notion is always current for human browsing and pipeline management
- SQLite is always current for fast programmatic queries

### 3. Deduplication

Company Pipeline maintains a strict one-entry-per-company invariant:
- Before creating any Company Pipeline entry, search existing entries case-insensitively
- Cache page URLs within a batch to avoid redundant API calls
- When a match is found, update the existing entry instead of creating a duplicate

People Pipeline dedup follows a waterfall: email match > name+company match > LinkedIn URL match.

### 4. Approval Gates

Skills that send messages or modify external systems have explicit approval gates:
- **Outreach**: Gate 1 (contact list), Gate 2 (email drafts)
- **Pipeline Update**: Digest shown before sending
- **CRM**: Preview before creating contacts
- **Target Map**: Asks before adding new entries to Notion

No skill sends an email, WhatsApp message, or any external communication without explicit user approval.

### 5. Graceful Degradation

Skills adapt to available MCP servers:
- **Required MCP servers**: Notion (all skills), Gmail (most skills), Exa (discovery skills)
- **Optional MCP servers**: WhatsApp, Granola, Google Calendar

If an optional MCP server is unavailable, the skill skips that data source and notes it in the output. No skill fails entirely because a single optional source is missing.

### 6. Parallel Execution

Skills maximize throughput by running independent operations in parallel:
- Company research + recruiter research (recruiter-screening)
- Multiple Gmail searches (pipeline-update)
- Multiple Substack scrapes + NextPlay + Exa (job-board)
- Multiple data source scans (target-map)

### 7. Parameterized Configuration

All personal references (Notion IDs, file paths, API keys, user details) are parameterized via `config/config.json`. Skills reference `$CONFIG.notion.company_pipeline_id` instead of hardcoded UUIDs.

## Data Flow

```
                    +-----------+
                    |  Gmail    |
                    |  WhatsApp |
                    |  Calendar |----> pipeline-update ----> Notion DBs
                    |  Granola  |                              |
                    +-----------+                              |
                                                               v
  Job URLs -----> job-board -------> Jobs Pipeline       Company Pipeline
                                          |                    |
                                          v                    v
  LinkedIn -----> crm ---------> People Pipeline <--- People Pipeline
                                          |
                                          v
                  target-map <--- All 3 DBs + Gmail + WhatsApp
                      |
                      v
                  Action Queue

  JD URL -------> recruiter-screening ----> Notion Prep Page
                      |
                      v
  JD URL -------> resume-tailor ----------> DOCX File

  JD URL -------> outreach ---------------> Gmail Drafts + HeyReach + Notion
```

## File Structure

```
~/.gtm-agent-os/           # Data directory
  crm/
    contacts.db             # SQLite CRM database
  job-board/
    state.json              # Job board scan state
  sqlite_helper.py          # CRM helper script
  nextplay-scraper.js       # Playwright job scraper

~/.claude/skills/           # Claude Code skills directory
  job-board/SKILL.md
  target-map/SKILL.md
  crm/SKILL.md
  pipeline-update/SKILL.md
  recruiter-screening/SKILL.md
  outreach/SKILL.md
  resume-tailor/SKILL.md
```

## Integration Points

| Skill A | Feeds into Skill B | How |
|---------|-------------------|-----|
| job-board | crm | New jobs create Company Pipeline entries, contacts link via People Pipeline |
| job-board | outreach | Job URLs passed to outreach for contact discovery |
| pipeline-update | crm | New contacts auto-created, existing contacts updated |
| pipeline-update | target-map | Fresh pipeline data used for warm path scoring |
| target-map | outreach | Warm paths inform outreach priority |
| recruiter-screening | crm | Recruiter contacts auto-added to People Pipeline |
| recruiter-screening | resume-tailor | Can trigger resume tailoring for the same role |
| outreach | crm | All outreach contacts added to People Pipeline |
