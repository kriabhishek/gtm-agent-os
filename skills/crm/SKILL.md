---
name: crm
user-invokable: true
description: Manage the People Pipeline database. Quick-add contacts, search/filter, log interactions, get follow-up reminders, and bulk import from sources.
---

# CRM Skill

> **Prerequisites**: Notion MCP (required), Gmail MCP (for imports), Firecrawl CLI (for LinkedIn scraping).
> This skill requires configuration. Copy `config/config.example.json` to `config/config.json` and fill in your values. See `docs/SETUP.md` for details.

## People Pipeline Database Reference
- **Data Source ID**: `$CONFIG.notion.people_pipeline_id`
- **Data Source URL**: `collection://$CONFIG.notion.people_pipeline_id`
- **Company Relation**: Dual relation to Company Pipeline (`collection://$CONFIG.notion.company_pipeline_id`)
- **Jobs Relation**: Dual relation to Jobs Pipeline (`collection://$CONFIG.notion.jobs_pipeline_id`)

## Schema
```sql
CREATE TABLE "People Pipeline" (
  "Name" TITLE,
  "Company" RELATION('$CONFIG.notion.company_pipeline_id', DUAL 'People Pipeline'),
  "Email" EMAIL,
  "LinkedIn" URL,
  "Designation" RICH_TEXT,
  "Contact Type" SELECT('Recruiter', 'Hiring Manager', 'Referral', 'Alumni', 'Investor', 'Peer / Colleague', 'Founder / CEO', 'Operator', 'Other'),
  "Contact Channel" MULTI_SELECT('LinkedIn', 'Email', 'WhatsApp', 'In Person', 'Referral Intro', 'Cold Apply', 'Twitter/X'),
  "Warmth" SELECT('Hot', 'Warm', 'Lukewarm', 'Cold', 'Dormant'),
  "Last Contact Date" DATE,
  "Next Follow-up" DATE,
  "Follow-up Action" RICH_TEXT,
  "Job URL" URL,
  "Job Title" RELATION('$CONFIG.notion.jobs_pipeline_id', DUAL 'People Pipeline'),
  "Source" SELECT('LinkedIn CSV', 'Gmail', 'WhatsApp', 'Pipeline Key Contacts', 'Investor DB', 'Job Scout', 'LinkedIn Post', 'Referral', 'HBS Email', 'Manual'),
  "Status" SELECT('Active', 'Follow-up Needed', 'Waiting on Response', 'Stale', 'Closed / Passed', 'Relationship Only'),
  "Notes" RICH_TEXT,
  "CRM ID" UNIQUE_ID PREFIX 'CRM'
)
```

## Company Pipeline Database Reference
- **Data Source ID**: `$CONFIG.notion.company_pipeline_id`
- **Data Source URL**: `collection://$CONFIG.notion.company_pipeline_id`

### Company Pipeline Schema
```sql
CREATE TABLE "Company Pipeline" (
  "Company" TITLE,
  "Stage" SELECT('Researching', 'Ready to Apply', 'Applied', 'Referral Sent', 'Interviewing', 'Offer', 'Rejected', 'On Hold'),
  "Channel" SELECT('Referral', 'Cold Apply', 'Recruiter Inbound', 'Networking'),
  "Priority" SELECT('High', 'Medium', 'Low'),
  "Next Action" RICH_TEXT,
  "Next Action Date" DATE,
  "Active Contacts" RICH_TEXT,
  "Notes" RICH_TEXT,
  "People Pipeline" RELATION('$CONFIG.notion.people_pipeline_id', DUAL 'Company'),
  "Job Title" RELATION('$CONFIG.notion.jobs_pipeline_id', DUAL 'Company Pipeline')
)
```

### Company Pipeline entry property format for create-pages:
```json
{
  "Company": "Company Name",
  "Stage": "Researching",
  "Channel": "Networking",
  "Priority": "Medium",
  "Next Action": "Reach out to contact",
  "date:Next Action Date:start": "2026-03-05",
  "date:Next Action Date:is_datetime": 0,
  "Active Contacts": "Contact Name (Title)"
}
```

## Commands

### `/crm add [name or LinkedIn URL]`
Quick-add a contact to the People Pipeline. **Automatically creates a Company Pipeline entry if the contact's company is not already tracked.**

