# AutoDeliver (MVP)

Automates delivery of digital products and access links right after purchase.

## MVP Scope
- Platforms: Shopify webhooks
- Delivery: Single file or single link per product
- Messaging: Basic templating (`{{customer_name}}`, `{{product_name}}`, `{{order_id}}`, `{{download_link}}`)
- Logging: Delivery attempts with success/failure
- Admin UI: Minimal setup (settings, product mappings, logs)

## Quick start
1. Copy `.env.example` to `.env` and fill values
2. `npm install`
3. `npm run dev`

Visit `http://localhost:3000` for the dashboard.
