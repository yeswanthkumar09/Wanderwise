import { expect, test } from '@playwright/test';

async function signIn(page, { email, password }) {
  await page.goto('/auth/login');
  await page.getByLabel('Email Address').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign In' }).click();
}

test.describe('Wanderwise Phase 2 End-to-End Journeys', () => {
  test('Customer logs in, discovers destinations, saves, revisits saved, and removes saved destination', async ({
    page,
  }) => {
    await signIn(page, {
      email: 'customer@e2e.test',
      password: 'WanderWise123',
    });

    await expect(page).toHaveURL(/\/customer\/dashboard/);

    // Navigate to Discover inside CustomerLayout (open mobile drawer if needed)
    const menuButton = page.getByRole('button', { name: 'Open navigation menu' });
    if ((page.viewportSize()?.width ?? 1280) < 1024) {
      await menuButton.waitFor({ state: 'visible' });
      await menuButton.click();
      await page.getByLabel('Mobile navigation drawer').waitFor({ state: 'visible' });
    }
    await page.getByRole('link', { name: 'Discover', exact: true }).click();
    await expect(page).toHaveURL(/\/customer\/discover/);

    // Verify Kyoto E2E appears and open its detail page
    const kyotoLink = page.getByRole('link', { name: 'Kyoto E2E', exact: true });
    await expect(kyotoLink).toBeVisible();
    await kyotoLink.click();
    await expect(page).toHaveURL(/\/customer\/discover\/kyoto-e2e/);
    await expect(page.getByText('Fushimi Inari')).toBeVisible();
    await expect(page.getByLabel('Interactive destination map')).toBeVisible();

    // Save destination
    await page.getByRole('button', { name: 'Save Destination' }).click();
    await expect(page.getByRole('button', { name: 'Saved' })).toBeVisible();

    // Revisit Saved Places
    if ((page.viewportSize()?.width ?? 1280) < 1024) {
      await menuButton.waitFor({ state: 'visible' });
      await menuButton.click();
      await page.getByLabel('Mobile navigation drawer').waitFor({ state: 'visible' });
    }
    await page.getByRole('link', { name: 'Saved Places' }).click();
    await expect(page).toHaveURL(/\/customer\/saved/);
    await expect(page.getByRole('link', { name: 'Kyoto E2E', exact: true })).toBeVisible();

    // Remove saved destination
    await page.getByRole('button', { name: 'Remove' }).click();
    await expect(page.getByText('No saved destinations yet')).toBeVisible();
  });

  test('Administrator creates & publishes destination (becoming publicly discoverable) and approves seller passing server gate', async ({
    page,
    request,
    baseURL,
  }, testInfo) => {
    const project = testInfo.project.name;
    const uniqueSlug = `banff-e2e-${project}`;
    const uniqueName = `Banff ${project}`;
    const sellerEmail = `seller-${project}@e2e.test`;
    const sellerName = `Seller ${project}`;

    // Verify seller initially fails server-side verified-seller gate
    const sellerLoginPre = await request.post('http://localhost:5058/api/v1/auth/login', {
      data: { email: sellerEmail, password: 'WanderWise123' },
    });
    const sellerTokenPre = (await sellerLoginPre.json()).data.accessToken;
    const gatePre = await request.get('http://localhost:5058/api/v1/e2e/verified-seller-check', {
      headers: { Authorization: `Bearer ${sellerTokenPre}` },
    });
    expect(gatePre.status()).toBe(403);

    // Admin logs in
    await signIn(page, {
      email: 'admin@e2e.test',
      password: 'WanderWise123',
    });
    await expect(page).toHaveURL(/\/admin\/overview/);

    // Create destination
    const menuButton = page.getByRole('button', { name: 'Open navigation menu' });
    if ((page.viewportSize()?.width ?? 1280) < 1024) {
      await menuButton.waitFor({ state: 'visible' });
      await menuButton.click();
      await page.getByLabel('Mobile navigation drawer').waitFor({ state: 'visible' });
    }
    await page.getByRole('link', { name: 'Destination Management' }).click();
    await page.getByRole('link', { name: 'Create Destination' }).click();

    await page.getByLabel(/Destination Name/i).fill(uniqueName);
    await page.getByLabel(/URL Slug/i).fill(uniqueSlug);
    await page.getByLabel(/Country/i).fill('Canada');
    await page
      .getByLabel(/Short Description/i)
      .fill('Glacial valleys and alpine lakes across Banff National Park.');
    await page
      .getByLabel(/Detailed Editorial Overview/i)
      .fill(
        'Banff offers alpine passes, wildlife corridors, and seasonal park shuttles across the Canadian Rockies.'
      );
    await page.getByLabel(/Latitude/i).fill('51.4968');
    await page.getByLabel(/Longitude/i).fill('-115.9281');

    await page.getByRole('button', { name: 'Create Destination' }).click();
    await expect(page).toHaveURL(/\/admin\/destinations\/.*\/review/);

    // Publish destination
    await page.getByRole('button', { name: 'Publish' }).click();
    await page.getByRole('button', { name: 'Publish Destination' }).click();
    await expect(page.getByText(/Destination published/i)).toBeVisible();

    // Approve pending seller for this viewport project
    if ((page.viewportSize()?.width ?? 1280) < 1024) {
      await menuButton.waitFor({ state: 'visible' });
      await menuButton.click();
      await page.getByLabel('Mobile navigation drawer').waitFor({ state: 'visible' });
    }
    await page.getByRole('link', { name: 'Seller Verification' }).click();
    await page.getByLabel('Search Providers').fill(sellerEmail);
    await page.getByRole('button', { name: 'Search' }).click();
    await expect(page.getByText(sellerName)).toBeVisible();

    await page.getByRole('button', { name: 'Approve' }).first().click();
    await page.getByRole('button', { name: 'Approve Seller' }).click();
    await expect(page.getByText(new RegExp(`Approved seller "${sellerName}"`))).toBeVisible();

    // Approved seller passes server-side verified-seller gate
    const gatePost = await request.get('http://localhost:5058/api/v1/e2e/verified-seller-check', {
      headers: { Authorization: `Bearer ${sellerTokenPre}` },
    });
    expect(gatePost.status()).toBe(200);

    // Published destination is publicly discoverable without login
    const publicContext = await page.context().browser().newContext();
    const publicPage = await publicContext.newPage();
    await publicPage.goto(`${baseURL}/discover`);
    await expect(publicPage.getByRole('link', { name: uniqueName, exact: true })).toBeVisible();
    await publicContext.close();
  });
});