**Flow:**
1. Parse input: if URL provided, scrape via `firecrawl scrape` to extract name, company, title
2. If LinkedIn profile URL, also check LinkedIn Connections CSV (`$CONFIG.paths.linkedin_export_dir/Connections.csv`) for existing 1st-degree connection (if configured)
3. If job post URL provided, set Job URL and search Jobs Pipeline for matching job to set "Job Title" relation
4. **Company Pipeline auto-create**: Check if the contact's company exists in Company Pipeline:
   a. Search: `notion-search(query="{company}", data_source_url="collection://$CONFIG.notion.company_pipeline_id")`
   b. If found -> use the existing page URL for the "Company" relation
   c. If NOT found -> create a new Company Pipeline entry via `notion-create-pages` with parent data_source_id `$CONFIG.notion.company_pipeline_id`, then use the new page URL for the relation
5. **Jobs Pipeline linking**: If a job URL is provided, search Jobs Pipeline (`collection://$CONFIG.notion.jobs_pipeline_id`) for matching job. If found, set "Job Title" relation to the job page URL
6. Show preview of People Pipeline entry + Company Pipeline entry (if new) to user for confirmation
7. Before creating, search People Pipeline for duplicates: `notion-search(query="{name}", data_source_url="collection://$CONFIG.notion.people_pipeline_id")`
8. If no duplicate, create contact via `notion-create-pages` with parent data_source_id `$CONFIG.notion.people_pipeline_id`, including the "Company" relation

**New Company Pipeline entry defaults** (when auto-creating):
- Stage: "Researching"
- Channel: inferred — "Networking" if from LinkedIn/referral, "Cold Apply" if from job post, "Recruiter Inbound" if contact is a recruiter
- Priority: "Medium" (upgrade to "High" if contact warmth is Hot/Warm or if a specific role/JD is attached)
- Next Action: "Research company + identify roles"
- Next Action Date: today + 3 days
- Active Contacts: "{Contact Name} ({Designation})"

**Default properties for new People Pipeline contacts:**
- Source: "LinkedIn Post" (if from LinkedIn) or "Manual"
- Status: "Active"
- Warmth: "Lukewarm" if 1st-degree LinkedIn connection, "Cold" if not
- Next Follow-up: today + 2 days
- Follow-up Action: "Send connection request + message" or as specified
- Contact Channel: inferred from input source
- Company: always set (existing or newly created Company Pipeline page URL)

**Property format for People Pipeline create-pages:**
```json
{
  "Name": "Full Name",
  "Company": "https://www.notion.so/{company-pipeline-page-id}",
  "LinkedIn": "https://linkedin.com/in/...",
  "Designation": "Their Title",
  "Contact Type": "Peer / Colleague",
  "Contact Channel": "[\"LinkedIn\"]",
  "Warmth": "Lukewarm",
  "Source": "LinkedIn Post",
  "Status": "Active",
  "date:Last Contact Date:start": "2026-03-03",
  "date:Last Contact Date:is_datetime": 0,
  "date:Next Follow-up:start": "2026-03-05",
  "date:Next Follow-up:is_datetime": 0,
  "Follow-up Action": "Send initial outreach",
  "Notes": "Found via LinkedIn post about [role]"
}
```

### `/crm search [query]`
Search contacts by name, company, type, or keyword.

**Flow:**
1. Use `notion-search(query="{input}", data_source_url="collection://$CONFIG.notion.people_pipeline_id")`
2. Fetch each result page to get full properties
3. Display as formatted table:
   ```
   Name | Company | Designation | Warmth | Status | Last Contact
   ```
4. If query matches a company name, also show count of contacts at that company

### `/crm log [name]`
Log an interaction with a contact.

**Flow:**
1. Search People Pipeline for the contact name
2. If multiple matches, show list and ask which one
3. Ask (or infer from input): What channel? What happened? Next action?
4. Fetch current page to get existing Notes and check if Company relation is set
5. **If Company relation is not set**: run Company Pipeline auto-create (same logic as `/crm add` step 4) and update the People Pipeline entry to set the relation
6. Update via `notion-update-page`:
   - Append to Notes: `[YYYY-MM-DD] [{channel}]: {what happened}`
   - Set `date:Last Contact Date:start` to today
   - Update Warmth: any recent interaction = at least "Warm"
   - Set `date:Next Follow-up:start` and "Follow-up Action" if provided
   - Update Status to "Active" or "Waiting on Response"
   - Set "Company" relation if it was missing (from step 5)

