import { describe, expect, it } from 'vitest';
import type { StaffPermission } from '@/lib/supabase/types';
import {
  ALL_ROLES,
  canAssignRole,
  isAdminOrOwner,
  isPrimaryAdminEmail,
  isStaffRole,
  roleHasPermission,
} from '../auth-service';

describe('Auth & Security Service - single primary Super Admin boundary', () => {
  it('retains legacy enum values only for database compatibility', () => {
    expect(ALL_ROLES).toEqual([
      'owner',
      'admin',
      'manager',
      'operations_staff',
      'customer',
    ]);
  });

  it('accepts only the exact primary Admin mailbox, case-insensitively', () => {
    expect(isPrimaryAdminEmail('Dairybuy@gmail.com')).toBe(true);
    expect(isPrimaryAdminEmail(' dairybuy@gmail.com ')).toBe(true);
    expect(isPrimaryAdminEmail('Jt3962282@gmail.com')).toBe(false);
    expect(isPrimaryAdminEmail('legacy-admin@example.test')).toBe(false);
    expect(isPrimaryAdminEmail(null)).toBe(false);
    expect(isPrimaryAdminEmail(undefined)).toBe(false);
  });

  it('recognizes only the provisioned admin role as privileged', () => {
    expect(isStaffRole('admin')).toBe(true);
    expect(isAdminOrOwner('admin')).toBe(true);

    for (const role of ['owner', 'manager', 'operations_staff', 'customer'] as const) {
      expect(isStaffRole(role)).toBe(false);
      expect(isAdminOrOwner(role)).toBe(false);
    }
  });

  it('grants operational permissions only to the primary admin role', () => {
    const permissions: StaffPermission[] = [
      'manage_catalogue',
      'manage_pricing',
      'manage_vendors',
      'manage_inventory',
      'assign_deliveries',
      'manage_staff',
      'manage_customers',
      'view_reports',
    ];

    for (const permission of permissions) {
      expect(roleHasPermission('admin', permission)).toBe(true);
      expect(roleHasPermission('owner', permission)).toBe(false);
      expect(roleHasPermission('manager', permission)).toBe(false);
      expect(roleHasPermission('operations_staff', permission)).toBe(false);
      expect(roleHasPermission('customer', permission)).toBe(false);
    }
  });

  it('does not allow authenticated users to assign any role', () => {
    for (const assigner of ALL_ROLES) {
      for (const target of ALL_ROLES) {
        expect(canAssignRole(assigner, target, 'actor-1', 'target-2')).toBe(false);
      }
    }
  });
});
