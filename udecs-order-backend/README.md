# udecs-api worker source (live copy)

`worker.mjs` is the exact source deployed to the Cloudflare worker `udecs-api`
(https://udecs-api.sksaharukhossain1996.workers.dev). That worker serves the
storefront AI chat (`POST /api/ai-chat`), the WhatsApp webhook for Mysa, policy
pages and the owner-test routes.

21 Dec 2026: added the Mysa escalation guard. The AI's hidden `[[ESCALATE]]`
token is now honoured only when the customer message is not a plain greeting
and Mysa's reply actually tells the customer the team will follow up. Before
this, "hello, tum kaun ho?" produced a "Mysa needs team help" alert even though
Mysa answered it normally.

Deployed through the Cloudflare API (no CI workflow deploys this worker):
deployment `4cb0fff0-44eb-486a-b768-7e4e6bc54ec7`, version
`7d887256-3321-48c6-a475-269cd7234e91`. Bindings: 30, unchanged (verified after
deploy). Rollback target: version `d5086998-e910-411b-b6d1-4a0ab1704a9c`.
