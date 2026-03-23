---
name: job-board
user-invokable: true
description: Unified job discovery pipeline. Scrapes curated newsletters, NextPlay, Exa search, and manual URL drops. All jobs logged to Notion Jobs Pipeline with fit scoring, connected to Company Pipeline and People Pipeline.
---

# Job Board — Unified Job Discovery

> **Prerequisites**: Notion MCP, Exa MCP, Firecrawl CLI, Playwright (for NextPlay).
> This skill requires configuration. Copy `config/config.example.json` to `config/config.json` and fill in your values. See `docs/SETUP.md` for details.

Centralized pipeline for discovering, scoring, and tracking job opportunities.

**Sources**: AI Operators (biweekly), Ali Rohde Jobs (weekly), NextPlay (Playwright), Exa search (rotating queries), Manual URL drops.

**Output**: Notion Jobs Pipeline with fit scoring, linked to Company Pipeline and People Pipeline.

## Quick Start

- `/job-board` or `/job-board scan` — Run full pipeline
- `/job-board add <URL>` — Add a single job from URL
- `/job-board sources` — Show configured sources + last scrape info

---

## Notion Databases

- **Jobs Pipeline**: `collection://$CONFIG.notion.jobs_pipeline_id`
- **Company Pipeline**: `collection://$CONFIG.notion.company_pipeline_id`
- **People Pipeline**: `collection://$CONFIG.notion.people_pipeline_id`

### Jobs Pipeline Properties (use exact names)

| Property | Type | Notes |
|----------|------|-------|
| Job Title | Title | Role name |
| Company | Text | Company name |
| Location | Text | City/remote |
| Job URL | URL | Link to posting |
| Source | Select | AI Operators, Ali Rohde, NextPlay, Exa, Manual |
| Date Discovered | Date | Use expanded: `date:Date Discovered:start`, `date:Date Discovered:is_datetime` (0) |
| Date Posted | Date | Use expanded: `date:Date Posted:start`, `date:Date Posted:is_datetime` (0) |
| Company Stage | Select | Seed, Series A, Series B, Series C, Series D+, Late Stage, Unknown |
| Role Archetype | Select | CoS, Growth/GTM, Strategy & Ops, BizOps, Product/PM, Partnerships, Sales/AE, Other |
| Fit Score | Number | 0-10 |
| Fit Tier | Select | High, Medium, Low, Skip |
| Fit Notes | Text | Brief scoring reasoning |
| Comp Signal | Text | Salary range or inferred |
| Status | Select | New, Reviewing, Applied, Skipped, Archived |
| Company Pipeline | Relation | -> Company Pipeline |
| People Pipeline | Relation | -> People Pipeline |
| Active Contacts | Text | Populated from Company Pipeline's Active Contacts |
| Job ID | Auto-increment | Prefix JOB |

### Creating Pages

Use `notion-create-pages` with:
```json
{
  "parent": {"data_source_id": "$CONFIG.notion.jobs_pipeline_id"},
  "pages": [{
    "properties": {
      "Job Title": "Founding Growth Lead",
      "Company": "Sphere",
      "Location": "San Francisco, CA",
      "Job URL": "https://jobs.ashbyhq.com/sphere/...",
      "Source": "Manual",
      "date:Date Discovered:start": "2026-03-03",
      "date:Date Discovered:is_datetime": 0,
      "Company Stage": "Series A",
      "Role Archetype": "Growth/GTM",
      "Fit Score": 9,
      "Fit Tier": "High",
      "Fit Notes": "Exact role match, AI-adjacent fintech, Series A in SF, $220-260K",
      "Comp Signal": "$220,000-$260,000",
      "Status": "New",
      "Company Pipeline": "https://www.notion.so/{company-pipeline-page-id}",
      "People Pipeline": "[\"https://www.notion.so/contact_id1\", \"https://www.notion.so/contact_id2\"]",
      "Active Contacts": "Jane Doe (Head of Ops)"
    }
  }]
}
```

---

## State File

**Path**: `$CONFIG.paths.data_dir/job-board/state.json` (defaults to `~/.gtm-agent-os/job-board/state.json`)

Read at start of every run. Update at end. Tracks:
- `sources.{name}.last_edition` — last scraped edition per Substack
- `sources.{name}.last_scraped` — date of last scrape
- `sources.exa.query_rotation_index` — which query set to run next
- `total_jobs_logged` — running count
- `last_run` — date of last full scan
- `notion_data_source_id` — Jobs Pipeline data source ID

---

## Full Scan Workflow (`/job-board` or `/job-board scan`)

### Phase 0: Load State & Existing Data

