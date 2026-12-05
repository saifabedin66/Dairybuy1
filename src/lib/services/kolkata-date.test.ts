import { describe, expect, it } from "vitest";
import { getKolkataDate } from "./kolkata-date";

describe("getKolkataDate", () => {
  it("uses the previous Kolkata date immediately before local midnight", () => {
    expect(getKolkataDate(new Date("2026-12-04T18:29:59.999Z"))).toBe("2026-12-04");
  });

  it("advances the Kolkata date at local midnight", () => {
    expect(getKolkataDate(new Date("2026-12-04T18:30:00.000Z"))).toBe("2026-12-05");
  });
});
