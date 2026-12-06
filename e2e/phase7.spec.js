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

test.describe('Wanderwise Phase 7 AI Travel Copilot End-to-End', () => {
  test('Copilot Recommendations, Authorized Trip Context, Itinerary Optimization Confirmation, Sources & Mobile Flow', async ({
    page,
    request,
  }, testInfo) => {
    test.setTimeout(90_000);
    const project = testInfo.project.name;

    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    // 1. Log in as customer and create a trip with 2 activities
    await signIn(page, { email: 'customer@e2e.test', password: 'WanderWise123' });
    await expect(page).toHaveURL(/\/customer\/dashboard/);

    await navigateViaSidebar(page, 'My Trips', /\/customer\/trips/);
    await page.getByRole('link', { name: /Create New Trip/i }).click();
    await page.getByLabel(/Trip Name/i).fill(`Phase7 Copilot Trip ${project}`);
    await page.getByRole('button', { name: /Continue/i }).click();
    await page.getByLabel(/Departure Date/i).fill('2027-08-01');
    await page.getByLabel(/Return Date/i).fill('2027-08-03');
    await page.getByRole('button', { name: /Continue/i }).click();
    await page.getByRole('button', { name: /Continue/i }).click();
    await page.getByRole('button', { name: /Continue/i }).click();
    await page.getByRole('button', { name: /Create Trip/i }).click();
    await expect(page).toHaveURL(/\/customer\/trips\/[0-9a-f]{24}$/);
    const tripId = page.url().split('/').pop();

    // Add 2 activities in Itinerary Builder
    await page.getByRole('link', { name: /Open Itinerary Builder/i }).click();
    await expect(page).toHaveURL(/\/itinerary$/);

    await page.getByRole('button', { name: /Add Activity/i }).first().click();
    await page.getByRole('dialog').getByLabel(/Activity Title/i).fill('Fushimi Shrine');
    await page.getByRole('dialog').getByLabel(/Activity Title/i).press('Enter');
    await expect(page.getByRole('heading', { name: 'Fushimi Shrine' })).toBeVisible();

    await page.getByRole('button', { name: /Add Activity/i }).first().click();
    await page.getByRole('dialog').getByLabel(/Activity Title/i).fill('Kinkakuji Pavilion');
    await page.getByRole('dialog').getByLabel(/Activity Title/i).press('Enter');
    await expect(page.getByRole('heading', { name: 'Kinkakuji Pavilion' })).toBeVisible();

    // 2. Open AI Travel Copilot linked to this trip
    await page.goto(`/customer/copilot?tripId=${tripId}`);
    await expect(page.getByRole('main').getByRole('heading', { name: /AI Travel Copilot/i })).toBeVisible();
    await expect(page.getByText('Trip Context Linked')).toBeVisible();

    // 3. Ask for destination recommendations & verify seeded Kyoto E2E + sources
    await page.getByLabel('Ask AI Travel Copilot').fill('Recommend mountain adventure destinations');
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(page.getByText('Kyoto E2E').first()).toBeVisible();
    await expect(page.getByText(/Sources & Provenance/i).first()).toBeVisible();

    // 4. Ask about existing trip & verify authorized trip context
    await page.getByLabel('Ask AI Travel Copilot').fill('Tell me about my existing trip');
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(page.getByText(new RegExp(`Phase7 Copilot Trip ${project}`)).first()).toBeVisible();

    // 5. Ask for itinerary optimization -> verify preview + Confirm Action -> EXECUTED
    await page.getByLabel('Ask AI Travel Copilot').fill('Please optimize itinerary for my trip');
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(page.getByText('Proposed Itinerary Optimization')).toBeVisible();
    await page.getByRole('button', { name: /Confirm Action/i }).click();
    await expect(page.getByText('EXECUTED').first()).toBeVisible();

    // 6. Mobile horizontal overflow check
    if (project === 'mobile-chrome') {
      const hasOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1
      );
      expect(hasOverflow).toBe(false);
    }

    // 7. Security check: unauthenticated access to AI endpoints rejected
    const unauthRes = await request.get('http://localhost:5058/api/v1/ai/conversations');
    expect(unauthRes.status()).toBe(401);

    expect(pageErrors).toEqual([]);
  });
});
