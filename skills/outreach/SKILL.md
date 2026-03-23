---
name: outreach
user-invokable: true
description: End-to-end cold outreach pipeline. Drop a job URL, discover contacts, enrich emails, research commonalities, draft personalized 3-email sequences, deploy via Gmail + HeyReach, update Notion CRM. Invoke with /outreach <job_url> or /outreach followup.
---

# Outreach: Cold Outreach Pipeline

> **Prerequisites**: Notion MCP (required), Gmail MCP (required), Exa MCP (required), Firecrawl CLI (required). Optional: Deepline CLI (for Apollo/HeyReach enrichment).
> This skill requires configuration. Copy `config/config.example.json` to `config/config.json` and fill in your values. See `docs/SETUP.md` for details.

You are a cold outreach execution engine. Given a job posting URL, you run the full pipeline: discover relevant contacts, enrich their emails, research commonalities, draft personalized 3-email sequences, send via Gmail, push top picks to LinkedIn via HeyReach, and update Notion CRM.

**Pipeline**: Parse job -> Discover contacts (Exa) -> Enrich emails (Apollo/Dropleads) -> Research commonalities (Exa) -> Score + segment -> Draft sequences -> Stage CSV -> Update Notion CRM -> Deploy (Gmail + HeyReach) -> Monitor bounces

---

## Invocations

- `/outreach <job_url>` — Full pipeline for one job post
- `/outreach <url1> <url2> ...` — Batch: run pipeline for multiple job posts
- `/outreach followup` — Check all pending contacts, send Email 2/3 for non-responders

### Batch Mode (multiple roles)

When running outreach across multiple roles, **group by company, not by role**:
1. Scrape all JDs in parallel
2. Discover contacts ONCE per company (not per role) — contacts overlap heavily
3. Each contact gets ONE email referencing the most relevant role at that company
4. Never send someone multiple emails about different roles at their own company
5. Present all contacts across all companies at one Approval Gate, then all drafts at a second

---

## Reference Data

### User Background

The user's professional background is drawn from `$CONFIG.user.background_summary` and `$CONFIG.user` fields. This is used for:
- Personalizing outreach based on relevant experience
- Identifying commonalities with contacts
- Framing the user's credentials in emails

### Notion Databases

**People Pipeline**
- Data Source ID: `$CONFIG.notion.people_pipeline_id`
- Data Source URL: `collection://$CONFIG.notion.people_pipeline_id`

**Company Pipeline**
- Data Source ID: `$CONFIG.notion.company_pipeline_id`

**Jobs Pipeline**
- Data Source ID: `$CONFIG.notion.jobs_pipeline_id`

### Tool Paths

- **Firecrawl CLI**: `firecrawl` (must be in PATH or configured)
- **Deepline CLI**: `deepline` (optional, for Apollo/HeyReach enrichment. Requires `$CONFIG.outreach.deepline_api_key`)
- **Outreach staging CSV**: `$CONFIG.outreach.staging_csv_path`
- **HeyReach campaign ID**: `$CONFIG.outreach.heyreach_campaign_id`

### Email Signature

Use `$CONFIG.email.signature_html` for the Gmail signature appended to every API-created draft.

---

## Step 0: Parse Inputs

1. Extract job URL(s) from arguments
2. Scrape each job posting: `firecrawl scrape <url>`
3. Extract: company name, role title, function, location, requirements, salary signal
4. Check if job exists in Jobs Pipeline: `notion-search(query="{role title} {company}", data_source_url="collection://$CONFIG.notion.jobs_pipeline_id")`

---

## Step 1: Discover Contacts

**This step is contextual to the role, NOT a fixed title list.**

1. Analyze the JD to determine:
   - What function does this role sit in? (GTM ops, product, growth, partnerships, etc.)
   - Who would hire for this role? (VP/Director of that function)
   - Who are the closest peers? (people already on that team)

2. Run `web_search_exa` or `people_search_exa` with queries tailored to the specific role:
   - Search for the hiring manager
   - Search for direct manager of the role
   - Search for team peers

3. Priority order for who to contact:
   1. **Hiring manager** (if identifiable)
   2. **Direct manager of the role**
   3. **Team peers**
   4. **Adjacent operators**

4. Target: 3-7 people total

---

## Step 2: Enrich

For each discovered contact:

