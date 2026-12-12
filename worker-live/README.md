# Live worker source: udecs-orders-api

`udecs-orders-api.mjs` is the exact source deployed to the Cloudflare worker
`udecs-orders-api` (https://udecs-orders-api.sksaharukhossain1996.workers.dev).
It carries every customer-facing route: order create/track/payment, OTP + PIN sign-in,
public catalog reads and the customer profile/cart/B2B writes.

Deploy from this folder:

    CLOUDFLARE_API_TOKEN=... npx wrangler@4 deploy --config wrangler.jsonc

`worker-production/` is the older, smaller paused/isolated artifact used by
`.github/workflows/deploy-worker.yml`; it is not this worker. Keep this folder in sync
with what is live so the source of truth is the repo, not one machine.