1. Read state file from `$CONFIG.paths.data_dir/job-board/state.json`
2. Fetch existing Jobs Pipeline entries via `notion-fetch` on `collection://$CONFIG.notion.jobs_pipeline_id` — extract all Job URLs for dedup
3. Fetch Company Pipeline via `notion-fetch` on `collection://$CONFIG.notion.company_pipeline_id` — get company names, page URLs, and Active Contacts for cross-referencing
4. **Build People Pipeline coverage map**: Search People Pipeline (`collection://$CONFIG.notion.people_pipeline_id`) for contacts at all Company Pipeline companies + any other known target companies. Build a map of `company_name -> [contact_page_url1, contact_page_url2, ...]`. This map is reused in Phase 4 to set People Pipeline relations on every new job. Also build `company_name -> pipeline_page_url` map from step 3, and `company_name -> active_contacts_text` map from step 3.

### Phase 1: Discover & Scrape Sources

Run sources **in parallel** where possible.

#### 1a. Substack Sources (parallel per source)

**AI Operators** (`aioperators.substack.com`):
1. Scrape archive: `firecrawl scrape https://aioperators.substack.com/archive`
2. Parse markdown to find latest edition URL and title (pattern: `Vol. NNN`)
3. Compare against `state.sources.ai_operators.last_edition` — **skip if already scraped**
4. If new: `firecrawl scrape {edition_url}`
5. Parse jobs from markdown

**Ali Rohde Jobs** (`alirohdejobs.substack.com`):
1. Scrape archive: `firecrawl scrape https://alirohdejobs.substack.com/archive`
2. Parse for latest edition (pattern: `Edition NNN`)
3. Compare against state — skip if already scraped
4. If new: scrape and parse

**Parsing rules — AI Operators format:**
```
**CompanyName** (Stage, description, Location), [Job Title](url)
```
Extract: company name from bold, stage from parenthetical, title from link text, URL from link href, location from parenthetical.

**Parsing rules — Ali Rohde format:**
Jobs grouped under headers (Chief of Staff, BizOps, VC). Each job:
```
[Job Title, Company](url) (Industry, Stage) Location
```
Extract same fields. Note the category from the section header.

**IMPORTANT**: Both formats vary. Use flexible regex. Handle edge cases:
- Multiple roles at same company on one line
- Missing stage info (set "Unknown")
- Location sometimes before parenthetical, sometimes after
- Some entries have extra context text

#### 1b. NextPlay (parallel with substacks)

