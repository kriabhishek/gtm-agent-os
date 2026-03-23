# gtm-agent-os

AI-powered GTM agent operating system for Claude Code.

![Node.js](https://img.shields.io/badge/Node.js-%3E%3D18-green)
![Python](https://img.shields.io/badge/Python-%3E%3D3.9-blue)
![Claude Code](https://img.shields.io/badge/Claude%20Code-Required-orange)
![License](https://img.shields.io/badge/License-MIT-yellow)

---

## What it is

An integrated system of 7 AI agent skills that automate the full go-to-market lifecycle: discovering opportunities, building intelligence, executing outreach, and optimizing everything. Built for [Claude Code](https://docs.anthropic.com/en/docs/claude-code) (Anthropic's CLI). Each skill is a standalone agent that can also work with others in a pipeline.

The skills use Notion as the source of truth, with MCP servers providing access to Gmail, web search, WhatsApp, calendar, and meeting notes. A local SQLite database mirrors your contacts for fast queries. Everything is parameterized through a single config file -- no hardcoded IDs, no personal paths.

## The system

```
DISCOVERY          INTELLIGENCE        EXECUTION           OPTIMIZATION
---------          ------------        ---------           ------------
Job Board          CRM                 Outreach            Feedback Loop
Target Map         Pipeline Update     Resume Tailor
                   Recruiter Screening
```

**Discovery** finds opportunities. **Intelligence** builds context around them. **Execution** takes action. **Optimization** keeps the quality bar high.

## Skills

### Job Board (`/job-board`)

Unified job discovery pipeline. Scrapes AI Operators, Ali Rohde Jobs, NextPlay (via Playwright), and Exa semantic search on a rotating query schedule. Every discovered job is scored on a 5-factor system (role fit, seniority, company quality, geography, comp signal), logged to a Notion Jobs Pipeline, and cross-linked to Company Pipeline and People Pipeline entries.

```
/job-board              # Full scan across all sources
/job-board add <url>    # Add a single job from URL
/job-board sources      # Show configured sources + last scrape info
```

### Target Map (`/target-map`)

Warm path intelligence system. Cross-references your Notion pipeline, Gmail (60 days), WhatsApp groups, Granola meeting notes, Google Calendar, and an investor database to surface every connection to every target company. Finds buried intros (offered but never taken), stale outreach, investor-to-portfolio paths, and new leads. Outputs a prioritized action queue scored on warmth, role fit, comp alignment, and urgency.

### CRM (`/crm`)

People Pipeline management. Quick-add contacts from LinkedIn URLs or names, search and filter your network, log interactions (auto-updates warmth and follow-up dates), get follow-up reminders grouped by urgency, and bulk import from LinkedIn CSV, Gmail, or your investor database. Every operation auto-creates Company Pipeline entries for new companies and dual-writes to SQLite.

```
/crm add <name or URL>  # Quick-add a contact
/crm search <query>     # Search contacts
/crm log <name>         # Log an interaction
/crm followups          # Show due follow-ups
/crm import linkedin    # Bulk import from LinkedIn export
/crm stats              # Dashboard summary
```

### Pipeline Update (`/pipeline-update`)

Daily pipeline digest. Dynamically builds scan registries from your Notion databases and SQLite CRM, then sweeps Gmail (tracked company domains + broad keyword discovery), WhatsApp (recent chats + keyword search + group mining), Granola, Google Calendar, and Apple Calendar (60-day window). Auto-creates contacts and companies, detects stage changes, verifies overdue actions against actual sent emails and scheduled calls, and generates a compact digest.

### Recruiter Screening (`/recruiter-screening`)

Call prep pipeline. Drop a job URL and recruiter name. The system researches the company (Exa + Firecrawl), profiles the recruiter (Exa + LinkedIn + Gmail/WhatsApp history), identifies common ground, scans all prior context, builds a "Walk Me Through Your Background" narrative tailored to the JD, maps work examples to requirements, and generates smart interviewer questions. Outputs a Notion prep page and updates your pipeline.

### Outreach (`/outreach`)

Cold outreach execution engine. Drop a job URL and the system discovers relevant contacts (Exa, contextual to the role), enriches emails (Apollo/Dropleads via Deepline), researches commonalities, drafts 3-email sequences (90-word Email 1, follow-up angles, graceful exit), stages everything in a CSV, updates Notion CRM, and deploys via Gmail drafts + HeyReach LinkedIn automation. Two approval gates: one for the contact list, one for the drafts.

```
/outreach <job_url>     # Full pipeline for one job
/outreach followup      # Send Email 2/3 to non-responders
```

### Resume Tailor (`/resume-tailor`)

Resume generation pipeline. Drop a JD (text or URL) and get a tailored DOCX resume. The system classifies the role archetype, finds best-match prior resumes, selects and reframes bullets with JD keywords, adjusts skills sections, and generates a formatted DOCX from your base template using python-docx. Always exactly one page, always preserving your real metrics.

## Prerequisites

- [Claude Code](https://docs.anthropic.com/en/docs/claude-code) (Anthropic's CLI)
- Node.js >= 18
- Python >= 3.9

### MCP Servers

| Server | Status | Used by |
|--------|--------|---------|
| **Notion** | Required | All skills |
| **Gmail** | Required | pipeline-update, target-map, outreach, recruiter-screening |
| **Exa** | Required | job-board, recruiter-screening, outreach, target-map |
| WhatsApp | Optional | pipeline-update, target-map |
| Granola | Optional | pipeline-update, target-map, recruiter-screening |
| Google Calendar | Optional | pipeline-update, target-map, recruiter-screening |

See [docs/MCP-SERVERS.md](docs/MCP-SERVERS.md) for installation instructions.

## Quick start

```bash
git clone https://github.com/kriabhishek/gtm-agent-os.git
cd gtm-agent-os
npm run setup
cp config/config.example.json config/config.json
# Edit config.json with your Notion DB IDs, API keys, etc.
```

Then install skills into Claude Code:

```bash
# Copy all skills
cp -r skills/* ~/.claude/skills/

# Copy scripts
mkdir -p ~/.gtm-agent-os
cp scripts/sqlite_helper.py ~/.gtm-agent-os/
cp scripts/nextplay-scraper.js ~/.gtm-agent-os/
```

Now open Claude Code and try:

```bash
claude
# Then type: /crm stats
# Or: /job-board sources
```

## Configuration

All personal references are parameterized in `config/config.json`. Key fields:

| Field | What it is |
|-------|-----------|
| `notion.company_pipeline_id` | Your Company Pipeline Notion database data source ID |
| `notion.people_pipeline_id` | Your People Pipeline Notion database data source ID |
| `notion.jobs_pipeline_id` | Your Jobs Pipeline Notion database data source ID |
| `user.name` | Your name (used in resumes and outreach) |
| `user.email` | Your email (used for Gmail searches) |
| `user.location` | Your city (used for geography scoring) |
| `paths.resume_base_template` | Path to your base DOCX resume template |
| `outreach.staging_csv_path` | Path to outreach staging CSV |

See [docs/SETUP.md](docs/SETUP.md) for the full field reference.

## Architecture

Three Notion databases form the core:
- **Company Pipeline** -- tracks every company by stage (Researching through Offer/Rejected)
- **People Pipeline** -- tracks every professional contact with warmth, follow-ups, and interaction history
- **Jobs Pipeline** -- tracks every discovered job opportunity with fit scoring

These are connected via dual relations, so updating one side auto-populates the other.

A local SQLite database mirrors the People Pipeline for fast queries. Every contact write goes to both Notion and SQLite (dual-write pattern).

Skills communicate through shared Notion state. Job Board creates Company Pipeline entries that Pipeline Update scans. CRM contacts feed into Target Map scoring. Recruiter Screening triggers Resume Tailor. Outreach reads from all three databases.

**Design principles:**
- **Dual-write**: Notion (human-readable) + SQLite (queryable) stay in sync
- **Dedup-first**: One company per Company Pipeline entry, always
- **Approval gates**: Nothing sends without explicit user confirmation
- **Graceful degradation**: Missing an MCP server? The skill adapts and reports what it skipped
- **Parallel execution**: Independent research and scans run simultaneously

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the full system design.

## Known limitations

- Skills are Claude Code instruction files, not standalone executables. They require Claude Code to run.
- Notion database schemas must match the expected fields. See [docs/SETUP.md](docs/SETUP.md) for the full schema.
- Some skills (outreach) require paid API access: Apollo for email enrichment, HeyReach for LinkedIn automation. Both are optional -- the skill degrades gracefully without them.
- Resume tailor requires your own base DOCX template. It modifies in-place, so the template format matters.
- WhatsApp bridge only indexes incoming messages and bridge-sent messages. Messages sent from the phone are not searchable.
- Scoring criteria (role fit keywords, target locations, comp thresholds) are currently embedded in the skill files. To customize, edit the SKILL.md files directly.
- The Exa search query rotation in job-board is optimized for GTM/ops/strategy roles. Adjust the query sets for other role types.

## Contributing

Contributions welcome. Some areas where help would be useful:

- **New job sources**: Adding parsers for additional newsletters or job boards
- **Scoring customization**: Making the 5-factor scoring system configurable via config.json instead of embedded in SKILL.md
- **New MCP integrations**: Slack, Linear, or other tools that could feed pipeline intelligence
- **Template system for resume-tailor**: Making the bullet pools and role-archetype mapping configurable

To contribute:
1. Fork the repo
2. Create a feature branch
3. Make your changes
4. Test with Claude Code
5. Open a PR

## License

MIT. See [LICENSE](LICENSE).
