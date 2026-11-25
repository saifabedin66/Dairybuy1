# Supabase 45-migration recovery and security audit

Date: 2026-11-19

## Canonical source and migration reconciliation

- Development Supabase ledger contains 45 applied versions.
- Recovered directory is rebuilt from the exact 45-version ledger set.
- 41 SQL files are sourced from companion repository editorsasaQs/Dairybuy.
- Four delivery/pricing migrations absent from that companion repository are retained from the existing recovery branch: delivery windows, line-level delivery pricing, cart delivery-fee projection, and order-item delivery-fee constraint.
- The companion-only migration 20261115131500_phase4_6_2_inventory_performance_and_no_agent_boundary.sql is not in the Development ledger and is excluded.
- Seven alternate timestamp copies are removed to prevent duplicate logical migrations.

## Seven alternate files

- 20261113090000 address defaults: comments/formatting only; canonical ledger version includes customer profile row lock and unique default-address index.
- 20261114120000 order schema: comments/formatting only; canonical schema contract retained.
- 20261114143000 COD RPC: superseded by later line-level pricing migration. Current Development function persists per-line delivery_fee, separates subtotal/delivery totals, and reserves selected milk SKU pack sizes.
- 20261114170000 cancellation: canonical/current Development function includes owned-order check, cutoff enforcement, deterministic inventory locks and reservation release.
- 20261114180000 fulfillment: superseded by later customer-delivery confirmation migration; current Development function permits customer confirmation from out_for_delivery and settles reserved stock once.
- 20261114190000 address snapshot: superseded by later subscription-aware snapshot trigger; current Development trigger handles one-time and subscription orders.
- 20261114200000 delivery confirmation: byte-identical to canonical 20261114072429.

## SECURITY DEFINER review — Development database

Catalog inspection found 70 SECURITY DEFINER functions in public/private schemas. All 70 have a function-level search_path setting.

Four private helpers are executable by anon and authenticated: has_staff_permission, is_admin_or_owner, is_owner, is_staff. Their definitions return false for NULL auth.uid(); admin/staff predicates delegate to the owner/admin predicate. They are referenced by policies with role public on subscription lifecycle/vendor-change read tables. Anonymous execution is retained because those policies call the helpers; anonymous sessions evaluate false. No blanket revoke was applied.

Key current Development definitions inspected: create_cod_order, cancel_customer_cod_order, transition_one_time_cod_order, set_customer_default_address, generate_order_number, enforce_order_delivery_address_snapshot. Fixed search_path alone is not proof of authorization; cross-customer RLS and role tests remain required.

## Transaction and schema notes

- Latest Development checkout function persists line-level delivery fees and separates subtotal from delivery total.
- Delivery windows in the ledger are 8–11 AM and 4–7 PM.
- Clean replay against a disposable database, pgTAP, and full cross-customer authorization tests remain required before production migration.

## Release status

This commit reconstructs the exact 45-version migration directory and records the static/database audit. It does not apply migrations to Production and does not claim clean replay or complete application CI.
