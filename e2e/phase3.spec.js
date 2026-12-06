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
    // Ensure any previous drawer exit animation has fully unmounted before opening again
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

test.describe('Wanderwise Phase 3 Marketplace & Seller Portal End-to-End Journeys', () => {
  test('Full Seller Onboarding, Verification, Listing Moderation, Customer Discovery, Inquiry, Booking Request, Notification & Analytics Flow', async ({
    browser,
    request,
    baseURL,
  }, testInfo) => {
    test.setTimeout(90_000);

    const project = testInfo.project.name;
    const sellerEmail = `seller3-${project}@e2e.test`;
    const listingTitle = `Kyoto Morning Craft Walk ${project}`;
    const businessName = `Kansai Heritage Tours ${project}`;
    const viewport =
      project === 'mobile-chrome' ? { width: 390, height: 844 } : { width: 1280, height: 800 };

    const sellerContext = await browser.newContext({ baseURL, viewport });
    const adminContext = await browser.newContext({ baseURL, viewport });
    const customerContext = await browser.newContext({ baseURL, viewport });

    const sellerPage = await sellerContext.newPage();
    const adminPage = await adminContext.newPage();
    const customerPage = await customerContext.newPage();
    sellerPage.setDefaultTimeout(15_000);
    adminPage.setDefaultTimeout(15_000);
    customerPage.setDefaultTimeout(15_000);

    const consoleErrors = [];
    for (const [label, pg] of [
      ['seller', sellerPage],
      ['admin', adminPage],
      ['customer', customerPage],
    ]) {
      pg.on('pageerror', (err) => consoleErrors.push(`[${label} pageerror] ${err.message}`));
    }

    try {
      // 1. Seller signs in while PENDING_VERIFICATION and sees onboarding restriction
      await signIn(sellerPage, { email: sellerEmail, password: 'WanderWise123' });
      await expect(sellerPage).toHaveURL(/\/seller\/dashboard/);
      await expect(
        sellerPage.getByText(/Provider Verification Required Before Publishing/i)
      ).toBeVisible();

      // 2. Seller completes business profile and uploads private verification doc
      await navigateViaSidebar(sellerPage, 'Business Profile', /\/seller\/profile/);

      await sellerPage.getByLabel('Business Name').fill(businessName);
      await sellerPage.getByLabel('Country').fill('Japan');
      await sellerPage.getByLabel('City').fill('Kyoto');
      await sellerPage
        .getByLabel('Business Description')
        .fill('Licensed walking guides specializing in traditional Kyoto craft ateliers.');

      await sellerPage.getByRole('button', { name: 'Save Business Profile' }).click();
      await expect(sellerPage.getByText('Business profile saved.')).toBeVisible();

      await sellerPage.locator('input[type="file"][accept*=".pdf"]').setInputFiles({
        name: 'license.pdf',
        mimeType: 'application/pdf',
        buffer: Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF'),
      });
      await sellerPage.getByRole('button', { name: 'Upload Verification Document' }).click();
      await expect(sellerPage.getByText('Verification document uploaded securely.')).toBeVisible();
      await expect(sellerPage.getByText(/license\.pdf/i)).toBeVisible();

      // Private doc must never appear on public endpoints
      const publicPre = await request.get('http://localhost:5058/api/v1/marketplace/listings');
      expect(publicPre.status()).toBe(200);
      expect(await publicPre.text()).not.toContain('license.pdf');

      // 3. Admin inspects seller profile + private verification doc and approves seller
      await signIn(adminPage, { email: 'admin@e2e.test', password: 'WanderWise123' });
      await expect(adminPage).toHaveURL(/\/admin\/overview/);

      await navigateViaSidebar(adminPage, 'Seller Verification', /\/admin\/verifications/);

      await adminPage.getByLabel('Search Providers').fill(sellerEmail);
      await adminPage.getByRole('button', { name: 'Search' }).click();
      await expect(adminPage.getByText(sellerEmail)).toBeVisible();

      await adminPage.getByRole('button', { name: 'Inspect Profile & Docs' }).first().click();
      await expect(adminPage.getByText(/license\.pdf/i)).toBeVisible();
      await adminPage.getByRole('button', { name: 'Close modal' }).first().click();

      await adminPage.getByRole('button', { name: 'Approve' }).first().click();
      await adminPage.getByRole('button', { name: 'Approve Seller' }).click();
      await expect(adminPage.getByText(/Approved seller/i)).toBeVisible();

      // 4. Verified seller reloads dashboard, creates service listing, and submits for moderation
      await sellerPage.goto('/seller/dashboard');
      await expect(sellerPage.getByText(/Your provider account is verified/i)).toBeVisible();

      await navigateViaSidebar(sellerPage, 'Create Listing', /\/seller\/listings\/new/);

      await sellerPage.getByLabel('Listing Title').fill(listingTitle);
      await sellerPage
        .getByLabel('Short Summary')
        .fill('Small-group traditional textile and craft district walking tour.');
      await sellerPage
        .getByLabel('Detailed Description')
        .fill('Spend three guided hours visiting historic silk workshops and wooden townhouses.');
      await sellerPage.getByLabel('Country').fill('Japan');
      await sellerPage.getByLabel('City').fill('Kyoto');
      await sellerPage.getByLabel('Price Amount').fill('85');
      await sellerPage.getByRole('button', { name: 'Create & Submit for Review' }).click();

      await expect(sellerPage).toHaveURL(/\/seller\/listings/);
      await expect(sellerPage.getByText(listingTitle)).toBeVisible();
      await expect(sellerPage.getByText('PENDING_REVIEW')).toBeVisible();

      // 5. Public discovery does NOT expose PENDING_REVIEW listing before admin approval
      const preModRes = await request.get(
        `http://localhost:5058/api/v1/marketplace/listings?q=${encodeURIComponent(listingTitle)}`
      );
      expect((await preModRes.json()).data.items).toHaveLength(0);

      // 6. Admin approves the listing under Listing Moderation
      await navigateViaSidebar(adminPage, 'Listing Moderation', /\/admin\/moderation/);

      await adminPage.getByLabel('Search Listings').fill(listingTitle);
      await adminPage.getByRole('button', { name: 'Search' }).click();
      await expect(adminPage.getByText(listingTitle)).toBeVisible();

      await adminPage.getByRole('button', { name: 'Approve' }).first().click();
      await adminPage.getByRole('button', { name: 'Approve & Publish' }).click();
      await expect(adminPage.getByText(/Approved and published/i)).toBeVisible();

      // 7. Customer signs in, discovers listing, sends Inquiry and non-binding Booking Request
      await signIn(customerPage, { email: 'customer@e2e.test', password: 'WanderWise123' });
      await expect(customerPage).toHaveURL(/\/customer\/dashboard/);
      await navigateViaSidebar(customerPage, 'Marketplace', /\/customer\/marketplace/);

      await customerPage.getByLabel('Search Services').fill(listingTitle);
      await customerPage.getByRole('button', { name: 'Apply' }).click();

      const listingLink = customerPage
        .getByRole('link', { name: listingTitle, exact: true })
        .first();
      await expect(listingLink).toBeVisible();
      await listingLink.click();

      await expect(customerPage.getByText(/not a confirmed reservation/i)).toBeVisible();

      await customerPage.getByRole('button', { name: 'Ask Provider a Question' }).click();
      await customerPage.getByLabel('Inquiry Subject').fill(`Wheelchair route ${project}`);
      await customerPage.getByLabel('Your Message').fill('Are the workshop entrances step-free?');
      await customerPage.getByRole('button', { name: 'Send Inquiry' }).click();
      await expect(customerPage.getByText(/Your inquiry has been sent/i)).toBeVisible();

      await customerPage.getByRole('button', { name: 'Request Booking' }).click();
      const futureDate = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
      await customerPage.getByLabel('Requested Date').fill(futureDate);
      await customerPage.getByLabel('Group Size').fill('2');
      await customerPage.getByLabel('Notes for Provider (optional)').fill('Morning session please.');
      await customerPage.getByRole('button', { name: 'Submit Booking Request' }).click();
      await expect(customerPage.getByText(/Status: PENDING/i)).toBeVisible();

      // 8. Seller checks Notifications, answers Inquiry, accepts Booking Request, checks Analytics
      await navigateViaSidebar(sellerPage, 'Notifications', /\/seller\/notifications/);
      await expect(sellerPage.getByText(/Listing approved and published/i).first()).toBeVisible();

      await navigateViaSidebar(sellerPage, 'Customer Inquiries', /\/seller\/inquiries/);
      await expect(sellerPage.getByText(`Wheelchair route ${project}`)).toBeVisible();
      await sellerPage
        .getByLabel('Write Reply')
        .first()
        .fill('Yes, main workshop studios are ground-floor accessible.');
      await sellerPage.getByRole('button', { name: 'Send Response' }).first().click();
      await expect(sellerPage.getByText('Inquiry response sent and traveler notified.')).toBeVisible();

      await navigateViaSidebar(sellerPage, 'Booking Requests', /\/seller\/bookings/);
      await sellerPage.getByRole('button', { name: 'Accept Request' }).first().click();
      await sellerPage
        .getByLabel('Message to Traveler (optional)')
        .fill('We look forward to hosting your morning walk.');
      await sellerPage.getByRole('button', { name: 'Confirm Acceptance' }).click();
      await expect(sellerPage.getByText(/Booking request marked ACCEPTED/i)).toBeVisible();

      await navigateViaSidebar(sellerPage, 'Listing Analytics', /\/seller\/analytics/);
      await expect(sellerPage.getByText('Listing Engagement Comparison')).toBeVisible();

      // 9. Customer checks My Booking Requests and sees ACCEPTED + explicit non-binding payment disclaimer
      await navigateViaSidebar(customerPage, 'Booking Requests', /\/customer\/booking-requests/);
      await expect(customerPage.getByText(listingTitle).first()).toBeVisible();
      await expect(
        customerPage
          .getByText(/Accepted by Provider \(Non-Binding Coordination — No Payment Processed\)/i)
          .first()
      ).toBeVisible();

      expect(consoleErrors).toEqual([]);
    } finally {
      await sellerContext.close();
      await adminContext.close();
      await customerContext.close();
    }
  });
});