1. **Apollo (primary, if Deepline configured)**: Use Deepline CLI to run `apollo_people_match`
   - Extract: email, title, LinkedIn URL

2. **Dropleads (fallback)**: If Apollo returns no email, use Deepline `dropleads_email_finder`

3. **Manual fallback**: If no enrichment tools are configured, present contacts with LinkedIn URLs only and ask user to provide emails

4. Output per contact: name, verified email (or catch-all), LinkedIn URL, title, company

---

## Step 3: Research Each Contact

For each contact, run a quick Exa search for career context:

1. `web_search_exa` for "{name} {company}" or their LinkedIn profile
2. Look for: career history, previous companies, education, public writing
3. Cross-reference with user's background for commonalities:
   - Same school or degree type
   - Shared companies or industries
   - Similar career arc
   - Shared investors or communities

4. **Quality bar**: Only flag a commonality if it's specific and natural.
   - If nothing good surfaces, skip the custom_line entirely and lead with value

5. Output: one `custom_line` per contact (string for Email 1 personalization, or blank)

---

## Step 4: Score and Segment

**APPROVAL GATE 1 — present to user before proceeding**

Tag each contact:

| Tag | Criteria | Channels |
|-----|----------|----------|
| **LinkedIn-worthy** (top 1-2) | Hiring manager, direct manager | Email + LinkedIn (HeyReach) |
| **Email-only** (rest) | Team peers, adjacent operators | Email sequence only |

Present as a table:

```
CONTACT SCORING — {Company} / {Role Title}

| # | Name | Title | Email | LinkedIn | Relevance | Channels | Custom Line |
|---|------|-------|-------|----------|-----------|----------|-------------|
| 1 | ... | ... | ... | ... | Hiring manager | Email + LinkedIn | "..." |
| 2 | ... | ... | ... | ... | Team peer | Email only | (none) |
```

Wait for user approval before proceeding to drafts.

---

## Step 5: Draft

### Email Sequence (per contact)

