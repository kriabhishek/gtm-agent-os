# Setup Guide

## Prerequisites

- **Claude Code** — Anthropic's CLI for Claude. [Install here](https://docs.anthropic.com/en/docs/claude-code).
- **Node.js >= 18** — Required for Playwright (NextPlay scraper).
- **Python >= 3.9** — Required for SQLite CRM helper and resume generation.

## Quick Setup

```bash
git clone https://github.com/kriabhishek/gtm-agent-os.git
cd gtm-agent-os
npm run setup
```

The setup script will:
1. Check Node.js and Python versions
2. Install npm dependencies (Playwright)
3. Install Chromium browser for Playwright
4. Create data directory at `~/.gtm-agent-os/`
5. Initialize the SQLite CRM database
6. Offer to create `config/config.json` from the example

## Configuration

Copy the example config and fill in your values:

```bash
cp config/config.example.json config/config.json
```

### Required fields

| Field | Description | Where to find it |
|-------|-------------|-----------------|
| `notion.company_pipeline_id` | Notion database data source ID for your Company Pipeline | Open the database in Notion, copy the URL. The ID is the last segment. You may need to use the Notion MCP `notion-fetch` tool to find the exact data source ID. |
| `notion.people_pipeline_id` | Notion database data source ID for your People Pipeline | Same as above |
| `notion.jobs_pipeline_id` | Notion database data source ID for your Jobs Pipeline | Same as above |
| `user.name` | Your full name | Used in resumes and outreach |
| `user.email` | Your email address | Used for Gmail searches |
| `user.location` | Your city | Used for geography scoring in job-board |

### Optional fields

| Field | Description | Used by |
|-------|-------------|---------|
| `notion.investor_db_page_id` | Investor database page ID | target-map |
| `paths.resume_base_template` | Path to your base DOCX resume template | resume-tailor |
| `paths.resume_output_dir` | Directory for generated resumes | resume-tailor |
| `paths.linkedin_export_dir` | Path to LinkedIn data export | crm, recruiter-screening |
| `paths.cold_email_guide` | Path to your cold email reference guide | outreach |
| `outreach.deepline_api_key` | Deepline CLI API key | outreach (Apollo/HeyReach) |
| `outreach.apollo_api_key` | Apollo API key | outreach (email enrichment) |
| `outreach.heyreach_api_key` | HeyReach API key | outreach (LinkedIn automation) |
| `outreach.heyreach_campaign_id` | HeyReach campaign ID | outreach |
| `outreach.staging_csv_path` | Path to outreach staging CSV | outreach |
| `outreach.firecrawl_api_key` | Firecrawl API key | job-board, recruiter-screening |
| `email.signature_html` | Your HTML email signature | outreach |
| `email.hbs_email` | School/institutional email | pipeline-update |
| `whatsapp.digest_chat_jid` | WhatsApp chat JID for digest delivery | pipeline-update |
| `calendar.timezone` | Your timezone (IANA format) | pipeline-update |
| `user.background_summary` | Brief professional background | recruiter-screening, outreach |

## Installing Skills

Copy the skills into your Claude Code skills directory:

```bash
cp -r skills/* ~/.claude/skills/
```

Copy the helper scripts:

```bash
mkdir -p ~/.gtm-agent-os
cp scripts/sqlite_helper.py ~/.gtm-agent-os/
cp scripts/nextplay-scraper.js ~/.gtm-agent-os/
```

## Notion Database Setup

Each skill expects specific Notion database schemas. If you're starting fresh, create three databases:

### Company Pipeline
| Property | Type |
|----------|------|
| Company | Title |
| Stage | Select: Researching, Ready to Apply, Applied, Referral Sent, Interviewing, Offer, Rejected, On Hold |
| Channel | Select: Referral, Cold Apply, Recruiter Inbound, Networking |
| Priority | Select: High, Medium, Low |
| Next Action | Rich Text |
| Next Action Date | Date |
| Active Contacts | Rich Text |
| Notes | Rich Text |
| People Pipeline | Relation (to People Pipeline) |
| Job Title | Relation (to Jobs Pipeline) |

### People Pipeline
| Property | Type |
|----------|------|
| Name | Title |
| Company | Relation (to Company Pipeline, dual) |
| Email | Email |
| LinkedIn | URL |
| Designation | Rich Text |
| Contact Type | Select: Recruiter, Hiring Manager, Referral, Alumni, Investor, Peer / Colleague, Founder / CEO, Operator, Other |
| Contact Channel | Multi-Select: LinkedIn, Email, WhatsApp, In Person, Referral Intro, Cold Apply, Twitter/X |
| Warmth | Select: Hot, Warm, Lukewarm, Cold, Dormant |
| Last Contact Date | Date |
| Next Follow-up | Date |
| Follow-up Action | Rich Text |
| Job URL | URL |
| Job Title | Relation (to Jobs Pipeline, dual) |
| Source | Select: LinkedIn CSV, Gmail, WhatsApp, Pipeline Key Contacts, Investor DB, Job Scout, LinkedIn Post, Referral, HBS Email, Manual |
| Status | Select: Active, Follow-up Needed, Waiting on Response, Stale, Closed / Passed, Relationship Only |
| Notes | Rich Text |
| CRM ID | Auto-increment, prefix CRM |

### Jobs Pipeline
| Property | Type |
|----------|------|
| Job Title | Title |
| Company | Text |
| Location | Text |
| Job URL | URL |
| Source | Select: AI Operators, Ali Rohde, NextPlay, Exa, Manual |
| Date Discovered | Date |
| Date Posted | Date |
| Company Stage | Select: Seed, Series A, Series B, Series C, Series D+, Late Stage, Unknown |
| Role Archetype | Select: CoS, Growth/GTM, Strategy & Ops, BizOps, Product/PM, Partnerships, Sales/AE, Other |
| Fit Score | Number |
| Fit Tier | Select: High, Medium, Low, Skip |
| Fit Notes | Rich Text |
| Comp Signal | Text |
| Status | Select: New, Reviewing, Applied, Skipped, Archived |
| Company Pipeline | Relation (to Company Pipeline) |
| People Pipeline | Relation (to People Pipeline) |
| Active Contacts | Rich Text |
| Job ID | Auto-increment, prefix JOB |

### Setting up dual relations

The three databases are connected via dual relations:
- Company Pipeline <-> People Pipeline (via "People Pipeline" / "Company")
- Company Pipeline <-> Jobs Pipeline (via "Job Title" / "Company Pipeline")
- People Pipeline <-> Jobs Pipeline (via "Job Title" / "People Pipeline")

When you create a relation in Notion, select "Show on [other database]" to make it dual. This means updating one side automatically updates the other.

## MCP Server Setup

See [MCP-SERVERS.md](MCP-SERVERS.md) for detailed installation instructions for each MCP server.

## Verifying Setup

After setup, test that everything works:

```bash
# In Claude Code:
claude

# Then try:
/crm stats
/job-board sources
```

If you get errors about missing Notion databases, double-check your `config/config.json` data source IDs.
