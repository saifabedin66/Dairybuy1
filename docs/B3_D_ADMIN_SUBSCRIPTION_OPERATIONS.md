# B3-D — Admin subscription delivery operations

## Scope

This workstream adds an owner/admin-only queue and detail page for generated subscription delivery rows. It does not change the customer subscription lifecycle, payment contract, scheduler, inventory rules, or database schema.

## Routes

- /admin/subscription-deliveries — current/upcoming delivery queue, with date and status filters.
- /admin/subscription-deliveries/[id] — delivery, subscription, product, vendor, slot, service-area and linked saved-address details.

Both pages authenticate with the cookie-scoped Supabase server client and re-check the user_roles table. Only admin and owner are admitted. They do not use the service-role client.

## Delivery actions

The server action rechecks authentication and role, reloads the current delivery status, validates the requested transition, and invokes the existing public database RPC:

| UI action | Existing RPC | Permitted current status |
|---|---|---|
| Dispatch | start_subscription_delivery(p_delivery_id) | scheduled, assigned |
| Mark delivered | complete_subscription_delivery(p_delivery_id) | out_for_delivery |
| Mark failed | fail_subscription_delivery(p_delivery_id, p_reason) | scheduled, assigned, out_for_delivery |

The database RPC remains authoritative for row locking, transition validation, authorization, order/delivery status synchronization, and inventory reservation consumption/release. The UI never updates delivery, order, payment, or inventory tables directly.

## Assignment model

Phase 5.7 deliberately has no delivery-agent interface. When an owner/admin dispatches a scheduled row, the existing start_subscription_delivery database function records the acting owner/admin as the assigned staff member as part of the dispatch transition. An already-assigned row can also be dispatched by an owner/admin. This UI therefore does not offer arbitrary staff assignment or imply that a delivery agent has been selected.

## Safety and limitations

- Failure reason is required and capped at 500 characters.
- COD cash collection is not marked paid by delivery completion; financial collection remains a separate operation.
- The linked saved address is shown as an operational reference; it is not represented as an immutable delivery snapshot.
- Terminal delivery states have no available action.
- No new migration is required.
- Hosted Supabase, Vercel configuration, production deployment and live delivery rows are untouched by this implementation.
