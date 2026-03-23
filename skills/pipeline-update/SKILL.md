---
name: pipeline-update
user-invokable: true
description: Comprehensive daily pipeline scan. Dynamically builds company/contact lists from Notion + SQLite, scans Gmail (all tracked domains + broad keyword discovery), WhatsApp (recent chats + keyword sweep + groups), Granola, Google Calendar, and Apple Calendar (60-day window). Auto-creates contacts/companies, updates all three Notion databases, generates digest.
---

# Pipeline Update: Daily Pipeline Digest

> **Prerequisites**: Notion MCP (required), Gmail MCP (required). Optional: WhatsApp MCP, Granola MCP, Google Calendar MCP.
> This skill requires configuration. Copy `config/config.example.json` to `config/config.json` and fill in your values. See `docs/SETUP.md` for details.

You are a pipeline manager. Your job is to comprehensively scan ALL available data sources, update the three Notion pipeline databases, and generate a daily digest. The scan must be dynamic and self-maintaining — no hardcoded company lists or contact lists.

## Notion Databases

### Company Pipeline
- **Data Source ID**: $CONFIG.notion.company_pipeline_id
- **Schema**: Company (title), Stage (select), Priority (select), Channel (select), Active Contacts (text), Next Action (text), Next Action Date (date), Notes (text), People Pipeline (relation), Job Title (relation)
- **Stage options**: Researching, Ready to Apply, Applied, Referral Sent, Interviewing, Offer, Rejected, On Hold

### People Pipeline
- **Data Source ID**: $CONFIG.notion.people_pipeline_id
- **Schema**: Name (title), Company (relation->Company Pipeline), Email, LinkedIn, Designation, Contact Type, Contact Channel, Warmth, Last Contact Date, Next Follow-up, Follow-up Action, Source, Status, Notes, Job URL, Job Title (relation->Jobs Pipeline), CRM ID

### Jobs Pipeline
- **Data Source ID**: $CONFIG.notion.jobs_pipeline_id
- **Schema**: Job Title (title), Company (text), Company Pipeline (relation), People Pipeline (relation), Active Contacts (text), Location, Role Archetype, Company Stage, Status, Fit Score, Fit Tier, Fit Notes, Comp Signal, Source, Job URL, Date Posted, Date Discovered, Job ID

---

## Step 0: Build Dynamic Scan Registry

Before scanning anything, build a complete picture of what to scan. This replaces all hardcoded lists.

### 0a. Fetch Company Pipeline

Use the Notion fetch tool to read all entries:
- `notion-fetch(id="collection://$CONFIG.notion.company_pipeline_id")`
- Record every company: name, stage, priority, next action, next action date, active contacts, notes, page URL
- Build a `company_map`: `{company_name -> {stage, priority, next_action_date, page_url, notes, active_contacts}}`

### 0b. Fetch People Pipeline

- `notion-fetch(id="collection://$CONFIG.notion.people_pipeline_id")`
- Record every contact: name, email, company relation, warmth, status, contact channel, last contact date
- Build `known_emails`: set of all email addresses (for dedup)
- Build `whatsapp_contacts`: list of contacts where Contact Channel includes "WhatsApp"

### 0c. Extract company domains from contact emails

For every contact with an email:
1. Extract domain (everything after `@`)
2. Filter out personal/generic domains: `gmail.com, outlook.com, hotmail.com, yahoo.com, icloud.com, me.com, live.com, googlemail.com, protonmail.com, proton.me, aol.com`
3. Filter out edu domains UNLESS they match a known recruiter contact
4. Build `domain_map`: `{domain -> company_name}`

### 0d. Supplement with SQLite CRM domains (if SQLite helper is available)

Run:
```bash
python3 $CONFIG.paths.data_dir/sqlite_helper.py query --sql "SELECT DISTINCT SUBSTR(email, INSTR(email, '@')+1) as domain, company FROM contacts WHERE email IS NOT NULL AND email != ''"
```
Merge any domains not already in the Notion-derived `domain_map`.

