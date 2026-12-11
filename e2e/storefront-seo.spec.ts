import { expect, test } from '@playwright/test';

test.describe('Dairybuy storefront SEO and PWA surface', () => {
  test('unknown product slug returns a real 404', async ({ page }) => {
    const response = await page.goto('/products/definitely-not-a-real-product-xyz');
    expect(response?.status()).toBe(404);
  });

  test('sitemap lists the static routes and seeded product URLs', async ({ request }) => {
    const response = await request.get('/sitemap.xml');
    expect(response.ok()).toBeTruthy();
    const body = await response.text();
    expect(body).toContain('/products/ghee-red-cow');
    expect(body).toContain('/privacy-policy');
  });

  test('robots.txt blocks account and credential-recovery paths', async ({ request }) => {
    const response = await request.get('/robots.txt');
    expect(response.ok()).toBeTruthy();
    const body = await response.text();
    expect(body).toContain('Disallow: /forgot-password');
    expect(body).toContain('Disallow: /reset-password');
    expect(body).toContain('Disallow: /account/');
  });

  test('web app manifest serves the configured brand icon', async ({ request }) => {
    const manifest = await request.get('/manifest.webmanifest');
    expect(manifest.ok()).toBeTruthy();
    const json = await manifest.json();
    expect(json.name).toBe('Dairybuy');
    expect(json.icons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          src: '/images/Favicon_logo.svg',
          type: 'image/svg+xml',
        }),
      ]),
    );

    const icon = await request.get('/images/Favicon_logo.svg');
    expect(icon.ok()).toBeTruthy();
    expect(icon.headers()['content-type']).toContain('image/svg+xml');
  });
});
