# Invoice numbering endpoint for the orders worker

The storefront now expects this on the orders API (`udecs-orders-api`):

```
GET /api/orders/invoice-number?orderId=<order id>
Authorization: Bearer <Firebase ID token of the customer who owns the order>
```

Response: `{ "ok": true, "invoiceNumber": "UDS-20261212/1" }`

## Behaviour

1. Verify the ID token (same helper the other order routes use) and that
   `orders/<orderId>.customerUid` equals the caller's uid.
2. If the order already has a valid `invoiceNumber`, return it. Never allocate
   twice for the same order.
3. Otherwise, in one Firestore transaction:
   - read `invoiceCounters/<YYYYMMDD>` (the IST calendar day of now, UTC+05:30);
   - if it does not exist, create it with `count: 1`, otherwise increment by 1;
   - write `invoiceNumber: "UDS-<YYYYMMDD>/<count>"` and `invoiceIssuedAt` on the
     order document;
   - return the number.
4. Two concurrent requests for different orders on the same day must produce
   different serials (transaction guarantees this); two requests for the same
   order must produce the same serial.
5. Failure to allocate must return an error, not a made-up number. The PDF falls
   back to the legacy reference when this endpoint is missing or errors.

## Format

`UDS-` + `YYYYMMDD` (IST) + `/` + serial starting at 1 for each new day, padded
to two digits: `UDS-20261212/01`, `/02` ... `/09`, `/10` ... `/99`, then `/100`.
No spaces. Client validation lives in
`src/invoice/number.ts` (`isInvoiceNumber`).

## Firestore rules

`invoiceCounters/{day}` must be writable only by the server (admin SDK). No
client read or write rule is needed; the storefront never touches it directly.

## Backfill

Orders created before this endpoint existed have no `invoiceNumber`. The first
download after deploy allocates one for that order (the customer's own request),
so no bulk migration is needed; an admin-triggered backfill can reuse the same
transaction path if wanted.
