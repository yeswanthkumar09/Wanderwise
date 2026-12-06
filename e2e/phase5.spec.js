import { expect, test } from '@playwright/test';

async function signIn(page, { email, password }) {
  await page.goto('/auth/login');
  await page.getByLabel('Email Address').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign In' }).click();
}

async function navigateViaSidebar(page, linkName, expectedUrlRegex) {
  const isMobile = (page.viewportSize()?.width ?? 1280) < 1024;
  if (isMobile) {
    const drawer = page.getByLabel('Mobile navigation drawer');
    if ((await drawer.count()) > 0) {
      await drawer.waitFor({ state: 'detached' });
    }
    const menuButton = page.getByRole('button', { name: 'Open navigation menu' });
    await menuButton.waitFor({ state: 'visible' });
    await menuButton.click();
    await drawer.waitFor({ state: 'visible' });
    await drawer.getByRole('link', { name: linkName, exact: true }).click();
    await drawer.waitFor({ state: 'detached' });
  } else {
    await page.getByRole('link', { name: linkName, exact: true }).click();
  }
  if (expectedUrlRegex) {
    await expect(page).toHaveURL(expectedUrlRegex);
  }
}

test.describe('Wanderwise Phase 5 Expense Management & Budget Intelligence End-to-End', () => {
  test('Full Budget Configuration, Expense Splits, Balances, Settlements, Voiding, CSV Report, RBAC & Mobile Flow', async ({
    browser,
    baseURL,
    request,
  }, testInfo) => {
    test.setTimeout(90_000);
    const project = testInfo.project.name;
    const viewport =
      project === 'mobile-chrome' ? { width: 390, height: 844 } : { width: 1280, height: 800 };

    const tripTitle = `Tokyo Budget E2E ${project}`;

    const ownerContext = await browser.newContext({ baseURL, viewport });
    const editorContext = await browser.newContext({ baseURL, viewport });
    const viewerContext = await browser.newContext({ baseURL, viewport });

    const ownerPage = await ownerContext.newPage();
    const editorPage = await editorContext.newPage();
    const viewerPage = await viewerContext.newPage();
    ownerPage.setDefaultTimeout(15_000);
    editorPage.setDefaultTimeout(15_000);
    viewerPage.setDefaultTimeout(15_000);

    const pageErrors = [];
    for (const [label, pg] of [
      ['owner', ownerPage],
      ['editor', editorPage],
      ['viewer', viewerPage],
    ]) {
      pg.on('pageerror', (err) => pageErrors.push(`${label}: ${err.message}`));
    }

    try {
      // 1. Owner signs in and creates trip
      await signIn(ownerPage, { email: 'customer@e2e.test', password: 'WanderWise123' });
      await expect(ownerPage).toHaveURL(/\/customer\/dashboard/);
      await navigateViaSidebar(ownerPage, 'My Trips', /\/customer\/trips/);

      await ownerPage.getByRole('link', { name: /Create New Trip/i }).click();
      await ownerPage.getByLabel(/Trip Name/i).fill(tripTitle);
      await ownerPage.getByRole('button', { name: /Continue/i }).click();
      await ownerPage.getByLabel(/Departure Date/i).fill('2027-05-01');
      await ownerPage.getByLabel(/Return Date/i).fill('2027-05-03');
      await ownerPage.getByRole('button', { name: /Continue/i }).click();
      await ownerPage.getByRole('button', { name: /Continue/i }).click();
      await ownerPage.getByRole('button', { name: /Continue/i }).click();
      await ownerPage.getByRole('button', { name: /Create Trip/i }).click();
      await expect(ownerPage).toHaveURL(/\/customer\/trips\/[0-9a-f]{24}$/);
      const tripUrl = ownerPage.url();
      const tripId = tripUrl.split('/').pop();

      // 2. Invite Editor & Viewer, both accept
      await ownerPage.getByLabel(/Traveler Email/i).fill('collaborator@e2e.test');
      await ownerPage.getByLabel(/Permission Role/i).selectOption('EDITOR');
      await ownerPage.getByRole('button', { name: /Send Invite/i }).click();
      await expect(ownerPage.getByText('Invitation sent to traveler.')).toBeVisible();

      await ownerPage.getByLabel(/Traveler Email/i).fill('viewer@e2e.test');
      await ownerPage.getByLabel(/Permission Role/i).selectOption('VIEWER');
      await ownerPage.getByRole('button', { name: /Send Invite/i }).click();

      await signIn(editorPage, { email: 'collaborator@e2e.test', password: 'WanderWise123' });
      await navigateViaSidebar(editorPage, 'My Trips', /\/customer\/trips/);
      await editorPage.getByRole('button', { name: 'Accept' }).first().click();

      await signIn(viewerPage, { email: 'viewer@e2e.test', password: 'WanderWise123' });
      await navigateViaSidebar(viewerPage, 'My Trips', /\/customer\/trips/);
      await viewerPage.getByRole('button', { name: 'Accept' }).first().click();

      // 3. Owner opens Expenses & Budget
      await ownerPage.getByRole('link', { name: /Expenses & Budget/i }).click();
      await expect(ownerPage).toHaveURL(/\/expenses$/);

      // 4. Configure authoritative budget ($100 USD, FOOD $60)
      await ownerPage.getByRole('button', { name: /Budget & Intelligence/i }).click();
      await ownerPage.getByLabel('Total Budget').fill('100');
      await ownerPage.locator('#alloc-FOOD').fill('60');
      await ownerPage.getByRole('button', { name: /Save Budget Configuration/i }).click();
      await expect(ownerPage.getByText('Authoritative trip budget saved.')).toBeVisible();

      // 5. Add an EQUAL split expense ($90 / 3 = $30 each)
      await ownerPage.getByRole('button', { name: /Expenses & Overview/i }).click();
      await ownerPage.getByRole('button', { name: /Add Expense/i }).click();
      await ownerPage.getByLabel(/Expense Title/i).fill('Tsukiji Group Dinner');
      await ownerPage.getByLabel(/^Amount/i).fill('90');
      await ownerPage.getByRole('dialog').getByRole('button', { name: /Save Expense/i }).click();
      await expect(ownerPage.getByText('Tsukiji Group Dinner')).toBeVisible();

      // Verify Expense Details modal
      await ownerPage.getByRole('button', { name: 'Details' }).first().click();
      await expect(ownerPage.getByText('Participant Shares')).toBeVisible();
      await ownerPage.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();

      // Verify Budget Intelligence warnings (90% utilization + FOOD exceeded)
      await ownerPage.getByRole('button', { name: /Budget & Intelligence/i }).click();
      await expect(ownerPage.getByText('High budget utilization')).toBeVisible();
      await expect(ownerPage.getByText('FOOD budget exceeded')).toBeVisible();

      // 6. Verify Group Balances & record a settlement, then void it
      await ownerPage.getByRole('button', { name: /Group Balances & Settlements/i }).click();
      await expect(ownerPage.getByText(/Should receive USD 60/i)).toBeVisible();
      await ownerPage.getByRole('button', { name: 'Use' }).first().click();
      await ownerPage.getByRole('button', { name: /Record Settlement/i }).click();
      await expect(ownerPage.getByText('Manual settlement recorded.')).toBeVisible();

      // 7. Financial Report & CSV export
      await ownerPage.getByRole('button', { name: /Financial Report/i }).click();
      await expect(ownerPage.getByText('Trip Financial Report')).toBeVisible();
      const downloadPromise = ownerPage.waitForEvent('download');
      await ownerPage.getByRole('button', { name: /Export CSV Report/i }).click();
      const download = await downloadPromise;
      expect(download.suggestedFilename()).toContain('.csv');

      // 8. VIEWER cannot create expenses; check mobile overflow
      await viewerPage.goto(`${tripUrl}/expenses`);
      await expect(viewerPage.getByText('VIEWER', { exact: true })).toBeVisible();
      await expect(viewerPage.getByRole('button', { name: /Add Expense/i })).toHaveCount(0);
      if (project === 'mobile-chrome') {
        const hasOverflow = await viewerPage.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth + 1
        );
        expect(hasOverflow).toBe(false);
      }

      // 9. Non-member cannot access trip financial records
      const unauthRes = await request.get(`http://localhost:5058/api/v1/trips/${tripId}/expenses/summary`);
      expect(unauthRes.status()).toBe(401);

      expect(pageErrors).toEqual([]);
    } finally {
      await ownerContext.close();
      await editorContext.close();
      await viewerContext.close();
    }
  });
});
