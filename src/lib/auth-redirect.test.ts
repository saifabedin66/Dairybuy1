import { describe, expect, it } from "vitest";
import { safeAuthRedirectPath } from "./auth-redirect";

describe("safeAuthRedirectPath", () => {
  it("preserves an internal checkout destination and its query", () => {
    expect(safeAuthRedirectPath("/checkout?from=bag", "/products")).toBe("/checkout?from=bag");
  });

  it("rejects external, protocol-relative and backslash paths", () => {
    expect(safeAuthRedirectPath("https://evil.example", "/products")).toBe("/products");
    expect(safeAuthRedirectPath("//evil.example", "/products")).toBe("/products");
    expect(safeAuthRedirectPath("/\\\\evil.example", "/products")).toBe("/products");
  });

  it("uses the caller fallback when no destination is provided", () => {
    expect(safeAuthRedirectPath(null, "/products")).toBe("/products");
    expect(safeAuthRedirectPath("", "/account")).toBe("/account");
  });
});