**Important:** Notes is append-only. Always READ existing Notes first, then SET the concatenated value.

### `/crm followups`
Show contacts due for follow-up.

**Flow:**
1. Search People Pipeline with query "follow-up" to get contacts with Next Follow-up set
2. Also search for contacts with Status = "Follow-up Needed"
3. Group by urgency:
   - **OVERDUE**: Next Follow-up < today
   - **TODAY**: Next Follow-up = today
   - **THIS WEEK**: Next Follow-up within 7 days
4. For each contact show: Name, Company, Follow-up Action, Warmth, Last Contact
5. Offer: "Draft a follow-up message?" (ensure natural, human-sounding language)

### `/crm import [source]`
Bulk import contacts from a data source.

**Sources:**
- `linkedin` — Parse LinkedIn Connections.csv from `$CONFIG.paths.linkedin_export_dir`, filter to target companies, create entries
- `gmail` — Search Gmail for sent/received emails at target company domains (last 180 days)
- `pipeline` — Extract Active Contacts from Company Pipeline entries
- `investors` — Import from Personal Investor Database (if configured)
  - Set Contact Type = "Investor", Status = "Relationship Only"

**For all imports:**
1. Preview contacts to import (count, sample list)
2. Ask for user confirmation
3. Dedup check before each creation: search by email > name+company > LinkedIn URL
4. **Company Pipeline auto-create**: For each unique company in the import batch, check Company Pipeline. If not found, create a new entry. Cache the page URLs to avoid redundant searches within the same batch.
5. Create People Pipeline contacts in batches of up to 100 via `notion-create-pages`, with Company relation set
6. Report: X contacts created, Y skipped (duplicates), Z errors, P new Company Pipeline entries created

### `/crm stats`
Dashboard summary of People Pipeline state.

**Flow:**
1. Search People Pipeline broadly (multiple queries) to gather counts
2. Display dashboard:
```
PEOPLE PIPELINE DASHBOARD — {date}
Total contacts: {N}
By warmth: Hot {N} | Warm {N} | Lukewarm {N} | Cold {N} | Dormant {N}
By type: Recruiter {N} | Hiring Mgr {N} | Referral {N} | Investor {N} | ...
Follow-ups due: {N} overdue, {N} today, {N} this week
Stale contacts (>14d no contact): {N}
Top companies by contacts: {Company1} ({N}), {Company2} ({N}), ...
```

## Dedup Strategy
Before creating ANY contact, check for duplicates in this order:
1. Search by email (if available) — strongest dedup signal
2. Search by name + company — catches most cases
3. Search by LinkedIn URL — catches name variations

Use: `notion-search(query="{name or email}", data_source_url="collection://$CONFIG.notion.people_pipeline_id")`

If match found: UPDATE the existing entry instead of creating a duplicate.

## SQLite Dual-Write

Every contact creation or update in Notion must also be written to SQLite. Use the helper:

```bash
# After creating/updating a People Pipeline entry:
python3 $CONFIG.paths.data_dir/sqlite_helper.py upsert \
  --name "Full Name" --email "email@co.com" --company "Company" \
  --designation "Title" --warmth "Cold" --source "Manual" --status "Active"

# After logging an interaction:
python3 $CONFIG.paths.data_dir/sqlite_helper.py log \
  --email "email@co.com" --channel "email" --direction "sent" --summary "What happened"
```

This keeps SQLite in sync with Notion in real-time.

## Integration Notes
- Ensure all drafted outreach messages use natural, human-sounding language — avoid AI-sounding patterns
- When creating contacts from `/job-board` results, set Source = "Job Scout"
- When creating contacts from `/recruiter-screening`, set Contact Type = "Recruiter", Warmth = "Hot"
- When `/pipeline-update` finds new correspondence, update Last Contact Date and auto-create People Pipeline entries
- When `/target-map` runs, it reads People Pipeline for warm path scoring
