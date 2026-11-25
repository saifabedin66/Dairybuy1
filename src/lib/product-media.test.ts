import { describe, expect, it } from "vitest";
import { resolveMilkImage, resolveProductImage } from "@/lib/product-media";

describe("Dairybuy product media", () => {
  it("uses exact brand and pack-size assets for each uploaded variant", () => {
    expect(resolveProductImage("ghee-red-cow", "/fallback.jpg", "ghee-red-cow-200ml")).toBe("/images/products/red-cow-ghee-200ml.webp");
    expect(resolveProductImage("butter-amul", "/fallback.jpg", "butter-amul-500g")).toBe("/images/products/amul-butter-500g.webp");
    expect(resolveProductImage("cheese-amul-blocs", "/fallback.jpg", "cheese-amul-blocs-200g")).toBe("/images/products/Amul-cheese-blocks-200gm.webp");
  });

  it("keeps category master imagery stable when no variant image exists", () => {
    expect(resolveProductImage("milk-cow", "/fallback.jpg")).toBe("/images/Cow_milk.webp");
    expect(resolveProductImage("doi-misti", "/fallback.jpg")).toBe("/images/Misti_doi.webp");
    expect(resolveProductImage("unknown-product", "/fallback.jpg")).toBe("/fallback.jpg");
  });

  it("uses the corresponding milk master image", () => {
    expect(resolveMilkImage("cow")).toBe("/images/Cow_milk.webp");
    expect(resolveMilkImage("buffalo")).toBe("/images/Buffalo_milk.webp");
    expect(resolveMilkImage("canteen")).toBe("/images/Canteen_milk.webp");
  });
});
