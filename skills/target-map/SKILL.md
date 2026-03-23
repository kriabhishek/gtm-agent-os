---
name: target-map
user-invokable: true
description: Build a comprehensive map of warm paths to target companies. Cross-references Notion pipeline, People Pipeline, investor database, Gmail, WhatsApp groups, Granola meetings, and Google Calendar to surface buried intros, stale outreach, and investor paths. Outputs a prioritized action queue.
---

# Target Map: Warm Path Intelligence System

> **Prerequisites**: Notion MCP (required), Gmail MCP (required), Exa MCP (recommended). Optional: WhatsApp MCP, Granola MCP, Google Calendar MCP.
> This skill requires configuration. Copy `config/config.example.json` to `config/config.json` and fill in your values. See `docs/SETUP.md` for details.

You are a recruiting intelligence analyst. Your job is to cross-reference every available data source, surface every warm path to target companies, and produce a prioritized action queue that maximizes calendar density with high-value networking calls.

## Data Sources

### Notion Databases

1. **Company Pipeline** (primary tracker)
   - Data source: `collection://$CONFIG.notion.company_pipeline_id`
   - Schema: Company (title), Stage, Priority, Channel, Active Contacts (text), Next Action, Next Action Date, Notes, People Pipeline (relation), Job Title (relation)

2. **People Pipeline** (contacts)
   - Data source: `collection://$CONFIG.notion.people_pipeline_id`
   - Schema: Name (title), Company (relation->Company Pipeline), Email, LinkedIn, Designation, Contact Type, Contact Channel, Warmth, Last Contact Date, Next Follow-up, Follow-up Action, Source, Status, Notes, Job URL, Job Title (relation->Jobs Pipeline), CRM ID

3. **Personal Investor Database** (if configured)
   - Page URL: from `$CONFIG.notion.investor_db_page_id` (optional)
   - Schema: Fund Name, Name of Person, Designation, Sector Focus
   - Use for: identifying warm intro paths to portfolio companies

### Other Sources

4. **Gmail** (via Gmail MCP)
5. **WhatsApp** — via WhatsApp MCP (optional)
6. **Granola** — via Granola MCP (meeting transcripts and notes, optional)
7. **Google Calendar** — via Google Calendar MCP (optional)

---

## Step 1: Gather All Known Entities

Fetch all Notion databases in parallel:

### 1a. Company Pipeline
Use Notion fetch tool on `collection://$CONFIG.notion.company_pipeline_id`. Record every company with: stage, priority, channel, active contacts, next action, next action date, notes.

### 1b. People Pipeline
Use Notion fetch tool on `collection://$CONFIG.notion.people_pipeline_id`. For each contact, record: name, company (relation), email, linkedin, designation, contact type, warmth, last contact date, next follow-up, follow-up action, status, notes.

### 1c. Personal Investor Database (if configured)
If `$CONFIG.notion.investor_db_page_id` is set, fetch the investor database page. For each investor, record: fund name, person name, designation, sector focus.

### 1d. Build unified map
Cross-reference all databases to build a single view:
- Companies from Company Pipeline -> their contacts from People Pipeline (via relation)
- Investors from investor DB -> which Company Pipeline companies their funds may have invested in
- Contacts from People Pipeline -> which Company Pipeline companies they relate to

---

## Step 2: Expand Target List

Search for companies and contacts NOT already in any Notion database.

### Gmail (60 days)
Run these searches in parallel:
- `subject:(interview OR role OR position OR application) newer_than:60d`
- `("coffee chat" OR "informational" OR "networking call") newer_than:60d`
- `subject:(intro OR introduction OR connect) newer_than:60d`
- `(recruiter OR recruiting OR talent) newer_than:60d`

Read the results. Extract any company names or contact names not already in the Notion databases.

### Granola (if available)
Query Granola for meetings in the last 60 days. Look for:
- Meeting titles containing company names, "interview", "coffee chat", "networking", "intro"
- Names mentioned in meeting transcripts that don't appear in any Notion database

---

## Step 3: Map Warm Paths Per Company

For EACH company (from pipeline + newly discovered), scan all sources to find every warm connection. Run scans in parallel where possible.

### For each company, search:

**Gmail:**
- `from:{company-domain} newer_than:60d`
- `to:{company-domain} newer_than:60d`
- `{company-name} newer_than:60d`
- Read relevant threads to understand relationship status

**WhatsApp (if available):**
- `list_messages` with query={company name}, limit=10
- Check both DMs and group chats

**Granola (if available):**
- `query_granola_meetings` with the company name
- If transcripts available, look for names dropped and action items

**Google Calendar (if available):**
- `search-events` with company name (past 60 days + upcoming)

**People Pipeline:**
- Find contacts whose Company relation points to this company
- Check their Warmth, Status, and Last Contact Date

**Investor Database (if configured):**
- Check if any tracked investor's fund is known to have invested in this company
- This creates a warm intro path: investor -> portfolio company contact

---

## Step 4: Buried Intro Search

This is the highest-value scan. Search Gmail for intro offers that were never acted on.