1. Run the NextPlay scraper: `node $CONFIG.paths.data_dir/nextplay-scraper.js` (or from the repo's `scripts/` directory)
2. Parse JSON output — array of `{title, company, location, url, comp, stage}`
3. If script fails or returns empty: log warning, continue with other sources
4. Compare against `state.sources.nextplay.last_scraped`

#### 1c. Exa Search (parallel with above)

Run 3-4 queries using `web_search_exa` MCP tool. **Rotate queries** based on `state.sources.exa.query_rotation_index`:

**Query Set A** (index 0):
- `"chief of staff" OR "head of growth" OR "GTM" AI startup San Francisco 2026`
- `"strategy and operations" OR "business operations" AI startup San Francisco 2026`

**Query Set B** (index 1):
- `site:ashbyhq.com OR site:lever.co "growth" OR "operations" OR "chief of staff" AI startup`
- `site:greenhouse.io OR site:rippling.com "GTM" OR "business operations" AI startup`

**Query Set C** (index 2):
- `Sequoia OR "a16z" OR "Lightspeed" portfolio company AI hiring operations growth 2026`
- `"YC" OR "Y Combinator" AI startup hiring "head of" OR "chief of staff" 2026`

**Query Set D** (index 3):
- `"chief of staff" OR "growth" OR "strategy" AI startup New York 2026`
- `"founding" OR "head of" growth operations AI startup NYC 2026`

Parameters for all: `num_results: 10`, lookback 14 days, `use_autoprompt: true`.

Increment `query_rotation_index` mod 4 after each run.

**Customization note**: Modify query sets above to match your target roles and locations.

From Exa results, extract:
- Title from page title or URL slug
- Company from domain or page content
- URL (the result URL)
- Any salary/stage info from snippets

### Phase 2: Normalize & Dedup

For **all** extracted jobs across all sources:

1. **Normalize company names**: strip Inc, Corp, Ltd, Co., lowercase for matching
2. **Dedup by Job URL**: if URL (normalized — strip trailing slashes, query params) already exists in Notion Jobs Pipeline -> **SKIP**
3. **Flag potential duplicates**: same company + similar role title but different URL -> still add, note "Also found via [other source]"
4. **Cross-reference Company Pipeline**: if company name matches a Company Pipeline entry, note the page URL for relation linking

### Phase 3: Score

**5-factor scoring system (max 10 points):**

#### Role Fit (0-3 points)

| Score | Criteria |
|-------|----------|
| 3 | Exact target: Chief of Staff, Growth Lead, Head of Growth, GTM Lead, Founding GTM, Strategy & Ops Lead |
| 2 | Adjacent: BizOps Manager, Product Manager, Partnerships Lead, Revenue Ops |
| 1 | Tangential: Sales Ops, Engagement Manager, New Verticals, Customer Success |
| 0 | Mismatch: Engineering, Design, VC Associate, HR, Legal, Data Science |

**Customization note**: Adjust the keyword lists above to match the user's target roles.

#### Seniority (0-3 points)

| Score | Criteria |
|-------|----------|
| 3 | Head, VP, Director, Founding, Principal, C-level |
| 2 | Lead, Senior, Manager, Staff |
| 1 | No level indicator in title (assume mid-level) |
| 0 | Junior, Entry, Associate, Intern, Analyst (unless "Senior Analyst") |

#### Company Quality (0-2 points)

| Score | Criteria |
|-------|----------|
| 2 | AI-native company + Series B+ + recognized brand or top-tier investors |
| 1 | AI-native + Series A, OR non-AI tech + Series B+, OR well-known company |
| 0 | Non-tech, healthcare, government, pre-seed, unknown |

#### Geography (0-1 point)

| Score | Criteria |
|-------|----------|
| 1 | Target city (e.g., San Francisco, NYC, Remote) |
| 0 | Other cities only, international only |

**Customization note**: Adjust target locations based on user's `$CONFIG.user.location`.

#### Comp Signal (0-1 point)

| Score | Criteria |
|-------|----------|
| 1 | Posting shows target comp+ base, OR Series B+ in target market |
| 0 | Below target, or no comp data and early stage |

**Fit Tier mapping:**
- **High**: 8-10 points
- **Medium**: 5-7 points
- **Low**: 3-4 points
- **Skip**: 0-2 points

**Write brief `Fit Notes`** for each job explaining the score.

### Phase 4: Log to Notion

For each new job (not duplicated):

1. **Company Pipeline auto-create (WITH DEDUP)**: Before creating the job, check if the company exists in Company Pipeline:

   **CRITICAL — ONE entry per company in Company Pipeline. Never create duplicates.**

   a. Search: `notion-search(query="{company}", data_source_url="collection://$CONFIG.notion.company_pipeline_id")`
   b. Check ALL search results — compare the `Company` (title) field **case-insensitively** against the target company name. A title match means the company EXISTS. Skip results with "[DUPLICATE" prefix.
   c. If found -> use the existing page URL for the "Company Pipeline" relation, and note the Active Contacts text. If the existing entry needs updates (new contacts, notes), UPDATE it — don't create a second entry.
   d. If genuinely NOT found -> create a new Company Pipeline entry via `notion-create-pages` with parent data_source_id `$CONFIG.notion.company_pipeline_id`:
      ```json
      {
        "Company": "Company Name",
        "Stage": "Researching",
        "Channel": "Cold Apply",
        "Priority": "Medium",
        "Next Action": "Research company + identify roles",
        "date:Next Action Date:start": "today + 3 days",
        "date:Next Action Date:is_datetime": 0
      }
      ```
      Then use the new page URL for the relation. **Cache page URLs** to avoid redundant searches within the same batch.

2. Create page via `notion-create-pages` with parent `{"data_source_id": "$CONFIG.notion.jobs_pipeline_id"}`
3. Set all properties using exact column names from schema above
4. **Set relations IN the create call** (not after):
   - Set `"Company Pipeline"` to the Company Pipeline page URL
   - If company has People Pipeline contacts -> set `"People Pipeline"` to JSON array of contact page URLs
   - If Company Pipeline entry has Active Contacts text -> set `"Active Contacts"` to the same text
5. Set `"Status"` to `"New"`

**Batch creates**: group up to 20 pages per `notion-create-pages` call for efficiency.

**CRITICAL**: Do NOT skip jobs scored "Low" or "Skip" — still log them to Notion. The user wants comprehensive tracking. Only skip jobs that are exact URL duplicates.

### Phase 5: Present Results

```
## JOB BOARD SCAN — [Date]
Sources scraped:
- AI Operators: [edition] ([N] jobs extracted)
- Ali Rohde: [edition] ([N] jobs extracted)
- NextPlay: [N] jobs extracted
- Exa: [N] queries / [N] results
Duplicates skipped: [N]
New jobs logged: [N]
New Company Pipeline entries created: [N]

### HIGH FIT (8-10)
| # | Company | Role | Score | Stage | Location | Source | Link |
|---|---------|------|-------|-------|----------|--------|------|
| 1 | ... | ... | 9/10 | Series B | SF | Ali Rohde | [Apply](url) |

### MEDIUM FIT (5-7)
| # | Company | Role | Score | Stage | Location | Source | Link |
|---|---------|------|-------|-------|----------|--------|------|

### LOW FIT & SKIPPED
[N] additional jobs logged to Notion — view in Jobs Pipeline
```

For HIGH FIT jobs: bold the row, include the URL for quick access.

### Phase 6: Update State

Update state file:
- `sources.ai_operators.last_edition`, `last_edition_url`, `last_scraped`
- `sources.ali_rohde.last_edition`, `last_edition_url`, `last_scraped`
- `sources.nextplay.last_scraped`
- `sources.exa.query_rotation_index` (increment mod 4)
- `sources.exa.last_scraped`
- `sources.exa.queries_run` — append `[date, query_set, result_count]`
- `total_jobs_logged` — increment
- `last_run` — today's date

---

## Manual Add Workflow (`/job-board add <URL>`)

1. **Scrape**: `firecrawl scrape <URL>`
2. **Extract**: Parse markdown for company, title, location, requirements, salary, description, company stage
3. **Score**: Apply same 5-factor system. With full JD text available, score more precisely
4. **Dedup**: Check if Job URL already exists in Notion Jobs Pipeline
5. **Company Pipeline auto-create**: Check if company exists in Company Pipeline:
   - Search Company Pipeline (`collection://$CONFIG.notion.company_pipeline_id`) for company name
   - If found -> use existing page URL, note Active Contacts text
   - If NOT found -> create new entry (Stage: Researching, Channel: Cold Apply, Priority: Medium), use new page URL
6. **Cross-reference People Pipeline**:
   - Search People Pipeline (`collection://$CONFIG.notion.people_pipeline_id`) for company name -> collect matching contact page URLs
7. **Create**: `notion-create-pages` with all properties **INCLUDING relations in the same call**:
   - Set `"People Pipeline"` to JSON array of People Pipeline contact page URLs
   - Set `"Company Pipeline"` to the Company Pipeline page URL
   - Set `"Active Contacts"` to the Company Pipeline entry's Active Contacts text (if any)
   - **Do NOT create the page first and link later** — include relations in the initial create call
8. **Present**:
```
## Added to Jobs Pipeline
**[Company]** — [Role Title] (Score: X/10, [Fit Tier])
Location: [X] | Stage: [X] | Comp: [X]
Fit notes: [reasoning]
Company Pipeline: [linked to existing / newly created]
People Pipeline: [N contacts linked / none found]
URL: [link]
```

---

## Sources Command (`/job-board sources`)

Read state file and present:

```
## Job Board Sources
| Source | Last Scraped | Last Edition | Cadence | Status |
|--------|-------------|-------------|---------|--------|
| AI Operators | [date] | Vol. [N] | Biweekly | [Active/Never scraped] |
| Ali Rohde | [date] | Edition [N] | Weekly | [Active/Never scraped] |
| NextPlay | [date] | — | On demand | [Active/Never scraped] |
| Exa | [date] | Query Set [X] | Rotating (4 sets) | [Active/Never scraped] |

Total jobs logged: [N]
Last full scan: [date]
```

---

## Adding New Sources

To add a new Substack or newsletter source:
1. User provides the archive URL
2. Add entry to state file under `sources` with:
   - `archive_url`: URL of the archive page
   - `last_edition`: null
   - `last_edition_url`: null
   - `last_scraped`: null
   - `cadence`: "weekly" or "biweekly"
3. Add parsing rules specific to the newsletter's format in this skill file

---

## Key Rules

1. **NEVER auto-apply** to any job — only log and score
2. **NEVER send emails or messages** without explicit user approval
3. **NEVER modify or delete** existing Notion entries during scan — only create new ones
4. **Always check dedup** by Job URL before creating pages
5. **Log ALL jobs** regardless of score — the user wants comprehensive tracking. Only skip exact URL duplicates
6. **Date format**: Always use expanded Notion date properties (`date:X:start`, `date:X:is_datetime`)
7. **Scoring**: Include brief reasoning in Fit Notes for every job
8. **State updates**: Always update state file at end of run, even if partial failure
9. **Error resilience**: If one source fails, continue with others. Log the error but don't abort the entire scan
10. **People Pipeline linking is mandatory**: Every job MUST have People Pipeline and Company Pipeline relations populated at creation time
11. **Company Pipeline auto-create (DEDUP CRITICAL)**: If a job's company doesn't exist in Company Pipeline, create it with Stage: Researching, Channel: Cold Apply, Priority: Medium. Cache page URLs within a batch to avoid redundant creates. **Always case-insensitive match on company name.** ONE entry per company — never create duplicates.
12. **Active Contacts propagation**: When creating a job, copy the Company Pipeline entry's Active Contacts text into the job's Active Contacts field.
