# UDECS data: one source per fact (audit 2026-12-12)

| Data | Source of truth | Who writes it | Read by |
| --- | --- | --- | --- |
| Products (price, stock, photos, HSN/GST) | Firestore `products` | Management dashboard -> worker `/api/owner/product-*`, `/api/owner/stock-adjust` | Storefront, customer app, worker |
| Public catalog cards | Worker `/api/public/catalog` (60 s edge cache, built from `products`) | nobody (derived, read-only) | Storefront, apps |
| Orders | Firestore `orders` | Worker `/api/orders/create`, owner `/api/owner/order-update` | My Orders, dashboard, invoices |
| Customer profile / cart / wishlist | Firestore `customers/{uid}` | Worker `/api/customer/profile-save`, `/api/customer/shopping-save` | App, dashboard Customers |
| B2B registration | Firestore `b2bRegistrations/{uid}` | Worker `/api/customer/b2b-save` | App, dashboard review |
| B2B enquiry (RFQ) | Firestore `inquiries` | Worker `/api/public/rfq` (idempotent by request reference) | Dashboard B2B inbox |
| Search index | Firestore `catalogSearchChunks` (16 chunks, version 1) | Product writes (worker + dashboard), rebuilt by `scripts/build-catalog-index.mjs` | App search |

Rules:
1. No client writes product price/stock/order state directly; those go through the worker so a
   save and its audit entry commit together.
2. The browser never writes customer records any more. `src/customer-stage/customerApi.ts`
   routes them to the worker; the old direct path stays only as a fallback while the worker
   is unreachable, and switches off for the session after the first successful worker save.
3. Anything shown as a price or a stock number comes from `products`; the public catalog is a
   derived projection and must never be edited by hand.