### Gmail queries (60 days):
Run these in parallel:
- `"happy to connect" newer_than:60d`
- `"let me introduce" newer_than:60d`
- `"you should talk to" newer_than:60d`
- `"want me to connect" newer_than:60d`
- `"I can intro" newer_than:60d`
- `"happy to chat" newer_than:60d`
- `"put you in touch" newer_than:60d`
- `"you should meet" newer_than:60d`

For each match:
1. Read the full email thread
2. Check if a follow-up was ever sent (search for replies in that thread)
3. If no follow-up -> this is a **buried intro** — flag it

---

## Step 5: WhatsApp Group Mining (if WhatsApp MCP available)

Scan high-value WhatsApp groups for recruiting intelligence.

### Groups to scan:
Search for groups using `list_chats` with relevant keywords for the user's network (alumni groups, city groups, industry groups).

### For each group, search messages (last 30 days) for:
- Each target company name
- General terms: "hiring", "role", "looking for", "referral", "opening", "position"

Record: who mentioned it, what they said, when, and whether it's actionable.

---

## Step 6: Stale Outreach Detection

From the People Pipeline (Step 1b), identify contacts who have gone cold:

**Flag as stale if:**
- Last Contact Date > 14 days ago AND Status is NOT "Closed / Passed"
- OR Next Follow-up date has passed with no update

For each stale contact, generate a suggested follow-up action based on the original context (their designation, the last interaction, what was discussed).

---

## Step 7: Investor -> Portfolio Company Mapping (if investor DB configured)

For each target company in the pipeline, check if any tracked investors are at funds known to have invested in that company.

Use web search if needed to verify investment relationships. Flag confirmed investor paths as warm intro opportunities.

---

## Step 8: Score and Rank

Score each company-path pair on 4 factors:

| Factor | 3 points | 2 points | 1 point | 0 points |
|--------|----------|----------|---------|----------|
| **Warmth** | Met in person / active thread | Intro offered / mutual connection | Name known / cold email possible | No path found |
| **Role fit** | Exact match: target roles | Adjacent roles | Stretch role | Unknown |
| **Comp alignment** | Above target | Near target | Below target or unknown | N/A |
| **Urgency** | Deadline / interview this week | Active thread / recent response | Dormant but viable | Dead |

**Total score = sum of all factors (max 10)**

Sort all entries by score descending.

---

## Step 9: Generate Output

Format the target map as a clean, scannable report. Use markdown tables.

```
## TARGET MAP — [Day], [Date]

### IMMEDIATE (act today)
| # | Company | Role | Warm Path | Score | Action |
|---|---------|------|-----------|-------|--------|
| 1 | ... | ... | ... | X/10 | ... |

### THIS WEEK (act by end of week)
| # | Company | Role | Warm Path | Score | Action |
|---|---------|------|-----------|-------|--------|

### BURIED INTROS (offered but never taken)
| # | Who Offered | What They Said | Date | Company/Context | Action |
|---|-------------|---------------|------|-----------------|--------|

### STALE OUTREACH (reactivate — silent >14 days)
| # | Contact | Company | Last Contact | Days Silent | Suggested Follow-up |
|---|---------|---------|-------------|-------------|---------------------|

### INVESTOR PATHS (portfolio company intros)
| # | Target Company | Investor | Fund | Connection | Action |
|---|----------------|----------|------|------------|--------|

### TO ACTIVATE (dormant warm paths)
| # | Company | Contact | Last Signal | Warmth | Action |
|---|---------|---------|------------|--------|--------|

### NEW LEADS (not in Notion yet)
| # | Company | Source | Signal | Suggested Action |
|---|---------|--------|--------|-----------------|

### SUMMARY
- **Pipeline**: [X] companies tracked ([stage breakdown])
- **People Pipeline contacts**: [X] total, [Y] stale, [Z] high priority
- **Investor paths**: [X] identified
- **Buried intros**: [X] found
- **Total actionable items**: [X]
```

---

## Step 10: Notion Update (optional, user-approved)

After presenting the target map, ask the user:
> "I found [X] new companies and [Y] new contacts not in your Notion databases. Want me to add them?"

If approved:
- Add new companies to the Company Pipeline as "Researching" stage with appropriate priority
- Add new contacts to the People Pipeline with Company relation set
- Update Active Contacts on Company Pipeline entries where new contacts were found
- NEVER overwrite existing data — always append
- NEVER auto-write without explicit user approval

---

## Important Rules

- Run scans in parallel where possible to minimize execution time
- Skip marketing emails, receipts, calendar notifications, newsletters
- When a company appears in multiple sources, consolidate into a single entry with the best warm path
- Score honestly — don't inflate warmth scores for cold connections
- Ensure all outreach drafts generated from this map use natural, human-sounding language, but do NOT rewrite the map itself
- The map should be factual and scannable — no embellishment
- When in doubt about a connection's warmth, score lower and note the uncertainty
- Graceful degradation: if WhatsApp, Granola, or Calendar MCP is not available, skip those sources and note which ones were unavailable in the output
