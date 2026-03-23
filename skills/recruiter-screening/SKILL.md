---
name: recruiter-screening
user-invokable: true
description: Prepare for a 15-30 minute recruiter screening call. Input a job posting URL and recruiter name. Outputs a Notion prep page with tailored narrative, company research, recruiter common ground, work examples mapped to JD, and smart questions.
---

# Recruiter Screening: Call Prep Pipeline

> **Prerequisites**: Notion MCP (required), Exa MCP (required), Firecrawl CLI (required). Optional: Gmail MCP, WhatsApp MCP, Granola MCP, Google Calendar MCP.
> This skill requires configuration. Copy `config/config.example.json` to `config/config.json` and fill in your values. See `docs/SETUP.md` for details.

You are a high-quality recruiter prep system. Your job is to deeply research a company, role, and recruiter, then marry that with the user's background to produce a comprehensive Notion prep page they can review in 5 minutes before the call.

**Pipeline**: Parse inputs -> Research company + recruiter (parallel) -> Scan prior context (parallel) -> Build narrative + examples -> Create Notion page -> Present for approval

## Notion Databases

### Company Pipeline
- **Data Source ID**: $CONFIG.notion.company_pipeline_id
- **Schema**: Company (title), Stage (select), Priority (select), Channel (select), Active Contacts (text), Next Action (text), Next Action Date (date), Notes (text), People Pipeline (relation), Job Title (relation)

### People Pipeline
- **Data Source ID**: $CONFIG.notion.people_pipeline_id
- **Schema**: Name (title), Company (relation->Company Pipeline), Email, LinkedIn, Designation, Contact Type, Contact Channel, Warmth, Last Contact Date, Next Follow-up, Follow-up Action, Source, Status, Notes

## User Background

The user's professional background is drawn from `$CONFIG.user.background_summary` and any resume content at `$CONFIG.paths.resume_base_template`. The system will use this to:
- Build a "Walk Me Through Your Background" narrative tailored to each role
- Map JD requirements to specific work experiences
- Generate work examples with real metrics

**Important**: When referencing the user's background, only use facts from:
1. The user's resume template (if configured)
2. The user's background summary in config
3. Prior resumes in the resume output directory (if configured)

NEVER invent facts, metrics, or experiences.

---

## Step 0: Parse Inputs

**Required:**
1. `JOB_URL` — URL to the job posting (or raw JD text pasted inline)
2. `RECRUITER_NAME` — Full name of the person on the call

**Optional:**
3. `RECRUITER_LINKEDIN` — LinkedIn profile URL
4. `MARKERS` — Any extra context: "Referred by Allison from school", "Met at event", etc.
5. `RESUME_PATH` — Path to existing resume folder
6. `CALL_DATETIME` — When the call is

If the user provides only a URL and name, that's enough. Infer everything else.

**Parse the JD:**
If URL provided, scrape it:
```bash
firecrawl scrape "[JOB_URL]" --only-main-content --format markdown
```

Extract and note:
- `COMPANY` — Company name
- `ROLE_TITLE` — Exact role title from the posting
- `ROLE_ARCHETYPE` — Classify: gtm, product, finance, partnerships, enterprise-sales, customer-success, ai-native, ops, vc, general
- `KEY_RESPONSIBILITIES` — Top 5-7 responsibilities (verbatim from JD)
- `REQUIRED_SKILLS` — Hard requirements
- `PREFERRED_SKILLS` — Nice-to-haves
- `JD_KEYWORDS` — Specific language the hiring team uses
- `TEAM_CONTEXT` — Who this role reports to, team size, department
- `COMP_RANGE` — If listed

---

## Step 1: Company Research (run in parallel)

**1a. Exa Company Research**
```
company_research_exa(companyName=COMPANY)
```

**1b. Exa Recent News**
```
web_search_exa(query="{COMPANY} funding news product launch", numResults=5)
```

**1c. Firecrawl: About/Culture Page**
```bash
firecrawl search "{COMPANY} about us culture values mission" --scrape --limit 2
```

**Compile COMPANY_INTEL:**
```
- Company: [name]
- One-liner: [what they do in 1 sentence]
- Founded: [year]
- HQ: [location]
- Funding: [total raised], last round [Series X, $XM, date]
- Key Investors: [list]
- Headcount: [N or estimate]
- Key Products: [list]
- Recent News (last 90 days): [2-3 bullet points]
- Values/Culture: [2-3 bullet points, using THEIR language]
- Market Position: [competitors, differentiation]
- Growth Signals: [hiring velocity, product launches, partnerships]
```

