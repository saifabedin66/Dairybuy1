import { describe, expect, it } from "vitest";
import { serializeAdminReportCsv } from "./admin-report-csv";

describe("serializeAdminReportCsv", () => {
  it("quotes every cell and escapes embedded quotes, commas and newlines", () => {
    const csv = serializeAdminReportCsv([
      ["product", "note"],
      ["Milk, cow", 'Owner said "fresh"'],
      ["Paneer", "first line\nsecond line"],
    ]);

    expect(csv).toBe(
      '\uFEFF"product","note"\r\n' +
      '"Milk, cow","Owner said ""fresh"""\r\n' +
      '"Paneer","first line\nsecond line"',
    );
  });

  it("neutralizes formula-like cells, including whitespace-prefixed formulas", () => {
    const csv = serializeAdminReportCsv([
      ["equals", "plus", "minus", "at", "tab", "carriage"],
      ["=1+1", "+1+1", "-1+1", "@SUM(A1:A2)", "\t=1+1", "\r=1+1"],
      ["  +cmd", "  -cmd", "  @cmd", "  =cmd", null, 0],
    ]);

    expect(csv).toContain(
      '"\'=1+1","\'+1+1","\'-1+1","\'@SUM(A1:A2)","\'\t=1+1","\'\r=1+1"',
    );
    expect(csv).toContain('"\'  +cmd","\'  -cmd","\'  @cmd","\'  =cmd","","0"');
  });

  it("preserves Unicode and returns a UTF-8 BOM with CRLF record separators", () => {
    const csv = serializeAdminReportCsv([["পণ্য", "₹"], ["দুধ", "₹85.00"]]);

    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain('"পণ্য","₹"\r\n"দুধ","₹85.00"');
  });

  it("returns a BOM-only document for an empty row set", () => {
    expect(serializeAdminReportCsv([])).toBe("\uFEFF");
  });
});
