// owner-test.mjs
var OWNER_PAIRS = {
  "sksaharukhossain1996@gmail.com": "ZAN8rLkaeFNvIKz0WyAN2g2nHOJ2",
  "ecommerceunickdigital@gmail.com": "u2rhAyVJYCMcoWkGfabm2bmaQRv2"
};
var RECIPIENT = "917319190514";
var TEMPLATE = "udecs_order_received_v1";
function exactScope(scope) {
  if (!scope || Object.keys(scope).sort().join() !== "amount,customerName,orderId,paymentStatus,recipient,template,templateLanguage,testId") throw Error("Exact test fields required");
  if (scope.recipient !== RECIPIENT || scope.template !== TEMPLATE || scope.templateLanguage !== "en_US") throw Error("Outside owner English test scope");
  if (!/^owner-test-[a-zA-Z0-9-]{1,60}$/.test(scope.testId) || !/^UDECS-TEST-[a-zA-Z0-9-]{1,60}$/.test(scope.orderId)) throw Error("Synthetic reference required");
  if (typeof scope.customerName !== "string" || !scope.customerName.trim() || scope.customerName.length > 150 || !Number.isFinite(scope.amount) || scope.amount < 0 || Math.round(scope.amount * 100) !== scope.amount * 100 || !["pending", "paid"].includes(scope.paymentStatus)) throw Error("Invalid sample fields");
  return { testId: scope.testId, recipient: scope.recipient, template: scope.template, templateLanguage: scope.templateLanguage, customerName: scope.customerName, orderId: scope.orderId, amount: scope.amount, paymentStatus: scope.paymentStatus };
}
async function scopeHash(scope) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(exactScope(scope))))), (x) => x.toString(16).padStart(2, "0")).join("");
}
async function approvedControl({ scope, approvalRef, approvedHash, chargeCapInr, verifiedMaximumChargeInr, expiresAt, templateCheckedAt }, now = Date.now()) {
  const s = exactScope(scope);
  if (typeof approvalRef !== "string" || !approvalRef.startsWith("wamid.") || approvedHash !== await scopeHash(s)) throw Error("Exact owner approval missing");
  if (!Number.isFinite(chargeCapInr) || chargeCapInr < 0 || !Number.isFinite(verifiedMaximumChargeInr) || verifiedMaximumChargeInr < 0 || verifiedMaximumChargeInr > chargeCapInr) throw Error("Verified charge exceeds approval");
  if (!Number.isFinite(Date.parse(expiresAt)) || Date.parse(expiresAt) <= now || !Number.isFinite(Date.parse(templateCheckedAt)) || Date.parse(templateCheckedAt) > now) throw Error("Expired or unverified test control");
  return { scope: s, approvalRef, approvedHash, chargeCapInr, verifiedMaximumChargeInr, expiresAt, templateCheckedAt, enabled: true };
}
function verifyOwner(principal2, origin) {
  if (origin !== "https://udecs.store" || principal2?.emailVerified !== true || !OWNER_PAIRS[principal2?.email] || principal2?.uid !== OWNER_PAIRS[principal2?.email]) throw Error("Verified owner required");
}
async function verifySenderGate(input, control, { customerMode = "off", testEnabled = false } = {}, now = Date.now()) {
  if (customerMode !== "off" || testEnabled !== true || control?.enabled !== true) throw Error("Customer mode must remain OFF and isolated test enabled");
  const c = await approvedControl(control, now), s = exactScope(input);
  if (await scopeHash(s) !== c.approvedHash) throw Error("Test scope changed");
  return s;
}
async function invokeOwnerTest({ principal: principal2, origin, scope, control, flags, db, sender, now = () => Date.now() }) {
  verifyOwner(principal2, origin);
  const s = await verifySenderGate(scope, control, flags, now());
  const snapshot = { scopeHash: await scopeHash(s), approvalRef: control.approvalRef, expiresAt: control.expiresAt };
  const claim = await db.claim(s.testId, snapshot);
  if (!claim.claimed) return { state: claim.state || "not_claimed" };
  try {
    const fresh = await db.recheck(s.testId, claim.lease);
    if (!fresh || fresh.suppressed) {
      await db.finish(s.testId, claim.lease, { state: "held", reason: "opted_out_or_control_missing" });
      return { state: "held" };
    }
    await verifySenderGate(s, fresh.control, flags, now());
    if (fresh.control.approvalRef !== snapshot.approvalRef || fresh.control.expiresAt !== snapshot.expiresAt) throw Error("Control changed");
  } catch {
    await db.finish(s.testId, claim.lease, { state: "held", reason: "gate_changed" });
    return { state: "held" };
  }
  let result;
  try {
    result = await sender(s);
  } catch {
    result = { accepted: false };
  }
  if (result?.accepted === true && typeof result.messageId === "string" && /^wamid\./.test(result.messageId)) {
    const saved = await db.finish(s.testId, claim.lease, { state: "submitted", messageId: result.messageId });
    return { state: saved ? "submitted" : "manual_review" };
  }
  await db.finish(s.testId, claim.lease, { state: "manual_review", reason: result?.definiteRejection ? "rejected" : "uncertain_submission" });
  return { state: "manual_review" };
}

// route.mjs
function ownerTestRouter({ verify, loadCurrent, store, sender, prepare, readiness }) {
  return async function(request, env) {
    const origin = request.headers.get("Origin"), path = new URL(request.url).pathname;
    const headers = { "Content-Type": "application/json", "Cache-Control": "no-store", "Vary": "Origin", ...origin === "https://udecs.store" ? { "Access-Control-Allow-Origin": origin } : {} };
    const reply = (status, body) => new Response(JSON.stringify(body), { status, headers });
    if (!["/api/whatsapp/owner-test", "/api/whatsapp/owner-test/status", "/api/whatsapp/owner-test/prepare", "/api/whatsapp/owner-test/readiness"].includes(path)) return null;
    if (origin !== "https://udecs.store") return reply(403, { error: "Origin not allowed" });
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...headers, "Access-Control-Allow-Headers": "Authorization, Content-Type", "Access-Control-Allow-Methods": "GET,POST,OPTIONS" } });
    try {
      const principal2 = await verify(request.headers.get("Authorization")?.match(/^Bearer (.+)$/)?.[1], env);
      verifyOwner(principal2, origin);
      if (env.WHATSAPP_ORDER_MODE !== "off") return reply(503, { error: "Customer dispatch must remain OFF" });
      if (path.endsWith("/readiness") && request.method === "GET") return reply(200, await readiness(env));
      const current = await loadCurrent(env);
      if (!current) return reply(503, { error: "Owner test not prepared" });
      if (path.endsWith("/status") && request.method === "GET") return reply(200, { scope: current.scope, state: current.state, approvalRef: current.control.approvalRef, receipt: current.receipt });
      if (path.endsWith("/status") || request.method !== "POST") return reply(405, { error: "Method not allowed" });
      const text2 = await request.text();
      if (text2.length > 512) return reply(400, { error: "Invalid test request" });
      const body = JSON.parse(text2);
      if (Object.keys(body).sort().join() !== "scopeHash,testId" || body.testId !== current.scope.testId || body.scopeHash !== await scopeHash(current.scope)) return reply(400, { error: "Exact prepared fixture required" });
      if (path.endsWith("/prepare")) {
        if (env.WHATSAPP_OWNER_TEST_ENABLED !== "true") return reply(503, { error: "Owner test disabled" });
        return reply(200, await prepare(env, current.control));
      }
      const result = await invokeOwnerTest({ principal: principal2, origin, scope: current.scope, control: current.control, flags: { customerMode: env.WHATSAPP_ORDER_MODE, testEnabled: env.WHATSAPP_OWNER_TEST_ENABLED === "true" }, db: store(env), sender: (s) => sender(env, s) });
      return reply(200, result);
    } catch {
      return reply(403, { error: "Owner test unavailable or outside approved scope" });
    }
  };
}

// receipt-helpers.mjs
var rank = { sent: 1, delivered: 2, read: 3 };
function reconcileReceipt(event, receipt) {
  if (!["submitted", "sent", "delivered", "read", "delivery_failed"].includes(event?.state) || event.messageId !== receipt.messageId || event.recipient !== receipt.recipient) return { apply: false, reason: "unmatched" };
  if (!Number.isSafeInteger(receipt.timestamp) || receipt.timestamp <= 0) return { apply: false, reason: "invalid" };
  const old = Number(event.lastReceiptTimestamp || 0);
  if (receipt.timestamp < old) return { apply: false, reason: "older" };
  const current = event.state === "submitted" ? 0 : rank[event.state] || 0;
  if (receipt.status === "failed") {
    if (current >= 2) return { apply: false, reason: "already_delivered" };
    if (event.state === "delivery_failed" && receipt.timestamp === old) return { apply: false, reason: "duplicate" };
    return { apply: true, update: { state: "delivery_failed", lastReceiptTimestamp: receipt.timestamp, automaticRetry: false } };
  }
  if (!rank[receipt.status] || rank[receipt.status] <= current) return { apply: false, reason: "duplicate_or_regression" };
  return { apply: true, update: { state: receipt.status, lastReceiptTimestamp: receipt.timestamp, automaticRetry: false } };
}
function validateReceipt(r) {
  if (!r || Object.keys(r).some((k) => !["messageId", "recipient", "status", "timestamp"].includes(k)) || !/^wamid\.[A-Za-z0-9_+=\/-]{1,250}$/.test(r.messageId || "") || !/^\d{8,15}$/.test(r.recipient || "") || !["sent", "delivered", "read", "failed"].includes(r.status) || !Number.isSafeInteger(r.timestamp) || r.timestamp <= 0) throw Error("Invalid receipt");
  return r;
}
async function receiptKey(id) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("udecs-whatsapp-receipt-v1:" + id))), (x) => x.toString(16).padStart(2, "0")).join("");
}

// receipts.mjs
async function finishTestWithIndex(db, id, lease, update, now = () => (/* @__PURE__ */ new Date()).toISOString()) {
  if (!["held", "submitted", "manual_review"].includes(update.state)) throw Error("Invalid test state");
  return db.runTransaction(async (tx) => {
    const ref = db.collection("whatsappOwnerTests").doc(id), d = await tx.get(ref);
    if (!d.exists || d.data().state !== "submitting" || d.data().leaseToken !== lease) return false;
    let receiptUpdate = {};
    if (update.state === "submitted") {
      const key = await receiptKey(update.messageId), index = db.collection("whatsappOwnerTestMessageIndex").doc(key), receipt = db.collection("whatsappMessageReceipts").doc(key);
      const [ix, rc] = await tx.getAll(index, receipt);
      if (ix.exists && ix.data().testId !== id) throw Error("Test message index conflict");
      if (rc.exists) {
        const decision = reconcileReceipt({ ...d.data(), ...update }, rc.data());
        if (decision.apply) receiptUpdate = decision.update;
      }
      if (!ix.exists) tx.create(index, { testId: id, messageId: update.messageId });
    }
    tx.update(ref, { ...update, ...receiptUpdate, leaseToken: null, automaticRetry: false, updatedAt: now() });
    return true;
  });
}
async function reconcileIsolatedReceipt(db, receipt, now = () => (/* @__PURE__ */ new Date()).toISOString()) {
  validateReceipt(receipt);
  const key = await receiptKey(receipt.messageId);
  return db.runTransaction(async (tx) => {
    const ix = await tx.get(db.collection("whatsappOwnerTestMessageIndex").doc(key));
    if (!ix.exists) return { matched: false };
    const ref = db.collection("whatsappOwnerTests").doc(ix.data().testId), d = await tx.get(ref);
    if (!d.exists) return { matched: false };
    const decision = reconcileReceipt(d.data(), receipt);
    if (decision.apply) tx.update(ref, { ...decision.update, automaticRetry: false, updatedAt: now() });
    return { matched: decision.apply };
  });
}

// store.mjs
function isolatedStore(db, { now = () => Date.now(), random = () => crypto.randomUUID(), recipientKey } = {}) {
  const fixture = (id) => db.collection("whatsappOwnerTests").doc(id);
  const control = db.collection("whatsappOwnerTestControl").doc("once");
  return {
    async claim(id, snapshot) {
      return db.runTransaction(async (tx) => {
        const ref = fixture(id), d = await tx.get(ref);
        if (!d.exists || d.data().state !== "pending" || d.data().attempts !== 0) return { claimed: false, state: d.exists ? d.data().state : "not_prepared" };
        if (d.data().scopeHash !== snapshot.scopeHash || d.data().approvalRef !== snapshot.approvalRef || d.data().expiresAt !== snapshot.expiresAt) return { claimed: false, state: "scope_mismatch" };
        const lease = random();
        tx.update(ref, { state: "submitting", attempts: 1, leaseToken: lease, submitStartedAt: new Date(now()).toISOString() });
        return { claimed: true, lease };
      });
    },
    async recheck(id, lease) {
      return db.runTransaction(async (tx) => {
        const d = await tx.get(fixture(id));
        if (!d.exists || d.data().leaseToken !== lease || d.data().state !== "submitting") return null;
        const [c, s] = await tx.getAll(control, db.collection("whatsappUpdateSuppressions").doc(await recipientKey(d.data().recipient)));
        return { control: c.exists ? c.data() : null, suppressed: s.exists && s.data().suppressed === true };
      });
    },
    async finish(id, lease, update) {
      return finishTestWithIndex(db, id, lease, update, () => new Date(now()).toISOString());
    }
  };
}

// adapters.mjs
async function currentControl(env) {
  if (env.WHATSAPP_ORDER_MODE !== "off" || env.WHATSAPP_OWNER_TEST_ENABLED !== "true" || !env.WHATSAPP_OWNER_TEST_CONTROL) throw Error("Owner test disabled");
  const c = JSON.parse(env.WHATSAPP_OWNER_TEST_CONTROL);
  if (c.enabled !== true) throw Error("Owner test disabled");
  return approvedControl(c);
}
async function loadFixture(env, db) {
  const c = await currentControl(env), id = c.scope.testId;
  return db.runTransaction(async (tx) => {
    const d = await tx.get(db.collection("whatsappOwnerTests").doc(id));
    return { scope: c.scope, control: c, state: d.exists ? d.data().state : "not_prepared", receipt: d.exists ? { attempts: d.data().attempts, messageId: d.data().messageId || null, lastReceiptTimestamp: d.data().lastReceiptTimestamp || null, reason: d.data().reason || null } : null };
  });
}

// setup.mjs
async function prepareFixture(db, control, now = () => Date.now()) {
  const c = await approvedControl(control, now());
  if (control.enabled !== true) throw Error("Disabled test");
  const id = c.scope.testId, hash = await scopeHash(c.scope);
  return db.runTransaction(async (tx) => {
    const ref = db.collection("whatsappOwnerTests").doc(id), ctrl = db.collection("whatsappOwnerTestControl").doc("once"), [old, prior] = await tx.getAll(ref, ctrl);
    if (old.exists) {
      const d = old.data();
      if (d.scopeHash !== hash || d.approvalRef !== c.approvalRef || await scopeHash(d.scope) !== hash || d.recipient !== c.scope.recipient) throw Error("Fixture exists with different scope");
      if (d.expiresAt !== c.expiresAt) {
        const priorControl = prior.exists ? prior.data() : null;
        if (d.state !== "pending" || d.attempts !== 0 || d.leaseToken || d.messageId || d.submitStartedAt || !priorControl || priorControl.approvedHash !== hash || priorControl.approvalRef !== c.approvalRef || priorControl.expiresAt !== d.expiresAt || await scopeHash(priorControl.scope) !== hash || priorControl.chargeCapInr !== c.chargeCapInr || priorControl.verifiedMaximumChargeInr !== c.verifiedMaximumChargeInr || Date.parse(c.expiresAt) <= Date.parse(d.expiresAt)) throw Error("Untouched pending fixture required for renewal");
        tx.update(ref, { expiresAt: c.expiresAt, gateRenewedAt: new Date(now()).toISOString() });
        tx.update(ctrl, { ...c, enabled: true });
        return { prepared: true, state: "pending", duplicate: true, renewed: true };
      }
      return { prepared: true, state: d.state, duplicate: true };
    }
    if (prior.exists && prior.data().scope?.testId !== id) throw Error("Another test control exists");
    tx.create(ref, { scope: c.scope, scopeHash: hash, recipient: c.scope.recipient, approvalRef: c.approvalRef, expiresAt: c.expiresAt, state: "pending", attempts: 0, automaticRetry: false, synthetic: true, createdAt: new Date(now()).toISOString() });
    if (prior.exists) tx.update(ctrl, { ...c, enabled: true });
    else tx.create(ctrl, { ...c, enabled: true });
    return { prepared: true, state: "pending" };
  });
}