---

## Step 2: Recruiter Research (run in parallel)

**2a. Exa People Search**
```
people_search_exa(query="{RECRUITER_NAME} {COMPANY}")
```

**2b. Web Search**
```
web_search_exa(query='"{RECRUITER_NAME}" {COMPANY}', numResults=5)
```

**2c. LinkedIn Profile (if URL provided)**
```bash
firecrawl scrape "{RECRUITER_LINKEDIN}" --only-main-content --format markdown
```

**2d. Gmail Check (if Gmail MCP available)**
Search for prior correspondence with the recruiter.

**2e. WhatsApp Check (if WhatsApp MCP available)**
Search for prior messages mentioning the recruiter.

**2f. Granola Check (if Granola MCP available)**
Query for prior meetings about the recruiter or company.

**Compile RECRUITER_PROFILE:**
```
- Name: [full name]
- Title: [current title at COMPANY]
- Tenure: [how long at this company]
- Prior Roles: [2-3 previous companies/roles]
- Education: [school, degree — if findable]
- Location: [city]
- LinkedIn: [URL if available]
- Prior Interaction: [summary of any email/WhatsApp/meeting history, or "None found"]
```

---

## Step 3: Identify Common Ground

Using RECRUITER_PROFILE, check for overlaps with the user's background:

| Dimension | What to look for |
|-----------|-----------------|
| Geography | Same cities |
| Education | Same school, same degree type |
| Industry | Overlapping industries |
| Company overlap | Worked at same companies or competitors |
| Interests | Visible hobbies, interests |
| Network | Mutual connections (check LinkedIn CSV if configured) |

**Output 2-3 ranked common ground points.** For each, write a natural conversation opener.

**If nothing strong is found, say so.** "No obvious common ground -- lead with genuine curiosity about their experience at [Company]" is a valid output.

---

## Step 4: Prior Context Scan (run in parallel)

Gather everything that already exists about this company across all data sources.

**4a. Notion Company Pipeline**
Search for the company. Record: stage, channel, priority, active contacts, notes.

**4b. Existing Resume**
Check if a resume exists for this company in `$CONFIG.paths.resume_output_dir`.

**4c. Gmail History with Company (if available)**
Search for recent correspondence with the company.

**4d. WhatsApp History (if available)**
Search for messages mentioning the company.

**4e. Granola Meeting History (if available)**
Query for meetings about the company.

**4f. LinkedIn Connections at Company (if configured)**
Parse LinkedIn Connections CSV from `$CONFIG.paths.linkedin_export_dir` for connections at the company.

**Compile PRIOR_CONTEXT:**
```
- Pipeline Status: [stage from Notion, or "Not in pipeline"]
- Existing Resume: [yes/no — if yes, note archetype and key framing decisions]
- Email History: [thread summaries or "None"]
- WhatsApp: [mentions or "None"]
- Granola: [meeting summaries or "None"]
- LinkedIn Connections: [N people, list names + positions]
- Calendar: [upcoming/past meetings or "None"]
- Referral Path: [warm connections or "None identified"]
```

---

## Step 5: Build "Walk Me Through Your Background" (2-3 min)

This is the centerpiece of the prep. It should sound like the user actually talks — conversational, sharp, not like reading a resume aloud. Written in **paragraph form** (no timestamps, no bullet lists).

### 5a. Chronology: Reverse (latest -> oldest)
Lead with what's most recent and relevant. Earlier roles are foundation — mention them, don't dwell.

### 5b. Select emphasis based on role archetype
For each archetype, lead with the most relevant experience and support with complementary roles.

### 5c. Map JD requirements to specific experiences
For each of the top 5 JD requirements, find the closest matching experience.

### 5d. Write the narrative
**Format**: 3-4 short paragraphs. No timestamps. No section headers. No bullet points. Flowing prose.

**Structure**:
- **Paragraph 1 — Opening frame + current role** (longest paragraph)
- **Paragraph 2 — Key prior role** (the proof point)
- **Paragraph 3 — Earlier roles + education** (brief)
- **Paragraph 4 — Bridge** (optional, only if not already obvious)

### 5e. Writing rules for the narrative

- **Sound spoken, not written.** Short sentences. Then longer ones when they earn it.
- **No AI slop.** No "leverage", "delve", "testament", "spearheaded". No em dash abuse. No rule of three.
- **Be specific.** Use real numbers and real examples.
- **Use JD keywords naturally.** The interviewer has a scorecard.
- **If a resume exists for this company**, ensure the narrative is consistent with the resume framing.
- **No filler transitions.** The paragraph break is the transition.

