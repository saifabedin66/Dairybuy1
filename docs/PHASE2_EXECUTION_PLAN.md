# Dairybuy Phase 2 — Serviceability and Delivery Configuration

Status: P2.1 implementation in progress
Repository: saifabedin66/Dairybuy1
Base: main at 94f97ba346691dbb9a87acbb239d791b1e5ef9f7
Branch: feat/phase2-1-service-area-management

## Locked sequence

- P2.1: Primary Admin service-area and pincode management.
- P2.2: Versioned delivery-slot windows, order cutoffs and cancellation deadlines.
- P2.3: Admin management UI and operational visibility.
- P2.4: Primary Admin authorization, RPC, RLS, audit and concurrency regressions.
- P2.5: Storefront, serviceability API, checkout and end-to-end regression.

## Existing contracts preserved

- Serviceability remains database-backed through service_areas and service_area_pincodes.
- Public lookup exposes only active areas and active pincode assignments.
- An active pincode can belong to only one active service area.
- Historical/inactive mappings are retained; no destructive deletion.
- Mutations are Primary Admin-only, transactional and audited.
- No hosted Dev or Production database writes, production deployment, DNS or Hostinger changes.

## Delivery windows

The latest owner-locked database and test contract is authoritative:
- Morning: 08:00–11:00; order cutoff 07:00; cancellation deadline 07:00.
- Evening: 17:00–21:00; order cutoff 16:00; cancellation deadline 16:00.
Earlier 09:00–12:00 / 16:00–19:00 text is superseded by the committed database policy. P2.2 must preserve this contract unless the owner explicitly changes it.

## P2.1 implementation

- Primary Admin service-area workspace.
- Create/update area metadata and pincode assignments in one guarded database transaction.
- Serialize concurrent pincode ownership changes.
- Reject malformed/duplicate pincodes and active pincode collisions.
- Deactivate stale mappings rather than deleting historical records.
- Add pgTAP checks for function security, grants, audit and concurrency boundaries.
