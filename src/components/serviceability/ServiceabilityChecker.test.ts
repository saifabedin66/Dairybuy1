import { describe, expect, it } from "vitest";
import { sanitizePincodeInput } from "./ServiceabilityChecker";

describe("sanitizePincodeInput", () => {
  it("keeps only ASCII digits", () => {
    expect(sanitizePincodeInput("70a0-46")).toBe("70046");
  });

  it("limits the input to six digits", () => {
    expect(sanitizePincodeInput("700046123")).toBe("700046");
  });

  it("handles empty and non-numeric input", () => {
    expect(sanitizePincodeInput("")).toBe("");
    expect(sanitizePincodeInput("Kolkata")).toBe("");
  });
});