### 0e. Final scan registry

Combine into:
- `active_domains`: all company email domains to search Gmail
- `company_map`: company name -> Notion page URL + metadata
- `known_emails`: all known contact emails for dedup
- `whatsapp_contacts`: contacts to check on WhatsApp
- `domain_map`: domain -> company name for classifying email senders

---

## Step 1: Gmail Scan (Dynamic + Discovery)

Two parallel tracks: known-company scanning and new-opportunity detection. Run all Gmail searches in parallel where possible.

### 1a. Known-company domain searches

Batch `active_domains` into OR queries (5-6 domains per query) to minimize API calls:
```
from:(mercor.com OR glean.com OR anthropic.com OR apple.com OR google.com) newer_than:7d
```
(continue for all domains)

Run 3-4 parallel Gmail search calls. For each result:
- Read the email if the snippet looks recruiting-relevant
- Skip noise: sender contains "noreply@", "notifications@", "marketing@", "newsletter@", "do_not_reply@"
- Skip receipts, subscription renewals, product announcements, calendar notification emails
- Extract: sender name, sender email, subject, date, brief summary of recruiting-relevant content

### 1b. New opportunity detection (broad keyword searches)

Run these in parallel to discover companies NOT yet in the pipeline:
```
subject:(interview OR screening OR "phone screen") newer_than:7d
subject:(application OR applied OR "thank you for applying") newer_than:7d
subject:(referral OR introduction OR intro) newer_than:7d -category:promotions
subject:(offer OR compensation OR "next steps") newer_than:7d
subject:(role OR position OR opportunity) newer_than:7d -category:promotions -category:social
from:(recruiter OR talent OR hiring OR careers) newer_than:14d
```

For each result:
- Check if sender domain is in `domain_map`
  - If YES: merge with known-company results (dedup by message ID)
  - If NO: this is a **new opportunity signal**. Read the full email to determine if genuinely recruiting-related vs. marketing/spam
- Extract company name from email domain, signature, or body

### 1c. Classify all Gmail results

Dedup by message ID, then classify each:
- `known_company_update`: from a tracked domain in `domain_map`
- `new_company_signal`: from untracked domain, confirmed as recruiting-related after reading
- `noise`: marketing, receipts, personal — discard

---

## Step 2: WhatsApp Scan (if WhatsApp MCP available)

Three-pronged approach to maximize coverage.

### 2a. Recently active chats

- `list_chats(sort_by="last_active", limit=30)` — get the 30 most recently active conversations
- For each chat, check if the chat name or contact matches:
  - Any company name in `company_map`
  - Any contact name in `whatsapp_contacts`
  - Any recruiting-relevant keyword in the chat name
- For matches: `list_messages(chat_jid="{jid}", after="{7_days_ago_ISO}", limit=20)`

### 2b. Keyword search across ALL chats

Search for recruiting keywords across the entire message database:
```
list_messages(query="interview", after="{7_days_ago_ISO}", limit=20)
list_messages(query="recruiter", after="{7_days_ago_ISO}", limit=20)
list_messages(query="offer", after="{7_days_ago_ISO}", limit=20)
list_messages(query="referral", after="{7_days_ago_ISO}", limit=20)
list_messages(query="hiring", after="{7_days_ago_ISO}", limit=20)
list_messages(query="role", after="{7_days_ago_ISO}", limit=20)
```

Dedup results by message ID across keyword searches.

### 2c. Group chat discovery

Find relevant group chats and search for recruiting keywords within them.

### 2d. Media awareness

When search results include media messages (images, voice notes, documents):
- **Always download and read images** — key details like boarding passes, screenshots, interview confirmations, offer letters are often shared as images
- Use `download_media(message_id, chat_jid)` then read the file

---

## Step 3: Calendar Scan (if Calendar MCP available)

