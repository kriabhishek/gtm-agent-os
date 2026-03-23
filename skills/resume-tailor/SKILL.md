---
name: resume-tailor
user-invokable: true
description: |
  Tailor a resume for a specific job description. Drop a JD (text or URL) and get a
  fully formatted DOCX resume with narrative reframed for the role while preserving all
  core facts and impact numbers.

  USE FOR:
  - Tailoring resume to a new job posting
  - Generating a role-specific DOCX from the base template
  - Adjusting bullet framing, skills section, and experience selection for a specific role

allowed-tools:
  - Bash(python3 *)
  - Bash(firecrawl *)
  - Read
  - Glob
  - Grep
---

# Resume Tailor

> **Prerequisites**: python-docx (`pip install python-docx`), Firecrawl CLI (for URL scraping).
> This skill requires configuration. Copy `config/config.example.json` to `config/config.json` and fill in your values. See `docs/SETUP.md` for details.

Generate a role-specific, perfectly formatted DOCX resume from a job description.

## Quick Start

User provides one of:
- Raw job description text
- URL to a job posting (use Firecrawl to scrape it)
- Company name + role title (use Firecrawl to search for the posting)

Output: A tailored `.docx` file saved to `$CONFIG.paths.resume_output_dir/[Company]/[User]_Resume_[Company].docx`

---

## Step 1: Parse the Job Description

Extract and note:
1. **Company name** and **role title**
2. **Key responsibilities** — what the person will do day-to-day
3. **Required skills/experience** — hard requirements
4. **Preferred/bonus qualifications** — nice-to-haves
5. **Keywords and phrases** — language the hiring team uses (these should appear in the resume)
6. **Role archetype** — classify as one of:
   - `gtm` — GTM, growth, revenue, sales strategy
   - `product` — product management, product strategy, roadmap
   - `finance` — FP&A, strategic finance, business operations with financial lens
   - `partnerships` — BD, channel, alliances, ecosystem
   - `enterprise-sales` — complex sales, enterprise accounts, solutions
   - `customer-success` — post-sales, adoption, value realization, agent success
   - `ai-native` — AI product, AI deployment, agent building, voice AI
   - `ops` — chief of staff, BizOps, strategy & operations
   - `vc` — venture capital, investing, portfolio support
   - `general` — fallback for roles that don't fit neatly

If the JD is a URL, scrape it first:
```bash
firecrawl scrape "[URL]" --format markdown
```

## Step 2: Scan Existing Resumes for Best-Match Content

Search `$CONFIG.paths.resume_output_dir` for the most relevant prior resumes. Prioritize:
1. **Most recent resumes** — these reflect the latest framing
2. **Same archetype** — roles in the same category
3. **Same company** if a prior version exists

Read 2-3 of the best-match resumes using python-docx to extract their bullet text:
```python
import sys
# If python-docx is installed in a non-standard location, add its path:
# sys.path.insert(0, '/path/to/python-docx')
from docx import Document
```

## Step 3: Assemble the Tailored Resume Content

### 3a. Header
Use the user's name, address, email, and phone from `$CONFIG.user`.

### 3b. Experience Roles
The user should define their experience roles, bullet pools, and what's fixed vs. optional in their base template or in a separate config file. The resume tailor:

1. **Reads the base template** from `$CONFIG.paths.resume_base_template`
2. **Identifies each role section** in the template
3. **Selects and reframes bullets** based on the JD requirements and role archetype
4. **Adds/removes optional roles** based on relevance

### Key principles for bullet selection:
- Match JD requirements to specific bullets from the user's experience
- Use JD keywords naturally in the reframed bullets
- Preserve exact impact numbers — NEVER inflate or change metrics
- Structure: Action -> How -> Impact

### 3c. Skills Section
Reorder and adjust categories based on role relevance:
- Lead with the most relevant category for the role
- Add tools mentioned in the JD that the user actually uses
- Keep to 2-3 lines max

