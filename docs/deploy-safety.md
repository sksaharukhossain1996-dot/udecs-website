# Deploy safety (read before deploying)

Live worker: **udecs-orders-api** (https://udecs-orders-api.sksaharukhossain1996.workers.dev).
Its source and the exact deploy config live in `worker-live/`:
`udecs-orders-api.mjs` + `wrangler.jsonc` (AI, MYSA_KV, WA_TEMPLATE_SENDER, RATE_LIMITER,
RATE_LIMITER_PUBLIC, cron, compatibility date).

Rules:

1. **Do not push anything under `worker-production/`.** `.github/workflows/deploy-worker.yml`
   still has a push trigger on that path and would deploy the old, smaller copy over the live
   worker (orders, payments, OTP and Mysa would go back to an outdated build). Only the main
   agent disables that workflow.
2. Deploying the live worker needs every binding in `worker-live/wrangler.jsonc`. A config with
   only some bindings silently removes the rest: that is how AI, MYSA_KV and WA_TEMPLATE_SENDER
   were dropped on 2026-12-12. Deploy with `keep_vars` and check the bindings list in the
   wrangler output before trusting the deploy.
3. Only one agent deploys this worker at a time, and the main agent is told before each deploy,
   because the Mysa agent runs on the same worker.
4. Customer-visible changes on udecs.store (UI, layout, colours, text, where a save goes) ship
   only after the owner says yes. Backend endpoints can be added without a live client change.
5. After a deploy, check: `/api/orders/mine` without a token returns 401, `/api/public/catalog`
   returns 200, and the worker settings show AI, MYSA_KV, WA_TEMPLATE_SENDER, RATE_LIMITER and
   RATE_LIMITER_PUBLIC.