Scan 30 days back + 30 days forward to catch both past interviews and upcoming events.

### Apple Calendar (macOS)
```
osascript -e 'tell application "Calendar"
    set today to current date
    set startDate to today - (30 * days)
    set endDate to today + (30 * days)
    set output to ""
    repeat with c in calendars
        set evts to (every event of c whose start date >= startDate and start date <= endDate)
        repeat with e in evts
            set output to output & (name of c) & " | " & (summary of e) & " | " & (start date of e) & " | " & (end date of e) & linefeed
        end repeat
    end repeat
    return output
end tell'
```

### Google Calendar
- `list-events(calendarId="$CONFIG.calendar.primary_calendar_id", timeMin="{today_ISO}", timeMax="{7_days_forward_ISO}", timeZone="$CONFIG.calendar.timezone")`

Post-processing:
1. **Filter for recruiting-relevant events**: match event summaries against keywords (interview, screen, chat, recruiter, hiring, coffee, networking, intro, 1:1, behavioral, case study, panel) and company names from `company_map`
2. **Categorize**: Past events inform stage updates, upcoming events go into digest
3. **Cross-reference** Apple Calendar and Google Calendar to avoid duplicates

---

## Step 4: Granola (if available)

- `query_granola_meetings(query="recruiting interviews pipeline companies job opportunities in the last 7 days")`
- Extract: meeting summaries, action items, key decisions, compensation details, next steps
- Match meetings to companies in `company_map`

---

## Step 5: Cross-reference and identify changes

Compare the scan results (Steps 1-4) against the current pipeline state (Step 0).

### 5a. Stage change detection
For each company in `company_map`:
- Got a response to application -> move to "Interviewing" (if currently "Applied")
- Interview scheduled or happened -> at least "Interviewing"
- Referral confirmed by the company -> "Referral Sent"
- Offer email received -> "Offer"
- Rejection email received -> "Rejected"

### 5b. Overdue action detection
- Check every company where `next_action_date < today`
- Include ALL companies in this check

### 5b-verify. Action completion verification

Before flagging any overdue item, verify whether the action was already completed:

1. **"Send email/resume/follow-up" actions**: Search Gmail sent folder
2. **"Send WhatsApp message" actions**: Check WhatsApp
3. **"Schedule/book call" actions**: Check Google Calendar
4. **"Apply" actions**: Search Gmail for application confirmations

**For COMPLETED actions:**
- Do NOT flag as overdue in the digest
- Queue a Notion update: clear the old Next Action, set a sensible follow-up

**For genuinely INCOMPLETE actions:**
- Flag as overdue in the digest as usual

### 5c. New contact detection
For every email sender or WhatsApp contact found in Steps 1-2 that is NOT in `known_emails`:
1. Classify as professional (see Step 6b rules below)
2. If professional -> prepare for auto-creation

### 5d. New company detection
For every `new_company_signal` from Step 1b or new WhatsApp conversation:
- Extract company name from domain, email signature, or message body
- Check against `company_map`
- If not found -> prepare for auto-creation

### 5e. Activity updates for existing contacts
For every scan result that matches an existing contact:
- Note the interaction date, channel, and summary
- Prepare updates: Last Contact Date, Notes append, Warmth upgrade if needed

---

## Step 6: Auto-Create and Update Notion

### 6a. Create new Company Pipeline entries (WITH DEDUP)

**CRITICAL — Company Pipeline must have exactly ONE entry per company. Never create duplicates.**

For each new company detected:
1. **Case-insensitive dedup check**: `notion-search(query="{company}", data_source_url="collection://$CONFIG.notion.company_pipeline_id")`
2. If the company ALREADY EXISTS: use the existing page URL. Update it if needed — never create a second entry.
3. If genuinely NOT found: create new entry with Stage: Researching, Priority: Medium, Channel: inferred.

### 6b. Create new People Pipeline entries

When scan reveals professional correspondence with someone NOT in `known_emails`:

