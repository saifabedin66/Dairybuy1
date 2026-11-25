# Dairybuy visual reference adaptation — 15 November 2026

## Reference
https://github.com/MarcosCamara01/ecommerce-template

The reference is an apparel-oriented Next.js commerce template. Dairybuy borrows only its visual language and interaction patterns: floating pill navigation, editorial display typography, generous spacing, image-led product cards, product rails, rounded surfaces and responsive navigation.

## Dairybuy-only brand palette

- Primary blue: `#1761DF`
- Deep navy: `#132A52`
- Sky: `#EAF3FF`
- App background: `#F8FBFF`
- Butter: `#FFD66B`
- Mint: `#DFF7EE`
- White: `#FFFFFF`
- Muted text: `#71809A`
- Border: `#DCE7F7`

No additional reference-template colors are introduced as brand colors.

## Adaptation boundaries

- Keep Dairybuy's centrally managed dairy business model; no marketplace/seller experience.
- Keep milk vendor selection only on eligible milk products.
- Keep server/database authoritative pricing, stock, catalogue and delivery slots.
- Keep COD-only one-time checkout; subscriptions remain subject to the existing approved scope.
- Do not import the reference's apparel product model, external CMS, Stripe payment flow or unrelated account workflows.
- Preserve existing Supabase schema, RLS, authentication, APIs and admin order operations.
