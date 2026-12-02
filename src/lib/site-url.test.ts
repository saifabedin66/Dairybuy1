import { describe, expect, it } from "vitest";
import { getPublicSiteUrl } from "@/lib/site-url";

describe("getPublicSiteUrl", () => {
  it("uses the configured public origin in production for staging", () => {
    expect(
      getPublicSiteUrl({
        NODE_ENV: "production",
        NEXT_PUBLIC_SITE_URL: "https://staging.dairybuy.example/",
      }),
    ).toBe("https://staging.dairybuy.example");
  });

  it("uses the Playwright origin when no public origin is configured", () => {
    expect(
      getPublicSiteUrl({
        NODE_ENV: "production",
        PLAYWRIGHT_BASE_URL: "http://127.0.0.1:3000/",
      }),
    ).toBe("http://127.0.0.1:3000");
  });

  it("falls back to the production domain only when no origin is configured", () => {
    expect(getPublicSiteUrl({ NODE_ENV: "production" })).toBe(
      "https://dairybuy.com",
    );
  });

  it("uses localhost for unconfigured development", () => {
    expect(getPublicSiteUrl({ NODE_ENV: "development" })).toBe(
      "http://localhost:3000",
    );
  });

  it("falls back to the production domain when the configured URL is malformed", () => {
    expect(
      getPublicSiteUrl({
        NODE_ENV: "production",
        NEXT_PUBLIC_SITE_URL: "dairybuy.com",
      }),
    ).toBe("https://dairybuy.com");
  });

  it("rejects non-http protocols for the public site URL", () => {
    expect(
      getPublicSiteUrl({
        NODE_ENV: "production",
        NEXT_PUBLIC_SITE_URL: "javascript:alert(1)",
      }),
    ).toBe("https://dairybuy.com");
  });

  it("trims whitespace around a valid configured URL", () => {
    expect(
      getPublicSiteUrl({
        NODE_ENV: "production",
        NEXT_PUBLIC_SITE_URL: "  https://staging.dairybuy.example/  ",
      }),
    ).toBe("https://staging.dairybuy.example");
  });
});