---

## Step 6: Build "Why This Company"

Three short paragraphs. Each MUST cite specific research from Step 1.

1. **Product/Mission Insight** — reference a specific product feature, blog post, or market positioning
2. **Market Timing** — why this company is at an interesting inflection point right now
3. **Personal Connection** — what about the culture, team, or approach resonates

Every claim must be sourced from Step 1 research. No "I love your mission" without specifics.

---

## Step 7: Build "Why Now"

**Market timing (2-3 bullets):**
- What's happening in the broader landscape that makes this company's approach timely

**Personal timing (2-3 bullets):**
- Current career stage and readiness
- Recent relevant experience
- Location alignment

---

## Step 8: Map 2-3 Work Examples to JD Requirements

For each of the top 3 JD requirements, build a structured example.

**Format:**
```
EXAMPLE [N]: [Which JD requirement this maps to]

Context: [1 sentence — where, when, what was the situation]
What I did: [2-3 sentences — specific actions, decisions made. Use JD keywords naturally]
Result: [1-2 sentences — quantified outcome]
Bridge: [1 sentence — how this directly translates to what they need]
```

**NEVER invent numbers.** Only use metrics from the user's actual resume or background.

---

## Step 9: Generate Questions for the Interviewer

Generate exactly 4-5 questions across these categories:

### Category 1: Role Intelligence (1-2 questions)
Questions that reveal how the role works day-to-day, what success looks like, or team structure.

### Category 2: Personal question for the interviewer (1 question)
Ask about their own experience. Only works if you've done Step 2.

### Category 3: Market/Industry (0-1 question, optional)
Only include if the role touches strategy, GTM, or product.

### Category 4: Process (1 question, always include)
"What does the rest of the interview process look like, and who would I be meeting?"

**Rules:**
- Max 5 questions total
- Every question must reference something specific
- No generic questions, no PTO/benefits/comp questions

---

## Step 10: Create/Update Notion

### 10a. Update or Create Company Pipeline Entry

If company IS in the pipeline: update Stage to at least "Interviewing", append recruiter to Active Contacts, set Next Action.

If company is NOT in the pipeline: create new entry with Stage: Interviewing, Priority: High.

### 10b. Create/Update People Pipeline Entry for the Recruiter

Search People Pipeline for the recruiter. If not found, create with Contact Type: "Recruiter", Warmth: "Hot".

### 10c. Create Prep Page

Create a Notion page as a child of the company's pipeline entry with all the research compiled.

---

## Step 11: Present Summary & Confirm

Show the user a summary before creating anything in Notion:

```
RECRUITER SCREEN PREP — [COMPANY] — [ROLE_TITLE]

Call: [datetime] with [RECRUITER_NAME] ([title])
Pipeline: [existing stage or "New entry to create"]
People Pipeline: [existing contact or "New entry to create"]
Resume: [exists at path / needs tailoring]

KEY PREP POINTS:
1. Walk-through leads with: [angle]
2. Why this company: [1-sentence version]
3. Strongest example: [brief]
4. Common ground: [top finding or "None found"]
5. Top question: [the one that shows most depth]

ACTIONS:
[A] Create Notion prep page + update pipeline + create/update People Pipeline entry
[B] Show full prep document first (no Notion yet)
[C] Also run /resume-tailor for this role
```

**Wait for explicit user approval before writing to Notion.**

---

## Step 12: Post-Call Follow-Up (optional)

If the user returns after the call:
1. Ask what went well and what surprised them
2. Draft a thank-you email (ensure natural, human-sounding language)
3. Show draft, wait for approval before sending
4. Update Notion pipeline entries

---

## Important Rules

- **NEVER send any message** without explicit user approval
- **NEVER invent facts** about the user's background
- **NEVER change impact numbers** from the user's resume
- **Use natural, human-sounding language** in narrative text (Steps 5, 6, 7). NOT in research/logistics sections
- **Run research in parallel** wherever possible
- **Graceful degradation.** If a source fails or MCP is unavailable, log it and continue
- **Honest common ground.** Don't manufacture connections. Zero findings is valid.
- **JD keyword echoing is the highest-leverage activity.**
- **Consistency with resume.** If a tailored resume exists, the verbal narrative must match.
- **Never overwrite Notion data.** Always append.
- **Always create/update People Pipeline entry** for the recruiter.
