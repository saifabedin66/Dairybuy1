/**
 * Serializes trusted report aggregates into spreadsheet-safe UTF-8 CSV.
 * Every cell is quoted; formula-like text is neutralized before quoting.
 */
export function serializeAdminReportCsv(
  rows: readonly (readonly (string | number | null)[])[],
): string {
  const records = rows.map((row) =>
    row.map((value) => {
      const raw = value == null ? "" : String(value);
      const safe = /^[\s]*[=+\-@]/.test(raw) ? `'${raw}` : raw;
      return `"${safe.replace(/"/g, '""')}"`;
    }).join(","),
  );

  return `\uFEFF${records.join("\r\n")}`;
}