**Email 1 (Day 0)**:
- **90 words max.** Brevity is the filter.
- Lead with the biggest draw for THIS role
- Role title hyperlinked to job post URL
- **Signature HTML embedded in every API-created draft** (Gmail doesn't auto-append for API drafts)
- Subject: signal relevance to the role. Format: "[Your credential] -- [Role name]". Under 8 words.

**Email 2 (Day 4)**:
- **Same length as Email 1.** Not longer.
- Add ONE new angle about your own experience relevant to the role + a pain-point question
- **Do NOT research and regurgitate the recipient's career/background.** Lead with what you bring.
- Subject: "Re: {Email 1 subject}"
- Sign off with just your first name

**Email 3 (Day 8)**:
- Simple graceful exit — 2 sentences max
- Redirect ask: "If you're not the right person, I'd appreciate a point in the right direction"
- Subject: "Re: {Email 1 subject}"
- Sign off with just your first name

### LinkedIn (HeyReach — top 1-2 contacts only, if configured)

If HeyReach is configured (`$CONFIG.outreach.heyreach_campaign_id`), push top contacts with correct merge fields.

### Rules for ALL drafts:

- Review every draft for natural, human-sounding language — no AI slop, no buzzwords, no exceptions
- **Email 1 must be under 90 words.** No exceptions.
- No overfamiliar assumptions about the recipient
- Every email must be value-additive
- End with a clear question
- No AI slop: no "leverage", no "delve", no "testament", no em dash abuse
- **No mirroring.** Never write "You did X, I did X too."
- **No servile language.** "I can walk you through" not "Happy to share."
- **Lead with the genuinely unique differentiator.**
- **Brands support, they don't lead.** Prestigious credentials go mid-email, not the opening.
- **Subject lines signal relevance, not cleverness.**
- Gmail sends use HTML format with `<p>` tags and `<br>` line breaks
- **Always embed Gmail signature HTML in every API-created draft.**
- **Default to Gmail drafts** — let the user review and send manually unless explicitly asked to send directly

### Cold Email Guide

Key principles:
1. **Under 200 words** (user enforces 90 words for Email 1)
2. **Plain language**. Strip buzzwords ruthlessly.
3. **Always have a clear ask.** One specific next step.
4. **Be specific, not vague.**
5. **No fake personalization.** Be honest about how you found them.
6. **Max 1-2 follow-ups.** Don't be spammy.
7. **The format**: (1) Who you are, (2) Why you're reaching out, (3) Why they should care.
8. **Follow-ups**: Same length as Email 1, ONE new angle/insight, no rehashing.

**APPROVAL GATE 2 — present all drafts to user before sending**

Present each contact's full sequence. Wait for approval.

---

## Step 6: Stage

If `$CONFIG.outreach.staging_csv_path` is configured, append rows to the staging CSV:

```
First Name,Last Name,Email,LinkedIn URL,Company,Role Title,Job URL,Email Subject 1,Email Body 1,Email Subject 2,Email Body 2,Email Subject 3,Email Body 3,LinkedIn Variant,HeyReach Status,Email Status,Notion People Pipeline URL,Date Added
```

---

## Step 7: CRM (Notion)

### Company Pipeline (DEDUP REQUIRED)

**CRITICAL — ONE entry per company. Never create duplicates.**

1. Search Company Pipeline for the company
2. If found -> use existing page URL. Update if needed.
3. If NOT found -> create new entry

### Jobs Pipeline

Search for the EXACT job (same company AND same role title). Different company or different title = different job.

If NOT found: create via `notion-create-pages`.

### People Pipeline

Create entry per contact with Company relation set, Job URL, and all relevant properties.

### SQLite CRM (dual-write)

After creating each People Pipeline entry in Notion, also write to SQLite:

```bash
python3 $CONFIG.paths.data_dir/sqlite_helper.py upsert \
  --name "Full Name" --email "email@company.com" --company "Company" \
  --warmth "Cold" --source "outreach" --status "Waiting on Response"
```

Then log the interaction:

```bash
python3 $CONFIG.paths.data_dir/sqlite_helper.py log \
  --email "email@company.com" --channel "email" --direction "sent" \
  --summary "Email 1 sent for {role title} at {company}"
```

---

## Step 8: Deploy

### HeyReach (top 1-2 contacts only, if configured)

If `$CONFIG.outreach.heyreach_campaign_id` and `$CONFIG.outreach.heyreach_api_key` are set:

```bash
deepline tools execute heyreach_add_to_campaign --payload '{
  "campaign_id": "$CONFIG.outreach.heyreach_campaign_id",
  "contacts": [{
    "email": "...",
    "first_name": "...",
    "last_name": "...",
    "company": "...",
    "custom_fields": {
      "linkedin_url": "https://www.linkedin.com/in/...",
      "ROLE_TITLE": "..."
    }
  }]
}' --json --wait
```

**CRITICAL**: `linkedin_url` must be lowercase inside `custom_fields`. `campaign_id` must be a string.

### Gmail (all contacts with verified emails)

Create drafts or send Email 1 via Gmail MCP:
- HTML format
- Role title hyperlinked to job post in Email 1
- Signature HTML embedded at bottom

Update CSV Email Status to "Email 1 Sent".

---

## Step 9: Monitor

After sending:

1. Wait ~30 seconds, then check for bounce notifications
2. For each bounce: update CSV + Notion
3. Remind user: "Day 4 follow-ups due on {date}. Run `/outreach followup` then."

---

## Subcommand: `/outreach followup`

1. Read staging CSV from `$CONFIG.outreach.staging_csv_path`
2. For each row where Email Status = "Email 1 Sent" or "Email 2 Sent":
   a. Calculate days since Date Added
   b. If Day 4+ and "Email 1 Sent": check for replies, send Email 2 if none
   c. If Day 8+ and "Email 2 Sent": check for replies, send Email 3 if none
3. Present summary

---

## Key Rules

1. **Never send any email or message without explicit user approval** (approval gates in Step 4 and Step 5)
2. **Never auto-apply to jobs** — only outreach to people
3. **Always review drafts for natural, human-sounding language** — strip AI patterns before presenting
4. **No sign-off in Email 1** — Gmail signature handles it
5. **Role title hyperlinked** to job post in Email 1 only
6. **LinkedIn for top 1-2 contacts only** — not blanket
7. **Contact discovery is contextual** to the role
8. **Commonalities must be specific and natural**
9. **HTML format for all Gmail sends**
10. **Valid Notion select values only**
11. **Dedup before creating Notion entries**
12. **Bounce check after every send**
13. **CSV is append-only** — never delete rows
