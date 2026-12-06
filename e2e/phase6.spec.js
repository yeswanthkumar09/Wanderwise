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

test.describe('Wanderwise Phase 6 Recommendation & Route Intelligence End-to-End', () => {
  test('Personalized Discovery, Preferences, Trip Recommendations, Route Optimization Preview/Reject/Confirm, Feasibility & Mobile Flow', async ({
    page,
    request,
  }, testInfo) => {
    test.setTimeout(90_000);
    const project = testInfo.project.name;

    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    // 1. Customer logs in and opens Discover Destinations
    await signIn(page, { email: 'customer@e2e.test', password: 'WanderWise123' });
    await expect(page).toHaveURL(/\/customer\/dashboard/);
    await navigateViaSidebar(page, 'Discover', /\/customer\/discover/);

    // 2. Verify recommendations from seeded test fixture & update travel preferences
    await expect(page.getByText(/Curated Discovery Picks|Recommended for You/i)).toBeVisible();
    await expect(page.getByText('Kyoto E2E').first()).toBeVisible();

    await page.getByRole('button', { name: /Travel Preferences/i }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'CULTURE', exact: true }).click();
    await page.getByRole('dialog').getByLabel(/Max Daily Budget/i).fill('250');
    await page.getByRole('dialog').getByRole('button', { name: /Save Preferences/i }).click();
    await expect(page.getByText('Recommended for You')).toBeVisible();

    // 3. Create a trip and open Route & Feasibility Planner
    await navigateViaSidebar(page, 'My Trips', /\/customer\/trips/);
    await page.getByRole('link', { name: /Create New Trip/i }).click();
    await page.getByLabel(/Trip Name/i).fill(`Phase6 Route Trip ${project}`);
    await page.getByRole('button', { name: /Continue/i }).click();
    await page.getByLabel(/Departure Date/i).fill('2027-07-01');
    await page.getByLabel(/Return Date/i).fill('2027-07-03');
    await page.getByRole('button', { name: /Continue/i }).click();
    await page.getByRole('button', { name: /Continue/i }).click();
    await page.getByRole('button', { name: /Continue/i }).click();
    await page.getByRole('button', { name: /Create Trip/i }).click();
    await expect(page).toHaveURL(/\/customer\/trips\/[0-9a-f]{24}$/);
    const tripUrl = page.url();
    const tripId = tripUrl.split('/').pop();

    await page.getByRole('link', { name: /Route & Feasibility/i }).click();
    await expect(page).toHaveURL(/\/route-planner$/);

    // 4. Add multiple stops, preview optimization, reject first, then confirm
    await page.getByLabel('Stop Name').fill('Kyoto Station');
    await page.getByLabel('Lat').fill('34.9858');
    await page.getByLabel('Lng').fill('135.7588');
    await page.getByRole('button', { name: 'Add stop' }).click();

    await page.getByLabel('Stop Name').fill('Arashiyama');
    await page.getByLabel('Lat').fill('35.0094');
    await page.getByLabel('Lng').fill('135.6668');
    await page.getByRole('button', { name: 'Add stop' }).click();

    await page.getByLabel('Stop Name').fill('Fushimi Inari');
    await page.getByLabel('Lat').fill('34.9671');
    await page.getByLabel('Lng').fill('135.7727');
    await page.getByRole('button', { name: 'Add stop' }).click();

    await expect(page.getByText(/Distance:/i)).toBeVisible();
    await expect(page.getByText('Travel Feasibility Intelligence')).toBeVisible();

    await page.getByRole('button', { name: /Preview Route Optimization/i }).click();
    await expect(page.getByText('Proposed Route Order')).toBeVisible();
    await page.getByRole('button', { name: 'Reject' }).click();
    await expect(page.getByText(/Optimization rejected/i)).toBeVisible();

    await page.getByRole('button', { name: /Preview Route Optimization/i }).click();
    await page.getByRole('button', { name: 'Confirm Order' }).click();
    await expect(page.getByText(/Confirmed optimized stop order/i)).toBeVisible();

    // 5. Mobile horizontal overflow check
    if (project === 'mobile-chrome') {
      const hasOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1
      );
      expect(hasOverflow).toBe(false);
    }

    // 6. Unauthenticated trip recommendation request rejected
    const unauthRes = await request.get(`http://localhost:5058/api/v1/trips/${tripId}/recommendations`);
    expect(unauthRes.status()).toBe(401);

    expect(pageErrors).toEqual([]);
  });
});