## Step 4: Apply Writing Rules

### Bullet writing rules (CRITICAL):
1. **Every bullet starts with an action-oriented bold keyword** followed by a colon, then the description
2. **No bullet exceeds 2 lines** on the printed page (~180-190 characters max)
3. **Preserve exact impact numbers** — never inflate or change
4. **Use JD keywords naturally** — weave in specific terms from the job description
5. **Structure: Action -> How -> Impact**
6. **Be specific, not generic**
7. **No filler words** — cut "successfully", "effectively", "various", "leveraged"
8. **Match verb tense** — past tense for completed roles, present participle for current

### Overall resume rules:
- The resume must look **packed from top to bottom** — no large white spaces
- Total page count: **exactly 1 page** (non-negotiable)
- Avoid AI-sounding language — write like a human, not a language model

## Step 5: Generate the DOCX

Use the base template as a starting point and modify it programmatically with python-docx.

### Template path
```
$CONFIG.paths.resume_base_template
```

### Output path
```python
import os
BASE = "$CONFIG.paths.resume_output_dir"  # e.g., ~/Documents/Resumes
COMPANY = "CompanyName"
ROLE_TITLE = "Role Title"
USER_NAME = "$CONFIG.user.name"

company_dir = os.path.join(BASE, COMPANY)
if os.path.exists(company_dir):
    # Company folder exists — use role subfolder
    role_slug = ROLE_TITLE.replace(",", "").replace("/", "-").strip()
    output_dir = os.path.join(company_dir, role_slug)
else:
    # New company — create top-level folder
    output_dir = company_dir

os.makedirs(output_dir, exist_ok=True)
OUTPUT = os.path.join(output_dir, f"{USER_NAME}_Resume_{COMPANY}.docx")
```

### DOCX Generation Approach

**IMPORTANT**: Clone the base template and modify text in-place to preserve all formatting. Do NOT rebuild paragraphs from scratch — this destroys bullet formatting, table structures, and spacing.

```python
from docx import Document
from copy import deepcopy
import shutil

TEMPLATE = "$CONFIG.paths.resume_base_template"
shutil.copy2(TEMPLATE, OUTPUT)
doc = Document(OUTPUT)
```

### Modification strategy

1. **Text replacement in tables**: Iterate through `doc.tables` to find and replace company names, titles, descriptions, locations, taglines
2. **Bullet text replacement**: Iterate through paragraphs (and paragraphs inside table cells) to find and replace bullet text while preserving XML properties
3. **Adding/removing bullets**: Clone existing bullet paragraph XML, modify text runs, insert at right position
4. **Bold keyword pattern**: Each bullet has runs like `[bold_run:"Keyword: "][regular_run:"description text"]`
5. **Skills section**: Replace text in the last table's content cell

After generating, optionally convert to PDF:
```bash
# If LibreOffice is available:
/Applications/LibreOffice.app/Contents/MacOS/soffice --headless --convert-to pdf --outdir "$OUTPUT_DIR" "$OUTPUT"
```

## Step 6: Present to User

After generating:
1. Print the **output file path**
2. Show a **text preview** of the generated resume content
3. Highlight what was **customized** vs. the base template
4. Ask if the user wants any adjustments before finalizing

## Important Rules

- **NEVER change impact numbers**: All metrics from the user's resume are sacred
- **NEVER invent experience**: Only use bullets and facts from existing resumes
- **ALWAYS preserve DOCX formatting**: Clone and modify, never rebuild from scratch
- **ALWAYS fit on exactly 1 page**
- **INDEX on most recent resumes**: Prefer the version from the most recent resume when multiple phrasings exist
- **The resume must look FULL**: No large gaps
- **No AI-sounding language**: Write like a human, not a language model
- **Skills section flexibility**: Reorder categories, add/remove specific tools based on role relevance
- **2-line max per bullet**: Hard constraint (~180-190 characters max)