// orders-integrated.mjs
import { WorkerEntrypoint } from "cloudflare:workers";
var CONSENT_VERSION = "udecs-order-whatsapp-v1";
var CONSENT_TEXT = "I agree to receive WhatsApp order, shipping and delivery updates from UDECS at this number. I can opt out by replying STOP. Optional; I can order without selecting this.";
function canonicalRecipient(phone) {
  if (typeof phone !== "string" || !/^\+?[0-9 ()-]{7,30}$/.test(phone)) throw Error("Invalid WhatsApp number");
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 10 && !phone.startsWith("+")) {
    if (!/^[6-9]/.test(digits)) throw Error("Use a valid Indian mobile number");
    return "91" + digits;
  }
  if (!phone.startsWith("+") || !/^[1-9]\d{7,14}$/.test(digits)) throw Error("Use +country code for an international WhatsApp number");
  return digits;
}
function normalizePreferences(input) {
  const hasConsent = input.whatsappConsent !== void 0, hasLanguage = input.whatsappLanguage !== void 0;
  if (!hasConsent && !hasLanguage) return {};
  if (input.whatsappLanguage !== "en") throw Error("WhatsApp order updates are available only in English");
  const c = input.whatsappConsent;
  if (!c || typeof c !== "object" || Array.isArray(c) || Object.keys(c).some((k) => !["accepted", "version"].includes(k)) || typeof c.accepted !== "boolean" || c.version !== CONSENT_VERSION) throw Error("Review the current WhatsApp consent");
  return { whatsappLanguage: input.whatsappLanguage, whatsappConsent: { accepted: c.accepted, version: CONSENT_VERSION, text: CONSENT_TEXT, ...c.accepted ? { recipient: canonicalRecipient(input.customerPhone) } : {} } };
}
function receivedEvent(id, order) {
  if (order.gatewayVerification || order.nonDelivery || order.taxReportingExcluded || order.whatsappConsent?.accepted !== true) return null;
  if (order.whatsappLanguage !== "en" || order.whatsappConsent.version !== CONSENT_VERSION || order.whatsappConsent.recipient !== canonicalRecipient(order.customerPhone)) throw Error("Order WhatsApp preferences invalid");
  return { eventId: "received_" + id, orderId: id, kind: "received", state: "pending", createdAt: order.createdAt, language: order.whatsappLanguage, recipient: order.whatsappConsent.recipient, attempts: 0 };
}
var rank2 = { sent: 1, delivered: 2, read: 3 };
function reconcileReceipt2(event, receipt) {
  if (!["submitted", "sent", "delivered", "read", "delivery_failed"].includes(event?.state) || event.messageId !== receipt.messageId || event.recipient !== receipt.recipient) return { apply: false, reason: "unmatched" };
  if (!Number.isSafeInteger(receipt.timestamp) || receipt.timestamp <= 0) return { apply: false, reason: "invalid" };
  const old = Number(event.lastReceiptTimestamp || 0);
  if (receipt.timestamp < old) return { apply: false, reason: "older" };
  const current = event.state === "submitted" ? 0 : rank2[event.state] || 0;
  if (receipt.status === "failed") {
    if (current >= 2) return { apply: false, reason: "already_delivered" };
    if (event.state === "delivery_failed" && receipt.timestamp === old) return { apply: false, reason: "duplicate" };
    return { apply: true, update: { state: "delivery_failed", lastReceiptTimestamp: receipt.timestamp, automaticRetry: false } };
  }
  if (!rank2[receipt.status] || rank2[receipt.status] <= current) return { apply: false, reason: "duplicate_or_regression" };
  return { apply: true, update: { state: receipt.status, lastReceiptTimestamp: receipt.timestamp, automaticRetry: false } };
}
function validateReceipt2(r) {
  if (!r || Object.keys(r).some((k) => !["messageId", "recipient", "status", "timestamp"].includes(k)) || !/^wamid\.[A-Za-z0-9_+=\/-]{1,250}$/.test(r.messageId || "") || !/^\d{8,15}$/.test(r.recipient || "") || !["sent", "delivered", "read", "failed"].includes(r.status) || !Number.isSafeInteger(r.timestamp) || r.timestamp <= 0) throw Error("Invalid receipt");
  return r;
}
async function receiptKey2(id) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("udecs-whatsapp-receipt-v1:" + id))), (x) => x.toString(16).padStart(2, "0")).join("");
}
async function persistReceipt(db, receipt, now = () => (/* @__PURE__ */ new Date()).toISOString()) {
  validateReceipt2(receipt);
  const key = await receiptKey2(receipt.messageId), ref = db.collection("whatsappMessageReceipts").doc(key), index = db.collection("whatsappMessageIndex").doc(key);
  return db.runTransaction(async (tx) => {
    const [prior, ix] = await tx.getAll(ref, index);
    const previous = prior.exists ? prior.data() : null;
    if (previous && previous.recipient !== receipt.recipient) throw Error("Receipt recipient conflict");
    let chosen = receipt;
    if (previous) {
      const update = reconcileReceipt2({ state: previous.status === "failed" ? "delivery_failed" : previous.status, messageId: previous.messageId, recipient: previous.recipient, lastReceiptTimestamp: previous.timestamp }, receipt);
      if (!update.apply) return { persisted: true, duplicate: true };
    }
    const eventRef = ix.exists ? db.collection("whatsappOrderOutbox").doc(ix.data().eventId) : null;
    const eventDoc = eventRef ? await tx.get(eventRef) : null;
    if (previous) tx.update(ref, { ...chosen, recordedAt: now() });
    else tx.create(ref, { ...chosen, recordedAt: now() });
    const decision = eventDoc?.exists ? reconcileReceipt2(eventDoc.data(), chosen) : { apply: false };
    if (decision.apply) tx.update(eventRef, { ...decision.update, updatedAt: now() });
    return { persisted: true, matched: !!decision.apply };
  });
}
var PHONE_ID = "1393523580503157";
function eligibility(event, order, control, suppressed) {
  if (!control || control.mode !== "owner-test" && control.mode !== "live") return "paused";
  if (control.phoneNumberId !== PHONE_ID || !control.postReviewRef) return "unapproved_control";
  if (!event || event.kind !== "received" || event.orderId !== order.id || event.eventId !== "received_" + order.id) return "invalid_event";
  if (order.gatewayVerification || order.nonDelivery || order.taxReportingExcluded || order.orderStatus === "cancelled") return "excluded";
  if (order.whatsappConsent?.accepted !== true || order.whatsappConsent.version !== CONSENT_VERSION) return "no_consent";
  if (suppressed) return "opted_out";
  let phone;
  try {
    phone = canonicalRecipient(order.customerPhone);
  } catch {
    return "invalid_recipient";
  }
  if (phone !== event.recipient || phone !== order.whatsappConsent.recipient) return "recipient_changed";
  if (order.whatsappLanguage !== event.language || event.language !== "en") return "language_changed";
  if (control.mode === "owner-test" && (phone !== control.testRecipient || event.eventId !== control.testEventId)) return "outside_test_scope";
  if (control.mode === "live" && (!control.postTestApprovalRef || !Number.isFinite(Date.parse(control.enabledAt)) || !Number.isFinite(Date.parse(event.createdAt)) || Date.parse(event.createdAt) < Date.parse(control.enabledAt))) return "not_live_authorized";
  const approved = control.templates?.[event.language]?.received;
  if (!approved || approved.status !== "APPROVED" || approved.name !== (event.language === "en" ? "udecs_order_received_v1" : "udecs_order_received_hi_v1") || !approved.languageCode || !approved.checkedAt) return "template_unverified";
  return null;
}
async function dispatchOne(id, { store, sender }) {
  const claimed = await store.claim(id);
  if (!claimed) return { state: "not_claimed" };
  const { event, order, control, suppressed, lease } = claimed;
  const blocked = eligibility(event, order, control, suppressed);
  if (blocked) {
    await store.finish(id, lease, { state: "held", reason: blocked });
    return { state: "held", reason: blocked };
  }
  const gate = await store.recheck(id, lease);
  if (!gate || eligibility(gate.event, gate.order, gate.control, gate.suppressed)) {
    await store.finish(id, lease, { state: "held", reason: "gate_changed" });
    return { state: "held", reason: "gate_changed" };
  }
  if (!await store.markSubmitting(id, lease, gate)) return { state: "not_claimed" };
  try {
    const r = await sender({ phoneNumberId: PHONE_ID, to: gate.event.recipient, template: gate.control.templates[gate.event.language].received, order: gate.order });
    if (r?.accepted === true && typeof r.messageId === "string" && /^wamid\./.test(r.messageId)) {
      const recorded = await store.finish(id, lease, { state: "submitted", messageId: r.messageId });
      return { state: recorded ? "submitted" : "manual_review" };
    }
    await store.finish(id, lease, { state: "manual_review", reason: r?.definiteRejection ? "rejected" : "uncertain_submission" });
    return { state: "manual_review" };
  } catch {
    await store.finish(id, lease, { state: "manual_review", reason: "uncertain_submission" });
    return { state: "manual_review" };
  }
}
var END_TIME = "9999-12-31T00:00:00.000Z";
function eventLedger(db, { now = () => Date.now(), random = () => crypto.randomUUID(), recipientKey } = {}) {
  const eventRef = (id) => db.collection("whatsappOrderOutbox").doc(id);
  return {
    async claim(id) {
      if (!/^received_UDECS-ORD-[a-zA-Z0-9-]{1,80}$/.test(id)) throw Error("Invalid event reference");
      return db.runTransaction(async (tx) => {
        const ref = eventRef(id), d = await tx.get(ref);
        if (!d.exists) return null;
        const e = d.data();
        if (["submitting", "submitted", "manual_review"].includes(e.state)) return null;
        if (e.state !== "pending" || e.attempts > 0) return null;
        if (e.leaseUntil && Date.parse(e.leaseUntil) > now()) return null;
        const [od, cd, sd] = await tx.getAll(db.collection("orders").doc(e.orderId), db.collection("whatsappOrderControl").doc("sender"), db.collection("whatsappUpdateSuppressions").doc(await recipientKey(e.recipient)));
        if (!od.exists) return null;
        const order = { id: od.id, ...od.data() }, control = cd.exists ? cd.data() : null, suppressed = sd.exists && sd.data().suppressed === true;
        const block = eligibility(e, order, control, suppressed);
        if (block) {
          tx.update(ref, { state: "held", reason: block, updatedAt: new Date(now()).toISOString() });
          return null;
        }
        const lease = random();
        tx.update(ref, { leaseToken: lease, leaseUntil: new Date(now() + 6e4).toISOString(), updatedAt: new Date(now()).toISOString() });
        return { event: e, order, control, suppressed, lease };
      });
    },
    async recheck(id, lease) {
      return db.runTransaction(async (tx) => {
        const d = await tx.get(eventRef(id));
        if (!d.exists) return null;
        const e = d.data();
        if (e.leaseToken !== lease || e.state !== "pending" || Date.parse(e.leaseUntil) <= now()) return null;
        const [o, c, s] = await tx.getAll(db.collection("orders").doc(e.orderId), db.collection("whatsappOrderControl").doc("sender"), db.collection("whatsappUpdateSuppressions").doc(await recipientKey(e.recipient)));
        if (!o.exists) return null;
        return { event: e, order: { id: o.id, ...o.data() }, control: c.exists ? c.data() : null, suppressed: s.exists && s.data().suppressed === true };
      });
    },
    async markSubmitting(id, lease, expected) {
      return db.runTransaction(async (tx) => {
        const ref = eventRef(id), d = await tx.get(ref);
        if (!d.exists) return false;
        const e = d.data();
        if (e.leaseToken !== lease || e.state !== "pending" || Date.parse(e.leaseUntil) <= now()) return false;
        const [o, c, s] = await tx.getAll(db.collection("orders").doc(e.orderId), db.collection("whatsappOrderControl").doc("sender"), db.collection("whatsappUpdateSuppressions").doc(await recipientKey(e.recipient)));
        if (!o.exists || eligibility(e, { id: o.id, ...o.data() }, c.exists ? c.data() : null, s.exists && s.data().suppressed === true)) return false;
        const current = { event: e, order: { id: o.id, ...o.data() }, control: c.exists ? c.data() : null };
        if (expected && JSON.stringify(sendSnapshot(current)) !== JSON.stringify(sendSnapshot(expected))) return false;
        tx.update(ref, { state: "submitting", attempts: 1, submitStartedAt: new Date(now()).toISOString() });
        return true;
      });
    },
    async finish(id, lease, update) {
      if (!["held", "submitted", "manual_review"].includes(update.state)) throw Error("Invalid event state");
      return db.runTransaction(async (tx) => {
        const ref = eventRef(id), d = await tx.get(ref);
        if (!d.exists || d.data().leaseToken !== lease) return false;
        let receiptUpdate = {};
        if (update.state === "submitted") {
          const key = await receiptKey2(update.messageId), index = db.collection("whatsappMessageIndex").doc(key), receipt = db.collection("whatsappMessageReceipts").doc(key);
          const [ix, rc] = await tx.getAll(index, receipt);
          if (ix.exists && ix.data().eventId !== id) throw Error("Message index conflict");
          if (rc.exists) {
            const decision = reconcileReceipt2({ ...d.data(), ...update }, rc.data());
            if (decision.apply) receiptUpdate = decision.update;
          }
          if (!ix.exists) tx.create(index, { eventId: id, messageId: update.messageId });
        }
        tx.update(ref, { ...update, ...receiptUpdate, leaseToken: null, leaseUntil: null, updatedAt: new Date(now()).toISOString(), nextAttemptAt: END_TIME });
        return true;
      });
    }
  };
}
function sendSnapshot({ event, order, control }) {
  return { recipient: event.recipient, language: event.language, orderId: order.id, name: order.customerName, total: order.totalAmount, payment: order.paymentStatus, template: control?.templates?.[event.language]?.received, mode: control?.mode, review: control?.postReviewRef, postTest: control?.postTestApprovalRef, enabledAt: control?.enabledAt };
}
var WA_UPDATES_PHONE_ID = "1393523580503157";
function validateWaStopEvent(e) {
  if (!e || typeof e !== "object" || Array.isArray(e) || Object.keys(e).some((k) => !["kind", "phoneNumberId", "recipient", "messageId", "timestamp"].includes(k)) || e.kind !== "opt_out" || e.phoneNumberId !== WA_UPDATES_PHONE_ID || !/^\d{8,15}$/.test(e.recipient || "") || typeof e.messageId !== "string" || !/^wamid\.[A-Za-z0-9_+=\/-]{1,250}$/.test(e.messageId) || !/^\d{1,12}$/.test(e.timestamp || "") || !Number.isSafeInteger(Number(e.timestamp)) || Number(e.timestamp) <= 0) throw Error("Invalid opt-out event");
  return e;
}
async function waRecipientKey(recipient) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("udecs-whatsapp-updates-v1:" + recipient)))).map((x) => x.toString(16).padStart(2, "0")).join("");
}
async function persistWaStop(db, event, now = () => (/* @__PURE__ */ new Date()).toISOString()) {
  const e = validateWaStopEvent(event), key = await waRecipientKey(e.recipient), ref = db.collection("whatsappUpdateSuppressions").doc(key);
  return db.runTransaction(async (tx) => {
    const old = await tx.get(ref);
    if (old.exists && old.data().suppressed === true) return { persisted: true, duplicate: true };
    const value = { suppressed: true, source: "signed_meta_inbound", phoneNumberId: e.phoneNumberId, recipientHash: key, reason: "recipient_opt_out", messageId: e.messageId, metaTimestamp: e.timestamp, recordedAt: now() };
    if (old.exists) tx.update(ref, value);
    else tx.create(ref, value);
    return { persisted: true, duplicate: false };
  });
}
var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });
var SENDER = "orders@notifications.udecs.store";
var RECIPIENT2 = "g02rue@mail.instinct.com";
function createdAlert(id, o) {
  if (o.gatewayVerification || o.nonDelivery || o.taxReportingExcluded) return null;
  return { eventId: "created_" + id, payload: { orderId: id, customerName: o.customerName, items: o.items.map((i) => ({ name: i.name, quantity: i.quantity })), amount: o.totalAmount, paymentStatus: o.paymentStatus, time: o.createdAt }, state: "pending", attempts: 0, nextAttemptAt: o.createdAt, leaseUntil: null, leaseToken: null, firstAttemptAt: null, submittedMessageId: null };
}
__name(createdAlert, "createdAlert");
function emailFor(e) {
  const p = e.payload;
  return { from: SENDER, to: [RECIPIENT2], subject: "UDECS new order " + p.orderId, text: [`Order: ${p.orderId}`, `Customer: ${p.customerName}`, ...p.items.map((i) => `${i.name} x ${i.quantity}`), `Amount: INR ${Number(p.amount).toFixed(2)}`, `Payment status: ${p.paymentStatus}`, `Time: ${p.time}`].join("\n") };
}
__name(emailFor, "emailFor");
function alertStore(db) {
  return { async claim(id, now) {
    return db.runTransaction(async (tx) => {
      const ref = db.collection("orderAlertOutbox").doc(id), d = await tx.get(ref);
      if (!d.exists) return null;
      const e = d.data(), time = new Date(now).toISOString();
      if (e.state !== "pending" || Date.parse(e.nextAttemptAt) > now || Date.parse(e.leaseUntil) > now) return null;
      if (e.attempts >= 8 || e.firstAttemptAt && now - Date.parse(e.firstAttemptAt) >= 23 * 36e5) {
        console.error("ORDER_ALERTS_MANUAL_REVIEW", id);
        tx.update(ref, { state: "manual_review", nextAttemptAt: "9999-12-31T00:00:00.000Z", reason: "uncertain_or_attempt_limit", updatedAt: time });
        return null;
      }
      const day = time.slice(0, 10), month = time.slice(0, 7), dr = db.collection("orderAlertQuota").doc("d_" + day), mr = db.collection("orderAlertQuota").doc("m_" + month), control = db.collection("orderAlertControl").doc("sender");
      const [dd, md, cd] = await tx.getAll(dr, mr, control);
      if (cd.exists && cd.data().paused) {
        console.error("ORDER_ALERTS_PAUSED");
        return null;
      }
      const dc = dd.exists ? dd.data().count : 0, mc = md.exists ? md.data().count : 0;
      if (dc >= 95 || mc >= 2900) {
        console.warn("ORDER_ALERTS_QUOTA_QUEUED");
        return null;
      }
      const lease = crypto.randomUUID(), update = { attempts: e.attempts + 1, firstAttemptAt: e.firstAttemptAt || time, leaseToken: lease, leaseUntil: new Date(now + 10 * 6e4).toISOString(), updatedAt: time };
      if (dd.exists) tx.update(dr, { count: dc + 1 });
      else tx.create(dr, { count: 1 });
      if (md.exists) tx.update(mr, { count: mc + 1 });
      else tx.create(mr, { count: 1 });
      tx.update(ref, update);
      return { event: { ...e, ...update }, lease };
    });
  }, async mark(id, lease, update) {
    return db.runTransaction(async (tx) => {
      const ref = db.collection("orderAlertOutbox").doc(id), d = await tx.get(ref);
      if (!d.exists || d.data().leaseToken !== lease) return false;
      tx.update(ref, { ...update, ...update.state !== "pending" ? { nextAttemptAt: "9999-12-31T00:00:00.000Z" } : {}, leaseToken: null, leaseUntil: null });
      return true;
    });
  }, async pause(reason) {
    return db.runTransaction(async (tx) => {
      const r = db.collection("orderAlertControl").doc("sender"), d = await tx.get(r), v = { paused: true, reason, updatedAt: (/* @__PURE__ */ new Date()).toISOString() };
      if (d.exists) tx.update(r, v);
      else tx.create(r, v);
    });
  } };
}
__name(alertStore, "alertStore");
async function processAlert(id, { store, send, now = /* @__PURE__ */ __name(() => Date.now(), "now") }) {
  const c = await store.claim(id, now());
  if (!c) return "not_claimed";
  const { event: e, lease } = c;
  let r;
  try {
    r = await send(emailFor(e), { idempotencyKey: "udecs-owner-" + e.eventId });
  } catch {
    r = { status: 503 };
  }
  if (r.status >= 200 && r.status < 300 && typeof r.id === "string" && r.id) {
    await store.mark(id, lease, { state: "submitted", submittedMessageId: r.id, submittedAt: new Date(now()).toISOString() });
    return "submitted";
  }
  if ([401, 403].includes(r.status)) {
    await store.pause("provider_auth_or_domain_rejected");
    await store.mark(id, lease, { state: "manual_review", reason: "provider_auth", providerStatus: r.status });
    return "manual_review";
  }
  const retry = r.status === 429 || r.status >= 500;
  await store.mark(id, lease, retry ? { state: "pending", nextAttemptAt: new Date(now() + Math.min(2 ** (e.attempts - 1), 6) * 36e5).toISOString(), lastError: "provider_unavailable" } : { state: "manual_review", reason: "provider_rejected", providerStatus: r.status });
  return retry ? "retry" : "manual_review";
}
__name(processAlert, "processAlert");
async function runAlerts(env, { db, fetcher = fetch, now = /* @__PURE__ */ __name(() => Date.now(), "now") } = {}) {
  if (env.ORDER_ALERTS_ENABLED !== "true") return "disabled";
  if (!env.RESEND_ORDER_ALERT_KEY) throw Error("ORDER_ALERTS_MISSING_KEY");
  const store = alertStore(db);
  const ids = await db.dueAlerts(new Date(now()).toISOString());
  let counts = { submitted: 0, retry: 0, manual_review: 0, not_claimed: 0 };
  for (const id of ids) {
    const state = await processAlert(id, { store, now, send: /* @__PURE__ */ __name(async (body, opts) => {
      const r = await fetcher("https://api.resend.com/emails", { method: "POST", headers: { Authorization: "Bearer " + env.RESEND_ORDER_ALERT_KEY, "Content-Type": "application/json", "Idempotency-Key": opts.idempotencyKey }, body: JSON.stringify(body), signal: AbortSignal.timeout(15e3) });
      let j = {};
      try {
        j = await r.json();
      } catch {
      }
      return { status: r.status, id: j.id };
    }, "send") });
    counts[state]++;
  }
  return counts;
}
__name(runAlerts, "runAlerts");
var fail = /* @__PURE__ */ __name((m) => {
  throw Error(m);
}, "fail");
var validId = /* @__PURE__ */ __name((s) => /^UDECS-ORD-[a-f0-9-]{36}$/.test(s), "validId");
function paymentService(db) {
  return {
    async load(id, user) {
      if (!validId(id)) fail("Invalid order");
      return db.runTransaction(async (tx) => {
        const d = await tx.get(db.collection("orders").doc(id));
        if (!d.exists) fail("Order unavailable");
        const o = { id, ...d.data() };
        if (user && o.customerUid !== user.uid) fail("Wrong customer");
        if (o.paymentMethod !== "payu" || !/^ORD_[a-f0-9]{32}$/.test(o.payuTxnId)) fail("Not a PayU order");
        return o;
      });
    },
    async apply(id, v) {
      if (!validId(id) || v.state !== "paid" || !v.reference) return false;
      return db.runTransaction(async (tx) => {
        const ref = db.collection("orders").doc(id), d = await tx.get(ref);
        if (!d.exists) fail("Order unavailable");
        const o = d.data();
        if (o.paymentMethod !== "payu" || o.payuTxnId !== v.txnid || (Math.round(o.totalAmount * 100) / 100).toFixed(2) !== v.amount) fail("Payment mismatch");
        if (o.paymentStatus === "paid") return true;
        const packedVerification = id === "UDECS-ORD-0d48e171-7263-4efc-a25a-678a5b49313e" && o.customerUid === "ZAN8rLkaeFNvIKz0WyAN2g2nHOJ2" && o.gatewayVerification === true && o.nonDelivery === true && o.totalAmount === 50 && o.orderStatus === "packed" && !o.trackingNumber && !o.courierName && o.shippingFee === 0;
        if (o.paymentStatus !== "pending" || o.orderStatus !== "pending" && !packedVerification || o.reservationState !== "reserved") fail("Payment received but order requires owner review");
        const audit = db.collection("payuOrderReceipts").doc(v.txnid), existing = await tx.get(audit);
        if (existing.exists) fail("Payment audit conflict");
        let verificationProduct;
        if (o.gatewayVerification === true) {
          verificationProduct = db.collection("products").doc("UDECS_OWNER_GATEWAY_50");
          const product = await tx.get(verificationProduct);
          if (!product.exists || product.data().gatewayVerification !== true) fail("Verification item unavailable");
        }
        const now = (/* @__PURE__ */ new Date()).toISOString();
        if (verificationProduct) tx.update(verificationProduct, { hidden: true, featured: false, verificationCompletedAt: now });
        tx.create(audit, { orderId: id, txnid: v.txnid, reference: v.reference, amount: v.amount, state: "paid", verifiedAt: now });
        tx.update(ref, { paymentStatus: "paid", orderStatus: packedVerification ? "packed" : "processing", payuReference: v.reference, paymentVerifiedAt: now, updatedAt: now });
        return true;
      });
    }
  };
}
__name(paymentService, "paymentService");
async function verifyOrder(o, callback, fetcher = fetch) {
  const r = await fetcher("https://udecs-payu-api.sksaharukhossain1996.workers.dev/api/payu/customer/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ order: o, callback }) });
  if (!r.ok) throw Error("Payment verification unavailable");
  return r.json();
}
__name(verifyOrder, "verifyOrder");
async function loadOrderAny(db, id, user) {
  if (!validId(id)) fail("Invalid order");
  return db.runTransaction(async (tx) => {
    const d = await tx.get(db.collection("orders").doc(id));
    if (!d.exists) fail("Order unavailable");
    const o = { id, ...d.data() };
    if (user && o.customerUid !== user.uid) fail("Wrong customer");
    return o;
  });
}
__name(loadOrderAny, "loadOrderAny");
async function udecsPayVerify(env, o, fetcher = fetch) {
  if (!env.UDECS_PAY_API_KEY || !o.udecsPayLinkId) throw Error("Payment verification unavailable");
  const r = await fetcher("https://pay.udecs.store/api/v1/payments/" + o.udecsPayLinkId, { headers: { authorization: "Bearer " + env.UDECS_PAY_API_KEY } });
  if (!r.ok) throw Error("Payment verification unavailable");
  const j = await r.json();
  return { state: j.status === "paid" ? "paid" : j.status === "failed" ? "failed" : "pending", reference: j.reference || j.id, amount: Number(j.amount).toFixed(2), id: j.id, paidAt: j.paidAt || null };
}
__name(udecsPayVerify, "udecsPayVerify");
async function udecsPayApply(db, id, v) {
  if (!validId(id) || v.state !== "paid" || !v.reference) return false;
  return db.runTransaction(async (tx) => {
    const ref = db.collection("orders").doc(id), d = await tx.get(ref);
    if (!d.exists) fail("Order unavailable");
    const o = d.data();
    if (o.paymentMethod !== "udecspay" || o.udecsPayLinkId !== v.id || (Math.round(o.totalAmount * 100) / 100).toFixed(2) !== v.amount) fail("Payment mismatch");
    if (o.paymentStatus === "paid") return true;
    if (o.paymentStatus !== "pending" || o.orderStatus !== "pending" || o.reservationState !== "reserved") fail("Payment received but order requires owner review");
    const audit = db.collection("payuOrderReceipts").doc("UPAY_" + v.id), existing = await tx.get(audit);
    if (existing.exists) fail("Payment audit conflict");
    const now = (/* @__PURE__ */ new Date()).toISOString();
    tx.create(audit, { orderId: id, txnid: v.id, reference: v.reference, amount: v.amount, state: "paid", verifiedAt: now, via: "udecspay" });
    tx.update(ref, { paymentStatus: "paid", orderStatus: "processing", payuReference: v.reference, paymentVerifiedAt: now, updatedAt: now });
    return true;
  });
}
__name(udecsPayApply, "udecsPayApply");
var b64 = /* @__PURE__ */ __name((s) => btoa(s).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", ""), "b64");
function encode(v) {
  if (v === null) return { nullValue: null };
  if (typeof v === "string") return { stringValue: v };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(encode) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encode(x)])) } };
}
__name(encode, "encode");
function decode(v) {
  if ("nullValue" in v) return null;
  if ("stringValue" in v) return v.stringValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("timestampValue" in v) return v.timestampValue;
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(decode);
  if ("mapValue" in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, decode(x)]));
  throw Error("Unsupported Firestore value");
}
__name(decode, "decode");
var fields = /* @__PURE__ */ __name((o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, encode(v)])), "fields");
var tokens = /* @__PURE__ */ new Map();
async function oauthToken(key, fetcher = fetch) {
  const cached = tokens.get(key.private_key_id);
  if (cached && Date.now() < cached.until) return cached.token;
  const now = Math.floor(Date.now() / 1e3), head = b64(JSON.stringify({ alg: "RS256", typ: "JWT" })), body = b64(JSON.stringify({ iss: key.client_email, scope: "https://www.googleapis.com/auth/datastore", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 }));
  const pem = key.private_key.replace(/-----[^-]+-----/g, "").replace(/\s/g, ""), bytes = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const signing = await crypto.subtle.importKey("pkcs8", bytes, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const signed = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", signing, new TextEncoder().encode(head + "." + body)));
  const assertion = head + "." + body + "." + b64(String.fromCharCode(...signed));
  const r = await fetcher("https://oauth2.googleapis.com/token", { method: "POST", body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }) });
  if (!r.ok) throw Error("Server credential unavailable");
  const j = await r.json();
  if (!j.access_token) throw Error("Server credential unavailable");
  tokens.set(key.private_key_id, { token: j.access_token, until: Date.now() + Math.min(Number(j.expires_in) || 3600, 3600) * 1e3 - 6e4 });
  return j.access_token;
}
__name(oauthToken, "oauthToken");
function restDb(project, token, fetcher = fetch) {
  const base = `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents`, root = base.slice("https://firestore.googleapis.com/v1/".length);
  async function call(suffix, body) {
    const r = await fetcher(base + suffix, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json();
    if (!r.ok) {
      const e = new Error("Database operation unavailable");
      const remoteError = Array.isArray(j) ? j.find((x) => x?.error)?.error : j.error;
      e.retryable = remoteError?.status === "ABORTED";
      e.safeHttpStatus = Number.isInteger(r.status) && r.status >= 400 && r.status <= 599 ? r.status : null;
      e.safeOperation = [":runQuery", ":beginTransaction", ":batchGet", ":commit", ":rollback"].includes(suffix) ? suffix.slice(1) : "other";
      e.safeStatus = ["ABORTED", "RESOURCE_EXHAUSTED", "PERMISSION_DENIED", "UNAUTHENTICATED", "FAILED_PRECONDITION", "UNAVAILABLE", "DEADLINE_EXCEEDED"].includes(remoteError?.status) ? remoteError.status : "DATABASE_ERROR";
      throw e;
    }
    return j;
  }
  __name(call, "call");
  const ref = /* @__PURE__ */ __name((collection, id) => ({ id, path: `${collection}/${id}`, name: `${root}/${collection}/${id}` }), "ref");
  const document = /* @__PURE__ */ __name((d) => ({ id: d.name.split("/").at(-1), exists: true, data: /* @__PURE__ */ __name(() => Object.fromEntries(Object.entries(d.fields || {}).map(([k, v]) => [k, decode(v)])), "data") }), "document");
  return {
    collection: /* @__PURE__ */ __name((c) => ({ doc: /* @__PURE__ */ __name((id) => ref(c, id), "doc") }), "collection"),
    async runTransaction(fn) {
      for (let attempt = 0; attempt < 5; attempt++) {
        const { transaction } = await call(":beginTransaction", {});
        const writes = [];
        const getAll = /* @__PURE__ */ __name(async (...refs) => {
          const raw = await call(":batchGet", { documents: refs.map((r) => r.name), transaction });
          const results = Array.isArray(raw) ? raw : [raw], byName = new Map(results.map((x) => [x.found?.name || x.missing, x]));
          return refs.map((r) => {
            const x = byName.get(r.name);
            if (!x) throw Error("Incomplete server read");
            return x.found ? document(x.found) : { id: r.id, exists: false, data: /* @__PURE__ */ __name(() => void 0, "data") };
          });
        }, "getAll");
        const tx = { get: /* @__PURE__ */ __name(async (r) => (await getAll(r))[0], "get"), getAll, create: /* @__PURE__ */ __name((r, v) => writes.push({ update: { name: r.name, fields: fields(v) }, currentDocument: { exists: false } }), "create"), update: /* @__PURE__ */ __name((r, v) => writes.push({ update: { name: r.name, fields: fields(v) }, updateMask: { fieldPaths: Object.keys(v) }, currentDocument: { exists: true } }), "update") };
        try {
          const value = await fn(tx);
          await call(":commit", { writes, transaction });
          return value;
        } catch (e) {
          try {
            await call(":rollback", { transaction });
          } catch {
          }
          if (e.retryable && attempt < 4) continue;
          throw e;
        }
      }
      throw Error("Transaction unavailable");
    },
    async dueAlerts(time) {
      const out = await call(":runQuery", { structuredQuery: { from: [{ collectionId: "orderAlertOutbox" }], where: { fieldFilter: { field: { fieldPath: "nextAttemptAt" }, op: "LESS_THAN_OR_EQUAL", value: { stringValue: time } } }, orderBy: [{ field: { fieldPath: "nextAttemptAt" }, direction: "ASCENDING" }], limit: 30 } });
      return (Array.isArray(out) ? out : [out]).filter((x) => x.document).filter((x) => document(x.document).data().state === "pending").map((x) => document(x.document).id);
    },
    async ownedOrders(uid, cursor) {
      const query = { from: [{ collectionId: "orders" }], where: { fieldFilter: { field: { fieldPath: "customerUid" }, op: "EQUAL", value: { stringValue: uid } } }, orderBy: [{ field: { fieldPath: "createdAt" }, direction: "DESCENDING" }, { field: { fieldPath: "__name__" }, direction: "DESCENDING" }], limit: 6 };
      if (cursor) {
        let c;
        try {
          c = JSON.parse(atob(cursor));
        } catch {
          throw Error("Invalid order cursor");
        }
        if (c.uid !== uid || typeof c.createdAt !== "string" || !/^\d{4}-\d{2}-\d{2}T/.test(c.createdAt) || !/^UDECS-ORD-[a-f0-9-]{36}$/.test(c.id)) throw Error("Invalid order cursor");
        query.startAt = { values: [{ stringValue: c.createdAt }, { referenceValue: `${root}/orders/${c.id}` }], before: false };
      }
      const out = await call(":runQuery", { structuredQuery: query });
      const docs = (Array.isArray(out) ? out : [out]).filter((x) => x.document).map((x) => ({ id: x.document.name.split("/").at(-1), ...document(x.document).data() }));
      const orders = docs.slice(0, 5), last = orders.at(-1);
      return { orders, nextCursor: docs.length > 5 ? btoa(JSON.stringify({ uid, createdAt: last.createdAt, id: last.id })) : null };
    },
    async track(id) {
      const out = await call(":batchGet", { documents: [`${root}/orders/${id}`] });
      const row = (Array.isArray(out) ? out : [out])[0];
      return row?.found ? document(row.found) : { id, exists: false, data: /* @__PURE__ */ __name(() => void 0, "data") };
    }
  };
}
__name(restDb, "restDb");
async function oauthTokenLease(key) {
  await oauthToken(key);
  return { ...tokens.get(key.private_key_id) };
}
__name(oauthTokenLease, "oauthTokenLease");
var randomUUID = /* @__PURE__ */ __name(() => crypto.randomUUID(), "randomUUID");
var digest = /* @__PURE__ */ __name(async (text2) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text2)))).map((b) => b.toString(16).padStart(2, "0")).join(""), "digest");
var round = /* @__PURE__ */ __name((n) => Math.round((n + Number.EPSILON) * 100) / 100, "round");
var fail2 = /* @__PURE__ */ __name((code, message) => {
  const e = new Error(message);
  e.code = code;
  throw e;
}, "fail2");
var text = /* @__PURE__ */ __name((v, min, max, label) => {
  if (typeof v !== "string" || v.trim().length < min || v.trim().length > max) fail2("INVALID", `Invalid ${label}`);
  return v.trim();
}, "text");
function zone(pin) {
  const p3 = Number(pin.slice(0, 3)), p2 = Number(pin.slice(0, 2));
  if (pin.startsWith("721")) return "A";
  if (p3 >= 700 && p3 <= 743) return "B";
  if (p3 === 744 || [78, 79, 18, 19].includes(p2)) return "E";
  if ([110, 400, 411, 560, 600, 500, 380].includes(p3) || p3 >= 750 && p3 <= 770 || p2 >= 80 && p2 <= 85) return "C";
  return "D";
}
__name(zone, "zone");
function delivery(pin, items, cod, subtotal) {
  const z = zone(pin), weight = Math.max(0.5, Math.round(items.reduce((s, i) => s + (i.product.weightKg || 0.5) * i.quantity, 0) * 10) / 10);
  const a = { A: 50.17, B: 57.13, C: 62.35, D: 67.57, E: 105.85 }, b = { A: 82.65, B: 97.15, C: 111.65, D: 126.15, E: 146.45 }, c = { A: 23.2, B: 30.45, C: 37.7, D: 42.05, E: 47.85 };
  return Math.ceil((weight <= 0.5 ? a[z] : b[z] + c[z] * Math.max(0, Math.ceil(weight - 2))) * 1.075 + (cod ? 32 + subtotal * 0.0175 : 0));
}
__name(delivery, "delivery");
function normalized(input) {
  const customerName = text(input.customerName, 1, 150, "name"), customerEmail = text(input.customerEmail, 3, 120, "email"), customerPhone = text(input.customerPhone, 7, 30, "phone");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail) || !/^\+?[0-9 ()-]{7,30}$/.test(customerPhone)) fail2("INVALID", "Invalid contact");
  const shippingAddress = text(input.shippingAddress, 1, 500, "address"), city = text(input.city, 1, 120, "city"), state = text(input.state, 1, 120, "state"), pincode = text(input.pincode, 6, 6, "PIN");
  if (!/^\d{6}$/.test(pincode)) fail2("INVALID", "Invalid PIN");
  if (!["cod", "upi", "payu", "udecspay"].includes(input.paymentMethod) || input.currency !== "INR") fail2("UNSUPPORTED", "INR payment method unavailable");
  if (!Array.isArray(input.items) || input.items.length < 1) fail2("INVALID", "Invalid items");
  if (input.items.length > 10) fail2("INVALID", "Each order can contain up to 10 different products. Remove extra products before placing this order.");
  const seen = /* @__PURE__ */ new Set();
  const items = input.items.map((i) => {
    const productId = text(i.productId, 1, 128, "product ID");
    if (!/^[a-zA-Z0-9_-]+$/.test(productId) || seen.has(productId) || !Number.isInteger(i.quantity) || i.quantity < 1 || i.quantity > 1e4) fail2("INVALID", "Invalid product/quantity");
    seen.add(productId);
    return { productId, quantity: i.quantity, isWholesale: i.isWholesale === true };
  }).sort((a, b) => a.productId.localeCompare(b.productId));
  if (!Number.isFinite(input.expectedTotal) || input.expectedTotal < 0) fail2("INVALID", "Invalid expected total");
  return { ...normalizePreferences(input), customerName, customerEmail, customerPhone, shippingAddress, city, state, pincode, gstin: input.gstin ? text(input.gstin, 1, 20, "GSTIN") : "", items, paymentMethod: input.paymentMethod, currency: "INR", expectedTotal: input.expectedTotal };
}
__name(normalized, "normalized");
function orderService(db) {
  return {
    async create(input, key, principal2) {
      if (!principal2?.uid || (!principal2.emailVerified && !principal2.phone)) fail2("FORBIDDEN", "Verified customer sign-in required");
      const data = normalized({ ...input, customerEmail: principal2.email || input.customerEmail });
      if (typeof key !== "string" || !/^[-a-zA-Z0-9_]{32,128}$/.test(key)) fail2("INVALID", "Invalid idempotency key");
      const hash = await digest(JSON.stringify(data)), ref = db.collection("orderRequests").doc(await digest(principal2.uid + ":" + key));
      const id = "UDECS-ORD-" + randomUUID();
      return db.runTransaction(async (tx) => {
        const request = await tx.get(ref);
        if (request.exists) {
          if (request.data().hash !== hash) fail2("CONFLICT", "Request key was already used for different details");
          const old = await tx.get(db.collection("orders").doc(request.data().orderId));
          if (!old.exists || old.data().customerUid !== principal2.uid) fail2("INCONSISTENT", "Previously saved order unavailable");
          return { order: { id: old.id, ...old.data() }, replayed: true };
        }
        const profile = await tx.get(db.collection("customers").doc(principal2.uid));
        if (!profile.exists || profile.data().email !== principal2.email || profile.data().noticeVersion !== "customer-profile-v2" || typeof profile.data().name !== "string" || profile.data().name.trim().length < 2 || typeof profile.data().address !== "string" || profile.data().address.trim().length < 5) fail2("REGISTRATION_REQUIRED", "Save your customer registration and delivery details before ordering.");
        const refs = data.items.map((i) => db.collection("products").doc(i.productId));
        const docs = await tx.getAll(...refs);
        const rows = docs.map((d, n) => {
          if (!d.exists) fail2("PRODUCT_CHANGED", "Product no longer available");
          const p = d.data(), i = data.items[n];
          if (p.hidden === true) fail2("PRODUCT_CHANGED", "Product unavailable");
          if (p.supplierInStock === false) fail2("OUT_OF_STOCK", "Supplier currently out of stock");
          if (p.gatewayVerification === true) {
            if (i.productId !== "UDECS_OWNER_GATEWAY_50" || principal2.uid !== "ZAN8rLkaeFNvIKz0WyAN2g2nHOJ2" || data.paymentMethod !== "payu" || data.items.length !== 1 || i.quantity !== 1 || p.price !== 50 || p.featured === true) fail2("FORBIDDEN", "Owner gateway verification only");
            return { ...i, product: p, price: 50 };
          }
          if (p.shippingMode === "quote") fail2("QUOTE_REQUIRED", "Use existing shipping quote flow");
          const price = i.isWholesale || i.quantity >= p.minWholesaleQty ? p.wholesalePrice : p.price;
          if (i.isWholesale && i.quantity < p.minWholesaleQty) fail2("WHOLESALE_REVIEW", "Wholesale override below minimum requires approved terms");
          if (!Number.isFinite(price) || price < 0 || ![5, 12, 18, 28].includes(p.gstRate)) fail2("PRODUCT_INVALID", "Invalid catalog price/tax");
          if (p.stockManaged !== false && (!Number.isInteger(p.stock) || p.stock < i.quantity)) fail2("OUT_OF_STOCK", "Insufficient stock");
          return { ...i, product: p, price };
        });
        const verification = rows.length === 1 && rows[0].product.gatewayVerification === true;
        const verificationRef = db.collection("gatewayVerificationClaims").doc("UDECS_OWNER_GATEWAY_50");
        if (verification && (await tx.get(verificationRef)).exists) fail2("MANUAL_REVIEW", "Owner verification order already exists. Check My Orders; do not create another.");
        const subtotal = round(rows.reduce((s, i) => s + i.price * i.quantity, 0)), taxableAmount = verification ? 0 : round(rows.reduce((s, i) => s + (i.product.supplier === "rajkot" && i.product.gstExtra ? i.price * i.quantity : round(i.price * i.quantity / (1 + i.product.gstRate / 100))), 0)), totalGst = verification ? 0 : round(rows.reduce((s, i) => s + (i.product.supplier === "rajkot" && i.product.gstExtra ? round(i.price * i.quantity * i.product.gstRate / 100) : round(i.price * i.quantity - round(i.price * i.quantity / (1 + i.product.gstRate / 100)))), 0)), wb = data.state.toLowerCase().includes("bengal"), cgst = wb ? round(totalGst / 2) : 0, sgst = wb ? round(totalGst - cgst) : 0, igst = wb ? 0 : totalGst, shippingFee = verification || subtotal >= 1e3 && data.paymentMethod !== "cod" ? 0 : data.paymentMethod === "cod" ? 95 : 35, smallOrderDeliveryFee = 0, shoppingCharge = verification ? 0 : round(subtotal * 0.03), totalAmount = verification ? 50 : round(taxableAmount + totalGst + shippingFee + smallOrderDeliveryFee + shoppingCharge);
        if (Math.abs(totalAmount - data.expectedTotal) > 1e-3) fail2("PRICE_CHANGED", "Checkout total changed; review the new total before ordering");
        const now = (/* @__PURE__ */ new Date()).toISOString();
        const order = { ...data, ...verification ? { gatewayVerification: true, nonDelivery: true, taxReportingExcluded: true } : {}, customerUid: principal2.uid, items: rows.map((i) => ({ productId: i.productId, name: i.product.name, sku: i.product.sku, hsn: i.product.hsn || "", quantity: i.quantity, unitPrice: i.price, gstRate: verification ? 0 : i.product.gstRate, gstExtra: i.product.supplier === "rajkot" && i.product.gstExtra === true, taxableValue: verification ? 0 : round(i.product.supplier === "rajkot" && i.product.gstExtra ? i.price * i.quantity : i.price * i.quantity / (1 + i.product.gstRate / 100)), taxAmount: verification ? 0 : round(i.product.supplier === "rajkot" && i.product.gstExtra ? i.price * i.quantity * i.product.gstRate / 100 : i.price * i.quantity - round(i.price * i.quantity / (1 + i.product.gstRate / 100))), invoiceLineTotal: verification ? 0 : round(i.product.supplier === "rajkot" && i.product.gstExtra ? i.price * i.quantity + round(i.price * i.quantity * i.product.gstRate / 100) : i.price * i.quantity), totalPrice: i.price * i.quantity })), subtotal, taxableAmount, totalGst, cgst, sgst, igst, shippingFee, smallOrderDeliveryFee, shoppingCharge, shoppingChargeRate: verification || data.paymentMethod !== "payu" ? 0 : 0.023, chargeBasis: "items-subtotal-excluding-shipping", totalAmount, paymentStatus: "pending", orderStatus: data.paymentMethod === "cod" ? "processing" : "pending", payuTxnId: data.paymentMethod === "payu" ? "ORD_" + id.slice(10).replaceAll("-", "") : data.paymentMethod === "cod" ? "COD_ORDER_PLACED" : data.paymentMethod === "udecspay" ? `UPAY_${id.slice(-8)}` : `UPI_${id.slice(-8)}`, udecsPayLinkId: "", udecsPayUrl: "", courierName: "", trackingNumber: "", createdAt: now, updatedAt: now, stockReservations: rows.filter((i) => i.product.stockManaged !== false).map((i) => ({ productId: i.productId, quantity: i.quantity })), reservationState: "reserved" };
        delete order.expectedTotal;
        rows.forEach((i, n) => {
          if (i.product.stockManaged !== false) tx.update(refs[n], { stock: i.product.stock - i.quantity, updatedAt: now });
        });
        if (verification) tx.create(verificationRef, { orderId: id, ownerUid: principal2.uid, createdAt: now });
        if (order.whatsappConsent) order.whatsappConsent = { ...order.whatsappConsent, recordedAt: now };
        tx.create(db.collection("orders").doc(id), order);
        const waEvent = receivedEvent(id, order);
        if (waEvent) tx.create(db.collection("whatsappOrderOutbox").doc(waEvent.eventId), waEvent);
        const alert = createdAlert(id, order);
        if (alert) tx.create(db.collection("orderAlertOutbox").doc(alert.eventId), alert);
        tx.create(ref, { hash, orderId: id, createdAt: now });
        return { order: { id, ...order }, replayed: false };
      });
    },
    async recover(key, principal2) {
      if (!principal2?.uid) fail2("FORBIDDEN", "Customer authorization required");
      if (typeof key !== "string" || !/^[-a-zA-Z0-9_]{32,128}$/.test(key)) fail2("INVALID", "Invalid retry reference");
      const ref = db.collection("orderRequests").doc(await digest(principal2.uid + ":" + key));
      return db.runTransaction(async (tx) => {
        const request = await tx.get(ref);
        if (!request.exists) return { found: false };
        const old = await tx.get(db.collection("orders").doc(request.data().orderId));
        if (!old.exists || old.data().customerUid !== principal2.uid) fail2("INCONSISTENT", "Previously saved order unavailable");
        return { found: true, order: { id: old.id, ...old.data() } };
      });
    },
    async cancel(orderId, adminPrincipal) {
      if (!adminPrincipal) fail2("FORBIDDEN", "Admin authorization required");
      if (typeof orderId !== "string" || !/^UDECS-ORD-[a-f0-9-]{36}$/.test(orderId)) fail2("INVALID", "Invalid order ID");
      const ref = db.collection("orders").doc(orderId);
      return db.runTransaction(async (tx) => {
        const doc = await tx.get(ref);
        if (!doc.exists) fail2("NOT_FOUND", "Order unavailable");
        const o = doc.data();
        if (o.orderStatus === "cancelled" && o.reservationState === "released") return { id: doc.id, ...o };
        if (o.paymentMethod === "payu") fail2("MANUAL_REVIEW", "PayU order cancellation requires verified gateway review");
        if (!["pending", "processing", "packed"].includes(o.orderStatus) || o.paymentStatus !== "pending" || o.trackingNumber) fail2("MANUAL_REVIEW", "Dispatched/paid order requires manual review");
        if (o.reservationState !== "reserved" || !Array.isArray(o.stockReservations)) fail2("LEGACY_ORDER", "Legacy order cancellation requires manual review");
        const refs = o.stockReservations.map((i) => db.collection("products").doc(i.productId)), docs = refs.length ? await tx.getAll(...refs) : [];
        docs.forEach((d, n) => {
          if (!d.exists || !Number.isInteger(d.data().stock)) fail2("INCONSISTENT", "Product missing; nothing cancelled");
        });
        const now = (/* @__PURE__ */ new Date()).toISOString();
        docs.forEach((d, n) => tx.update(refs[n], { stock: d.data().stock + o.stockReservations[n].quantity, updatedAt: now }));
        const update = { orderStatus: "cancelled", reservationState: "released", cancelledBy: adminPrincipal, updatedAt: now };
        tx.update(ref, update);
        return { id: doc.id, ...o, ...update };
      });
    }
  };
}
__name(orderService, "orderService");
var publicOrder = /* @__PURE__ */ __name((o) => {
  const { stockReservations, reservationState, cancelledBy, ...result } = o;
  return result;
}, "publicOrder");

