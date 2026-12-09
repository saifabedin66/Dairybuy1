import { expect, test } from '@playwright/test';

const appOrigin = new URL(process.env['PLAYWRIGHT_BASE_URL'] ?? 'http://127.0.0.1:3000').origin;

test('primary Admin can update catalogue metadata and open vendor and pricing workspaces', async ({ page }) => {
  const email = process.env['DAIRYBUY_ADMIN_E2E_EMAIL'];
  const password = process.env['DAIRYBUY_ADMIN_E2E_PASSWORD'];
  if (!email || !password) {
    throw new Error('Disposable primary Admin E2E credentials were not provisioned by the isolated CI workflow.');
  }

  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByRole('textbox', { name: 'Password', exact: true }).fill(password);
  await page.getByRole('button', { name: 'Login' }).click();
  await expect(page).toHaveURL((url) => url.origin === appOrigin && url.pathname === '/account');

  await page.goto('/admin/catalogue');
  await expect(page.getByRole('heading', { name: 'Catalogue management' })).toBeVisible();

  const productForm = page.locator('form').filter({
    has: page.locator('input[name="id"][value="milk-cow"]'),
  });
  await expect(productForm).toHaveCount(1);
  const subtitle = productForm.locator('input[name="subtitle"]');
  const nextSubtitle = `P2 Admin E2E ${Date.now()}`.slice(0, 160);
  await subtitle.fill(nextSubtitle);
  await productForm.getByRole('button', { name: 'Save changes' }).click();
  await expect(productForm.getByRole('status')).toContainText('Saved successfully.');

  await page.goto('/admin/vendors');
  await expect(page.getByRole('heading', { name: 'Vendor management' })).toBeVisible();

  const vendorForm = page.locator('form').filter({
    has: page.locator('input[name="id"][value]'),
  }).filter({
    has: page.locator('input[name="contact_person"]'),
  }).first();
  await expect(vendorForm).toBeVisible();
  await vendorForm.locator('input[name="contact_person"]').fill(`P2 Admin E2E ${Date.now()}`.slice(0, 120));
  await vendorForm.getByRole('button', { name: 'Save vendor' }).click();
  await expect(vendorForm.getByRole('status')).toContainText('Saved successfully.');

  await page.goto('/admin/pricing');
  await expect(page.getByRole('heading', { name: 'Vendor pricing' })).toBeVisible();

  await page.goto('/admin/orders');
  await expect(page.getByRole('heading', { name: 'Order management' })).toBeVisible();
  await expect(page.getByLabel('Delivery date')).toBeVisible();
  await expect(page.getByLabel('Delivery slot')).toBeVisible();
  await expect(page.getByLabel('Service area')).toBeVisible();
  await expect(page.getByLabel('Order status')).toBeVisible();
  // The pagination landmark remains in the DOM when the queue has 0–25 orders,
  // but has no visible controls until a previous/next page is available.
  await expect(page.getByRole('navigation', { name: 'Order queue pagination' })).toBeAttached();

  await page.goto('/admin/inventory');
  const reservationSection = page.getByRole('region', { name: 'Active physical reservations' });
  await expect(reservationSection.getByRole('heading', { name: 'Active order reservations' })).toBeVisible();
  await expect(page.getByLabel('Reservation status')).toBeVisible();
  await expect(page.getByLabel('Reservation service area')).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Reservation pagination' })).toBeAttached();
  await expect(reservationSection.getByRole('columnheader', { name: /Customer|Phone|Address/i })).toHaveCount(0);

  await page.goto('/admin/customers');
  await expect(page.getByRole('heading', { name: 'Customer management' })).toBeVisible();
  const roleFilter = page.getByLabel('Filter customers by role');
  await expect(roleFilter).toBeVisible();
  await roleFilter.selectOption('customer');
  await page.getByRole('button', { name: 'Apply filters' }).click();
  await expect(page).toHaveURL(/role=customer/);
  await expect(page.getByRole('heading', { name: 'Customer accounts' })).toBeVisible();
  const customerLinks = page.getByRole('link', { name: /^View customer:/ });
  if (await customerLinks.count()) {
    await customerLinks.first().click();
    await expect(page.getByRole('heading', { name: /Customer account/ })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Order history' })).toBeVisible();
    const customerDetailUrl = new URL(page.url());
    await page.goto(`${customerDetailUrl.pathname}?ordersPage=999#order-history`);
    await expect(page).not.toHaveURL(/ordersPage=999/);
    await expect(page.getByRole('heading', { name: 'Order history' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Subscription history' })).toBeVisible();
    const subscriptionDetailUrl = new URL(page.url());
    await page.goto(`${subscriptionDetailUrl.pathname}?ordersPage=1&subscriptionsPage=999#subscription-history`);
    await expect(page).not.toHaveURL(/subscriptionsPage=999/);
    await expect(page).toHaveURL(/ordersPage=1/);
    await expect(page.getByRole('heading', { name: 'Subscription history' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Wallet overview' })).toBeVisible();
    const walletDetailUrl = new URL(page.url());
    await page.goto(`${walletDetailUrl.pathname}?ordersPage=1&subscriptionsPage=1&walletPage=999#wallet-history`);
    await expect(page).not.toHaveURL(/walletPage=999/);
    await expect(page).toHaveURL(/ordersPage=1/);
    await expect(page).toHaveURL(/subscriptionsPage=1/);
    await expect(page.getByRole('heading', { name: 'Wallet overview' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Subscription refund requests' })).toBeVisible();
    const refundDetailUrl = new URL(page.url());
    await page.goto(`${refundDetailUrl.pathname}?ordersPage=1&subscriptionsPage=1&walletPage=1&refundsPage=999#refund-history`);
    await expect(page).not.toHaveURL(/refundsPage=999/);
    await expect(page).toHaveURL(/ordersPage=1/);
    await expect(page).toHaveURL(/subscriptionsPage=1/);
    await expect(page).toHaveURL(/walletPage=1/);
    await expect(page.getByRole('heading', { name: 'Subscription refund requests' })).toBeVisible();
  }

});
