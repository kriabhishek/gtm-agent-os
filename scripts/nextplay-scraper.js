#!/usr/bin/env node
/**
 * NextPlay Job Scraper
 * Scrapes job listings from app.nextplay.so/search using Playwright.
 * Outputs JSON array to stdout. Debug screenshots saved to /tmp/nextplay-*.png.
 *
 * Part of gtm-agent-os.
 *
 * Usage: node nextplay-scraper.js [--headed]
 * Env: NEXTPLAY_HEADLESS=false for headed mode
 */

const { chromium } = require('playwright');
const path = require('path');

const HEADLESS = process.env.NEXTPLAY_HEADLESS !== 'false' && !process.argv.includes('--headed');
const SEARCH_URL = 'https://app.nextplay.so/search';
const TIMEOUT = 30000;
const SCREENSHOT_DIR = '/tmp';

function log(...args) {
  process.stderr.write(`[nextplay] ${args.join(' ')}\n`);
}

async function screenshot(page, name) {
  try {
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, `nextplay-${name}.png`), fullPage: false });
    log(`Screenshot saved: nextplay-${name}.png`);
  } catch (e) {
    log(`Screenshot failed (${name}): ${e.message}`);
  }
}

async function tryApplyFilters(page) {
  log('Attempting to apply filters...');

  // Strategy 1: Look for search/filter input
  const searchSelectors = [
    'input[placeholder*="search" i]',
    'input[placeholder*="role" i]',
    'input[placeholder*="title" i]',
    'input[type="search"]',
    '[role="searchbox"]',
    'input[name="q"]',
    'input[name="search"]'
  ];

  for (const sel of searchSelectors) {
    try {
      const input = await page.$(sel);
      if (input) {
        log(`Found search input: ${sel}`);
        await input.click();
        await input.fill('growth chief of staff operations');
        await page.keyboard.press('Enter');
        await page.waitForTimeout(2000);
        await screenshot(page, '02-after-search');
        return true;
      }
    } catch (e) { /* continue */ }
  }

  // Strategy 2: Look for filter buttons/dropdowns
  const filterSelectors = [
    'button:has-text("Filter")',
    'button:has-text("Role")',
    'button:has-text("Location")',
    '[data-testid*="filter" i]',
    '.filter-button',
    '.filters'
  ];

  for (const sel of filterSelectors) {
    try {
      const btn = await page.$(sel);
      if (btn) {
        log(`Found filter element: ${sel}`);
        await btn.click();
        await page.waitForTimeout(1000);
        await screenshot(page, '02-filter-opened');
        return true;
      }
    } catch (e) { /* continue */ }
  }

  log('No filters found -- will scrape all visible jobs');
  return false;
}

