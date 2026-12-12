import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

const mailpitApi = process.env['MAILPIT_API_URL'] ?? 'http://127.0.0.1:54324';
const appOrigin = new URL(process.env['PLAYWRIGHT_BASE_URL'] ?? 'http://127.0.0.1:3000').origin;
const password = `Dairybuy-E2E-Only-2026-${randomUUID()}!`;

async function expectAccountRoute(page: Page) {
  await expect(page).toHaveURL((url) => url.pathname === '/account');
}

async function logoutCustomer(page: Page) {
  const originBeforeLogout = new URL(page.url()).origin;
  const logoutResponsePromise = page.waitForResponse((response) =>
    response.url().endsWith('/auth/logout') && response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Logout' }).click();
  const logoutResponse = await logoutResponsePromise;
  expect(logoutResponse.status()).toBe(303);
  await expect(page).toHaveURL((url) => url.origin === originBeforeLogout && url.pathname === '/login');
  const cartResponse = await page.request.get(new URL('/api/cart', page.url()).toString());
  expect(cartResponse.status()).toBe(401);
}

function newTestEmail() {
  return `dairybuy-e2e+${randomUUID()}@example.test`;
}

async function confirmationLink(request: APIRequestContext, email: string): Promise<string> {
  let link: string | undefined;

  await expect.poll(async () => {
    const listResponse = await request.get(`${mailpitApi}/api/v1/messages?limit=50`);
    if (!listResponse.ok()) return false;

    const list = (await listResponse.json()) as {
      messages?: Array<{ ID: string; To?: Array<{ Address?: string }> }>;
    };
    const message = list.messages?.find((item) =>
      item.To?.some((recipient) => recipient.Address?.toLowerCase() === email.toLowerCase()),
    );
    if (!message) return false;

    const detailResponse = await request.get(
      `${mailpitApi}/api/v1/message/${encodeURIComponent(message.ID)}`,
    );
    if (!detailResponse.ok()) return false;

    const detail = (await detailResponse.json()) as { HTML?: string; Text?: string };
    const body = `${detail.HTML ?? ''}\n${detail.Text ?? ''}`;
    const href = body.match(/href=["']([^"']*(?:\/auth\/v1\/verify|\/verify)[^"']*)["']/i)?.[1];
    if (!href) return false;

    link = href.replace(/&amp;/g, '&').replace(/&#x3D;/gi, '=');
    return true;
  }, { timeout: 20_000, intervals: [250, 500, 1_000] }).toBe(true);

  if (!link) throw new Error(`No Supabase confirmation link arrived for ${email}`);
  const parsed = new URL(link);
  expect(parsed.hostname).toBe('127.0.0.1');
  expect(parsed.protocol).toBe('http:');
  return link;
}

async function signupAndConfirm(page: Page, request: APIRequestContext, nextPath = '/account') {
  const email = newTestEmail();

  await page.goto(`/signup?next=${encodeURIComponent(nextPath)}`);
  await page.getByLabel('Full name').fill('Dairybuy E2E Customer');
  await page.getByLabel('Email').fill(email);
  await expect(page.getByLabel('Password')).toHaveAttribute('minlength', '12');
  await page.getByRole('textbox', { name: 'Password', exact: true }).fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();

  await expect(page.getByRole('status')).toContainText('confirm your email address');
  const link = await confirmationLink(request, email);
  await page.goto(link);

  await expect(page).toHaveURL((url) => url.pathname === nextPath);
  if (nextPath === '/account') {
    await expect(page.getByRole('heading', { name: /Hello, Dairybuy E2E Customer/i })).toBeVisible();
  }
  return { email };
}

test.describe('Dairybuy Supabase authentication browser flows', () => {
  test('signup rejects a password below the 12-character policy before creating an account', async ({ page }) => {
    await page.goto('/signup');
    await page.getByLabel('Full name').fill('Dairybuy Short Password');
    await page.getByLabel('Email').fill(newTestEmail());
    await page.getByRole('textbox', { name: 'Password', exact: true }).fill('short-pass');
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByRole('alert')).toContainText('at least 12 characters');
    await expect(page).toHaveURL((url) => url.pathname === '/signup');
  });

  test('signup confirms email and provisions a customer account', async ({ page, request }) => {
    await signupAndConfirm(page, request);
    await expect(page.getByText('Email address', { exact: true })).toBeVisible();
    await expect(page.getByText('customer', { exact: true })).toHaveCount(0);
    await expect(page.getByText('Role', { exact: true })).toHaveCount(0);
  });

  test('signup preserves the intended checkout destination after email confirmation', async ({ page, request }) => {
    await signupAndConfirm(page, request, '/checkout');
    await expect(page.getByRole('heading', { name: 'Complete your order' })).toBeVisible();
  });

  test('guest bag survives signup confirmation opened in a new tab', async ({ page, request, context }) => {
    const email = newTestEmail();

    await page.goto('/');
    const featuredProducts = page.getByRole('region', { name: 'Featured products' });
    const addToBag = featuredProducts.getByRole('button', { name: 'Add to Bag', exact: true }).first();
    await expect(addToBag).toBeEnabled({ timeout: 20_000 });
    const productCard = addToBag.locator('xpath=ancestor::article');
    const productName = (await productCard.getByRole('heading').first().innerText()).trim();
    await addToBag.click();

    const guestBag = page.getByRole('dialog', { name: 'Selection Bag' });
    await expect(guestBag).toBeVisible();
    await expect(guestBag.locator('li').filter({ hasText: productName })).toBeVisible();
    for (const fee of ['Delivery Charges', 'Platform Fee', 'Packaging Fee']) {
      await expect(guestBag.getByText(fee, { exact: true })).toBeVisible();
    }
    await expect(guestBag.getByText('FREE', { exact: true })).toHaveCount(3);
    await guestBag.getByRole('button', { name: 'Close selection bag' }).click();

    await page.goto(`/signup?next=${encodeURIComponent('/checkout')}`);
    await page.getByLabel('Full name').fill('Dairybuy New Tab Customer');
    await page.getByLabel('Email').fill(email);
    await page.getByRole('textbox', { name: 'Password', exact: true }).fill(password);
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByRole('status')).toContainText('confirm your email address');

    const link = await confirmationLink(request, email);
    const confirmationPage = await context.newPage();
    try {
      await confirmationPage.goto(link);
      await expect(confirmationPage).toHaveURL((url) =>
        url.pathname === '/checkout',
      );

      await confirmationPage.getByRole('button', { name: /Open bag/ }).click();
      const confirmedBag = confirmationPage.getByRole('dialog', { name: 'Selection Bag' });
      await expect(confirmedBag).toBeVisible();
      await expect(confirmedBag.locator('li').filter({ hasText: productName })).toBeVisible();

      await expect.poll(async () => {
        const response = await confirmationPage.request.get(`${appOrigin}/api/cart`);
        if (!response.ok()) return 0;
        const payload = (await response.json()) as {
          data?: { items?: Array<{ quantity?: number }> };
        };
        return payload.data?.items?.reduce((sum, item) => sum + (item.quantity ?? 0), 0) ?? 0;
      }).toBe(1);
    } finally {
      await confirmationPage.close();
    }

    // The original signup tab still has the guest snapshot in sessionStorage.
    // It must not merge that snapshot into the already-merged account cart.
    await page.goto('/checkout');
    await page.getByRole('button', { name: /Open bag/ }).click();
    const originalTabBag = page.getByRole('dialog', { name: 'Selection Bag' });
    await expect(originalTabBag.getByText('1 item in your bag', { exact: true })).toBeVisible();
  });

  test('the complete admin route tree requires authentication and rejects customer accounts', async ({ page, request }) => {
    const exportUrl = `${appOrigin}/api/admin/reports/export?report=orders&from=2026-12-01&to=2026-12-08`;
    const anonymousExport = await request.get(exportUrl);
    expect(anonymousExport.status()).toBe(401);
    for (const path of [
      '/admin', '/admin/orders', '/admin/inventory', '/admin/customers',
      '/admin/customers/a5555555-0000-4000-8000-000000000002',
      '/admin/subscription-deliveries', '/admin/subscription-deliveries/a5555555-0000-4000-8000-000000000002',
      '/admin/catalogue', '/admin/vendors', '/admin/pricing',
      '/admin/reports', '/admin/reports/orders', '/admin/reports/subscriptions',
      '/admin/reports/products', '/admin/reports/deliveries', '/admin/reports/inventory',
      '/admin/reports/refunds-wallet', '/admin/settings',
    ]) {
      await page.goto(path);
      await expect(page).toHaveURL((url) =>
        url.pathname === '/admin/login' && url.searchParams.get('next') === '/admin',
      );
    }

    await signupAndConfirm(page, request);
    for (const path of [
      '/admin',
      '/admin/orders',
      '/admin/orders/a5555555-0000-4000-8000-000000000002',
      '/admin/inventory',
      '/admin/customers',
      '/admin/customers/a5555555-0000-4000-8000-000000000002',
      '/admin/subscription-deliveries',
      '/admin/subscription-deliveries/a5555555-0000-4000-8000-000000000002',
      '/admin/catalogue',
      '/admin/vendors',
      '/admin/pricing',
      '/admin/reports',
      '/admin/reports/orders',
      '/admin/reports/subscriptions',
      '/admin/reports/products',
      '/admin/reports/deliveries',
      '/admin/reports/inventory',
      '/admin/reports/refunds-wallet',
      '/admin/settings',
    ]) {
      await page.goto(path);
      await expectAccountRoute(page);
    }
    const customerExport = await page.context().request.get(exportUrl);
    expect(customerExport.status()).toBe(403);
  });

  test('invalid credentials do not create an authenticated session', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Email').fill(newTestEmail());
    await page.getByRole('textbox', { name: 'Password', exact: true }).fill('Definitely-Wrong-Password-2026!');
    await page.getByRole('button', { name: 'Login' }).click();

    await expect(page.getByText('The email or password is incorrect.', { exact: true })).toBeVisible();
    await expect(page).toHaveURL((url) => url.pathname === '/login');
  });

  test('mobile navigation logout submits before the menu unmounts', async ({ page, request }) => {
    await signupAndConfirm(page, request);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Open navigation menu' }).click();

    const mobileNavigation = page.getByRole('navigation', { name: 'Mobile navigation' });
    const logoutButton = mobileNavigation.getByRole('button', { name: 'Logout' });
    await expect(logoutButton).toBeVisible();

    const originBeforeLogout = new URL(page.url()).origin;
    const logoutResponsePromise = page.waitForResponse((response) =>
      response.url().endsWith('/auth/logout') && response.request().method() === 'POST',
    );
    await logoutButton.click();
    const logoutResponse = await logoutResponsePromise;
    expect(logoutResponse.status()).toBe(303);
    await expect(page).toHaveURL((url) => url.origin === originBeforeLogout && url.pathname === '/login');
    const cartResponse = await page.request.get(new URL('/api/cart', page.url()).toString());
    expect(cartResponse.status()).toBe(401);
  });

  test('login persists across reload and logout protects the account route', async ({ page, request }) => {
    const { email } = await signupAndConfirm(page, request);

    await logoutCustomer(page);

    await page.getByLabel('Email').fill(email);
    await page.getByRole('textbox', { name: 'Password', exact: true }).fill(password);
    await page.getByRole('button', { name: 'Login' }).click();
    await expectAccountRoute(page);
    await expect(page.getByText(email, { exact: true })).toBeVisible();

    await page.reload();
    await expectAccountRoute(page);
    await expect(page.getByText(email, { exact: true })).toBeVisible();

    await logoutCustomer(page);
    await page.goto('/account');
    await expect(page).toHaveURL((url) => url.pathname === '/login' && url.searchParams.get('next') === '/account');
  });

  test('login returns the customer to the protected page that requested authentication', async ({ page, request }) => {
    const { email } = await signupAndConfirm(page, request);

    await logoutCustomer(page);

    // Signed-out visit to a protected page must bounce to /login carrying ?next=.
    await page.goto('/checkout');
    await expect(page).toHaveURL((url) =>
      url.pathname === '/login' && url.searchParams.get('next') === '/checkout',
    );

    await page.getByLabel('Email').fill(email);
    await page.getByRole('textbox', { name: 'Password', exact: true }).fill(password);
    await page.getByRole('button', { name: 'Login' }).click();

    // signInAction must honor the hidden `next` field instead of always
    // falling back to /account.
    await expect(page).toHaveURL((url) => url.pathname === '/checkout');
    await expect(page.getByRole('heading', { name: 'Complete your order' })).toBeVisible();
  });

  test('session refresh keeps the customer authenticated after JWT expiry', async ({ page, request }) => {
    const { email } = await signupAndConfirm(page, request);

    // Local Supabase JWT expiry is configured to 60 seconds for this disposable test stack.
    await page.waitForTimeout(65_000);
    await page.reload();

    await expectAccountRoute(page);
    await expect(page.getByText(email, { exact: true })).toBeVisible();
  });
  test('password visibility toggles on login and signup without changing the value', async ({ page }) => {
    await page.goto('/login');
    const loginPassword = page.getByRole('textbox', { name: 'Password', exact: true });
    await loginPassword.fill('Private-Test-Password-2026!');
    await expect(loginPassword).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: 'Show password' }).click();
    await expect(loginPassword).toHaveAttribute('type', 'text');
    await expect(loginPassword).toHaveValue('Private-Test-Password-2026!');
    await page.getByRole('button', { name: 'Hide password' }).click();
    await expect(loginPassword).toHaveAttribute('type', 'password');

    await page.goto('/signup');
    const signupPassword = page.getByRole('textbox', { name: 'Password', exact: true });
    await signupPassword.fill('Private-Test-Password-2026!');
    await expect(signupPassword).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: 'Show password' }).click();
    await expect(signupPassword).toHaveAttribute('type', 'text');
    await expect(signupPassword).toHaveValue('Private-Test-Password-2026!');
  });

  test('mobile touch changes milk type and volume, adds a live-priced pack, and follows the vendor CTA', async ({ browser }) => {
    const page = await browser.newPage({
      baseURL: appOrigin,
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    try {
      await page.goto('/');
      const configurator = page.locator('#milk-configurator');
      await expect(configurator).toBeVisible();

      const milkTypes = configurator.getByRole('group', { name: 'Choose milk type' });
      const buffaloMilk = milkTypes.getByRole('button', { name: 'Buffalo Milk' });
      await buffaloMilk.tap();
      await expect(buffaloMilk).toHaveAttribute('aria-pressed', 'true');
      const volume = configurator.getByRole('combobox', { name: 'Select delivery volume from 500 ml to 10 L' });
      await volume.selectOption('0.5');

      const vendorChoice = configurator.getByRole('button', { name: /Healthy Haryana Milk Centre/ });
      await expect(vendorChoice).toBeVisible();
      await vendorChoice.tap();

      const total = configurator.getByText('Total payable').locator('..').getByRole('definition');
      await expect(total).not.toHaveText('Checking…', { timeout: 20000 });
      await expect(total).toContainText('₹');

      const addMilk = configurator.getByRole('button', { name: /^Add to Bag ·/ });
      await expect(addMilk).toBeEnabled();
      await addMilk.tap();

      const bag = page.getByRole('dialog', { name: 'Selection Bag' });
      await expect(bag).toBeVisible();
      await expect(bag.getByText(/Buffalo Milk \(500 ml\)/).first()).toBeVisible();
      await bag.getByRole('button', { name: 'Close selection bag' }).tap();

      await configurator.getByRole('link', { name: 'Compare all vendors & rate chart' }).tap();
      await expect(page).toHaveURL(/\/milk$/);
    } finally {
      await page.close();
    }
  });

  test('mobile touch opens the selection bag, adds milk, and navigates', async ({ browser }) => {
    const page = await browser.newPage({
      baseURL: appOrigin,
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    try {
      await page.goto('/');

      const featuredProducts = page.getByRole('region', { name: 'Featured products' });
      const addToBag = featuredProducts.getByRole('button', { name: 'Add to Bag', exact: true }).first();
      await expect(addToBag).toBeVisible();
      await expect(addToBag).toBeEnabled({ timeout: 20000 });
      await addToBag.tap();

      const bag = page.getByRole('dialog', { name: 'Selection Bag' });
      await expect(bag).toBeVisible();
      await expect(bag.getByText('Subtotal')).toBeVisible();
      await expect(bag.getByText('Delivery fee')).toBeVisible();
      await expect(bag.getByText('Price details')).toBeVisible();
      await expect(bag.getByText('Calculated at checkout')).toBeVisible();
      await expect(bag.getByText('Subtotal')).toBeVisible();
      await bag.getByRole('button', { name: 'Close selection bag' }).tap();

      await page.getByRole('button', { name: 'Open navigation menu' }).tap();
      const mobileNav = page.getByRole('navigation', { name: 'Mobile navigation' });
      await expect(mobileNav).toBeVisible();
      await mobileNav.getByRole('link', { name: 'Shop' }).tap();
      await expect(page).toHaveURL(/\/products$/);
    } finally {
      await page.close();
    }
  });
  test('dedicated Admin login is reachable and rejects customer accounts', async ({ page, request }) => {
    await page.goto('/admin/login');
    await expect(page).toHaveURL((url) => url.pathname === '/admin/login');
    await expect(page.getByRole('heading', { name: 'Admin sign in' })).toBeVisible();

    const { email } = await signupAndConfirm(page, request);
    await page.goto('/admin/login');
    await page.getByLabel('Admin email').fill(email);
    await page.getByRole('textbox', { name: 'Password', exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign in to Admin' }).click();

    await expect(page.locator('p[role="alert"]')).toContainText('Admin access is not enabled for this account');
    await page.goto('/admin');
    await expect(page).toHaveURL((url) =>
      url.pathname === '/admin/login' && url.searchParams.get('next') === '/admin',
    );
  });

});
