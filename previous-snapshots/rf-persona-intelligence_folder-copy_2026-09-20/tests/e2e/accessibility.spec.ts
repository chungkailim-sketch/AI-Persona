/**
 * Accessibility checks with axe.
 *
 * Automated checks catch a minority of real barriers, so these are a floor, not a certificate.
 * Phase 6 adds keyboard-path and screen-reader review; what is asserted here is that no page ships
 * with a serious or critical violation that a machine can already see.
 */
import AxeBuilder from '@axe-core/playwright';
import { test, expect, signInAs, expectNoErrorBoundary } from './fixtures';

const SIGNED_OUT = ['/', '/sign-in'];
const SIGNED_IN = ['/dashboard', '/projects', '/settings', '/datasets', '/methodology'];
const WORKFLOW = ['data', 'brief', 'personas', 'simulate', 'results'];
const ADMIN = ['/admin', '/admin/users', '/admin/domains', '/admin/jobs', '/admin/usage', '/admin/audit'];

async function scan(page: import('@playwright/test').Page, path: string) {
  await page.goto(path);
  // A page that threw still renders accessible HTML, so the scan alone would pass it.
  await expectNoErrorBoundary(page, path);
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const serious = results.violations.filter(
    (v) => v.impact === 'serious' || v.impact === 'critical',
  );
  expect(
    serious,
    `${path}: ${serious.map((v) => `${v.id} (${v.nodes.length})`).join(', ')}`,
  ).toEqual([]);
}

for (const path of SIGNED_OUT) {
  test(`no serious accessibility violations: ${path}`, async ({ page }) => {
    await scan(page, path);
  });
}

test('no serious accessibility violations on signed-in pages', async ({ page }) => {
  await signInAs(page, 'e2e-a11y@example.com', 'STANDARD_USER');
  for (const path of SIGNED_IN) await scan(page, path);
});

test('no serious accessibility violations in the workflow steps', async ({ page }) => {
  await signInAs(page, 'e2e-a11y-wf@example.com', 'STANDARD_USER');
  await page.goto('/projects');
  await page.waitForSelector('html[data-hydrated="true"]');
  await page.getByLabel('Project name').fill(`A11y ${Date.now()}`);
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page).toHaveURL(/\/projects\/[^/]+\/data/);
  const id = new URL(page.url()).pathname.split('/')[2];
  for (const step of WORKFLOW) await scan(page, `/projects/${id}/${step}`);
});

test('no serious accessibility violations in administration', async ({ page }) => {
  await signInAs(page, 'e2e-a11y-admin@example.com', 'SUPER_ADMIN');
  for (const path of ADMIN) await scan(page, path);
});

test('the skip link is the first thing a keyboard user reaches', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('Tab');
  const focused = page.locator(':focus');
  await expect(focused).toHaveText('Skip to main content');
  await focused.press('Enter');
  await expect(page.locator('#main')).toBeVisible();
});
