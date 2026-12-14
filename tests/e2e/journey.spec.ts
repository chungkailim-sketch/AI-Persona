/**
 * The simplified journey in the browser, with the mock provider: upload → brief → cast → roundtable →
 * slide report. Set SHOT_DIR to keep a screenshot of each step.
 */
import type { Page } from '@playwright/test';
import { test, expect, signInAs, goAndHydrate } from './fixtures';

const BANDS: Record<string, string[]> = {
  Indonesia: ['Less than IDR 3 million', 'IDR 3-5 million', 'IDR 5-10 million', 'IDR 10 million or more'],
  Thailand: ['Less than THB 15000', 'THB 15000-30000', 'THB 30000-50000', 'THB 50000 or more'],
  Malaysia: ['Less than RM 3000', 'RM 3000-6000', 'RM 6000-10000', 'RM 10000 or more'],
};

function csv(): string {
  const lines = ['market,wave,wave_year,wave_month,question_id,statement,response,segment_group,segment,sample_base,share'];
  for (const [market, bands] of Object.entries(BANDS)) {
    for (const [q, statement, all] of [['Q1', 'I prefer premium brands', 40], ['Q2', 'I look for the lowest price', 55], ['Q3', 'I try new brands often', 35], ['Q4', 'I shop on social media', 45]] as const) {
      const rows: [string, string, number, number][] = [['All', 'All', 1000, all]];
      bands.forEach((b, i) => rows.push(['Monthly household income', b, 250, Math.max(1, Math.min(99, all + (i - 1.5) * (q === 'Q2' ? -9 : 9)))]));
      for (const [group, seg, base, share] of rows) {
        for (const [response, v] of [['Agree', share], ['Disagree', 100 - share]] as const) {
          lines.push([market, 'March 2026', 2026, 'March', q, `"${statement}"`, response, group, `"${seg}"`, base, v].join(','));
        }
      }
    }
  }
  return lines.join('\n');
}

/** Long sections start collapsed; open them all, as a reader would, before looking inside. */
async function openAll(page: Page) {
  await page.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)));
}

