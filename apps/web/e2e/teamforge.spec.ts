import { test, expect } from '@playwright/test';

test.describe('TeamForge end-to-end user journeys', () => {
  test('switches locale, signs in, creates a task, and opens project views and reports', async ({ page }) => {
    // The product defaults to Arabic for first-time visitors. Start this journey
    // in English so the locale-switch assertions are deterministic.
    await page.addInitScript(() => {
      localStorage.setItem('tf_locale', 'en');
      localStorage.setItem('tf_arabic_primary_v1', '1');
    });

    await page.goto('/');
    // The brand wordmark includes the "TF" monogram in the same element.
    // Assert the page's primary heading instead of relying on an exact wordmark match.
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    await page.getByRole('button', { name: 'العربية' }).click();
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await page.getByRole('button', { name: 'EN' }).click();
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');

    await page.goto('/login');
    await page.locator('input[type="email"]').fill(process.env.E2E_ADMIN_EMAIL || 'admin@teamforge.dev');
    await page.locator('input[type="password"]').fill(process.env.E2E_ADMIN_PASSWORD || 'TeamForge123!');
    await page.getByRole('button', { name: 'Sign In', exact: true }).click();

    await expect(page).toHaveURL(/\/app(?:\/)?$/);
    await expect(page.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible();

    await page.getByRole('link', { name: 'Projects', exact: true }).first().click();
    await expect(page.getByRole('heading', { name: 'Projects', exact: true })).toBeVisible();
    const projectHeading = page.getByRole('heading', { name: 'Platform v1.0 Launch', exact: true });
    await expect(projectHeading).toBeVisible();
    await page.getByRole('link').filter({ has: projectHeading }).click();

    const taskTitle = `E2E Verified Task ${Date.now()}`;
    await page.getByPlaceholder(/Quick add task title/).fill(taskTitle);
    await page.getByRole('button', { name: 'New Task', exact: true }).click();
    await expect(page.getByText(taskTitle, { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'List View', exact: true }).click();
    await expect(page.getByText(taskTitle, { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Calendar', exact: true }).click();
    await page.getByRole('button', { name: /Timeline/ }).click();
    await expect(page.getByText('Project Timeline & Dependencies', { exact: true })).toBeVisible();

    await page.getByRole('link', { name: 'Reports & Analytics', exact: true }).click();
    await expect(page.getByText('Completion Rate', { exact: true }).first()).toBeVisible();
  });
});
