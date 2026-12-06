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

test.describe('Wanderwise Phase 4 Trip Planning & Itinerary Management End-to-End', () => {
  test('Customer creates trip, builds multi-day itinerary with destination & listing, detects conflict, collaborates (Editor/Viewer), and archives/restores', async ({
    browser,
    baseURL,
  }, testInfo) => {
    test.setTimeout(90_000);
    const project = testInfo.project.name;
    const viewport =
      project === 'mobile-chrome' ? { width: 390, height: 844 } : { width: 1280, height: 800 };

    const tripTitle = `Kyoto Autumn Plan ${project}`;

    const ownerContext = await browser.newContext({ baseURL, viewport });
    const editorContext = await browser.newContext({ baseURL, viewport });
    const viewerContext = await browser.newContext({ baseURL, viewport });

    const ownerPage = await ownerContext.newPage();
    const editorPage = await editorContext.newPage();
    const viewerPage = await viewerContext.newPage();
    ownerPage.setDefaultTimeout(15_000);
    editorPage.setDefaultTimeout(15_000);
    viewerPage.setDefaultTimeout(15_000);

    const consoleErrors = [];
    for (const [label, pg] of [
      ['owner', ownerPage],
      ['editor', editorPage],
      ['viewer', viewerPage],
    ]) {
      pg.on('pageerror', (err) => consoleErrors.push(`${label}: ${err.message}`));
    }

    try {
      // 1. Owner signs in and opens My Trips
      await signIn(ownerPage, { email: 'customer@e2e.test', password: 'WanderWise123' });
      await expect(ownerPage).toHaveURL(/\/customer\/dashboard/);
      await navigateViaSidebar(ownerPage, 'My Trips', /\/customer\/trips/);

      // 2. Create Trip via 5-step wizard (including invalid date range check)
      await ownerPage.getByRole('link', { name: /Create New Trip/i }).click();
      await expect(ownerPage).toHaveURL(/\/customer\/trips\/new/);

      await ownerPage.getByLabel(/Trip Name/i).fill(tripTitle);
      await ownerPage.getByLabel(/Starting Location/i).fill('San Francisco, USA');
      await ownerPage.getByRole('button', { name: /Continue/i }).click();

      // Step 2: test invalid date range first
      await ownerPage.getByLabel(/Departure Date/i).fill('2026-12-14');
      await ownerPage.getByLabel(/Return Date/i).fill('2026-12-10');
      await ownerPage.getByRole('button', { name: /Continue/i }).click();
      await expect(ownerPage.getByRole('alert')).toContainText(
        'Return date cannot precede departure date'
      );

      // Fix dates (Dec 10 to Dec 12 = 3 days)
      await ownerPage.getByLabel(/Departure Date/i).fill('2026-12-10');
      await ownerPage.getByLabel(/Return Date/i).fill('2026-12-12');
      await ownerPage.getByRole('button', { name: /Continue/i }).click();

      // Step 3 (Travelers) -> Step 4 (Budget) -> Step 5 (Review)
      await ownerPage.getByRole('button', { name: /Continue/i }).click();
      await ownerPage.getByRole('button', { name: /Continue/i }).click();
      await expect(ownerPage.getByText('Step 5: Review & Create')).toBeVisible();
      await ownerPage.getByRole('button', { name: /Create Trip/i }).click();

      // Lands on Trip Overview
      await expect(ownerPage).toHaveURL(/\/customer\/trips\/[0-9a-f]{24}$/);
      await expect(ownerPage.getByRole('heading', { name: tripTitle })).toBeVisible();
      const tripUrl = ownerPage.url();

      // 3. Invite Editor & Viewer
      await ownerPage.getByLabel(/Traveler Email/i).fill('collaborator@e2e.test');
      await ownerPage.getByLabel(/Permission Role/i).selectOption('EDITOR');
      await ownerPage.getByRole('button', { name: /Send Invite/i }).click();
      await expect(ownerPage.getByText('Invitation sent to traveler.')).toBeVisible();

      await ownerPage.getByLabel(/Traveler Email/i).fill('viewer@e2e.test');
      await ownerPage.getByLabel(/Permission Role/i).selectOption('VIEWER');
      await ownerPage.getByRole('button', { name: /Send Invite/i }).click();

      // 4. Open Itinerary Builder, add published Destination + Marketplace Listing + Conflict check + Reorder
      await ownerPage.getByRole('link', { name: /Open Itinerary Builder/i }).click();
      await expect(ownerPage).toHaveURL(/\/itinerary$/);

      // Add Published Destination
      await ownerPage.getByRole('button', { name: /Add Activity/i }).first().click();
      await ownerPage.getByRole('button', { name: 'Published Destination' }).click();
      await ownerPage.getByLabel(/Choose Published Destination/i).selectOption({ index: 1 });
      await ownerPage.getByLabel(/Start Time/i).fill('09:00');
      await ownerPage.getByLabel(/End Time/i).fill('11:00');
      await ownerPage.getByRole('dialog').getByRole('button', { name: /^Add Activity$/i }).click();
      await expect(ownerPage.getByText('Kyoto E2E').first()).toBeVisible();
      await expect(ownerPage.getByLabel('Interactive itinerary map')).toBeVisible();

      // Add Marketplace Listing with overlapping time (10:00 - 12:00) -> conflict warning
      await ownerPage.getByRole('button', { name: /Add Activity/i }).first().click();
      await ownerPage.getByRole('button', { name: 'Marketplace Service' }).click();
      await ownerPage.getByLabel(/Choose Marketplace Listing/i).selectOption({ index: 1 });
      await ownerPage.getByLabel(/Start Time/i).fill('10:00');
      await ownerPage.getByLabel(/End Time/i).fill('12:00');
      await ownerPage.getByRole('dialog').getByRole('button', { name: /^Add Activity$/i }).click();
      await expect(ownerPage.getByRole('alert')).toContainText('Time conflict detected');
      await expect(ownerPage.getByText('Planning Intelligence')).toBeVisible();

      // Reorder: move Kyoto Tea & Garden Walk E2E up, and mark first activity complete
      await ownerPage
        .getByRole('button', { name: /Move Kyoto Tea & Garden Walk E2E up/i })
        .click();
      await ownerPage.getByRole('button', { name: 'Complete' }).first().click();
      await expect(ownerPage.getByText(/1 of 2 activities completed/i)).toBeVisible();

      // 5. Editor accepts invitation & adds a custom activity
      await signIn(editorPage, { email: 'collaborator@e2e.test', password: 'WanderWise123' });
      await expect(editorPage).toHaveURL(/\/customer\/dashboard/);
      await navigateViaSidebar(editorPage, 'My Trips', /\/customer\/trips/);
      await editorPage.getByRole('button', { name: 'Accept' }).first().click();
      await expect(editorPage.getByText(tripTitle)).toBeVisible();

      await editorPage.goto(`${tripUrl}/itinerary`);
      await editorPage.getByRole('button', { name: /Add Activity/i }).first().click();
      await editorPage.getByLabel(/Activity Title/i).fill('Editor Evening Ramen');
      await editorPage.getByRole('dialog').getByRole('button', { name: /^Add Activity$/i }).click();
      await expect(editorPage.getByRole('heading', { name: 'Editor Evening Ramen' })).toBeVisible();

      // 6. Viewer accepts invitation & sees read-only itinerary (cannot add/edit)
      await signIn(viewerPage, { email: 'viewer@e2e.test', password: 'WanderWise123' });
      await expect(viewerPage).toHaveURL(/\/customer\/dashboard/);
      await navigateViaSidebar(viewerPage, 'My Trips', /\/customer\/trips/);
      await viewerPage.getByRole('button', { name: 'Accept' }).first().click();
      await viewerPage.goto(`${tripUrl}/itinerary`);
      await expect(viewerPage.getByText('VIEWER', { exact: true })).toBeVisible();
      await expect(viewerPage.getByRole('button', { name: /Add Activity/i })).toHaveCount(0);
      if (project === 'mobile-chrome') {
        const hasHorizontalOverflow = await viewerPage.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth + 1
        );
        expect(hasHorizontalOverflow).toBe(false);
      }

      // 7. Owner archives and restores trip
      await ownerPage.goto(tripUrl);
      await ownerPage.getByRole('button', { name: 'Archive' }).click();
      await expect(ownerPage.getByText('Trip archived.')).toBeVisible();
      await ownerPage.getByRole('button', { name: 'Restore Trip' }).click();
      await expect(ownerPage.getByText('Trip restored.')).toBeVisible();

      expect(consoleErrors).toEqual([]);
    } finally {
      await ownerContext.close();
      await editorContext.close();
      await viewerContext.close();
    }
  });
});