var WA_OTP_CONFIG = { template: "udecs_login_otp", language: "en", phoneNumberId: "1393523580503157", apiVersion: "v23.0", ttlMs: 6e5, maxAttempts: 5, perPhoneDay: 5, resendCooldownMs: 6e4, monthlyCap: 850 };
function waPhone(raw) {
  let d = String(raw == null ? "" : raw).replace(/\D/g, "");
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  if (d.length === 10) d = "91" + d;
  if (!/^91[6-9][0-9]{9}$/.test(d)) return null;
  return { digits: d, e164: "+" + d };
}
__name(waPhone, "waPhone");
function waEmail(raw) {
  const value = String(raw == null ? "" : raw).trim();
  if (value.length < 5 || value.length > 120) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return null;
  return value.toLowerCase();
}
__name(waEmail, "waEmail");
function waCode() {
  const a = new Uint8Array(4);
  crypto.getRandomValues(a);
  const n = ((a[0] << 24) | (a[1] << 16) | (a[2] << 8) | a[3]) >>> 0;
  return String(n % 1e6).padStart(6, "0");
}
__name(waCode, "waCode");
async function waHmac(secret, message) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message)));
  return Array.from(sig).map((b) => b.toString(16).padStart(2, "0")).join("");
}
__name(waHmac, "waHmac");
async function waSignedJwt(payload, key) {
  const head = b64(JSON.stringify({ alg: "RS256", typ: "JWT" })), body = b64(JSON.stringify(payload));
  const pem = key.private_key.replace(/-----[^-]+-----/g, "").replace(/\s/g, "");
  const bytes = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const signing = await crypto.subtle.importKey("pkcs8", bytes, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const signed = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", signing, new TextEncoder().encode(head + "." + body)));
  return head + "." + body + "." + b64(String.fromCharCode(...signed));
}
__name(waSignedJwt, "waSignedJwt");
var waAdminTokens = /* @__PURE__ */ new Map();
async function waAdminToken(key, fetcher) {
  const cached = waAdminTokens.get(key.private_key_id);
  if (cached && Date.now() < cached.until) return cached.token;
  const now = Math.floor(Date.now() / 1e3);
  const assertion = await waSignedJwt({ iss: key.client_email, scope: "https://www.googleapis.com/auth/identitytoolkit", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 }, key);
  const r = await fetcher("https://oauth2.googleapis.com/token", { method: "POST", body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw Error("Server credential unavailable");
  waAdminTokens.set(key.private_key_id, { token: j.access_token, until: Date.now() + Math.min(Number(j.expires_in) || 3600, 3600) * 1e3 - 6e4 });
  return j.access_token;
}
__name(waAdminToken, "waAdminToken");
async function waSendOtp(env, e164, code, fetcher = fetch) {
  if (!env.WHATSAPP_ACCESS_TOKEN) throw Error("OTP_SENDER_MISSING");
  const r = await fetcher(`https://graph.facebook.com/${WA_OTP_CONFIG.apiVersion}/${WA_OTP_CONFIG.phoneNumberId}/messages`, {
    method: "POST",
    headers: { Authorization: "Bearer " + env.WHATSAPP_ACCESS_TOKEN, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to: e164.replace(/^\+/, ""), type: "template", template: { name: WA_OTP_CONFIG.template, language: { code: WA_OTP_CONFIG.language }, components: [{ type: "body", parameters: [{ type: "text", text: code }] }, { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: code }] }] } }),
    signal: AbortSignal.timeout(15e3)
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const err = Error("OTP_SEND_FAILED");
    err.metaStatus = r.status;
    err.metaCode = j?.error?.code || null;
    err.metaSub = j?.error?.error_subcode || null;
    throw err;
  }
  return j?.messages?.[0]?.id || null;
}
__name(waSendOtp, "waSendOtp");
var WA_WELCOME_CONFIG = { template: "udecs_store_account_ready", language: "en", phoneNumberId: "1393523580503157", apiVersion: "v23.0" };
function waGreetName(email) {
  const local = String(email || "").split("@")[0].trim().toLowerCase();
  if (/^[a-z]{2,12}$/.test(local)) return local.charAt(0).toUpperCase() + local.slice(1);
  return "there";
}
__name(waGreetName, "waGreetName");
async function waSendWelcome(env, e164, name, fetcher = fetch) {
  if (env.WA_WELCOME_MODE !== "on") return null;
  if (!env.WHATSAPP_ACCESS_TOKEN) return null;
  const first = String(name || "").trim().split(/\s+/)[0].slice(0, 40) || "there";
  const r = await fetcher(`https://graph.facebook.com/${WA_WELCOME_CONFIG.apiVersion}/${WA_WELCOME_CONFIG.phoneNumberId}/messages`, {
    method: "POST",
    headers: { Authorization: "Bearer " + env.WHATSAPP_ACCESS_TOKEN, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to: e164.replace(/^\+/, ""), type: "template", template: { name: WA_WELCOME_CONFIG.template, language: { code: WA_WELCOME_CONFIG.language }, components: [{ type: "body", parameters: [{ type: "text", text: first }] }] } }),
    signal: AbortSignal.timeout(15e3)
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const err = Error("WELCOME_SEND_FAILED");
    err.metaStatus = r.status;
    err.metaCode = j?.error?.code || null;
    throw err;
  }
  return j?.messages?.[0]?.id || null;
}
__name(waSendWelcome, "waSendWelcome");
async function waLookupUser(env, adminToken, body, fetcher) {
  const r = await fetcher(`https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(env.FIREBASE_PROJECT_ID)}/accounts:lookup`, { method: "POST", headers: { Authorization: "Bearer " + adminToken, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) throw Error("USER_LOOKUP_FAILED " + r.status + " " + (await r.text().catch(() => "")).slice(0, 160));
  const j = await r.json().catch(() => ({}));
  return j?.users?.[0] || null;
}
__name(waLookupUser, "waLookupUser");
async function waEnsureUser(env, key, e164, email, fetcher = fetch) {
  const adminToken = await waAdminToken(key, fetcher);
  const existing = await waLookupUser(env, adminToken, { phoneNumber: [e164] }, fetcher);
  if (existing?.localId) {
    if (existing.disabled === true) throw Error("ACCOUNT_DISABLED");
    return { localId: existing.localId, created: false };
  }
  const digits = e164.replace(/\D/g, ""), internal = `wa${digits}@phone.udecs.store`;
  let localId = "";
  if (email) {
    const byEmail = await waLookupUser(env, adminToken, { email: [email] }, fetcher);
    if (byEmail?.localId && byEmail.phoneNumber && byEmail.phoneNumber !== e164) throw Error("EMAIL_IN_USE");
    if (byEmail?.localId && !byEmail.phoneNumber) {
      const attach = await fetcher(`https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(env.FIREBASE_PROJECT_ID)}/accounts:update`, { method: "POST", headers: { Authorization: "Bearer " + adminToken, "Content-Type": "application/json" }, body: JSON.stringify({ localId: byEmail.localId, phoneNumber: e164 }) });
      if (!attach.ok) throw Error("USER_PHONE_FAILED");
      return { localId: byEmail.localId, created: false };
    }
  }
  const alphabet = "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const seed = new Uint8Array(28);
  crypto.getRandomValues(seed);
  const password = Array.from(seed).map((b) => alphabet[b % alphabet.length]).join("") + "!7Qz";
  const created = await fetcher(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${encodeURIComponent(env.FIREBASE_WEB_API_KEY)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: email || internal, password, returnSecureToken: false }) });
  const cj = await created.json().catch(() => ({}));
  if (!created.ok) {
    const again = await waLookupUser(env, adminToken, { email: [email || internal] }, fetcher);
    if (!again?.localId) throw Error("USER_CREATE_FAILED");
    localId = again.localId;
  } else {
    localId = cj.localId;
  }
  const attach = await fetcher(`https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(env.FIREBASE_PROJECT_ID)}/accounts:update`, { method: "POST", headers: { Authorization: "Bearer " + adminToken, "Content-Type": "application/json" }, body: JSON.stringify({ localId, phoneNumber: e164 }) });
  if (!attach.ok) throw Error("USER_PHONE_FAILED");
  return { localId, created: true };
}
__name(waEnsureUser, "waEnsureUser");
async function waOtpRoute(path, request, env, reply, fetcher = fetch) {
  if (request.method !== "POST") return reply(405, { error: "Method not allowed" });
  if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json") return reply(400, { error: "JSON required" });
  const raw = await request.text();
  if (raw.length > 512) return reply(413, { error: "Request too large" });
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return reply(400, { error: "Invalid request" });
  }
  const phone = waPhone(body?.phone);
  if (!phone) return reply(400, { error: "Enter an Indian mobile number with +91." });
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const limiter = env.RATE_LIMITER.get(env.RATE_LIMITER.idFromName("waotp:" + ip));
  if (!(await limiter.fetch("https://limit/consume", { method: "POST" })).ok) return reply(429, { error: "Too many attempts. Wait a minute and try again." });
  if (String(env.WA_OTP_MODE || "") !== "on" || !env.WA_OTP_PEPPER) return reply(503, { error: "WhatsApp OTP is not set up yet." });
  const db = restDb(env.FIREBASE_PROJECT_ID, await sharedServerToken(env));
  const otpRef = db.collection("waOtp").doc(phone.digits), now = Date.now();
  const istDay = new Date(now + 198e5).toISOString().slice(0, 10);
  if (path.endsWith("/start")) {
    const code = waCode(), monthRef = db.collection("waOtpBudget").doc(istDay.slice(0, 7));
    let blocked = "", prevSent = 0, prevDayCount = 0, hadPrev = false;
    await db.runTransaction(async (tx) => {
      const cur = await tx.get(otpRef), d = cur.exists ? cur.data() : null;
      hadPrev = !!d;
      if (d && typeof d.lastSentAt === "number" && now - d.lastSentAt < WA_OTP_CONFIG.resendCooldownMs) {
        blocked = "cooldown";
        return;
      }
      const dayCount = d && d.dayKey === istDay ? Number(d.dayCount) || 0 : 0;
      prevDayCount = dayCount;
      if (dayCount >= WA_OTP_CONFIG.perPhoneDay) {
        blocked = "daily";
        return;
      }
      const budget = await tx.get(monthRef), sent = budget.exists ? Number(budget.data().sent) || 0 : 0;
      prevSent = sent;
      if (sent >= WA_OTP_CONFIG.monthlyCap) {
        blocked = "cap";
        return;
      }
      const hash = await waHmac(env.WA_OTP_PEPPER, phone.digits + ":" + code);
      const record = { hash, exp: now + WA_OTP_CONFIG.ttlMs, attempts: 0, lastSentAt: now, dayKey: istDay, dayCount: dayCount + 1, used: false };
      if (cur.exists) tx.update(otpRef, record);
      else tx.create(otpRef, record);
      const stamp = new Date(now).toISOString();
      if (budget.exists) tx.update(monthRef, { sent: sent + 1, updatedAt: stamp });
      else tx.create(monthRef, { sent: 1, updatedAt: stamp });
    });
    if (blocked === "cooldown") return reply(429, { error: "An OTP was just sent. Wait a minute before asking again." });
    if (blocked === "daily") return reply(429, { error: "Too many OTPs for this number today. Try again tomorrow." });
    if (blocked === "cap") return reply(429, { error: "Monthly WhatsApp OTP limit reached. Please use Google or email login." });
    try {
      await waSendOtp(env, phone.e164, code, fetcher);
    } catch {
      try {
        await db.runTransaction(async (tx) => {
          tx.update(otpRef, { hash: "", exp: 0, attempts: 0, lastSentAt: 0, dayKey: istDay, dayCount: prevDayCount, used: true });
          tx.update(monthRef, { sent: prevSent, updatedAt: new Date(now).toISOString() });
        });
      } catch {}
      return reply(502, { error: "We could not send the WhatsApp code just now. Please try again in a moment, or use Google or email login." });
    }
    return reply(200, { ok: true, phone: phone.e164, expiresInSeconds: WA_OTP_CONFIG.ttlMs / 1e3 });
  }
  const code = String(body?.code == null ? "" : body.code).trim();
  if (!/^[0-9]{6}$/.test(code)) return reply(400, { error: "Enter the 6-digit code." });
  const hash = await waHmac(env.WA_OTP_PEPPER, phone.digits + ":" + code);
  let problem = "";
  await db.runTransaction(async (tx) => {
    const cur = await tx.get(otpRef);
    if (!cur.exists) {
      problem = "expired";
      return;
    }
    const d = cur.data();
    if (d.used === true) {
      problem = "used";
      return;
    }
    if (!(Number(d.exp) > now)) {
      problem = "expired";
      return;
    }
    const attempts = Number(d.attempts) || 0;
    if (attempts >= WA_OTP_CONFIG.maxAttempts) {
      problem = "attempts";
      return;
    }
    if (String(d.hash) !== hash) {
      tx.update(otpRef, { ...d, attempts: attempts + 1 });
      problem = "mismatch";
      return;
    }
    tx.update(otpRef, { ...d, used: true, hash: "used", exp: 0 });
  });
  if (problem === "mismatch") return reply(401, { error: "That code is not correct." });
  if (problem === "expired") return reply(401, { error: "That code has expired. Request a new OTP." });
  if (problem === "used") return reply(409, { error: "That code was already used. Request a new OTP." });
  if (problem === "attempts") return reply(429, { error: "Too many wrong codes. Request a new OTP." });
  const key = JSON.parse(env.ORDER_SERVICE_ACCOUNT);
  if (key.project_id !== env.FIREBASE_PROJECT_ID) return reply(503, { error: "Sign-in is not available right now." });
  const email = waEmail(body?.email);
  const ensured = await waEnsureUser(env, key, phone.e164, email, fetcher);
  const localId = ensured.localId;
  const issued = Math.floor(now / 1e3);
  const token = await waSignedJwt({ iss: key.client_email, sub: key.client_email, aud: "https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit", iat: issued, exp: issued + 3600, uid: localId, wa_phone: phone.e164 }, key);
  if (ensured.created) {
    try {
      await waSendWelcome(env, phone.e164, waGreetName(email), fetcher);
    } catch (e) {
      console.error("WA_WELCOME_FAILURE", JSON.stringify({ code: String(e?.code || e?.message || "ERR").slice(0, 60), metaStatus: e?.metaStatus || null, metaCode: e?.metaCode || null }));
    }
  }
  const hasPin = await pinHas(env, localId, fetcher).catch(() => false);
  return reply(200, { token, phone: phone.e164, isNew: ensured.created, hasPin });
}
__name(waOtpRoute, "waOtpRoute");
var EMAIL_OTP_CONFIG = { ttlMs: 6e5, maxAttempts: 5, perEmailDay: 5, resendCooldownMs: 6e4, monthlyCap: 2800, subject: "Your UDECS verification code", from: "UDECS STORE <otp@udecs.store>", replyTo: "udecs.store@gmail.com" };
var PIN_CONFIG = { maxAttempts: 5, lockMs1: 9e5, lockMs2: 36e5, killAfter: 10, notifyAfter: 3 };
function emNormalize(value) {
  const v = String(value == null ? "" : value).trim().toLowerCase();
  if (v.length < 5 || v.length > 120) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) return null;
  return v;
}
__name(emNormalize, "emNormalize");
function emKey(email) {
  return email.replace(/[^a-z0-9.@_-]/g, "_").slice(0, 200);
}
__name(emKey, "emKey");
async function emSendRaw(env, to, subject, text, html, fetcher = fetch) {
  const payload = { from: env.EMAIL_FROM || EMAIL_OTP_CONFIG.from, to: [to], reply_to: EMAIL_OTP_CONFIG.replyTo, subject, text };
  if (typeof html === "string" && html) payload.html = html;
  let r;
  if (env.RESEND_OTP_KEY || env.RESEND_ORDER_ALERT_KEY) {
    r = await fetcher("https://api.resend.com/emails", { method: "POST", headers: { Authorization: "Bearer " + (env.RESEND_OTP_KEY || env.RESEND_ORDER_ALERT_KEY), "Content-Type": "application/json" }, body: JSON.stringify(payload), signal: AbortSignal.timeout(15e3) });
  } else if (env.MAIL_RELAY_URL && env.MAIL_RELAY_SECRET) {
    r = await fetcher(env.MAIL_RELAY_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ secret: env.MAIL_RELAY_SECRET, to, subject, text }), signal: AbortSignal.timeout(15e3) });
  } else {
    throw Error("EMAIL_NOT_CONFIGURED");
  }
  if (!r.ok) {
    const err = Error("EMAIL_SEND_FAILED");
    err.providerStatus = r.status;
    throw err;
  }
  return true;
}
__name(emSendRaw, "emSendRaw");
function emHtml(code) {
  const c = String(code || "");
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Your UDECS code</title></head>
<body style="margin:0;padding:0;background:#eef4fa;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#eef4fa;border-collapse:collapse;">
<tr><td align="center" style="padding:18px 8px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;border-collapse:separate;background:#ffffff;border-radius:12px;">
  <tr>
    <td width="40%" valign="top" background="https://udecs.store/udecs-watermark-soft.png" style="width:40%;border-top-left-radius:12px;border-bottom-left-radius:12px;background-color:#0a1e39;background-image:url('https://udecs.store/udecs-watermark-soft.png');background-repeat:no-repeat;background-position:center center;padding:26px 12px 26px 12px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">
        <tr><td align="center" style="padding-bottom:14px;"><img src="https://udecs.store/udecs-store-mark.png" width="74" height="74" alt="UDECS" style="display:block;border:0;outline:none;text-decoration:none;border-radius:14px;"></td></tr>
        <tr><td align="center" style="font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:17px;font-weight:bold;letter-spacing:2px;color:#ffffff;">UDECS STORE</td></tr>
        <tr><td align="center" style="padding-top:12px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="border-collapse:collapse;"><tr><td style="width:44px;height:3px;background:#d2622a;font-size:0;line-height:0;">&nbsp;</td></tr></table></td></tr>
        <tr><td align="left" style="padding:44px 0 0 2px;">
          <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;"><tr>
            <td valign="middle" style="padding:0 6px 0 0;"><img src="https://udecs.store/udecs-pay-mark.png" width="22" height="22" alt="UDECS Pay" style="display:block;border:0;border-radius:6px;"></td>
            <td valign="middle" style="font-family:Arial,Helvetica,sans-serif;font-size:10px;line-height:13px;color:#ffffff;">Secure checkout<br>by UDECS Pay</td>
          </tr></table>
        </td></tr>
      </table>
    </td>
    <td width="60%" valign="top" style="width:60%;border-top-right-radius:12px;background:#f7f9fc;padding:26px 16px 22px 16px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;"><tr><td style="width:52px;height:4px;background:#d2622a;font-size:0;line-height:0;">&nbsp;</td></tr></table>
      <div style="font-family:Arial,Helvetica,sans-serif;font-size:19px;line-height:24px;font-weight:bold;color:#1f3a5f;padding-top:14px;">Your sign-in code</div>
      <div style="font-family:Arial,Helvetica,sans-serif;font-size:30px;line-height:36px;font-weight:bold;letter-spacing:6px;color:#1f3a5f;padding-top:10px;">${c}</div>
      <div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:20px;color:#41556e;padding-top:12px;">Enter this code on udecs.store to finish signing in. It expires in 10 minutes.</div>
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;"><tr>
        <td align="center" bgcolor="#d2622a" style="background:#d2622a;border-radius:8px;padding:11px 22px;">
          <a href="https://udecs.store" target="_blank" style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:18px;font-weight:bold;color:#ffffff;text-decoration:none;display:inline-block;">Shop Now</a>
        </td>
      </tr></table>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;"><tr><td style="border-top:1px solid #e3eaf2;font-size:0;line-height:0;padding-top:24px;">&nbsp;</td></tr></table>
      <div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:20px;font-weight:bold;color:#1f3a5f;padding-top:12px;">udecs.store</div>
      <div style="font-family:Arial,Helvetica,sans-serif;font-size:10px;line-height:14px;letter-spacing:1px;color:#8a9cb2;padding-top:10px;">CUSTOMER SUPPORT</div>
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;"><tr>
        <td valign="middle" style="padding:3px 5px 0 0;"><img src="https://udecs.store/udecs-wa-mark.png" width="14" height="14" alt="WhatsApp" style="display:block;border:0;"></td>
        <td valign="middle" style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:19px;color:#26384f;padding-top:3px;">+91 98454 85437</td>
      </tr></table>
      <div style="font-family:Arial,Helvetica,sans-serif;font-size:10px;line-height:14px;letter-spacing:1px;color:#8a9cb2;padding-top:9px;">ORDERS &amp; LOGIN OTP</div>
      <div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:19px;color:#26384f;padding-top:3px;">+91 86605 80564</div>
      <div style="font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:18px;color:#41556e;padding-top:9px;">udecs.store@gmail.com</div>
    </td>
  </tr>
  <tr><td colspan="2" style="background:#ffffff;border-top:1px solid #e8eef5;border-bottom-left-radius:12px;border-bottom-right-radius:12px;padding:13px 16px 15px 16px;">
    <div style="font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:16px;color:#8a9cb2;">You are seeing this because someone asked for a sign-in code for this email at UDECS STORE. If it was not you, ignore this email. Nobody can use the code without opening this message.</div>
  </td></tr>
</table>
<div style="font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:16px;color:#93a4b8;padding:12px 4px 0 4px;text-align:center;">UDECS STORE &middot; udecs.store &middot; +91 86605 80564</div>
</td></tr></table>
</body></html>`;
}
__name(emHtml, "emHtml");
function emCodeText(code) {
  return "Your UDECS verification code is " + code + ".\n\nEnter it on udecs.store to finish signing in. The code expires in 10 minutes.\n\nShop on udecs.store: https://udecs.store\n\nIf you did not ask for this code, ignore this email. Nobody can use it without your email.\n\nUDECS\nCustomer support: +91 98454 85437\nOrders and login OTP: +91 86605 80564\nudecs.store@gmail.com";
}
__name(emCodeText, "emCodeText");
async function emEnsureUser(env, key, email, fetcher = fetch) {
  const adminToken = await waAdminToken(key, fetcher);
  const existing = await waLookupUser(env, adminToken, { email: [email] }, fetcher);
  if (existing?.localId) {
    if (existing.disabled === true) throw Error("ACCOUNT_DISABLED");
    if (existing.emailVerified !== true) {
      await fetcher(`https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(env.FIREBASE_PROJECT_ID)}/accounts:update`, { method: "POST", headers: { Authorization: "Bearer " + adminToken, "Content-Type": "application/json" }, body: JSON.stringify({ localId: existing.localId, emailVerified: true }) });
    }
    return { localId: existing.localId, created: false };
  }
  const alphabet = "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const seed = new Uint8Array(28);
  crypto.getRandomValues(seed);
  const password = Array.from(seed).map((b) => alphabet[b % alphabet.length]).join("") + "!7Qz";
  const created = await fetcher(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${encodeURIComponent(env.FIREBASE_WEB_API_KEY)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password, returnSecureToken: false }) });
  const cj = await created.json().catch(() => ({}));
  const localId = cj?.localId || "";
  if (!created.ok || !localId) {
    const again = await waLookupUser(env, adminToken, { email: [email] }, fetcher);
    if (!again?.localId) throw Error("USER_CREATE_FAILED");
    return { localId: again.localId, created: false };
  }
  await fetcher(`https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(env.FIREBASE_PROJECT_ID)}/accounts:update`, { method: "POST", headers: { Authorization: "Bearer " + adminToken, "Content-Type": "application/json" }, body: JSON.stringify({ localId, emailVerified: true }) });
  return { localId, created: true };
}
__name(emEnsureUser, "emEnsureUser");
async function pinHash(env, uid, pin) {
  return waHmac(env.WA_OTP_PEPPER, "pin:" + uid + ":" + pin);
}
__name(pinHash, "pinHash");
function pinTooEasy(pin) {
  if (!/^[0-9]{4}$/.test(pin)) return true;
  if (/^([0-9])\1{3}$/.test(pin)) return true;
  const seq = "0123456789";
  if (seq.includes(pin) || seq.split("").reverse().join("").includes(pin)) return true;
  return ["1122", "1212", "2121", "1990", "1991", "1992", "1993", "1994", "1995", "1996", "1997", "1998", "1999", "2000", "1000", "1010", "0101"].includes(pin);
}
__name(pinTooEasy, "pinTooEasy");
async function dbRead(db, ref) {
  return await db.runTransaction(async (tx) => await tx.get(ref));
}
__name(dbRead, "dbRead");
async function pinHas(env, uid, fetcher = fetch) {
  if (!uid) return false;
  const db = restDb(env.FIREBASE_PROJECT_ID, await sharedServerToken(env, fetcher), fetcher);
  const doc = await dbRead(db, db.collection("custPin").doc(uid));
  if (!doc.exists) return false;
  const d = doc.data() || {};
  return typeof d.hash === "string" && d.hash.length > 20;
}
__name(pinHas, "pinHas");
async function emAuthRoute(path, request, env, reply, fetcher = fetch) {
  if (request.method !== "POST") return reply(405, { error: "Method not allowed" });
  if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json") return reply(400, { error: "JSON required" });
  const raw = await request.text();
  if (raw.length > 1024) return reply(413, { error: "Request too large" });
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return reply(400, { error: "Invalid request" });
  }
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const limiter = env.RATE_LIMITER.get(env.RATE_LIMITER.idFromName("emauth:" + ip));
  if (!(await limiter.fetch("https://limit/consume", { method: "POST" })).ok) return reply(429, { error: "Too many attempts. Wait a minute and try again." });
  if (!env.WA_OTP_PEPPER) return reply(503, { error: "Sign-in is not set up yet." });
  const key = JSON.parse(env.ORDER_SERVICE_ACCOUNT);
  if (key.project_id !== env.FIREBASE_PROJECT_ID) return reply(503, { error: "Sign-in is not available right now." });
  const db = restDb(env.FIREBASE_PROJECT_ID, await sharedServerToken(env, fetcher), fetcher);
  const now = Date.now();
  const istDay = new Date(now + 198e5).toISOString().slice(0, 10);

  if (path === "/api/auth/em-otp/start") {
    const email = emNormalize(body?.email);
    if (!email) return reply(400, { error: "Enter your email address." });
    const code = waCode();
    const otpRef = db.collection("emOtp").doc(emKey(email)), monthRef = db.collection("emOtpBudget").doc(istDay.slice(0, 7));
    let blocked = "", prevSent = 0, prevDayCount = 0;
    await db.runTransaction(async (tx) => {
      const cur = await tx.get(otpRef), d = cur.exists ? cur.data() : null;
      if (d && typeof d.lastSentAt === "number" && now - d.lastSentAt < EMAIL_OTP_CONFIG.resendCooldownMs) {
        blocked = "cooldown";
        return;
      }
      const dayCount = d && d.dayKey === istDay ? Number(d.dayCount) || 0 : 0;
      prevDayCount = dayCount;
      if (dayCount >= EMAIL_OTP_CONFIG.perEmailDay) {
        blocked = "daily";
        return;
      }
      const budget = await tx.get(monthRef), sent = budget.exists ? Number(budget.data().sent) || 0 : 0;
      prevSent = sent;
      if (sent >= EMAIL_OTP_CONFIG.monthlyCap) {
        blocked = "cap";
        return;
      }
      const hash = await waHmac(env.WA_OTP_PEPPER, email + ":" + code);
      const record = { hash, exp: now + EMAIL_OTP_CONFIG.ttlMs, attempts: 0, lastSentAt: now, dayKey: istDay, dayCount: dayCount + 1, used: false };
      if (cur.exists) tx.update(otpRef, record);
      else tx.create(otpRef, record);
      const stamp = new Date(now).toISOString();
      if (budget.exists) tx.update(monthRef, { sent: sent + 1, updatedAt: stamp });
      else tx.create(monthRef, { sent: 1, updatedAt: stamp });
    });
    if (blocked === "cooldown") return reply(429, { error: "A code was just emailed. Wait a minute before asking again." });
    if (blocked === "daily") return reply(429, { error: "Too many codes for this email today. Try again tomorrow." });
    if (blocked === "cap") return reply(429, { error: "Email codes are used up for today. Use the WhatsApp code instead." });
    try {
      await emSendRaw(env, email, EMAIL_OTP_CONFIG.subject, emCodeText(code), emHtml(code), fetcher);
    } catch (e) {
      try {
        await db.runTransaction(async (tx) => {
          tx.update(otpRef, { hash: "", exp: 0, attempts: 0, lastSentAt: 0, dayKey: istDay, dayCount: prevDayCount, used: true });
          tx.update(monthRef, { sent: prevSent, updatedAt: new Date(now).toISOString() });
        });
      } catch {}
      if (String(e?.message) === "EMAIL_NOT_CONFIGURED" || [401, 403, 404, 422].includes(Number(e?.providerStatus))) return reply(503, { error: "Email codes are not switched on yet. Use the WhatsApp code instead." });
      return reply(502, { error: "We could not email the code just now. Try again in a moment, or use the WhatsApp code." });
    }
    return reply(200, { ok: true, email, expiresInSeconds: EMAIL_OTP_CONFIG.ttlMs / 1e3 });
  }

  if (path === "/api/auth/em-otp/verify") {
    const email = emNormalize(body?.email);
    if (!email) return reply(400, { error: "Enter your email address." });
    const code = String(body?.code == null ? "" : body.code).trim();
    if (!/^[0-9]{6}$/.test(code)) return reply(400, { error: "Enter the 6-digit code." });
    const otpRef = db.collection("emOtp").doc(emKey(email));
    const hash = await waHmac(env.WA_OTP_PEPPER, email + ":" + code);
    let problem = "";
    await db.runTransaction(async (tx) => {
      const cur = await tx.get(otpRef);
      if (!cur.exists) {
        problem = "expired";
        return;
      }
      const d = cur.data();
      if (d.used === true) {
        problem = "used";
        return;
      }
      if (!(Number(d.exp) > now)) {
        problem = "expired";
        return;
      }
      const attempts = Number(d.attempts) || 0;
      if (attempts >= EMAIL_OTP_CONFIG.maxAttempts) {
        problem = "attempts";
        return;
      }
      if (String(d.hash) !== hash) {
        tx.update(otpRef, { attempts: attempts + 1 });
        problem = "mismatch";
        return;
      }
      tx.update(otpRef, { used: true, hash: "", attempts: attempts + 1 });
    });
    if (problem === "expired") return reply(401, { error: "That code has expired. Ask for a new one." });
    if (problem === "used") return reply(409, { error: "That code was already used. Ask for a new one." });
    if (problem === "attempts") return reply(429, { error: "Too many wrong codes. Ask for a new one." });
    if (problem === "mismatch") return reply(401, { error: "That code did not match. Check the email and try again." });
    const ensured = await emEnsureUser(env, key, email, fetcher);
    const issued = Math.floor(now / 1e3);
    const token = await waSignedJwt({ iss: key.client_email, sub: key.client_email, aud: "https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit", iat: issued, exp: issued + 3600, uid: ensured.localId, email }, key);
    const hasPin = await pinHas(env, ensured.localId, fetcher).catch(() => false);
    return reply(200, { token, email, isNew: ensured.created, hasPin });
  }

  if (path === "/api/auth/pin/set") {
    const auth = request.headers.get("Authorization") || "";
    const idToken = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
    if (!idToken) return reply(401, { error: "Sign in first." });
    let who;
    try {
      who = await principal(idToken, env, fetcher);
    } catch {
      return reply(401, { error: "Sign in again to set your PIN." });
    }
    const pin = String(body?.pin == null ? "" : body.pin).trim();
    if (!/^[0-9]{4}$/.test(pin)) return reply(400, { error: "Choose a 4-digit PIN." });
    if (pinTooEasy(pin)) return reply(400, { error: "That PIN is too easy to guess. Choose four digits that are not repeated or in a row." });
    const hash = await pinHash(env, who.uid, pin);
    const ref = db.collection("custPin").doc(who.uid);
    await db.runTransaction(async (tx) => {
      const cur = await tx.get(ref);
      const record = { hash, setAt: now, attempts: 0, fails: 0, lockUntil: 0, lockLevel: 0, notified: false, updatedAt: new Date(now).toISOString() };
      if (cur.exists) tx.update(ref, record);
      else tx.create(ref, record);
    });
    return reply(200, { ok: true });
  }

  if (path === "/api/auth/pin/login") {
    const pin = String(body?.pin == null ? "" : body.pin).trim();
    const email = body?.email ? emNormalize(body.email) : null;
    const phoneRaw = body?.phone ? String(body.phone).trim() : "";
    const phone = phoneRaw ? waPhone(phoneRaw) : null;
    if (!/^[0-9]{4}$/.test(pin)) return reply(400, { error: "Enter your 4-digit PIN." });
    if (!email && !phoneRaw) return reply(400, { error: "Enter your mobile number or email." });
    if (phoneRaw && !phone) return reply(400, { error: "Enter an Indian mobile number with +91." });
    const adminToken = await waAdminToken(key, fetcher);
    const lookup = email ? { email: [email] } : { phoneNumber: [phone.e164] };
    const user = await waLookupUser(env, adminToken, lookup, fetcher);
    if (!user?.localId) return reply(401, { error: "That PIN did not match. Check your number and PIN, or log in with an OTP." });
    if (user.disabled === true) return reply(403, { error: "This account is closed. Contact support." });
    const uid = user.localId;
    const idLimiter = env.RATE_LIMITER.get(env.RATE_LIMITER.idFromName("pin:" + uid));
    if (!(await idLimiter.fetch("https://limit/consume", { method: "POST" })).ok) return reply(429, { error: "Too many PIN tries. Wait a few minutes." });
    const ref = db.collection("custPin").doc(uid);
    let problem = "", waitMin = 0, lockNotice = false;
    const hash = await pinHash(env, uid, pin);
    await db.runTransaction(async (tx) => {
      const cur = await tx.get(ref);
      if (!cur.exists || !cur.data()?.hash) {
        problem = "nopin";
        return;
      }
      const d = cur.data();
      if (Number(d.lockUntil) > now) {
        problem = "locked";
        waitMin = Math.max(1, Math.ceil((Number(d.lockUntil) - now) / 6e4));
        return;
      }
      if (String(d.hash) === hash) {
        tx.update(ref, { attempts: 0, fails: 0, lockUntil: 0, lockLevel: 0, notified: false, lastOkAt: now });
        return;
      }
      const fails = (Number(d.fails) || 0) + 1;
      const attempts = (Number(d.attempts) || 0) + 1;
      if (fails >= PIN_CONFIG.killAfter) {
        tx.update(ref, { hash: "", fails, attempts: 0, lockUntil: 0, lockLevel: 0, killedAt: now, updatedAt: new Date(now).toISOString() });
        problem = "killed";
        return;
      }
      if (attempts >= PIN_CONFIG.maxAttempts) {
        const level = (Number(d.lockLevel) || 0) + 1;
        const lockMs = level >= 2 ? PIN_CONFIG.lockMs2 : PIN_CONFIG.lockMs1;
        tx.update(ref, { fails, attempts: 0, lockLevel: level, lockUntil: now + lockMs, updatedAt: new Date(now).toISOString() });
        problem = "locked";
        waitMin = Math.ceil(lockMs / 6e4);
        return;
      }
      const shouldNotify = fails >= PIN_CONFIG.notifyAfter && d.notified !== true;
      tx.update(ref, { fails, attempts, notified: shouldNotify ? true : d.notified === true, updatedAt: new Date(now).toISOString() });
      problem = "mismatch";
      lockNotice = shouldNotify;
    });
    if (problem === "nopin") return reply(409, { error: "No PIN is set on this account. Log in with an OTP, then set your PIN." });
    if (problem === "locked") return reply(429, { error: "Too many wrong PINs. Try again in " + waitMin + " minutes, or log in with an OTP." });
    if (problem === "killed") return reply(429, { error: "Too many wrong PINs, so the PIN is switched off. Log in with an OTP and set a new one." });
    if (problem === "mismatch") {
      if (lockNotice) {
        try {
          const to = email || user.email || "";
          if (to) await emSendRaw(env, to, "UDECS: someone tried your PIN", "Someone entered the wrong PIN three times on your UDECS account.\n\nIf that was you, ignore this. If it was not, log in with a WhatsApp or email OTP and set a new PIN.\n\nUDECS\nCustomer support: +91 98454 85437", null, fetcher);
        } catch {}
      }
      return reply(401, { error: "That PIN did not match. Try again, or log in with an OTP." });
    }
    const issued = Math.floor(now / 1e3);
    const token = await waSignedJwt({ iss: key.client_email, sub: key.client_email, aud: "https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit", iat: issued, exp: issued + 3600, uid, ...(phone ? { wa_phone: phone.e164 } : {}), ...(email ? { email } : {}) }, key);
    return reply(200, { token, uid, hasPin: true });
  }

  return reply(404, { error: "Not found" });
}
__name(emAuthRoute, "emAuthRoute");


async function principal(token, env, fetcher = fetch) {
  if (!token) throw Error("SIGN_IN");
  let claims;
  try {
    claims = JSON.parse(atob(token.split(".")[1].replaceAll("-", "+").replaceAll("_", "/")));
  } catch {
    throw Error("SIGN_IN");
  }
  if (!["google.com", "password", "custom", "phone"].includes(claims.firebase?.sign_in_provider) || claims.aud !== env.FIREBASE_PROJECT_ID || claims.iss !== `https://securetoken.google.com/${env.FIREBASE_PROJECT_ID}` || claims.exp <= Date.now() / 1e3) throw Error("SIGN_IN");
  const r = await fetcher(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(env.FIREBASE_WEB_API_KEY)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken: token }) });
  if (!r.ok) throw Error("SIGN_IN");
  const j = await r.json(), u = j.users?.[0];
  if (!u?.localId || u.localId !== claims.sub || u.disabled) throw Error("SIGN_IN");
  const providers = Array.isArray(u.providerUserInfo) ? u.providerUserInfo.map((p) => p?.providerId) : [];
  const emailOk = !!(u.emailVerified && u.email && providers.some((p) => ["google.com", "password"].includes(p)));
  const phoneOk = !!(u.phoneNumber && providers.some((p) => ["custom", "phone"].includes(p)));
  if (!emailOk && !phoneOk) throw Error("SIGN_IN");
  return { uid: u.localId, email: emailOk ? u.email : phoneOk ? u.email || null : null, emailVerified: emailOk, phone: phoneOk ? u.phoneNumber : null };
}
__name(principal, "principal");
function router({ fetcher = fetch, dbFactory = restDb, verify = principal } = {}) {
  return { async fetch(request, env) {
    const origin = request.headers.get("Origin");
    const headers = { "Access-Control-Allow-Origin": origin || "", "Vary": "Origin", "Cache-Control": "no-store", "Content-Type": "application/json" };
    const reply = /* @__PURE__ */ __name((status, data) => new Response(JSON.stringify(data), { status, headers }), "reply");
    if (!env.ENABLED || env.ENABLED !== "true") return reply(503, { error: "Order service not enabled" });
    if (!env.ORDER_SERVICE_ACCOUNT || !env.RATE_LIMITER || !env.FIREBASE_PROJECT_ID || !env.FIREBASE_WEB_API_KEY) return reply(503, { error: "Order service not configured" });
    const callbackPath = new URL(request.url).pathname;
    if (callbackPath === "/api/payu/return" && request.method === "POST") {
      try {
        const text2 = await request.text();
        if (text2.length > 16e3) throw Error("Too large");
        const p = new URLSearchParams(text2);
        for (const k of ["key", "txnid", "amount", "productinfo", "firstname", "email", "status", "hash", "udf1", "udf2", "udf3", "udf4", "udf5"]) if (p.getAll(k).length !== 1) throw Error("Duplicate callback field");
        const id = p.get("udf1");
        if (!validId(id)) throw Error("Invalid order");
        const db = dbFactory(env.FIREBASE_PROJECT_ID, await sharedServerToken(env), fetcher), service = paymentService(db), o = await service.load(id), v = await verifyOrder(o, Object.fromEntries(p), fetcher);
        const paid = await service.apply(id, v);
        return new Response(paid ? "Payment verified and your order is saved. Open My Orders on udecs.store." : "Payment is not yet verified. Do not pay again. Open My Orders or contact support with your order ID.", { headers: { "Content-Type": "text/plain;charset=utf-8", "Cache-Control": "no-store" } });
      } catch {
        return new Response("Payment verification needs review. Do not pay again. Contact UDECS with your order ID.", { status: 202, headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" } });
      }
    }
    if (!["https://udecs.store", "https://www.udecs.store"].includes(origin)) return reply(403, { error: "Origin not allowed" });
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...headers, "Access-Control-Allow-Headers": "Content-Type, Authorization, Idempotency-Key", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" } });
    const authPath = new URL(request.url).pathname;
    if (authPath === "/api/auth/wa-otp/start" || authPath === "/api/auth/wa-otp/verify") {
      try {
        return await waOtpRoute(authPath, request, env, reply, fetcher);
      } catch (e) {
        console.error("WA_OTP_FAILURE", JSON.stringify({ path: authPath, code: String(e?.code || e?.message || "ERR").slice(0, 60), status: e?.metaStatus || null, metaCode: e?.metaCode || null, metaSub: e?.metaSub || null }));
        return reply(503, { error: "WhatsApp OTP is temporarily unavailable. Please use Google or email login." });
      }
    }
    if (authPath.startsWith("/api/auth/em-otp/") || authPath.startsWith("/api/auth/pin/")) {
      try {
        return await emAuthRoute(authPath, request, env, reply, fetcher);
      } catch (e) {
        console.error("EM_AUTH_FAILURE", JSON.stringify({ path: authPath, code: String(e?.code || e?.message || "ERR").slice(0, 400), providerStatus: e?.providerStatus || null }));
        if (String(e?.message) === "EMAIL_NOT_CONFIGURED") return reply(503, { error: "Email codes are not switched on yet. Use the WhatsApp code instead." });
        return reply(503, { error: "That sign-in is temporarily unavailable. Use the WhatsApp code or Google." });
      }
    }
    if (new URL(request.url).pathname === "/api/orders/track") {
      const notFound = () => reply(404, { error: "Order not found. Check the Order ID and registered mobile number." });
      try {
        if (request.method !== "POST") return reply(405, { error: "Method not allowed" });
        if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json") return reply(400, { error: "JSON required" });
        const text = await request.text();
        if (text.length > 512) return reply(413, { error: "Request too large" });
        const ip = request.headers.get("CF-Connecting-IP") || "unknown";
        const rate = env.RATE_LIMITER.get(env.RATE_LIMITER.idFromName("track:" + ip));
        if (!(await rate.fetch("https://limit/consume", { method: "POST" })).ok) return reply(429, { error: "Too many requests. Wait before retrying." });
        let data;
        try {
          data = JSON.parse(text);
        } catch {
          return notFound();
        }
        const rawId = typeof data?.orderId === "string" ? data.orderId.trim() : "";
        const orderId = rawId.replace(/^udecs-ord-/i, "UDECS-ORD-");
        const mobile = typeof data?.mobile === "string" ? data.mobile.replace(/\D/g, "").slice(-10) : "";
        if (!/^UDECS-ORD-[A-Za-z0-9-]{1,64}$/.test(orderId) || mobile.length !== 10) return notFound();
        const db = dbFactory(env.FIREBASE_PROJECT_ID, await sharedServerToken(env), fetcher);
        const found = await db.track(orderId), o = found.exists ? found.data() : null;
        const phone = typeof o?.customerPhone === "string" ? o.customerPhone.replace(/\D/g, "").slice(-10) : "";
        if (!o || phone !== mobile) return notFound();
        return reply(200, { order: { orderId: found.id, orderStatus: typeof o.orderStatus === "string" && ["pending", "processing", "packed", "shipped", "delivered", "cancelled"].includes(o.orderStatus) ? o.orderStatus : "pending", courierName: typeof o.courierName === "string" ? o.courierName.slice(0, 120) : "", trackingNumber: typeof o.trackingNumber === "string" ? o.trackingNumber.slice(0, 60) : "", createdAt: typeof o.createdAt === "string" ? o.createdAt : "", updatedAt: typeof o.updatedAt === "string" ? o.updatedAt : "" } });
      } catch {
        return reply(503, { error: "Tracking temporarily unavailable. Try again shortly." });
      }
    }
    try {
      const token = request.headers.get("Authorization")?.match(/^Bearer (.+)$/)?.[1], user = await verify(token, env, fetcher);
      const path = new URL(request.url).pathname;
      if (!["/api/orders/create", "/api/orders/mine", "/api/orders/recover", "/api/orders/cancel", "/api/orders/payment", "/api/orders/payment-status", "/api/orders/verification-product"].includes(path)) return reply(404, { error: "Not found" });
      const rate = env.RATE_LIMITER.get(env.RATE_LIMITER.idFromName(user.uid));
      const allowed = await rate.fetch("https://limit/consume", { method: "POST" });
      if (!allowed.ok) return reply(429, { error: "Too many requests. Wait before retrying." });
      if (path === "/api/orders/cancel" && !["sksaharukhossain1996@gmail.com", "ecommerceunickdigital@gmail.com"].includes(user.email)) return reply(403, { error: "Verified owner required for cancellation" });
      const serverToken = await sharedServerToken(env), db = dbFactory(env.FIREBASE_PROJECT_ID, serverToken, fetcher);
      if (path === "/api/orders/verification-product" && request.method === "POST") {
        if (user.uid !== "ZAN8rLkaeFNvIKz0WyAN2g2nHOJ2") return reply(403, { error: "Verified owner only" });
        await db.runTransaction(async (tx) => {
          const ref = db.collection("products").doc("UDECS_OWNER_GATEWAY_50"), old = await tx.get(ref);
          if (old.exists) {
            if (old.data().gatewayVerification !== true) throw Error("Product ID already exists");
            return;
          }
          tx.create(ref, { name: "Owner PayU gateway verification - NO DELIVERY", nameBn: "Owner PayU gateway verification - NO DELIVERY", nameHi: "Owner PayU gateway verification - NO DELIVERY", description: "Owner-only real-money gateway verification. INR50 total. No goods, no delivery, no tax invoice. Removed after successful payment.", descriptionBn: "Owner-only gateway verification. No delivery.", sku: "UDECS_OWNER_GATEWAY_50", category: "verification", price: 50, wholesalePrice: 50, minWholesaleQty: 1, stock: 1, stockManaged: false, minStockAlert: 0, gstRate: 0, gstExtra: false, hsn: "", featured: false, hidden: false, gatewayVerification: true, imageIcon: "i-box", imageUrl: "", rating: 0, reviewsCount: 0, ownerApprovalRef: "wamid.HBgMOTE3MzE5MTkwNTE0FQIAEhggQUNBOEIyQzM0QzYwRDhCNDg1RDUyNjJCRUY4NjhFQzkA", createdAt: (/* @__PURE__ */ new Date()).toISOString() });
        });
        return reply(200, { productId: "UDECS_OWNER_GATEWAY_50" });
      }
      if (path === "/api/orders/payment" && request.method === "GET") {
        if (env.CUSTOMER_PAYU_ENABLED !== "true") return reply(503, { error: "Customer PayU temporarily unavailable" });
        const o = await paymentService(db).load(new URL(request.url).searchParams.get("orderId"), user);
        return reply(200, { order: o });
      }
      if (path === "/api/orders/payment-status" && request.method === "POST") {
        const b = await request.json(), o = await loadOrderAny(db, b.orderId, user);
        if (o.paymentMethod === "udecspay") {
          const v = await udecsPayVerify(env, o, fetcher);
          if (v.state === "paid") await udecsPayApply(db, o.id, v);
          return reply(200, { order: publicOrder(await loadOrderAny(db, o.id, user)) });
        }
        const service = paymentService(db), v = await verifyOrder(o, void 0, fetcher);
        await service.apply(o.id, v);
        return reply(200, { order: publicOrder(await service.load(o.id, user)) });
      }
      if (path === "/api/orders/mine" && request.method === "GET") {
        const cursor = new URL(request.url).searchParams.get("cursor");
        if (cursor && cursor.length > 1024) return reply(400, { error: "Invalid order cursor" });
        const page = await db.ownedOrders(user.uid, cursor);
        return reply(200, { orders: page.orders.map(publicOrder), nextCursor: page.nextCursor });
      }
      if (path === "/api/orders/cancel" && request.method === "POST") {
        if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json") return reply(400, { error: "JSON required" });
        const text2 = await request.text();
        if (text2.length > 512) return reply(413, { error: "Request too large" });
        const data = JSON.parse(text2);
        return reply(200, { order: publicOrder(await orderService(db).cancel(data.orderId, user.uid)) });
      }
      if (path === "/api/orders/recover" && request.method === "GET") {
        const result = await orderService(db).recover(request.headers.get("Idempotency-Key"), user);
        return reply(200, result.found ? { found: true, order: publicOrder(result.order) } : { found: false });
      }
      if (path === "/api/orders/create" && request.method === "POST") {
        if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json") return reply(400, { error: "JSON required" });
        const text2 = await request.text();
        if (new TextEncoder().encode(text2).length > 32768) return reply(413, { error: "Request too large" });
        const data = JSON.parse(text2);
        if (data.paymentMethod === "payu" && env.CUSTOMER_PAYU_ENABLED !== "true") return reply(503, { error: "Customer PayU temporarily unavailable. No order created." });
        const result = await orderService(db).create(data, request.headers.get("Idempotency-Key"), user);
        if (result.order.paymentMethod === "udecspay") {
          const o = result.order;
          if (!o.udecsPayLinkId) {
            if (!env.UDECS_PAY_API_KEY) return reply(503, { error: "UDECS Pay is temporarily unavailable. Your order is saved; contact support with your order ID to complete payment." });
            const pr = await fetcher("https://pay.udecs.store/api/v1/links", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + env.UDECS_PAY_API_KEY }, body: JSON.stringify({ businessId: "B001", amount: (Math.round(o.totalAmount * 100) / 100).toFixed(2), customerName: o.customerName, phone: o.customerPhone, email: o.customerEmail, description: "UDECS Store order " + o.id, expiryDays: 2 }) });
            const pj = await pr.json().catch(() => ({}));
            if (!pr.ok || !pj.id || !pj.url) return reply(503, { error: "UDECS Pay is temporarily unavailable. Your order is saved; contact support with your order ID to complete payment." });
            await db.runTransaction(async (tx) => {
              const ref = db.collection("orders").doc(o.id), cur = await tx.get(ref);
              if (cur.exists && !cur.data().udecsPayLinkId) tx.update(ref, { udecsPayLinkId: pj.id, udecsPayUrl: pj.url, updatedAt: (/* @__PURE__ */ new Date()).toISOString() });
            });
            o.udecsPayLinkId = pj.id;
            o.udecsPayUrl = pj.url;
          }
          return reply(result.replayed ? 200 : 201, { order: publicOrder(o), replayed: result.replayed, payUrl: o.udecsPayUrl });
        }
        return reply(result.replayed ? 200 : 201, { order: publicOrder(result.order), replayed: result.replayed });
      }
      return reply(405, { error: "Method not allowed" });
    } catch (e) {
      if (e.message === "SIGN_IN") return reply(401, { error: "Verified email customer sign-in required" });
      const status = { COD_PAUSED: 409, REGISTRATION_REQUIRED: 409, INVALID: 400, UNSUPPORTED: 400, WHOLESALE_REVIEW: 409, CONFLICT: 409, PRICE_CHANGED: 409, OUT_OF_STOCK: 409, QUOTE_REQUIRED: 409, PRODUCT_CHANGED: 409, PRODUCT_INVALID: 409, FORBIDDEN: 403, NOT_FOUND: 404, MANUAL_REVIEW: 409, LEGACY_ORDER: 409 }[e.code] || 503;
      return reply(status, { code: e.code || "UNAVAILABLE", error: status === 503 ? "Order not confirmed. Keep the same request reference and contact support if needed." : e.message });
    }
  } };
}
__name(router, "router");
var localServerTokens = /* @__PURE__ */ new WeakMap();
async function sharedServerToken(env) {
  const cached = localServerTokens.get(env);
  if (cached && Date.now() < cached.until) return cached.token;
  const service = env.RATE_LIMITER.get(env.RATE_LIMITER.idFromName("__order_oauth_cache"));
  const r = await service.fetch("https://internal/oauth");
  if (!r.ok) throw Error("Server credential unavailable");
  const j = await r.json();
  if (!j.token || !j.until || Date.now() >= j.until) throw Error("Server credential unavailable");
  localServerTokens.set(env, j);
  return j.token;
}
__name(sharedServerToken, "sharedServerToken");
function alertDiagnostic(error, stage) {
  const known = ["ABORTED", "RESOURCE_EXHAUSTED", "PERMISSION_DENIED", "UNAUTHENTICATED", "FAILED_PRECONDITION", "UNAVAILABLE", "DEADLINE_EXCEEDED", "DATABASE_ERROR"];
  let code = known.includes(error?.safeStatus) ? error.safeStatus : "UNCLASSIFIED";
  if (error?.message === "ORDER_ALERTS_MISSING_KEY") code = "MISSING_SENDER_KEY";
  if (error?.message === "Server credential unavailable") code = "SERVER_AUTH_UNAVAILABLE";
  const httpStatus = Number.isInteger(error?.safeHttpStatus) && error.safeHttpStatus >= 400 && error.safeHttpStatus <= 599 ? error.safeHttpStatus : null;
  const operation = ["runQuery", "beginTransaction", "batchGet", "commit", "rollback", "other"].includes(error?.safeOperation) ? error.safeOperation : null;
  return { stage, code, httpStatus, operation };
}
__name(alertDiagnostic, "alertDiagnostic");
var worker_default = { ...router(), async scheduled(event, env, ctx) {
  ctx.waitUntil((async () => {
    let stage = "server_auth";
    try {
      const token = await sharedServerToken(env);
      stage = "outbox_processing";
      const db = restDb(env.FIREBASE_PROJECT_ID, token);
      const result = await runAlerts(env, { db });
      console.log("ORDER_ALERTS_RESULT", JSON.stringify(result));
    } catch (error) {
      console.error("ORDER_ALERTS_FAILURE", JSON.stringify(alertDiagnostic(error, stage)));
      throw Error("Order alert sender failed; inspect safe stage/code log");
    }
  })());
} };
var ownerTestDb = async (env) => restDb(env.FIREBASE_PROJECT_ID, await sharedServerToken(env));
var isolatedOwnerRoute = ownerTestRouter({
  verify: principal,
  loadCurrent: async (env) => loadFixture(env, await ownerTestDb(env)),
  store: (env) => ({ claim: async (...a) => isolatedStore(await ownerTestDb(env), { recipientKey: waRecipientKey }).claim(...a), recheck: async (...a) => isolatedStore(await ownerTestDb(env), { recipientKey: waRecipientKey }).recheck(...a), finish: async (...a) => isolatedStore(await ownerTestDb(env), { recipientKey: waRecipientKey }).finish(...a) }),
  prepare: async (env, c) => prepareFixture(await ownerTestDb(env), c),
  readiness: async (env) => env.WA_TEMPLATE_SENDER.ownerTestReadiness(),
  sender: async (env, s) => env.WA_TEMPLATE_SENDER.sendOwnerFixture(s)
});
var preservedOrderFetch = worker_default.fetch;
worker_default = { ...worker_default, async fetch(request, env, ctx) {
  const path = new URL(request.url).pathname;
  if (path.startsWith("/api/whatsapp/owner-test")) return await isolatedOwnerRoute(request, env) || new Response("Not found", { status: 404 });
  return preservedOrderFetch(request, env, ctx);
} };
var CustomerRateLimit = class {
  static {
    __name(this, "CustomerRateLimit");
  }
  constructor(ctx, env) {
    this.env = env;
    this.ctx = ctx;
    this.sql = ctx.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS limits (id INTEGER PRIMARY KEY, start INTEGER NOT NULL, count INTEGER NOT NULL)");
  }
  async fetch(request) {
    if (new URL(request.url).pathname === "/oauth") {
      try {
        if (!this.refresh) this.refresh = (async () => {
          const key = JSON.parse(this.env.ORDER_SERVICE_ACCOUNT);
          if (key.project_id !== this.env.FIREBASE_PROJECT_ID) throw Error("Invalid project");
          return await oauthTokenLease(key);
        })().finally(() => {
          this.refresh = null;
        });
        return Response.json(await this.refresh, { headers: { "Cache-Control": "no-store" } });
      } catch {
        return new Response("Server credential unavailable", { status: 503 });
      }
    }
    const now = Date.now();
    let row = this.sql.exec("SELECT start,count FROM limits WHERE id=1").toArray()[0];
    if (!row || now - row.start >= 6e4) {
      this.sql.exec("INSERT OR REPLACE INTO limits(id,start,count) VALUES(1,?,1)", now);
      return new Response("ok");
    }
    if (row.count >= 10) return new Response("rate limited", { status: 429 });
    this.sql.exec("UPDATE limits SET count=count+1 WHERE id=1");
    return new Response("ok");
  }
};
var WhatsAppOrders = class extends WorkerEntrypoint {
  async persistReceipt(receipt) {
    return receiptPersistenceAdapter(this.env, receipt);
  }
  async persistOptOut(event) {
    validateWaStopEvent(event);
    if (!this.env.ORDER_SERVICE_ACCOUNT || !this.env.FIREBASE_PROJECT_ID) throw Error("Suppression unavailable");
    const db = restDb(this.env.FIREBASE_PROJECT_ID, await sharedServerToken(this.env));
    return persistWaStop(db, event);
  }
  async dispatchOwnerTest(eventId) {
    if (this.env.WHATSAPP_ORDER_MODE !== "owner-test" || !this.env.WA_TEMPLATE_SENDER) throw Error("Owner test mode is not enabled");
    const db = restDb(this.env.FIREBASE_PROJECT_ID, await sharedServerToken(this.env));
    return dispatchOne(eventId, { store: eventLedger(db, { recipientKey: waRecipientKey }), sender: (input) => this.env.WA_TEMPLATE_SENDER.sendReceived(input) });
  }
};
async function receiptPersistenceAdapter(env, receipt) {
  if (!env.ORDER_SERVICE_ACCOUNT || !env.FIREBASE_PROJECT_ID) throw Error("Receipts unavailable");
  const db = restDb(env.FIREBASE_PROJECT_ID, await sharedServerToken(env));
  const result = await persistReceipt(db, receipt);
  await reconcileIsolatedReceipt(db, receipt);
  return result;
}
export {
  CustomerRateLimit,
  WhatsAppOrders,
  worker_default as default,
  principal,
  receiptPersistenceAdapter,
  router
};
