/**
 * Dairybuy single Super Admin authorization model.
 *
 * The database enum retains legacy owner/manager/operations_staff labels for
 * migration compatibility, but only the confirmed primary Admin is privileged.
 * Role assignment is not an application operation; new signups remain customers.
 */

import type { StaffPermission, UserRole } from '@/lib/supabase/types';

export const PRIMARY_ADMIN_EMAIL = "dairybuy@gmail.com";

export function isPrimaryAdminEmail(email: string | null | undefined): boolean {
  return email?.trim().toLowerCase() === PRIMARY_ADMIN_EMAIL;
}

export const ALL_ROLES: readonly UserRole[] = [
  'owner',
  'admin',
  'manager',
  'operations_staff',
  'customer',
] as const;

/** Only the single provisioned Admin identity has operational staff access. */
export function isStaffRole(role: UserRole): boolean {
  return role === 'admin';
}

/**
 * Legacy function name retained to avoid broad call-site churn.
 * "owner" is no longer an effective privileged role.
 */
export function isAdminOrOwner(role: UserRole): boolean {
  return role === 'admin';
}

export function roleHasPermission(role: UserRole, _permission: StaffPermission): boolean {
  return role === 'admin';
}

/**
 * No authenticated user can assign roles. Primary Admin provisioning is a
 * controlled database operation; customer signup provisioning remains trusted.
 */
export function canAssignRole(
  _assignerRole: UserRole,
  _targetRole: UserRole,
  _assignerUserId: string,
  _targetUserId: string,
): boolean {
  return false;
}
