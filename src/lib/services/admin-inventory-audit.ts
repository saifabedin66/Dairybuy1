type InventoryAuditFinding = { product_variant_id: string };

export function filterPhysicalInventoryAuditFindings<T extends InventoryAuditFinding>(
  findings: readonly T[],
  productTypeByVariant: ReadonlyMap<string, string | undefined>,
) {
  return findings.filter(
    (finding) => productTypeByVariant.get(finding.product_variant_id) === "grocery_dairy",
  );
}

export function capInventoryAuditFindings<T>(findings: readonly T[], limit: number) {
  const safeLimit = Math.max(0, Math.floor(limit));
  return {
    items: findings.slice(0, safeLimit),
    total: findings.length,
    hasMore: findings.length > safeLimit,
  };
}