async function shot(page: Page, name: string) {
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png`, fullPage: true });
}

test('from upload to a slide report in five steps', async ({ page }) => {
  test.setTimeout(240_000);
  await signInAs(page, `e2e-journey-${Date.now()}@example.com`, 'STANDARD_USER');
  await goAndHydrate(page, '/projects');
  await page.getByLabel('Project name').fill(`Asia CBGA Outlook ${Date.now()}`);
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page).toHaveURL(/\/projects\/[^/]+\/data/);
  const id = new URL(page.url()).pathname.split('/')[2]!;

  // 1 Data
  await page.locator('input[name="files"]').setInputFiles({ name: 'mintel_sea.csv', mimeType: 'text/csv', buffer: Buffer.from(csv()) });
  await page.getByRole('button', { name: 'Upload and ingest' }).click();
  await expect(page.getByRole('region', { name: 'Your files' }).getByText('Ready', { exact: true })).toBeVisible({ timeout: 90_000 });
  await shot(page, '1-data');
  // Decision guidance at the data checkpoint (local stand-in without an OpenAI key).
  await openAll(page);
  await page.getByRole('button', { name: 'Get decision guidance' }).click();
  await expect(page.getByText('The data is ready to build personas')).toBeVisible();

  // 2 Brief: the default question and categories are filled in; choose the markets.
  await goAndHydrate(page, `/projects/${id}/brief`);
  await expect(page.getByLabel('Roundtable question')).toHaveValue(/Chinese brand/);
  for (const m of Object.keys(BANDS)) await page.getByLabel(m).check();
  await page.getByRole('button', { name: 'Save brief' }).click();
  // The form remounts on the saved version, so the saved brief shows as the way on to Personas.
  await expect(page.getByRole('link', { name: /Next: Personas/ })).toBeVisible();
  await shot(page, '2-brief');

  // 3 Personas: every uploaded file is the source; the parameters are proposed from the data.
  await goAndHydrate(page, `/projects/${id}/personas`);
  await openAll(page);
  await expect(page.getByText('Source: all 1 file(s) uploaded in step 1.')).toBeVisible();
  await expect(page.getByLabel(/Monthly household income/)).toBeChecked();
  await expect(page.getByText('Personas ready for simulation')).toHaveCount(0);
  await expect(page.getByText('Generate a cohort')).toHaveCount(0);
  await expect(page.getByText('Population sample')).toHaveCount(0);
  await page.getByRole('button', { name: 'Build personas' }).click();
  await expect(page.locator('[data-persona-card]')).toHaveCount(9, { timeout: 60_000 });
  await openAll(page);
  await expect(page.getByRole('columnheader', { name: 'Indonesia' })).toBeVisible();
  await expect(page.getByText('Premium Pioneers').first()).toBeVisible();
  await shot(page, '3-personas');
  // Tick the personas to take forward: leave one out, then approve the eight.
  await expect(page.getByText('9 of 9 personas selected for the roundtable and debate')).toBeVisible();
  await page.getByRole('checkbox', { name: /for the roundtable and debate/ }).last().uncheck();
  await expect(page.getByText('8 of 9 personas selected for the roundtable and debate')).toBeVisible();
  await page.getByRole('button', { name: 'Approve selected (8)' }).click();
  await openAll(page);
  await expect(page.getByText('Approved', { exact: true })).toBeVisible();

  // Open a persona and interview it.
  await page.locator('[data-persona-card]').first().click();
  await expect(page.getByRole('heading', { name: 'Interview' })).toBeVisible();
  await page.getByLabel('Ask a question').fill('What do you look for when you buy something new?');
  await page.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(page.getByText(/Placeholder interview answer/)).toBeVisible({ timeout: 30_000 });
  await shot(page, '3b-interview');

  // 4 Roundtable. Step 1, ask the panel: the eight approved personas answer the question (no hypothesis here).
  await goAndHydrate(page, `/projects/${id}/simulate`);
  await expect(page.getByText('Step 1 · Ask the panel')).toBeVisible();
  await expect(page.getByLabel('Hypothesis to test (optional)')).toHaveCount(0);
  await page.getByRole('radio', { name: /Every persona/ }).check();
  await page.getByRole('button', { name: 'Start the roundtable' }).click();
  // Once finished, it joins the roundtable list (collapsed, latest first); its details show on the right.
  const latest = page.locator('[data-roundtable-entry="latest"]');
  await expect(latest).toBeAttached({ timeout: 90_000 });
  await expect(page.locator('#roundtables')).not.toHaveAttribute('open', '');
  await openAll(page);
  const detail = page.locator('[data-roundtable-detail="latest"]');
  await expect(detail.getByText('8 of 8 answered')).toBeVisible();
  await expect(detail.getByText('Key takeaways')).toBeVisible();
  await expect(page.getByText('Roundtable complete')).toHaveCount(0);
  await openAll(page);
  await shot(page, '4-roundtable');

  // Step 2, test a hypothesis the roundtable suggests: "Test this" pre-fills the one field.
  await expect(detail.getByText('Hypotheses to test next')).toBeVisible();
  await detail.getByRole('link', { name: 'Test this →' }).first().click();
  await expect(page.getByLabel('Hypothesis to test')).toHaveValue(/Premium-tier personas are more open/);
  await expect(page.getByLabel('Topic or motion to debate')).toHaveCount(0);
  await page.getByRole('button', { name: 'Test the hypothesis' }).click();
  await expect(page).toHaveURL(/debate=/, { timeout: 30_000 });
  await expect(page.locator('[data-debate-status="COMPLETED"]')).toBeVisible({ timeout: 120_000 });
  await openAll(page);
  await expect(page.getByText('4 of 8 approved personas argue — the half most relevant to the hypothesis')).toBeVisible();
  await expect(page.getByText('Hypothesis tests on this roundtable')).toBeVisible();
  // The verdict is listed under the roundtable it came from.
  await expect(page.locator('[data-roundtable-detail="latest"]').getByText('Hypothesis tests', { exact: true })).toBeVisible();
  await shot(page, '4b-debate');

  // Both languages, on request only: the roundtable is shown as asked, translated when the button is pressed.
  await goAndHydrate(page, `/projects/${id}/simulate`);
  await openAll(page);
  // (The mock's placeholder answers repeat between runs, so they may already be translated and stored.)
  const translate = page.getByRole('button', { name: 'Translate into 中文' }).first();
  if (await translate.isVisible()) {
    await expect(page.getByText('Shown in the language it was asked in.').first()).toBeVisible();
    await translate.click();
    await expect(page.getByText(/Translating into/)).toHaveCount(0, { timeout: 90_000 });
  }
  await goAndHydrate(page, `/projects/${id}/simulate`);
  await openAll(page);
  await page.locator('[data-lang-switch]').click();
  await expect(page.getByText(/【模拟译文】\[MOCK\] Placeholder quote/).first()).toBeVisible({ timeout: 15_000 });
  await page.locator('[data-lang-switch]').click();
  await expect(page.getByText(/“\[MOCK\] Placeholder quote/).first()).toBeVisible();

  // A second roundtable: the first moves to Earlier roundtables, with Edit, Re-run, Download and Delete.
  // …on a new question of the team's own, beyond the brief.
  await page.locator('textarea[name="question"]').fill('Which of these would you buy from a Chinese brand online?');
  // The categories are chips edited in place: add one, remove another.
  await page.getByLabel('Add a category').fill('Pet supplies');
  await page.getByLabel('Add a category').press('Enter');
  await page.getByRole('button', { name: 'Remove Travel' }).click();
  await expect(page.locator('input[name="categories"]')).toHaveValue(/Pet supplies/);
  await expect(page.locator('input[name="categories"]')).not.toHaveValue(/Travel/);
  await page.getByRole('button', { name: 'Run a new roundtable' }).click();
  await expect(page.locator('[data-roundtable-entry="latest"]').getByText('Which of these would you buy from a Chinese brand online?')).toBeAttached({ timeout: 90_000 });
  await expect(page.locator('[data-roundtable-entry]')).toHaveCount(2);
  await expect(page.locator('#question textarea[name="question"]')).toHaveValue(/Chinese brand in\?/); // the form starts from the brief again
  await expect(page.getByText('Which of these would you buy from a Chinese brand online?').first()).toBeVisible();
  await openAll(page);
  await goAndHydrate(page, `/projects/${id}/simulate`);
  await openAll(page);
  const rtDownload = page.locator('a[href*="/roundtables/"][href$="/md"]').first();
  await expect(rtDownload).toBeVisible();
  const md = await page.request.get((await rtDownload.getAttribute('href'))!);
  expect(md.status()).toBe(200);
  expect(await md.text()).toContain('## Openness by market and category');
  await page.locator('a[href*="editRoundtable="]').first().click();
  await expect(page.getByText('Editing an earlier roundtable.')).toBeVisible();
  await expect(page.locator('input[name="categories"]')).not.toHaveValue('');

  // The report has one slide per roundtable and per hypothesis test, after the roundtable slides.
  await goAndHydrate(page, `/projects/${id}/report?lang=en`);
  await expect(page.getByText('Roundtable 1 of 2', { exact: true })).toBeVisible();
  await expect(page.getByText('Roundtable 2 of 2', { exact: true })).toBeVisible();
  await expect(page.getByText('Hypothesis test 1 of 1', { exact: true })).toBeVisible();
  await shot(page, '5a-report-log');

  // 5 Report
  await goAndHydrate(page, `/projects/${id}/results`);
  await openAll(page);
  await expect(page.getByText('AI Persona Roundtable', { exact: true })).toBeVisible();
  await expect(page.getByText('rf.AI Persona — how the engine works')).toBeVisible();
  // A long open section (the report preview) gets "Top of section" and "Collapse section" at the
  // bottom right once its title has scrolled away.
  await expect(page.getByRole('button', { name: 'Collapse section' })).toHaveCount(0);
  await page.evaluate(() => {
    const d = document.getElementById('report-preview')!;
    window.scrollTo(0, d.getBoundingClientRect().top + window.scrollY + d.offsetHeight / 2);
  });
  await expect(page.getByRole('button', { name: 'Top of section' })).toBeVisible();
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/5c-section-nav.png` });
  await page.getByRole('button', { name: 'Top of section' }).click();
  await expect(page.locator('#report-preview > summary')).toBeInViewport();
  await page.evaluate(() => {
    const d = document.getElementById('report-preview')!;
    window.scrollTo(0, d.getBoundingClientRect().top + window.scrollY + d.offsetHeight / 2);
  });
  await page.getByRole('button', { name: 'Collapse section' }).click();
  await expect(page.locator('#report-preview')).not.toHaveAttribute('open', '');
  await expect(page.getByRole('button', { name: 'Collapse section' })).toHaveCount(0);
  await openAll(page);
  await expect(page.getByText('Where Chinese brands have the most room to grow')).toBeVisible();
  await expect(page.getByRole('img', { name: /Map of the markets/ })).toBeVisible();
  await expect(page.getByText('How open each market is, category by category')).toBeVisible();
  await expect(page.getByText('Key takeaways')).toBeVisible();

  // Market inputs feed the indices.
  await page.getByLabel('Indonesia: Geopolitics & trade').fill('25');
  await page.getByLabel('Indonesia: source').fill('Team estimate');
  await page.getByRole('button', { name: 'Save market inputs' }).click();
  await expect(page.getByText('Market inputs saved.')).toBeVisible();
  await shot(page, '5-report');

  // A comms and marketing plan, and the knowledge library.
  await page.getByLabel('Your comms or marketing question').fill('How should we launch in the priority market in the first six months?');
  await page.getByRole('button', { name: 'Write the plan' }).click();
  await expect(page.getByText('Frameworks applied')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText('Knowledge library', { exact: true }).first()).toBeVisible();
  await page.getByRole('tab', { name: 'Market entry knowledge' }).click();
  await expect(page.getByText('CAGE distance framework')).toBeVisible();
  await shot(page, '5b-plans');

  await goAndHydrate(page, `/projects/${id}/report`);
  await expect(page.getByRole('button', { name: 'Download PDF' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Download PowerPoint' })).toBeVisible();
  await expect(page.getByText('Persona profile', { exact: false }).first()).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  if (process.env.SHOT_DIR) await page.pdf({ path: `${process.env.SHOT_DIR}/report.pdf`, width: '13.333in', height: '7.5in', printBackground: true });
});
