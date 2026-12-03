/**
 * Administration → Usage: estimated spend over time, by day, week or month, broken down by
 * provider, model or stage. The test's own model-call rows are written straight to the database
 * (plain `pg`, as in the fixtures) under a unique model tag, and removed afterwards. Set SHOT_DIR to
 * keep screenshots.
 */
import { randomBytes } from 'node:crypto';
import { Client } from 'pg';
import { test, expect, signInAs, goAndHydrate } from './fixtures';

const CONNECTION = process.env.DATABASE_URL ?? 'postgresql://postgres@localhost:55432/rfpi?host=/tmp';
const TAG = `e2e-usage-${Date.now()}`;

async function sql<T>(fn: (c: Client) => Promise<T>): Promise<T> {
  const c = new Client({ connectionString: CONNECTION });
  await c.connect();
  try {
    return await fn(c);
  } finally {
    await c.end();
  }
}

test.beforeAll(async () => {
  const rows: [number, string, string, string, number][] = [];
  for (let d = 0; d < 20; d++) {
    rows.push([d, 'anthropic', `${TAG}-sonnet`, 'ROUNDTABLE_ANSWER', 0.4 + (d % 5) * 0.15]);
    if (d % 2 === 0) rows.push([d, 'anthropic', `${TAG}-opus`, 'DEBATE_VERDICT', 0.3]);
    if (d % 3 === 0) rows.push([d, 'openai', `${TAG}-gpt`, 'DECISION_GUIDANCE', 0.12]);
  }
  await sql(async (c) => {
    for (const [d, provider, modelId, stage, cost] of rows) {
      await c.query(
        `INSERT INTO "ModelCall" (id, stage, provider, "modelId", "promptTemplate", "promptVersion", "costUsd", outcome, "createdAt")
         VALUES ($1, $2, $3, $4, 't', '1', $5, 'ok', now() - ($6 || ' days')::interval)`,
        [`mc${randomBytes(10).toString('hex')}`, stage, provider, modelId, cost, String(d)],
      );
    }
  });
});

test.afterAll(async () => {
  // Only the rows this test wrote, by their unique model tag.
  await sql((c) => c.query('DELETE FROM "ModelCall" WHERE "modelId" LIKE $1', [`${TAG}-%`]));
});

test('shows estimated spend over time, by day, week or month, and by provider, model or stage', async ({ page }) => {
  await signInAs(page, `e2e-usage-${Date.now()}@example.com`, 'AUDITOR');
  await goAndHydrate(page, '/admin/usage');
  const spend = page.locator('#spend');
  await expect(spend.getByRole('heading', { name: 'Spend over time' })).toBeVisible();
  await expect(spend.getByRole('img', { name: /Estimated spend per day, stacked by provider/ })).toBeVisible();
  await expect(spend.getByRole('list', { name: 'Legend' }).getByText('anthropic')).toBeVisible();

  // Hovering a day shows its total and each provider's share.
  const columns = spend.locator('rect[tabindex="0"]');
  await expect(columns).toHaveCount(30);
  await columns.last().hover();
  await expect(spend.getByRole('tooltip')).toContainText('anthropic');
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/usage-day.png` });

  // Week view, broken down by model; month view, by stage.
  await spend.getByLabel('View by').selectOption('week');
  await expect(spend.getByRole('img', { name: /per week, stacked by provider/ })).toBeVisible();
  await expect(columns).toHaveCount(12);
  await spend.getByLabel('Break down by').selectOption('model');
  await expect(spend.getByRole('list', { name: 'Legend' }).getByText(`${TAG}-sonnet`)).toBeVisible();
  await spend.getByLabel('View by').selectOption('month');
  await spend.getByLabel('Break down by').selectOption('stage');
  await expect(spend.getByRole('list', { name: 'Legend' }).getByText('roundtable answer')).toBeVisible();
  await expect(page).toHaveURL(/view=month/);
  await expect(page).toHaveURL(/by=stage/);
  // By project: these test calls belong to none, so they show as "No project".
  await spend.getByLabel('Break down by').selectOption('project');
  await expect(spend.getByRole('img', { name: /stacked by project/ })).toBeVisible();
  await expect(spend.getByRole('list', { name: 'Legend' }).getByText('No project')).toBeVisible();
  await spend.getByLabel('Break down by').selectOption('stage');
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/usage-month.png` });

  // The same figures as a table.
  await spend.getByText('Table view').click();
  await expect(spend.getByRole('region', { name: 'Spend over time, as a table' }).getByRole('columnheader', { name: 'Total' })).toBeVisible();
});