async function extractJobs(page) {
  log('Extracting job listings...');
  let jobs = [];

  // Strategy 1: Look for job cards with links
  jobs = await page.evaluate(() => {
    const results = [];
    const cards = document.querySelectorAll(
      '[class*="job" i], [class*="listing" i], [class*="card" i], ' +
      '[class*="opportunity" i], [class*="position" i], [class*="result" i], ' +
      '[data-testid*="job" i], [data-testid*="listing" i]'
    );

    for (const card of cards) {
      const titleEl = card.querySelector('h2, h3, h4, [class*="title" i], a[href*="/job"], a[href*="/position"]');
      const companyEl = card.querySelector('[class*="company" i], [class*="org" i], [class*="employer" i]');
      const locationEl = card.querySelector('[class*="location" i], [class*="city" i], [class*="geo" i]');
      const linkEl = card.querySelector('a[href]');
      const compEl = card.querySelector('[class*="salary" i], [class*="comp" i], [class*="pay" i]');

      const title = titleEl?.textContent?.trim();
      const company = companyEl?.textContent?.trim();
      const location = locationEl?.textContent?.trim();
      const url = linkEl?.href;
      const comp = compEl?.textContent?.trim();

      if (title && title.length > 3) {
        results.push({ title, company: company || '', location: location || '', url: url || '', comp: comp || '', stage: '' });
      }
    }
    return results;
  });

  if (jobs.length > 0) {
    log(`Strategy 1 (card selectors): found ${jobs.length} jobs`);
    return jobs;
  }

  // Strategy 2: Look for links that look like job postings
  jobs = await page.evaluate(() => {
    const results = [];
    const links = document.querySelectorAll('a[href]');
    for (const link of links) {
      const href = link.href;
      if (href.match(/ashbyhq\.com|lever\.co|greenhouse\.io|rippling\.com|workday\.com|jobs\.|careers\.|\/job\/|\/position\//i)) {
        const text = link.textContent?.trim();
        if (text && text.length > 5 && text.length < 200) {
          const parent = link.closest('div, li, tr, article, section');
          const parentText = parent?.textContent || '';
          const allText = parentText.replace(text, '').trim();

          results.push({
            title: text,
            company: '',
            location: '',
            url: href,
            comp: '',
            stage: '',
            _context: allText.substring(0, 200)
          });
        }
      }
    }
    return results;
  });

  if (jobs.length > 0) {
    log(`Strategy 2 (ATS links): found ${jobs.length} jobs`);
    return jobs;
  }

  // Strategy 3: Look for repeating structures
  jobs = await page.evaluate(() => {
    const results = [];
    const main = document.querySelector('main, [role="main"], .content, #content, #app, #root');
    if (!main) return results;

    const containers = main.querySelectorAll('ul, ol, table tbody, div');
    for (const container of containers) {
      const children = Array.from(container.children);
      if (children.length >= 3) {
        const firstChildTags = Array.from(children[0]?.children || []).map(c => c.tagName).join(',');
        const similarChildren = children.filter(child => {
          const tags = Array.from(child.children || []).map(c => c.tagName).join(',');
          return tags === firstChildTags && tags.length > 0;
        });

        if (similarChildren.length >= 3) {
          for (const child of similarChildren) {
            const text = child.textContent?.trim();
            const link = child.querySelector('a[href]');
            if (text && text.length > 10 && text.length < 500) {
              results.push({
                title: link?.textContent?.trim() || text.substring(0, 100),
                company: '',
                location: '',
                url: link?.href || '',
                comp: '',
                stage: '',
                _context: text.substring(0, 300)
              });
            }
          }
          if (results.length > 0) break;
        }
      }
    }
    return results;
  });

  if (jobs.length > 0) {
    log(`Strategy 3 (repeating structures): found ${jobs.length} jobs`);
    return jobs;
  }

  // Strategy 4: Grab everything visible as a fallback
  log('No structured jobs found -- capturing page text for manual parsing');
  const pageText = await page.evaluate(() => document.body?.innerText?.substring(0, 5000) || '');
  log(`Page text preview: ${pageText.substring(0, 500)}...`);

  return [];
}

async function handlePagination(page, allJobs) {
  let pageNum = 1;
  const maxPages = 5;

  while (pageNum < maxPages) {
    const nextSelectors = [
      'button:has-text("Next")',
      'a:has-text("Next")',
      'button:has-text("Load More")',
      'button:has-text("Show More")',
      '[aria-label="Next page"]',
      '.pagination button:last-child',
      'button[class*="next" i]'
    ];

    let clicked = false;
    for (const sel of nextSelectors) {
      try {
        const btn = await page.$(sel);
        if (btn && await btn.isVisible()) {
          await btn.click();
          await page.waitForTimeout(2000);
          pageNum++;
          log(`Navigated to page ${pageNum}`);

          const newJobs = await extractJobs(page);
          if (newJobs.length === 0) {
            log('No new jobs on this page -- stopping pagination');
            return;
          }
          allJobs.push(...newJobs);
          clicked = true;
          break;
        }
      } catch (e) { /* continue */ }
    }

    if (!clicked) {
      const prevHeight = await page.evaluate(() => document.body.scrollHeight);
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await page.waitForTimeout(2000);
      const newHeight = await page.evaluate(() => document.body.scrollHeight);

      if (newHeight > prevHeight) {
        pageNum++;
        log(`Scrolled to load more (page ${pageNum})`);
        const newJobs = await extractJobs(page);
        allJobs.push(...newJobs);
      } else {
        log('No more content to load');
        break;
      }
    }
  }
}

// Capture API responses for data
let apiJobs = [];

async function main() {
  log(`Starting NextPlay scraper (headless: ${HEADLESS})`);

  const browser = await chromium.launch({
    headless: HEADLESS,
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });

  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    viewport: { width: 1440, height: 900 }
  });

  const page = await context.newPage();

  // Intercept API responses that might contain job data
  page.on('response', async (response) => {
    const url = response.url();
    const contentType = response.headers()['content-type'] || '';

    if (contentType.includes('application/json') && !url.includes('analytics') && !url.includes('google')) {
      try {
        const body = await response.json();
        const candidates = Array.isArray(body) ? body :
          body?.data ? (Array.isArray(body.data) ? body.data : []) :
          body?.results ? (Array.isArray(body.results) ? body.results : []) :
          body?.jobs ? (Array.isArray(body.jobs) ? body.jobs : []) :
          body?.items ? (Array.isArray(body.items) ? body.items : []) : [];

        if (candidates.length > 2) {
          log(`Captured API response from ${url}: ${candidates.length} items`);
          for (const item of candidates) {
            if (typeof item === 'object' && item !== null) {
              const title = item.title || item.name || item.job_title || item.role || item.position || '';
              const company = item.company || item.company_name || item.org || item.organization || '';
              if (title) {
                apiJobs.push({
                  title: String(title).trim(),
                  company: String(company).trim(),
                  location: String(item.location || item.city || item.geo || '').trim(),
                  url: String(item.url || item.link || item.apply_url || '').trim(),
                  comp: String(item.salary || item.compensation || item.pay || '').trim(),
                  stage: String(item.stage || item.funding || '').trim()
                });
              }
            }
          }
        }
      } catch (e) { /* not JSON or parse error */ }
    }
  });

  try {
    log(`Navigating to ${SEARCH_URL}`);
    await page.goto(SEARCH_URL, { waitUntil: 'networkidle', timeout: TIMEOUT });
    await page.waitForTimeout(3000);
    await screenshot(page, '01-loaded');

    await tryApplyFilters(page);

    let jobs = await extractJobs(page);

    if (jobs.length > 0) {
      await handlePagination(page, jobs);
    }

    // Merge API-captured jobs
    if (apiJobs.length > 0) {
      log(`Also captured ${apiJobs.length} jobs from API responses`);
      jobs = [...jobs, ...apiJobs];
    }

    // Deduplicate by URL
    const seen = new Set();
    const unique = [];
    for (const job of jobs) {
      const key = job.url || job.title;
      if (key && !seen.has(key)) {
        seen.add(key);
        delete job._context;
        unique.push(job);
      }
    }

    await screenshot(page, '03-final');
    log(`Total unique jobs extracted: ${unique.length}`);

    process.stdout.write(JSON.stringify(unique, null, 2));

  } catch (error) {
    log(`Error: ${error.message}`);
    await screenshot(page, 'error');
    process.stdout.write('[]');
  } finally {
    await browser.close();
  }
}

main().catch(err => {
  log(`Fatal error: ${err.message}`);
  process.stdout.write('[]');
  process.exit(1);
});