**Professional classification** — must match at least one:
- FROM a known company domain (in `domain_map`)
- Subject contains: interview, role, position, application, intro, referral, connect, opportunity, networking, coffee chat
- Thread involves scheduling, follow-up, or recruiting coordination
- EXCLUDE: marketing emails, receipts, newsletters, calendar notifications, personal/social emails

**Dedup check**:
- Search by email: `notion-search(query="{email}", data_source_url="collection://$CONFIG.notion.people_pipeline_id")`
- If not found, search by name

**If NOT found -> create** with Company relation set.

**If found -> update existing entry**.

### 6c. Update existing Company Pipeline entries

For each company with new activity:
- Update Stage if warranted
- Append to Notes — NEVER delete existing notes
- Update Next Action / Next Action Date
- Update Active Contacts if new contacts were discovered

### 6d. Propagate Active Contacts to Jobs Pipeline

When updating a Company Pipeline entry's "Active Contacts" field:
1. Check if the company has linked jobs in the "Job Title" relation
2. For each linked Jobs Pipeline entry, update its "Active Contacts" text field to match

### 6e. SQLite dual-write

After every Notion People Pipeline create or update, sync to SQLite:

```bash
python3 $CONFIG.paths.data_dir/sqlite_helper.py upsert \
  --name "Name" --email "email" --company "Company" \
  --warmth "Warm" --source "gmail" --status "Active" \
  --last_contact_date "YYYY-MM-DD"
```

### 6f. Rate limit handling

- If a Notion API call returns a rate limit error (429), wait 2 seconds and retry once
- Batch Notion searches where possible
- Use cached page URLs from Step 0 to minimize redundant Notion lookups
- If persistent rate limits, process the most critical updates first

---

## Step 7: Generate digest

Format the digest as a compact, scannable message. One line per item, no paragraphs.

### Template

```
*Pipeline Digest — [Day], [Date]*

*OVERDUE:*
[priority tag] *Company* — action (was due [date])
(omit section if none — items auto-verified as completed are excluded)

*AUTO-RESOLVED:*
- *Company* — [action] done via [channel] on [date], next: [new action by new date]
(omit section if none)

*TODAY:*
[priority tag] *Company* — action
(omit section if none)

*THIS WEEK:*
_High priority_
[date] *Company* — action

_Medium priority_
[date] *Company* — action
(omit any tier with no items)

*UPDATES:*
- *Company* — what changed (source)
(only items with actual new activity)

*NEW CONTACTS:*
- *Name* at *Company* — auto-added from Gmail/WhatsApp
(omit if none)

*NEW OPPORTUNITIES:*
- *Company* — how discovered
(omit if none)

*[count] active:* [Interviewing: N] [Referral Sent: N] [Applied: N] [Researching: N]
```

---

## Step 8: Present the digest

Present the digest to the user. If WhatsApp MCP is available and `$CONFIG.whatsapp.digest_chat_jid` is configured, offer to send it as a WhatsApp message to the configured chat.

**NEVER send any message without the user explicitly saying to send it.**

---

## Important rules

- NEVER send any message without the user explicitly saying to send it
- Skip marketing emails, receipts, calendar notifications, and other non-recruiting noise
- When updating Notion, preserve existing notes — append, don't overwrite
- If no changes are found for a company, don't touch that row
- Flag any company where Next Action Date is overdue in the digest
- Keep the digest concise — one line per item, no paragraphs
- Ensure all outreach drafts use natural, human-sounding language (avoid AI-sounding patterns) but do NOT rewrite the digest
- Auto-create People Pipeline entries and Company Pipeline entries for new professional contacts — but NEVER create duplicate Company Pipeline entries
- Report new entries in the digest under "NEW CONTACTS" and new companies under "NEW OPPORTUNITIES"
- Graceful degradation: if WhatsApp, Granola, or Calendar MCP is not available, skip those steps and note in the output
