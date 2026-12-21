var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// mysa-orders.mjs
import { WorkerEntrypoint } from "cloudflare:workers";
var OWNER_PAIRS = {
  "sksaharukhossain1996@gmail.com": "ZAN8rLkaeFNvIKz0WyAN2g2nHOJ2",
  "ecommerceunickdigital@gmail.com": "u2rhAyVJYCMcoWkGfabm2bmaQRv2"
};
var RECIPIENT = "917319190514";
var TEMPLATE = "udecs_order_received_v1";
function exactScope(scope) {
  if (!scope || Object.keys(scope).sort().join() !== "amount,customerName,orderId,paymentStatus,recipient,template,templateLanguage,testId")
    throw Error("Exact test fields required");
  if (scope.recipient !== RECIPIENT || scope.template !== TEMPLATE || scope.templateLanguage !== "en_US")
    throw Error("Outside owner English test scope");
  if (!/^owner-test-[a-zA-Z0-9-]{1,60}$/.test(scope.testId) || !/^UDECS-TEST-[a-zA-Z0-9-]{1,60}$/.test(scope.orderId))
    throw Error("Synthetic reference required");
  if (typeof scope.customerName !== "string" || !scope.customerName.trim() || scope.customerName.length > 150 || !Number.isFinite(scope.amount) || scope.amount < 0 || Math.round(scope.amount * 100) !== scope.amount * 100 || !["pending", "paid"].includes(scope.paymentStatus))
    throw Error("Invalid sample fields");
  return { testId: scope.testId, recipient: scope.recipient, template: scope.template, templateLanguage: scope.templateLanguage, customerName: scope.customerName, orderId: scope.orderId, amount: scope.amount, paymentStatus: scope.paymentStatus };
}
__name(exactScope, "exactScope");
async function scopeHash(scope) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(exactScope(scope))))), (x) => x.toString(16).padStart(2, "0")).join("");
}
__name(scopeHash, "scopeHash");
async function approvedControl({ scope, approvalRef, approvedHash, chargeCapInr, verifiedMaximumChargeInr, expiresAt, templateCheckedAt }, now = Date.now()) {
  const s = exactScope(scope);
  if (typeof approvalRef !== "string" || !approvalRef.startsWith("wamid.") || approvedHash !== await scopeHash(s))
    throw Error("Exact owner approval missing");
  if (!Number.isFinite(chargeCapInr) || chargeCapInr < 0 || !Number.isFinite(verifiedMaximumChargeInr) || verifiedMaximumChargeInr < 0 || verifiedMaximumChargeInr > chargeCapInr)
    throw Error("Verified charge exceeds approval");
  if (!Number.isFinite(Date.parse(expiresAt)) || Date.parse(expiresAt) <= now || !Number.isFinite(Date.parse(templateCheckedAt)) || Date.parse(templateCheckedAt) > now)
    throw Error("Expired or unverified test control");
  return { scope: s, approvalRef, approvedHash, chargeCapInr, verifiedMaximumChargeInr, expiresAt, templateCheckedAt, enabled: true };
}
__name(approvedControl, "approvedControl");
function verifyOwner(principal2, origin) {
  if (origin !== "https://udecs.store" || principal2?.emailVerified !== true || !OWNER_PAIRS[principal2?.email] || principal2?.uid !== OWNER_PAIRS[principal2?.email])
    throw Error("Verified owner required");
}
__name(verifyOwner, "verifyOwner");
async function verifySenderGate(input, control, { customerMode = "off", testEnabled = false } = {}, now = Date.now()) {
  if (customerMode !== "off" || testEnabled !== true || control?.enabled !== true)
    throw Error("Customer mode must remain OFF and isolated test enabled");
  const c = await approvedControl(control, now), s = exactScope(input);
  if (await scopeHash(s) !== c.approvedHash)
    throw Error("Test scope changed");
  return s;
}
__name(verifySenderGate, "verifySenderGate");
async function invokeOwnerTest({ principal: principal2, origin, scope, control, flags, db: db2, sender, now = /* @__PURE__ */ __name(() => Date.now(), "now") }) {
  verifyOwner(principal2, origin);
  const s = await verifySenderGate(scope, control, flags, now());
  const snapshot = { scopeHash: await scopeHash(s), approvalRef: control.approvalRef, expiresAt: control.expiresAt };
  const claim = await db2.claim(s.testId, snapshot);
  if (!claim.claimed)
    return { state: claim.state || "not_claimed" };
  try {
    const fresh = await db2.recheck(s.testId, claim.lease);
    if (!fresh || fresh.suppressed) {
      await db2.finish(s.testId, claim.lease, { state: "held", reason: "opted_out_or_control_missing" });
      return { state: "held" };
    }
    await verifySenderGate(s, fresh.control, flags, now());
    if (fresh.control.approvalRef !== snapshot.approvalRef || fresh.control.expiresAt !== snapshot.expiresAt)
      throw Error("Control changed");
  } catch {
    await db2.finish(s.testId, claim.lease, { state: "held", reason: "gate_changed" });
    return { state: "held" };
  }
  let result;
  try {
    result = await sender(s);
  } catch {
    result = { accepted: false };
  }
  if (result?.accepted === true && typeof result.messageId === "string" && /^wamid\./.test(result.messageId)) {
    const saved = await db2.finish(s.testId, claim.lease, { state: "submitted", messageId: result.messageId });
    return { state: saved ? "submitted" : "manual_review" };
  }
  await db2.finish(s.testId, claim.lease, { state: "manual_review", reason: result?.definiteRejection ? "rejected" : "uncertain_submission" });
  return { state: "manual_review" };
}
__name(invokeOwnerTest, "invokeOwnerTest");
function ownerTestRouter({ verify, loadCurrent, store, sender, prepare, readiness }) {
  return async function(request, env) {
    const origin = request.headers.get("Origin"), path = new URL(request.url).pathname;
    const headers = { "Content-Type": "application/json", "Cache-Control": "no-store", "Vary": "Origin", ...origin === "https://udecs.store" ? { "Access-Control-Allow-Origin": origin } : {} };
    const reply = /* @__PURE__ */ __name((status, body) => new Response(JSON.stringify(body), { status, headers: status === 429 ? { ...headers, "Retry-After": String((body && Number(body.retryAfterSeconds)) || 60) } : headers }), "reply");
    if (!["/api/whatsapp/owner-test", "/api/whatsapp/owner-test/status", "/api/whatsapp/owner-test/prepare", "/api/whatsapp/owner-test/readiness"].includes(path))
      return null;
    if (origin !== "https://udecs.store")
      return reply(403, { error: "Origin not allowed" });
    if (request.method === "OPTIONS")
      return new Response(null, { status: 204, headers: { ...headers, "Access-Control-Allow-Headers": "Authorization, Content-Type", "Access-Control-Allow-Methods": "GET,POST,OPTIONS" } });
    try {
      const principal2 = await verify(request.headers.get("Authorization")?.match(/^Bearer (.+)$/)?.[1], env);
      verifyOwner(principal2, origin);
      if (env.WHATSAPP_ORDER_MODE !== "off")
        return reply(503, { error: "Customer dispatch must remain OFF" });
      if (path.endsWith("/readiness") && request.method === "GET")
        return reply(200, await readiness(env));
      const current = await loadCurrent(env);
      if (!current)
        return reply(503, { error: "Owner test not prepared" });
      if (path.endsWith("/status") && request.method === "GET")
        return reply(200, { scope: current.scope, state: current.state, approvalRef: current.control.approvalRef, receipt: current.receipt });
      if (path.endsWith("/status") || request.method !== "POST")
        return reply(405, { error: "Method not allowed" });
      const text2 = await request.text();
      if (text2.length > 512)
        return reply(400, { error: "Invalid test request" });
      const body = JSON.parse(text2);
      if (Object.keys(body).sort().join() !== "scopeHash,testId" || body.testId !== current.scope.testId || body.scopeHash !== await scopeHash(current.scope))
        return reply(400, { error: "Exact prepared fixture required" });
      if (path.endsWith("/prepare")) {
        if (env.WHATSAPP_OWNER_TEST_ENABLED !== "true")
          return reply(503, { error: "Owner test disabled" });
        return reply(200, await prepare(env, current.control));
      }
      const result = await invokeOwnerTest({ principal: principal2, origin, scope: current.scope, control: current.control, flags: { customerMode: env.WHATSAPP_ORDER_MODE, testEnabled: env.WHATSAPP_OWNER_TEST_ENABLED === "true" }, db: store(env), sender: (s) => sender(env, s) });
      return reply(200, result);
    } catch {
      return reply(403, { error: "Owner test unavailable or outside approved scope" });
    }
  };
}
__name(ownerTestRouter, "ownerTestRouter");
var rank = { sent: 1, delivered: 2, read: 3 };
function reconcileReceipt(event, receipt) {
  if (!["submitted", "sent", "delivered", "read", "delivery_failed"].includes(event?.state) || event.messageId !== receipt.messageId || event.recipient !== receipt.recipient)
    return { apply: false, reason: "unmatched" };
  if (!Number.isSafeInteger(receipt.timestamp) || receipt.timestamp <= 0)
    return { apply: false, reason: "invalid" };
  const old = Number(event.lastReceiptTimestamp || 0);
  if (receipt.timestamp < old)
    return { apply: false, reason: "older" };
  const current = event.state === "submitted" ? 0 : rank[event.state] || 0;
  if (receipt.status === "failed") {
    if (current >= 2)
      return { apply: false, reason: "already_delivered" };
    if (event.state === "delivery_failed" && receipt.timestamp === old)
      return { apply: false, reason: "duplicate" };
    return { apply: true, update: { state: "delivery_failed", lastReceiptTimestamp: receipt.timestamp, automaticRetry: false } };
  }
  if (!rank[receipt.status] || rank[receipt.status] <= current)
    return { apply: false, reason: "duplicate_or_regression" };
  return { apply: true, update: { state: receipt.status, lastReceiptTimestamp: receipt.timestamp, automaticRetry: false } };
}
__name(reconcileReceipt, "reconcileReceipt");
function validateReceipt(r) {
  if (!r || Object.keys(r).some((k) => !["messageId", "recipient", "status", "timestamp"].includes(k)) || !/^wamid\.[A-Za-z0-9_+=\/-]{1,250}$/.test(r.messageId || "") || !/^\d{8,15}$/.test(r.recipient || "") || !["sent", "delivered", "read", "failed"].includes(r.status) || !Number.isSafeInteger(r.timestamp) || r.timestamp <= 0)
    throw Error("Invalid receipt");
  return r;
}
__name(validateReceipt, "validateReceipt");
async function receiptKey(id) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("udecs-whatsapp-receipt-v1:" + id))), (x) => x.toString(16).padStart(2, "0")).join("");
}
__name(receiptKey, "receiptKey");
async function finishTestWithIndex(db2, id, lease, update, now = () => (/* @__PURE__ */ new Date()).toISOString()) {
  if (!["held", "submitted", "manual_review"].includes(update.state))
    throw Error("Invalid test state");
  return db2.runTransaction(async (tx) => {
    const ref = db2.collection("whatsappOwnerTests").doc(id), d = await tx.get(ref);
    if (!d.exists || d.data().state !== "submitting" || d.data().leaseToken !== lease)
      return false;
    let receiptUpdate = {};
    if (update.state === "submitted") {
      const key = await receiptKey(update.messageId), index = db2.collection("whatsappOwnerTestMessageIndex").doc(key), receipt = db2.collection("whatsappMessageReceipts").doc(key);
      const [ix, rc] = await tx.getAll(index, receipt);
      if (ix.exists && ix.data().testId !== id)
        throw Error("Test message index conflict");
      if (rc.exists) {
        const decision = reconcileReceipt({ ...d.data(), ...update }, rc.data());
        if (decision.apply)
          receiptUpdate = decision.update;
      }
      if (!ix.exists)
        tx.create(index, { testId: id, messageId: update.messageId });
    }
    tx.update(ref, { ...update, ...receiptUpdate, leaseToken: null, automaticRetry: false, updatedAt: now() });
    return true;
  });
}
__name(finishTestWithIndex, "finishTestWithIndex");
async function reconcileIsolatedReceipt(db2, receipt, now = () => (/* @__PURE__ */ new Date()).toISOString()) {
  validateReceipt(receipt);
  const key = await receiptKey(receipt.messageId);
  return db2.runTransaction(async (tx) => {
    const ix = await tx.get(db2.collection("whatsappOwnerTestMessageIndex").doc(key));
    if (!ix.exists)
      return { matched: false };
    const ref = db2.collection("whatsappOwnerTests").doc(ix.data().testId), d = await tx.get(ref);
    if (!d.exists)
      return { matched: false };
    const decision = reconcileReceipt(d.data(), receipt);
    if (decision.apply)
      tx.update(ref, { ...decision.update, automaticRetry: false, updatedAt: now() });
    return { matched: decision.apply };
  });
}
__name(reconcileIsolatedReceipt, "reconcileIsolatedReceipt");
function isolatedStore(db2, { now = /* @__PURE__ */ __name(() => Date.now(), "now"), random = /* @__PURE__ */ __name(() => crypto.randomUUID(), "random"), recipientKey } = {}) {
  const fixture = /* @__PURE__ */ __name((id) => db2.collection("whatsappOwnerTests").doc(id), "fixture");
  const control = db2.collection("whatsappOwnerTestControl").doc("once");
  return {
    async claim(id, snapshot) {
      return db2.runTransaction(async (tx) => {
        const ref = fixture(id), d = await tx.get(ref);
        if (!d.exists || d.data().state !== "pending" || d.data().attempts !== 0)
          return { claimed: false, state: d.exists ? d.data().state : "not_prepared" };
        if (d.data().scopeHash !== snapshot.scopeHash || d.data().approvalRef !== snapshot.approvalRef || d.data().expiresAt !== snapshot.expiresAt)
          return { claimed: false, state: "scope_mismatch" };
        const lease = random();
        tx.update(ref, { state: "submitting", attempts: 1, leaseToken: lease, submitStartedAt: new Date(now()).toISOString() });
        return { claimed: true, lease };
      });
    },
    async recheck(id, lease) {
      return db2.runTransaction(async (tx) => {
        const d = await tx.get(fixture(id));
        if (!d.exists || d.data().leaseToken !== lease || d.data().state !== "submitting")
          return null;
        const [c, s] = await tx.getAll(control, db2.collection("whatsappUpdateSuppressions").doc(await recipientKey(d.data().recipient)));
        return { control: c.exists ? c.data() : null, suppressed: s.exists && s.data().suppressed === true };
      });
    },
    async finish(id, lease, update) {
      return finishTestWithIndex(db2, id, lease, update, () => new Date(now()).toISOString());
    }
  };
}
__name(isolatedStore, "isolatedStore");
async function currentControl(env) {
  if (env.WHATSAPP_ORDER_MODE !== "off" || env.WHATSAPP_OWNER_TEST_ENABLED !== "true" || !env.WHATSAPP_OWNER_TEST_CONTROL)
    throw Error("Owner test disabled");
  const c = JSON.parse(env.WHATSAPP_OWNER_TEST_CONTROL);
  if (c.enabled !== true)
    throw Error("Owner test disabled");
  return approvedControl(c);
}
__name(currentControl, "currentControl");
async function loadFixture(env, db2) {
  const c = await currentControl(env), id = c.scope.testId;
  return db2.runTransaction(async (tx) => {
    const d = await tx.get(db2.collection("whatsappOwnerTests").doc(id));
    return { scope: c.scope, control: c, state: d.exists ? d.data().state : "not_prepared", receipt: d.exists ? { attempts: d.data().attempts, messageId: d.data().messageId || null, lastReceiptTimestamp: d.data().lastReceiptTimestamp || null, reason: d.data().reason || null } : null };
  });
}
__name(loadFixture, "loadFixture");
async function prepareFixture(db2, control, now = () => Date.now()) {
  const c = await approvedControl(control, now());
  if (control.enabled !== true)
    throw Error("Disabled test");
  const id = c.scope.testId, hash = await scopeHash(c.scope);
  return db2.runTransaction(async (tx) => {
    const ref = db2.collection("whatsappOwnerTests").doc(id), ctrl = db2.collection("whatsappOwnerTestControl").doc("once"), [old, prior] = await tx.getAll(ref, ctrl);
    if (old.exists) {
      const d = old.data();
      if (d.scopeHash !== hash || d.approvalRef !== c.approvalRef || await scopeHash(d.scope) !== hash || d.recipient !== c.scope.recipient)
        throw Error("Fixture exists with different scope");
      if (d.expiresAt !== c.expiresAt) {
        const priorControl = prior.exists ? prior.data() : null;
        if (d.state !== "pending" || d.attempts !== 0 || d.leaseToken || d.messageId || d.submitStartedAt || !priorControl || priorControl.approvedHash !== hash || priorControl.approvalRef !== c.approvalRef || priorControl.expiresAt !== d.expiresAt || await scopeHash(priorControl.scope) !== hash || priorControl.chargeCapInr !== c.chargeCapInr || priorControl.verifiedMaximumChargeInr !== c.verifiedMaximumChargeInr || Date.parse(c.expiresAt) <= Date.parse(d.expiresAt))
          throw Error("Untouched pending fixture required for renewal");
        tx.update(ref, { expiresAt: c.expiresAt, gateRenewedAt: new Date(now()).toISOString() });
        tx.update(ctrl, { ...c, enabled: true });
        return { prepared: true, state: "pending", duplicate: true, renewed: true };
      }
      return { prepared: true, state: d.state, duplicate: true };
    }
    if (prior.exists && prior.data().scope?.testId !== id)
      throw Error("Another test control exists");
    tx.create(ref, { scope: c.scope, scopeHash: hash, recipient: c.scope.recipient, approvalRef: c.approvalRef, expiresAt: c.expiresAt, state: "pending", attempts: 0, automaticRetry: false, synthetic: true, createdAt: new Date(now()).toISOString() });
    if (prior.exists)
      tx.update(ctrl, { ...c, enabled: true });
    else
      tx.create(ctrl, { ...c, enabled: true });
    return { prepared: true, state: "pending" };
  });
}
__name(prepareFixture, "prepareFixture");
var CONSENT_VERSION = "udecs-order-whatsapp-v1";
var CONSENT_TEXT = "I agree to receive WhatsApp order, shipping and delivery updates from UDECS at this number. I can opt out by replying STOP. Optional; I can order without selecting this.";
function canonicalRecipient(phone) {
  if (typeof phone !== "string" || !/^\+?[0-9 ()-]{7,30}$/.test(phone))
    throw Error("Invalid WhatsApp number");
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 10 && !phone.startsWith("+")) {
    if (!/^[6-9]/.test(digits))
      throw Error("Use a valid Indian mobile number");
    return "91" + digits;
  }
  if (!phone.startsWith("+") || !/^[1-9]\d{7,14}$/.test(digits))
    throw Error("Use +country code for an international WhatsApp number");
  return digits;
}
__name(canonicalRecipient, "canonicalRecipient");
function normalizePreferences(input) {
  const hasConsent = input.whatsappConsent !== void 0, hasLanguage = input.whatsappLanguage !== void 0;
  if (!hasConsent && !hasLanguage)
    return {};
  if (input.whatsappLanguage !== "en")
    throw Error("WhatsApp order updates are available only in English");
  const c = input.whatsappConsent;
  if (!c || typeof c !== "object" || Array.isArray(c) || Object.keys(c).some((k) => !["accepted", "version"].includes(k)) || typeof c.accepted !== "boolean" || c.version !== CONSENT_VERSION)
    throw Error("Review the current WhatsApp consent");
  return { whatsappLanguage: input.whatsappLanguage, whatsappConsent: { accepted: c.accepted, version: CONSENT_VERSION, text: CONSENT_TEXT, ...c.accepted ? { recipient: canonicalRecipient(input.customerPhone) } : {} } };
}
__name(normalizePreferences, "normalizePreferences");
function receivedEvent(id, order) {
  if (order.gatewayVerification || order.nonDelivery || order.taxReportingExcluded || order.whatsappConsent?.accepted !== true)
    return null;
  if (order.whatsappLanguage !== "en" || order.whatsappConsent.version !== CONSENT_VERSION || order.whatsappConsent.recipient !== canonicalRecipient(order.customerPhone))
    throw Error("Order WhatsApp preferences invalid");
  return { eventId: "received_" + id, orderId: id, kind: "received", state: "pending", createdAt: order.createdAt, language: order.whatsappLanguage, recipient: order.whatsappConsent.recipient, attempts: 0 };
}
__name(receivedEvent, "receivedEvent");
var rank2 = { sent: 1, delivered: 2, read: 3 };
function reconcileReceipt2(event, receipt) {
  if (!["submitted", "sent", "delivered", "read", "delivery_failed"].includes(event?.state) || event.messageId !== receipt.messageId || event.recipient !== receipt.recipient)
    return { apply: false, reason: "unmatched" };
  if (!Number.isSafeInteger(receipt.timestamp) || receipt.timestamp <= 0)
    return { apply: false, reason: "invalid" };
  const old = Number(event.lastReceiptTimestamp || 0);
  if (receipt.timestamp < old)
    return { apply: false, reason: "older" };
  const current = event.state === "submitted" ? 0 : rank2[event.state] || 0;
  if (receipt.status === "failed") {
    if (current >= 2)
      return { apply: false, reason: "already_delivered" };
    if (event.state === "delivery_failed" && receipt.timestamp === old)
      return { apply: false, reason: "duplicate" };
    return { apply: true, update: { state: "delivery_failed", lastReceiptTimestamp: receipt.timestamp, automaticRetry: false } };
  }
  if (!rank2[receipt.status] || rank2[receipt.status] <= current)
    return { apply: false, reason: "duplicate_or_regression" };
  return { apply: true, update: { state: receipt.status, lastReceiptTimestamp: receipt.timestamp, automaticRetry: false } };
}
__name(reconcileReceipt2, "reconcileReceipt2");
function validateReceipt2(r) {
  if (!r || Object.keys(r).some((k) => !["messageId", "recipient", "status", "timestamp"].includes(k)) || !/^wamid\.[A-Za-z0-9_+=\/-]{1,250}$/.test(r.messageId || "") || !/^\d{8,15}$/.test(r.recipient || "") || !["sent", "delivered", "read", "failed"].includes(r.status) || !Number.isSafeInteger(r.timestamp) || r.timestamp <= 0)
    throw Error("Invalid receipt");
  return r;
}
__name(validateReceipt2, "validateReceipt2");
async function receiptKey2(id) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("udecs-whatsapp-receipt-v1:" + id))), (x) => x.toString(16).padStart(2, "0")).join("");
}
__name(receiptKey2, "receiptKey2");
async function persistReceipt(db2, receipt, now = () => (/* @__PURE__ */ new Date()).toISOString()) {
  validateReceipt2(receipt);
  const key = await receiptKey2(receipt.messageId), ref = db2.collection("whatsappMessageReceipts").doc(key), index = db2.collection("whatsappMessageIndex").doc(key);
  return db2.runTransaction(async (tx) => {
    const [prior, ix] = await tx.getAll(ref, index);
    const previous = prior.exists ? prior.data() : null;
    if (previous && previous.recipient !== receipt.recipient)
      throw Error("Receipt recipient conflict");
    let chosen = receipt;
    if (previous) {
      const update = reconcileReceipt2({ state: previous.status === "failed" ? "delivery_failed" : previous.status, messageId: previous.messageId, recipient: previous.recipient, lastReceiptTimestamp: previous.timestamp }, receipt);
      if (!update.apply)
        return { persisted: true, duplicate: true };
    }
    const eventRef = ix.exists ? db2.collection("whatsappOrderOutbox").doc(ix.data().eventId) : null;
    const eventDoc = eventRef ? await tx.get(eventRef) : null;
    if (previous)
      tx.update(ref, { ...chosen, recordedAt: now() });
    else
      tx.create(ref, { ...chosen, recordedAt: now() });
    const decision = eventDoc?.exists ? reconcileReceipt2(eventDoc.data(), chosen) : { apply: false };
    if (decision.apply)
      tx.update(eventRef, { ...decision.update, updatedAt: now() });
    return { persisted: true, matched: !!decision.apply };
  });
}
__name(persistReceipt, "persistReceipt");
var PHONE_ID = "1393523580503157";
function eligibility(event, order, control, suppressed) {
  if (!control || control.mode !== "owner-test" && control.mode !== "live")
    return "paused";
  if (control.phoneNumberId !== PHONE_ID || !control.postReviewRef)
    return "unapproved_control";
  if (!event || event.kind !== "received" || event.orderId !== order.id || event.eventId !== "received_" + order.id)
    return "invalid_event";
  if (order.gatewayVerification || order.nonDelivery || order.taxReportingExcluded || order.orderStatus === "cancelled")
    return "excluded";
  if (order.whatsappConsent?.accepted !== true || order.whatsappConsent.version !== CONSENT_VERSION)
    return "no_consent";
  if (suppressed)
    return "opted_out";
  let phone;
  try {
    phone = canonicalRecipient(order.customerPhone);
  } catch {
    return "invalid_recipient";
  }
  if (phone !== event.recipient || phone !== order.whatsappConsent.recipient)
    return "recipient_changed";
  if (order.whatsappLanguage !== event.language || event.language !== "en")
    return "language_changed";
  if (control.mode === "owner-test" && (phone !== control.testRecipient || event.eventId !== control.testEventId))
    return "outside_test_scope";
  if (control.mode === "live" && (!control.postTestApprovalRef || !Number.isFinite(Date.parse(control.enabledAt)) || !Number.isFinite(Date.parse(event.createdAt)) || Date.parse(event.createdAt) < Date.parse(control.enabledAt)))
    return "not_live_authorized";
  const approved = control.templates?.[event.language]?.received;
  if (!approved || approved.status !== "APPROVED" || approved.name !== (event.language === "en" ? "udecs_order_received_v1" : "udecs_order_received_hi_v1") || !approved.languageCode || !approved.checkedAt)
    return "template_unverified";
  return null;
}
__name(eligibility, "eligibility");
async function dispatchOne(id, { store, sender }) {
  const claimed = await store.claim(id);
  if (!claimed)
    return { state: "not_claimed" };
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
  if (!await store.markSubmitting(id, lease, gate))
    return { state: "not_claimed" };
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
__name(dispatchOne, "dispatchOne");
var END_TIME = "9999-12-31T00:00:00.000Z";
function eventLedger(db2, { now = /* @__PURE__ */ __name(() => Date.now(), "now"), random = /* @__PURE__ */ __name(() => crypto.randomUUID(), "random"), recipientKey } = {}) {
  const eventRef = /* @__PURE__ */ __name((id) => db2.collection("whatsappOrderOutbox").doc(id), "eventRef");
  return {
    async claim(id) {
      if (!/^received_UDECS-ORD-[a-zA-Z0-9-]{1,80}$/.test(id))
        throw Error("Invalid event reference");
      return db2.runTransaction(async (tx) => {
        const ref = eventRef(id), d = await tx.get(ref);
        if (!d.exists)
          return null;
        const e = d.data();
        if (["submitting", "submitted", "manual_review"].includes(e.state))
          return null;
        if (e.state !== "pending" || e.attempts > 0)
          return null;
        if (e.leaseUntil && Date.parse(e.leaseUntil) > now())
          return null;
        const [od, cd, sd] = await tx.getAll(db2.collection("orders").doc(e.orderId), db2.collection("whatsappOrderControl").doc("sender"), db2.collection("whatsappUpdateSuppressions").doc(await recipientKey(e.recipient)));
        if (!od.exists)
          return null;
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
      return db2.runTransaction(async (tx) => {
        const d = await tx.get(eventRef(id));
        if (!d.exists)
          return null;
        const e = d.data();
        if (e.leaseToken !== lease || e.state !== "pending" || Date.parse(e.leaseUntil) <= now())
          return null;
        const [o, c, s] = await tx.getAll(db2.collection("orders").doc(e.orderId), db2.collection("whatsappOrderControl").doc("sender"), db2.collection("whatsappUpdateSuppressions").doc(await recipientKey(e.recipient)));
        if (!o.exists)
          return null;
        return { event: e, order: { id: o.id, ...o.data() }, control: c.exists ? c.data() : null, suppressed: s.exists && s.data().suppressed === true };
      });
    },
    async markSubmitting(id, lease, expected) {
      return db2.runTransaction(async (tx) => {
        const ref = eventRef(id), d = await tx.get(ref);
        if (!d.exists)
          return false;
        const e = d.data();
        if (e.leaseToken !== lease || e.state !== "pending" || Date.parse(e.leaseUntil) <= now())
          return false;
        const [o, c, s] = await tx.getAll(db2.collection("orders").doc(e.orderId), db2.collection("whatsappOrderControl").doc("sender"), db2.collection("whatsappUpdateSuppressions").doc(await recipientKey(e.recipient)));
        if (!o.exists || eligibility(e, { id: o.id, ...o.data() }, c.exists ? c.data() : null, s.exists && s.data().suppressed === true))
          return false;
        const current = { event: e, order: { id: o.id, ...o.data() }, control: c.exists ? c.data() : null };
        if (expected && JSON.stringify(sendSnapshot(current)) !== JSON.stringify(sendSnapshot(expected)))
          return false;
        tx.update(ref, { state: "submitting", attempts: 1, submitStartedAt: new Date(now()).toISOString() });
        return true;
      });
    },
    async finish(id, lease, update) {
      if (!["held", "submitted", "manual_review"].includes(update.state))
        throw Error("Invalid event state");
      return db2.runTransaction(async (tx) => {
        const ref = eventRef(id), d = await tx.get(ref);
        if (!d.exists || d.data().leaseToken !== lease)
          return false;
        let receiptUpdate = {};
        if (update.state === "submitted") {
          const key = await receiptKey2(update.messageId), index = db2.collection("whatsappMessageIndex").doc(key), receipt = db2.collection("whatsappMessageReceipts").doc(key);
          const [ix, rc] = await tx.getAll(index, receipt);
          if (ix.exists && ix.data().eventId !== id)
            throw Error("Message index conflict");
          if (rc.exists) {
            const decision = reconcileReceipt2({ ...d.data(), ...update }, rc.data());
            if (decision.apply)
              receiptUpdate = decision.update;
          }
          if (!ix.exists)
            tx.create(index, { eventId: id, messageId: update.messageId });
        }
        tx.update(ref, { ...update, ...receiptUpdate, leaseToken: null, leaseUntil: null, updatedAt: new Date(now()).toISOString(), nextAttemptAt: END_TIME });
        return true;
      });
    }
  };
}
__name(eventLedger, "eventLedger");
function sendSnapshot({ event, order, control }) {
  return { recipient: event.recipient, language: event.language, orderId: order.id, name: order.customerName, total: order.totalAmount, payment: order.paymentStatus, template: control?.templates?.[event.language]?.received, mode: control?.mode, review: control?.postReviewRef, postTest: control?.postTestApprovalRef, enabledAt: control?.enabledAt };
}
__name(sendSnapshot, "sendSnapshot");
var WA_UPDATES_PHONE_ID = "1393523580503157";
function validateWaStopEvent(e) {
  if (!e || typeof e !== "object" || Array.isArray(e) || Object.keys(e).some((k) => !["kind", "phoneNumberId", "recipient", "messageId", "timestamp"].includes(k)) || e.kind !== "opt_out" || e.phoneNumberId !== WA_UPDATES_PHONE_ID || !/^\d{8,15}$/.test(e.recipient || "") || typeof e.messageId !== "string" || !/^wamid\.[A-Za-z0-9_+=\/-]{1,250}$/.test(e.messageId) || !/^\d{1,12}$/.test(e.timestamp || "") || !Number.isSafeInteger(Number(e.timestamp)) || Number(e.timestamp) <= 0)
    throw Error("Invalid opt-out event");
  return e;
}
__name(validateWaStopEvent, "validateWaStopEvent");
async function waRecipientKey(recipient) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("udecs-whatsapp-updates-v1:" + recipient)))).map((x) => x.toString(16).padStart(2, "0")).join("");
}
__name(waRecipientKey, "waRecipientKey");
async function persistWaStop(db2, event, now = () => (/* @__PURE__ */ new Date()).toISOString()) {
  const e = validateWaStopEvent(event), key = await waRecipientKey(e.recipient), ref = db2.collection("whatsappUpdateSuppressions").doc(key);
  return db2.runTransaction(async (tx) => {
    const old = await tx.get(ref);
    if (old.exists && old.data().suppressed === true)
      return { persisted: true, duplicate: true };
    const value = { suppressed: true, source: "signed_meta_inbound", phoneNumberId: e.phoneNumberId, recipientHash: key, reason: "recipient_opt_out", messageId: e.messageId, metaTimestamp: e.timestamp, recordedAt: now() };
    if (old.exists)
      tx.update(ref, value);
    else
      tx.create(ref, value);
    return { persisted: true, duplicate: false };
  });
}
__name(persistWaStop, "persistWaStop");
var __defProp2 = Object.defineProperty;
var __name2 = /* @__PURE__ */ __name((target, value) => __defProp2(target, "name", { value, configurable: true }), "__name");
var SENDER = "orders@notifications.udecs.store";
var RECIPIENT2 = "udecs.store@gmail.com";
function createdAlert(id, o) {
  if (o.gatewayVerification || o.nonDelivery || o.taxReportingExcluded)
    return null;
  const items = (o.items || []).map((i) => ({ name: i.name, quantity: i.quantity }));
  return { eventId: "created_" + id, payload: { orderId: id, customerName: o.customerName, mobileLast4: String(o.customerPhone || "").replace(/\D/g, "").slice(-4), itemCount: items.reduce((n, i) => n + (Number(i.quantity) || 0), 0), items, amount: o.totalAmount, paymentStatus: o.paymentStatus, paymentMethod: o.paymentMethod || "", time: o.createdAt }, state: "pending", attempts: 0, nextAttemptAt: o.createdAt, leaseUntil: null, leaseToken: null, firstAttemptAt: null, submittedMessageId: null };
}
__name(createdAlert, "createdAlert");
__name2(createdAlert, "createdAlert");
function alertPayShort(p) {
  return String(p.paymentMethod || "").toLowerCase() === "cod" ? "COD" : "Online";
}
__name(alertPayShort, "alertPayShort");
__name2(alertPayShort, "alertPayShort");
function alertPayMode(p) {
  const m = String(p.paymentMethod || "").toLowerCase();
  return m === "cod" ? "COD" : m ? "Online (" + m + ")" : "Online";
}
__name(alertPayMode, "alertPayMode");
__name2(alertPayMode, "alertPayMode");
function alertPaymentLabel(p) {
  const st = String(p.paymentStatus || "").toLowerCase();
  return alertPayMode(p) + (st === "paid" ? " - paid" : " - payment pending");
}
__name(alertPaymentLabel, "alertPaymentLabel");
__name2(alertPaymentLabel, "alertPaymentLabel");
function alertTime(v) {
  const d = new Date(v);
  if (!v || isNaN(d.getTime()))
    return String(v || "");
  try {
    return d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: true }) + " IST";
  } catch {
    return d.toISOString();
  }
}
__name(alertTime, "alertTime");
__name2(alertTime, "alertTime");
__name2(alertPaymentLabel, "alertPaymentLabel");
function emailFor(e) {
  const p = e.payload, count = Number.isFinite(p.itemCount) ? p.itemCount : (p.items || []).reduce((n, i) => n + (Number(i.quantity) || 0), 0);
  const itemLine = (p.items || []).map((i) => `${i.name} x ${i.quantity}`).join(", ");
  const lines = [`New order on udecs.store`, ``, `Order ID: ${p.orderId}`, `Customer: ${p.customerName}`, `Mobile: ...${p.mobileLast4 || "----"} (last 4)`, `Items: ${count}${itemLine ? " (" + itemLine + ")" : ""}`, `Total: INR ${Number(p.amount).toFixed(2)}`, `Payment: ${alertPaymentLabel(p)}`, `Time: ${alertTime(p.time)}`];
  const money = Number(p.amount).toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  return { from: SENDER, to: [RECIPIENT2], subject: `New order ${p.orderId} - Rs ${money} (${alertPayShort(p)})`, text: lines.join("\n") };
}
__name(emailFor, "emailFor");
__name2(emailFor, "emailFor");
function alertStore(db2) {
  return { async claim(id, now) {
    return db2.runTransaction(async (tx) => {
      const ref = db2.collection("orderAlertOutbox").doc(id), d = await tx.get(ref);
      if (!d.exists)
        return null;
      const e = d.data(), time = new Date(now).toISOString();
      if (e.state !== "pending" || Date.parse(e.nextAttemptAt) > now || Date.parse(e.leaseUntil) > now)
        return null;
      if (e.attempts >= 8 || e.firstAttemptAt && now - Date.parse(e.firstAttemptAt) >= 23 * 36e5) {
        console.error("ORDER_ALERTS_MANUAL_REVIEW", id);
        tx.update(ref, { state: "manual_review", nextAttemptAt: "9999-12-31T00:00:00.000Z", reason: "uncertain_or_attempt_limit", updatedAt: time });
        return null;
      }
      const day = time.slice(0, 10), month = time.slice(0, 7), dr = db2.collection("orderAlertQuota").doc("d_" + day), mr = db2.collection("orderAlertQuota").doc("m_" + month), control = db2.collection("orderAlertControl").doc("sender");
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
      if (dd.exists)
        tx.update(dr, { count: dc + 1 });
      else
        tx.create(dr, { count: 1 });
      if (md.exists)
        tx.update(mr, { count: mc + 1 });
      else
        tx.create(mr, { count: 1 });
      tx.update(ref, update);
      return { event: { ...e, ...update }, lease };
    });
  }, async mark(id, lease, update) {
    return db2.runTransaction(async (tx) => {
      const ref = db2.collection("orderAlertOutbox").doc(id), d = await tx.get(ref);
      if (!d.exists || d.data().leaseToken !== lease)
        return false;
      tx.update(ref, { ...update, ...update.state !== "pending" ? { nextAttemptAt: "9999-12-31T00:00:00.000Z" } : {}, leaseToken: null, leaseUntil: null });
      return true;
    });
  }, async pause(reason) {
    return db2.runTransaction(async (tx) => {
      const r = db2.collection("orderAlertControl").doc("sender"), d = await tx.get(r), v = { paused: true, reason, updatedAt: (/* @__PURE__ */ new Date()).toISOString() };
      if (d.exists)
        tx.update(r, v);
      else
        tx.create(r, v);
    });
  } };
}
__name(alertStore, "alertStore");
__name2(alertStore, "alertStore");
async function processAlert(id, { store, send, now = /* @__PURE__ */ __name2(() => Date.now(), "now") }) {
  const c = await store.claim(id, now());
  if (!c)
    return "not_claimed";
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
  await store.mark(id, lease, retry ? { state: "pending", nextAttemptAt: new Date(now() + Math.min(2 ** (e.attempts - 1), 10) * 6e4).toISOString(), lastError: "provider_unavailable" } : { state: "manual_review", reason: "provider_rejected", providerStatus: r.status });
  return retry ? "retry" : "manual_review";
}
__name(processAlert, "processAlert");
__name2(processAlert, "processAlert");
async function runAlerts(env, { db: db2, fetcher = fetch, now = /* @__PURE__ */ __name2(() => Date.now(), "now") } = {}) {
  if (env.ORDER_ALERTS_ENABLED !== "true")
    return "disabled";
  if (!env.RESEND_ORDER_ALERT_KEY)
    throw Error("ORDER_ALERTS_MISSING_KEY");
  const store = alertStore(db2);
  const ids = await db2.dueAlerts(new Date(now()).toISOString());
  let counts = { submitted: 0, retry: 0, manual_review: 0, not_claimed: 0 };
  for (const id of ids) {
    const state = await processAlert(id, { store, now, send: /* @__PURE__ */ __name2(async (body, opts) => {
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
__name2(runAlerts, "runAlerts");
var fail = /* @__PURE__ */ __name2((m) => {
  throw Error(m);
}, "fail");
var validId = /* @__PURE__ */ __name2((s) => /^UDECS-ORD-[a-f0-9-]{36}$/.test(s), "validId");
function paymentService(db2) {
  return {
    async load(id, user) {
      if (!validId(id))
        fail("Invalid order");
      return db2.runTransaction(async (tx) => {
        const d = await tx.get(db2.collection("orders").doc(id));
        if (!d.exists)
          fail("Order unavailable");
        const o = { id, ...d.data() };
        if (user && o.customerUid !== user.uid)
          fail("Wrong customer");
        if (o.paymentMethod !== "payu" || !/^ORD_[a-f0-9]{32}$/.test(o.payuTxnId))
          fail("Not a PayU order");
        return o;
      });
    },
    async apply(id, v) {
      if (!validId(id) || v.state !== "paid" || !v.reference)
        return false;
      return db2.runTransaction(async (tx) => {
        const ref = db2.collection("orders").doc(id), d = await tx.get(ref);
        if (!d.exists)
          fail("Order unavailable");
        const o = d.data();
        if (o.paymentMethod !== "payu" || o.payuTxnId !== v.txnid || (Math.round(o.totalAmount * 100) / 100).toFixed(2) !== v.amount)
          fail("Payment mismatch");
        if (o.paymentStatus === "paid")
          return true;
        const packedVerification = id === "UDECS-ORD-0d48e171-7263-4efc-a25a-678a5b49313e" && o.customerUid === "ZAN8rLkaeFNvIKz0WyAN2g2nHOJ2" && o.gatewayVerification === true && o.nonDelivery === true && o.totalAmount === 50 && o.orderStatus === "packed" && !o.trackingNumber && !o.courierName && o.shippingFee === 0;
        if (o.paymentStatus !== "pending" || o.orderStatus !== "pending" && !packedVerification || o.reservationState !== "reserved")
          fail("Payment received but order requires owner review");
        const audit = db2.collection("payuOrderReceipts").doc(v.txnid), existing = await tx.get(audit);
        if (existing.exists)
          fail("Payment audit conflict");
        let verificationProduct;
        if (o.gatewayVerification === true) {
          verificationProduct = db2.collection("products").doc("UDECS_OWNER_GATEWAY_50");
          const product = await tx.get(verificationProduct);
          if (!product.exists || product.data().gatewayVerification !== true)
            fail("Verification item unavailable");
        }
        const now = (/* @__PURE__ */ new Date()).toISOString();
        if (verificationProduct)
          tx.update(verificationProduct, { hidden: true, featured: false, verificationCompletedAt: now });
        tx.create(audit, { orderId: id, txnid: v.txnid, reference: v.reference, amount: v.amount, state: "paid", verifiedAt: now });
        tx.update(ref, { paymentStatus: "paid", orderStatus: packedVerification ? "packed" : "processing", payuReference: v.reference, paymentVerifiedAt: now, updatedAt: now });
        return true;
      });
    }
  };
}
__name(paymentService, "paymentService");
__name2(paymentService, "paymentService");
async function verifyOrder(o, callback, fetcher = fetch) {
  const r = await fetcher("https://udecs-payu-api.sksaharukhossain1996.workers.dev/api/payu/customer/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ order: o, callback }) });
  if (!r.ok)
    throw Error("Payment verification unavailable");
  return r.json();
}
__name(verifyOrder, "verifyOrder");
__name2(verifyOrder, "verifyOrder");
async function loadOrderAny(db2, id, user) {
  if (!validId(id))
    fail("Invalid order");
  return db2.runTransaction(async (tx) => {
    const d = await tx.get(db2.collection("orders").doc(id));
    if (!d.exists)
      fail("Order unavailable");
    const o = { id, ...d.data() };
    if (user && o.customerUid !== user.uid)
      fail("Wrong customer");
    return o;
  });
}
__name(loadOrderAny, "loadOrderAny");
__name2(loadOrderAny, "loadOrderAny");
async function udecsPayVerify(env, o, fetcher = fetch) {
  if (!env.UDECS_PAY_API_KEY || !o.udecsPayLinkId)
    throw Error("Payment verification unavailable");
  const r = await fetcher("https://pay.udecs.store/api/v1/payments/" + o.udecsPayLinkId, { headers: { authorization: "Bearer " + env.UDECS_PAY_API_KEY } });
  if (!r.ok)
    throw Error("Payment verification unavailable");
  const j = await r.json();
  return { state: j.status === "paid" ? "paid" : j.status === "failed" ? "failed" : "pending", reference: j.reference || j.id, amount: Number(j.amount).toFixed(2), id: j.id, paidAt: j.paidAt || null };
}
__name(udecsPayVerify, "udecsPayVerify");
__name2(udecsPayVerify, "udecsPayVerify");
async function udecsPayApply(db2, id, v) {
  if (!validId(id) || v.state !== "paid" || !v.reference)
    return false;
  return db2.runTransaction(async (tx) => {
    const ref = db2.collection("orders").doc(id), d = await tx.get(ref);
    if (!d.exists)
      fail("Order unavailable");
    const o = d.data();
    if (o.paymentMethod !== "udecspay" || o.udecsPayLinkId !== v.id || (Math.round(o.totalAmount * 100) / 100).toFixed(2) !== v.amount)
      fail("Payment mismatch");
    if (o.paymentStatus === "paid")
      return true;
    if (o.paymentStatus !== "pending" || o.orderStatus !== "pending" || o.reservationState !== "reserved")
      fail("Payment received but order requires owner review");
    const audit = db2.collection("payuOrderReceipts").doc("UPAY_" + v.id), existing = await tx.get(audit);
    if (existing.exists)
      fail("Payment audit conflict");
    const now = (/* @__PURE__ */ new Date()).toISOString();
    tx.create(audit, { orderId: id, txnid: v.id, reference: v.reference, amount: v.amount, state: "paid", verifiedAt: now, via: "udecspay" });
    tx.update(ref, { paymentStatus: "paid", orderStatus: "processing", payuReference: v.reference, paymentVerifiedAt: now, updatedAt: now });
    return true;
  });
}
__name(udecsPayApply, "udecsPayApply");
__name2(udecsPayApply, "udecsPayApply");
async function sendPaidReceipt(env, db2, orderId, order, txnId, amount, fetcher = fetch) {
  if (order && typeof order.receiptSentAt === "string" && order.receiptSentAt)
    return "already";
  const to = typeof order?.customerEmail === "string" ? order.customerEmail.trim() : "";
  const items = Array.isArray(order?.items) ? order.items.map((i) => String(i?.name || "") + " x " + Number(i?.quantity || 0)) : [];
  const text2 = ["Payment received. Thank you for your order.", "", "Order: " + orderId, "Amount paid: INR " + amount, "Payment method: UDECS Pay" + (txnId ? " (reference " + txnId + ")" : ""), "", ...items, "", "We will update you when your order is packed and shipped.", "Track it on https://udecs.store under My Orders.", "", "UDECS Commerce Solutions", "udecs.store - +91 9845485437 - ecommerceunickdigital@gmail.com"].join("\n");
  let mail = "skipped";
  if (to) {
    try {
      await emSendRaw(env, to, "UDECS payment received - " + orderId, text2, null, fetcher);
      mail = "sent";
    } catch (e) {
      mail = "failed:" + String(e?.message || e).slice(0, 40);
      console.error("PAID_RECEIPT_MAIL_FAILED", orderId, mail);
    }
  }
  if (mail === "sent") {
    try {
      await db2.runTransaction(async (tx) => {
        const ref = db2.collection("orders").doc(orderId), d = await tx.get(ref);
        if (d.exists && !d.data().receiptSentAt)
          tx.update(ref, { receiptSentAt: (/* @__PURE__ */ new Date()).toISOString(), receiptMailTo: to });
      });
    } catch {
      console.error("RECEIPT_FLAG_FAILED", orderId);
    }
  }
  try {
    const alertId = "paid_" + orderId;
    await db2.runTransaction(async (tx) => {
      const ref = db2.collection("orderAlertOutbox").doc(alertId), d = await tx.get(ref);
      if (d.exists)
        return;
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const paidItems = (order?.items || []).map((i) => ({ name: i?.name || "", quantity: Number(i?.quantity || 0) }));
      tx.create(ref, { eventId: alertId, payload: { orderId, customerName: order?.customerName || "", mobileLast4: String(order?.customerPhone || "").replace(/\D/g, "").slice(-4), itemCount: paidItems.reduce((n, i) => n + i.quantity, 0), items: paidItems, amount: Number(amount), paymentStatus: "paid", paymentMethod: order?.paymentMethod || "", time: now }, state: "pending", attempts: 0, nextAttemptAt: now, leaseUntil: null, leaseToken: null, firstAttemptAt: null, submittedMessageId: null });
    });
  } catch {
    console.error("PAID_ALERT_QUEUE_FAILED", orderId);
  }
  return mail;
}
__name(sendPaidReceipt, "sendPaidReceipt");
__name2(sendPaidReceipt, "sendPaidReceipt");
function udecsPayLinkBody(o) {
  return {
    amount: Math.round(Number(o.totalAmount) * 100) / 100,
    currency: "INR",
    reference: o.id,
    description: "Order " + o.id,
    customer: { name: String(o.customerName || "").slice(0, 120), email: String(o.customerEmail || "").slice(0, 160), phone: String(o.customerPhone || "").slice(0, 20) },
    callbackUrl: "https://udecs-orders-api.sksaharukhossain1996.workers.dev/api/orders/udecs-pay/webhook",
    successUrl: "https://udecs.store/?customer-portal=1&udecspay=success&order=" + o.id,
    cancelUrl: "https://udecs.store/?customer-portal=1&udecspay=cancel&order=" + o.id,
    expiresInMinutes: 30,
    metadata: { source: "udecs-for-you" }
  };
}
__name(udecsPayLinkBody, "udecsPayLinkBody");
async function udecsPayCreateLink(env, o, fetcher = fetch) {
  if (!env.UDECS_PAY_API_KEY)
    throw Error("UDECS Pay not configured");
  if (!String(o.customerEmail || "").trim() || !String(o.customerPhone || "").trim())
    throw Error("UDECS Pay needs the customer email and phone");
  const r = await fetcher("https://pay.udecs.store/api/links", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + env.UDECS_PAY_API_KEY }, body: JSON.stringify(udecsPayLinkBody(o)) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.id || !j.url)
    throw Error("UDECS Pay link failed");
  return { id: String(j.id), url: String(j.url), expiresAt: typeof j.expiresAt === "string" ? j.expiresAt : null };
}
__name(udecsPayCreateLink, "udecsPayCreateLink");
__name2(udecsPayCreateLink, "udecsPayCreateLink");
var b64 = /* @__PURE__ */ __name2((s) => btoa(s).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", ""), "b64");
function encode(v) {
  if (v === null)
    return { nullValue: null };
  if (typeof v === "string")
    return { stringValue: v };
  if (typeof v === "boolean")
    return { booleanValue: v };
  if (typeof v === "number")
    return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (Array.isArray(v))
    return { arrayValue: { values: v.map(encode) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encode(x)])) } };
}
__name(encode, "encode");
__name2(encode, "encode");
function decode(v) {
  if ("nullValue" in v)
    return null;
  if ("stringValue" in v)
    return v.stringValue;
  if ("booleanValue" in v)
    return v.booleanValue;
  if ("integerValue" in v)
    return Number(v.integerValue);
  if ("doubleValue" in v)
    return v.doubleValue;
  if ("timestampValue" in v)
    return v.timestampValue;
  if ("arrayValue" in v)
    return (v.arrayValue.values || []).map(decode);
  if ("mapValue" in v)
    return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, decode(x)]));
  throw Error("Unsupported Firestore value");
}
__name(decode, "decode");
__name2(decode, "decode");
var fields = /* @__PURE__ */ __name2((o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, encode(v)])), "fields");
var tokens = /* @__PURE__ */ new Map();
async function oauthToken(key, fetcher = fetch) {
  const cached = tokens.get(key.private_key_id);
  if (cached && Date.now() < cached.until)
    return cached.token;
  const now = Math.floor(Date.now() / 1e3), head = b64(JSON.stringify({ alg: "RS256", typ: "JWT" })), body = b64(JSON.stringify({ iss: key.client_email, scope: "https://www.googleapis.com/auth/datastore", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 }));
  const pem = key.private_key.replace(/-----[^-]+-----/g, "").replace(/\s/g, ""), bytes = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const signing = await crypto.subtle.importKey("pkcs8", bytes, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const signed = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", signing, new TextEncoder().encode(head + "." + body)));
  const assertion = head + "." + body + "." + b64(String.fromCharCode(...signed));
  const r = await fetcher("https://oauth2.googleapis.com/token", { method: "POST", body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }) });
  if (!r.ok)
    throw Error("Server credential unavailable");
  const j = await r.json();
  if (!j.access_token)
    throw Error("Server credential unavailable");
  tokens.set(key.private_key_id, { token: j.access_token, until: Date.now() + Math.min(Number(j.expires_in) || 3600, 3600) * 1e3 - 6e4 });
  return j.access_token;
}
__name(oauthToken, "oauthToken");
__name2(oauthToken, "oauthToken");
var SERVICE_STAGES = ["New leads", "Discuss", "Payment done", "Order processed", "Delivered", "Customer feedback"];
var SERVICE_OPTIONS = ["GST registration", "PAN", "Export Import Code (IEC)", "Company registration", "UDYAM registration", "Trademark", "FSSAI (food license)", "ISO certificate", "Digital Signature (DSC)", "Income Tax return", "GST return filing"];
function cleanLeadInput(body) {
  const limits = { name: 120, phone: 20, email: 120, company: 160, age: 3, gst: 15, gender: 24, requestedService: 120, city: 80, message: 1e3 };
  const v = {};
  for (const k of Object.keys(limits)) {
    const raw = body && body[k] != null ? String(body[k]) : "";
    if (raw.length > limits[k] || /[\u0000-\u001f]/.test(raw))
      throw Error("Check " + k + " and its length.");
    v[k] = raw.trim();
  }
  if (!v.name)
    throw Error("Name is required.");
  if (!/^[+\d ()-]{6,20}$/.test(v.phone) || v.phone.replace(/\D/g, "").length < 7)
    throw Error("Use a valid phone number.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email))
    throw Error("Use a valid email address.");
  if (!SERVICE_OPTIONS.includes(v.requestedService))
    throw Error("Choose a listed service.");
  if (v.gender && !["Female", "Male", "Other", "Prefer not to say"].includes(v.gender))
    throw Error("Choose a listed gender option.");
  if (v.age && !/^(?:1[89]|[2-9]\d|1[01]\d|120)$/.test(v.age))
    throw Error("Age must be 18 to 120, or left blank.");
  if (v.gst && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(v.gst))
    throw Error("Check GSTIN format, or leave blank.");
  return v;
}
__name(cleanLeadInput, "cleanLeadInput");
__name2(cleanLeadInput, "cleanLeadInput");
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
  __name2(call, "call");
  const ref = /* @__PURE__ */ __name2((collection, id) => ({ id, path: `${collection}/${id}`, name: `${root}/${collection}/${id}` }), "ref");
  const document = /* @__PURE__ */ __name2((d) => ({ id: d.name.split("/").at(-1), exists: true, data: /* @__PURE__ */ __name2(() => Object.fromEntries(Object.entries(d.fields || {}).map(([k, v]) => [k, decode(v)])), "data") }), "document");
  return {
    collection: /* @__PURE__ */ __name2((c) => ({ doc: /* @__PURE__ */ __name2((id) => ref(c, id), "doc") }), "collection"),
    async runTransaction(fn) {
      for (let attempt = 0; attempt < 5; attempt++) {
        const { transaction } = await call(":beginTransaction", {});
        const writes = [];
        const getAll = /* @__PURE__ */ __name2(async (...refs) => {
          const raw = await call(":batchGet", { documents: refs.map((r) => r.name), transaction });
          const results = Array.isArray(raw) ? raw : [raw], byName = new Map(results.map((x) => [x.found?.name || x.missing, x]));
          return refs.map((r) => {
            const x = byName.get(r.name);
            if (!x)
              throw Error("Incomplete server read");
            return x.found ? document(x.found) : { id: r.id, exists: false, data: /* @__PURE__ */ __name2(() => void 0, "data") };
          });
        }, "getAll");
        const tx = { get: /* @__PURE__ */ __name2(async (r) => (await getAll(r))[0], "get"), getAll, create: /* @__PURE__ */ __name2((r, v) => writes.push({ update: { name: r.name, fields: fields(v) }, currentDocument: { exists: false } }), "create"), remove: /* @__PURE__ */ __name2((r) => writes.push({ delete: r.name }), "remove"), update: /* @__PURE__ */ __name2((r, v) => writes.push({ update: { name: r.name, fields: fields(v) }, updateMask: { fieldPaths: Object.keys(v) }, currentDocument: { exists: true } }), "update") };
        try {
          const value = await fn(tx);
          await call(":commit", { writes, transaction });
          return value;
        } catch (e) {
          try {
            await call(":rollback", { transaction });
          } catch {
          }
          if (e.retryable && attempt < 4)
            continue;
          throw e;
        }
      }
      throw Error("Transaction unavailable");
    },
    async findBySku(sku) {
      const out = await call(":runQuery", { structuredQuery: { from: [{ collectionId: "products" }], where: { fieldFilter: { field: { fieldPath: "sku" }, op: "EQUAL", value: { stringValue: sku } } }, limit: 3 } });
      return (Array.isArray(out) ? out : [out]).filter((x) => x.document).map((x) => ({ id: x.document.name.split("/").at(-1), ...document(x.document).data() }));
    },
    async productAudit(productId) {
      const out = await call(":runQuery", { structuredQuery: { from: [{ collectionId: "productChangeAudit" }], where: { fieldFilter: { field: { fieldPath: "productId" }, op: "EQUAL", value: { stringValue: productId } } }, limit: 40 } });
      return (Array.isArray(out) ? out : [out]).filter((x) => x.document).map((x) => ({ id: x.document.name.split("/").at(-1), ...document(x.document).data() }));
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
        if (c.uid !== uid || typeof c.createdAt !== "string" || !/^\d{4}-\d{2}-\d{2}T/.test(c.createdAt) || !/^UDECS-ORD-[a-f0-9-]{36}$/.test(c.id))
          throw Error("Invalid order cursor");
        query.startAt = { values: [{ stringValue: c.createdAt }, { referenceValue: `${root}/orders/${c.id}` }], before: false };
      }
      const out = await call(":runQuery", { structuredQuery: query });
      const docs = (Array.isArray(out) ? out : [out]).filter((x) => x.document).map((x) => ({ id: x.document.name.split("/").at(-1), ...document(x.document).data() }));
      const orders = docs.slice(0, 5), last = orders.at(-1);
      return { orders, nextCursor: docs.length > 5 ? btoa(JSON.stringify({ uid, createdAt: last.createdAt, id: last.id })) : null };
    },
    async recentOrderIds(sinceIso, limit = 200) {
      const query = { from: [{ collectionId: "orders" }], select: { fields: [{ fieldPath: "__name__" }] }, where: { fieldFilter: { field: { fieldPath: "createdAt" }, op: "GREATER_THAN_OR_EQUAL", value: { stringValue: sinceIso } } }, orderBy: [{ field: { fieldPath: "createdAt" }, direction: "DESCENDING" }], limit };
      const out = await call(":runQuery", { structuredQuery: query });
      return (Array.isArray(out) ? out : [out]).filter((x) => x.document).map((x) => x.document.name.split("/").at(-1)).slice(0, limit);
    },
    async reservedOrders(limit = 100) {
      const query = { from: [{ collectionId: "orders" }], where: { fieldFilter: { field: { fieldPath: "reservationState" }, op: "EQUAL", value: { stringValue: "reserved" } } }, limit };
      const out = await call(":runQuery", { structuredQuery: query });
      return (Array.isArray(out) ? out : [out]).filter((x) => x.document).map((x) => ({ id: x.document.name.split("/").at(-1), ...document(x.document).data() }));
    },
    async deleteDocs(paths) {
      await call(":commit", { writes: paths.map((p) => ({ delete: `${root}/${p}` })) });
    },
    async read(collectionId, id) {
      const out = await call(":batchGet", { documents: [`${root}/${collectionId}/${id}`] });
      const row = (Array.isArray(out) ? out : [out])[0];
      return row && row.found ? document(row.found) : { id, exists: false, data: () => void 0 };
    },
    async salesLeads(limit = 600) {
      const out = await call(":runQuery", { structuredQuery: { from: [{ collectionId: "salesLeads" }], orderBy: [{ field: { fieldPath: "__name__" }, direction: "ASCENDING" }], limit } });
      return (Array.isArray(out) ? out : [out]).filter((x) => x.document).map((x) => ({ id: x.document.name.split("/").at(-1), ...document(x.document).data() })).filter((x) => !x.deleted);
    },
    async serviceLeads(limit = 201) {
      const out = await call(":runQuery", { structuredQuery: { from: [{ collectionId: "serviceLeads" }], orderBy: [{ field: { fieldPath: "createdAt" }, direction: "DESCENDING" }], limit } });
      return (Array.isArray(out) ? out : [out]).filter((x) => x.document).map((x) => ({ id: x.document.name.split("/").at(-1), ...document(x.document).data() })).filter((x) => !x.deletedAt);
    },
    async track(id) {
      const out = await call(":batchGet", { documents: [`${root}/orders/${id}`] });
      const row = (Array.isArray(out) ? out : [out])[0];
      return row?.found ? document(row.found) : { id, exists: false, data: /* @__PURE__ */ __name2(() => void 0, "data") };
    },
    async productsCardPage(fieldPaths, limit = 1600, afterId = null) {
      const q = { from: [{ collectionId: "products" }], select: { fields: fieldPaths.map((f) => ({ fieldPath: f })) }, orderBy: [{ field: { fieldPath: "__name__" }, direction: "ASCENDING" }], limit };
      if (afterId)
        q.startAt = { values: [{ referenceValue: `${root}/products/${afterId}` }], before: false };
      const out = await call(":runQuery", { structuredQuery: q });
      return (Array.isArray(out) ? out : [out]).filter((x) => x.document).map((x) => ({ id: x.document.name.split("/").at(-1), ...document(x.document).data() }));
    },
    async subDocs(parentPath, collectionId, limit = 200) {
      const out = await call(":runQuery", { parent: `${root}/${parentPath}`, structuredQuery: { from: [{ collectionId }], limit } });
      return (Array.isArray(out) ? out : [out]).filter((x) => x.document).map((x) => `${parentPath}/${collectionId}/${x.document.name.split("/").at(-1)}`);
    }
  };
}
__name(restDb, "restDb");
__name2(restDb, "restDb");
async function oauthTokenLease(key) {
  await oauthToken(key);
  return { ...tokens.get(key.private_key_id) };
}
__name(oauthTokenLease, "oauthTokenLease");
__name2(oauthTokenLease, "oauthTokenLease");
var randomUUID = /* @__PURE__ */ __name2(() => crypto.randomUUID(), "randomUUID");
var digest = /* @__PURE__ */ __name2(async (text2) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text2)))).map((b) => b.toString(16).padStart(2, "0")).join(""), "digest");
var round = /* @__PURE__ */ __name2((n) => Math.round((n + Number.EPSILON) * 100) / 100, "round");
var fail2 = /* @__PURE__ */ __name2((code, message) => {
  const e = new Error(message);
  e.code = code;
  throw e;
}, "fail2");
var text = /* @__PURE__ */ __name2((v, min, max, label) => {
  if (typeof v !== "string" || v.trim().length < min || v.trim().length > max)
    fail2("INVALID", `Invalid ${label}`);
  return v.trim();
}, "text");
function zone(pin) {
  const p3 = Number(pin.slice(0, 3)), p2 = Number(pin.slice(0, 2));
  if (pin.startsWith("721"))
    return "A";
  if (p3 >= 700 && p3 <= 743)
    return "B";
  if (p3 === 744 || [78, 79, 18, 19].includes(p2))
    return "E";
  if ([110, 400, 411, 560, 600, 500, 380].includes(p3) || p3 >= 750 && p3 <= 770 || p2 >= 80 && p2 <= 85)
    return "C";
  return "D";
}
__name(zone, "zone");
__name2(zone, "zone");
function delivery(pin, items, cod, subtotal) {
  const z = zone(pin), weight = Math.max(0.5, Math.round(items.reduce((s, i) => s + (i.product.weightKg || 0.5) * i.quantity, 0) * 10) / 10);
  const a = { A: 50.17, B: 57.13, C: 62.35, D: 67.57, E: 105.85 }, b = { A: 82.65, B: 97.15, C: 111.65, D: 126.15, E: 146.45 }, c = { A: 23.2, B: 30.45, C: 37.7, D: 42.05, E: 47.85 };
  return Math.ceil((weight <= 0.5 ? a[z] : b[z] + c[z] * Math.max(0, Math.ceil(weight - 2))) * 1.075 + (cod ? 32 + subtotal * 0.0175 : 0));
}
__name(delivery, "delivery");
__name2(delivery, "delivery");
function normalized(input) {
  const customerName = text(input.customerName, 1, 150, "name"), customerEmail = text(input.customerEmail, 3, 120, "email"), customerPhone = text(input.customerPhone, 7, 30, "phone");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail) || !/^\+?[0-9 ()-]{7,30}$/.test(customerPhone))
    fail2("INVALID", "Invalid contact");
  const shippingAddress = text(input.shippingAddress, 1, 500, "address"), city = text(input.city, 1, 120, "city"), state = text(input.state, 1, 120, "state"), pincode = text(input.pincode, 6, 6, "PIN");
  if (!/^\d{6}$/.test(pincode))
    fail2("INVALID", "Invalid PIN");
  if (!["cod", "upi", "payu", "udecspay"].includes(input.paymentMethod) || input.currency !== "INR")
    fail2("UNSUPPORTED", "INR payment method unavailable");
  if (!Array.isArray(input.items) || input.items.length < 1)
    fail2("INVALID", "Invalid items");
  if (input.items.length > 10)
    fail2("INVALID", "Each order can contain up to 10 different products. Remove extra products before placing this order.");
  const seen = /* @__PURE__ */ new Set();
  const items = input.items.map((i) => {
    const productId = text(i.productId, 1, 128, "product ID");
    if (!/^[a-zA-Z0-9_-]+$/.test(productId) || seen.has(productId) || !Number.isInteger(i.quantity) || i.quantity < 1 || i.quantity > 1e4)
      fail2("INVALID", "Invalid product/quantity");
    seen.add(productId);
    return { productId, quantity: i.quantity, isWholesale: i.isWholesale === true };
  }).sort((a, b) => a.productId.localeCompare(b.productId));
  if (!Number.isFinite(input.expectedTotal) || input.expectedTotal < 0)
    fail2("INVALID", "Invalid expected total");
  return { ...normalizePreferences(input), customerName, customerEmail, customerPhone, shippingAddress, city, state, pincode, gstin: input.gstin ? text(input.gstin, 1, 20, "GSTIN") : "", items, paymentMethod: input.paymentMethod, currency: "INR", expectedTotal: input.expectedTotal };
}
__name(normalized, "normalized");
__name2(normalized, "normalized");
function orderService(db2) {
  return {
    async create(input, key, principal2) {
      if (!principal2?.uid || !principal2.emailVerified && !principal2.phone)
        fail2("FORBIDDEN", "Verified customer sign-in required");
      const data = normalized({ ...input, customerEmail: principal2.email || input.customerEmail });
      if (typeof key !== "string" || !/^[-a-zA-Z0-9_]{32,128}$/.test(key))
        fail2("INVALID", "Invalid idempotency key");
      const hash = await digest(JSON.stringify(data)), ref = db2.collection("orderRequests").doc(await digest(principal2.uid + ":" + key));
      const id = "UDECS-ORD-" + randomUUID();
      return db2.runTransaction(async (tx) => {
        const request = await tx.get(ref);
        if (request.exists) {
          if (request.data().hash !== hash)
            fail2("CONFLICT", "Request key was already used for different details");
          const old = await tx.get(db2.collection("orders").doc(request.data().orderId));
          if (!old.exists || old.data().customerUid !== principal2.uid)
            fail2("INCONSISTENT", "Previously saved order unavailable");
          return { order: { id: old.id, ...old.data() }, replayed: true };
        }
        const profile = await tx.get(db2.collection("customers").doc(principal2.uid));
        if (!profile.exists || profile.data().email !== principal2.email || profile.data().noticeVersion !== "customer-profile-v2" || typeof profile.data().name !== "string" || profile.data().name.trim().length < 2 || typeof profile.data().address !== "string" || profile.data().address.trim().length < 5)
          fail2("REGISTRATION_REQUIRED", "Save your customer registration and delivery details before ordering.");
        const refs = data.items.map((i) => db2.collection("products").doc(i.productId));
        const docs = await tx.getAll(...refs);
        const rows = docs.map((d, n) => {
          if (!d.exists)
            fail2("PRODUCT_CHANGED", "Product no longer available");
          const p = d.data(), i = data.items[n];
          if (p.hidden === true)
            fail2("PRODUCT_CHANGED", "Product unavailable");
          if (p.supplierInStock === false)
            fail2("OUT_OF_STOCK", "Supplier currently out of stock");
          if (p.gatewayVerification === true) {
            if (i.productId !== "UDECS_OWNER_GATEWAY_50" || principal2.uid !== "ZAN8rLkaeFNvIKz0WyAN2g2nHOJ2" || data.paymentMethod !== "payu" || data.items.length !== 1 || i.quantity !== 1 || p.price !== 50 || p.featured === true)
              fail2("FORBIDDEN", "Owner gateway verification only");
            return { ...i, product: p, price: 50 };
          }
          if (p.shippingMode === "quote")
            fail2("QUOTE_REQUIRED", "Use existing shipping quote flow");
          const price = i.isWholesale || i.quantity >= p.minWholesaleQty ? p.wholesalePrice : p.price;
          if (i.isWholesale && i.quantity < p.minWholesaleQty)
            fail2("WHOLESALE_REVIEW", "Wholesale override below minimum requires approved terms");
          if (!Number.isFinite(price) || price < 0 || ![5, 12, 18, 28].includes(p.gstRate))
            fail2("PRODUCT_INVALID", "Invalid catalog price/tax");
          if (p.stockManaged !== false && (!Number.isInteger(p.stock) || p.stock < i.quantity))
            fail2("OUT_OF_STOCK", "Insufficient stock");
          return { ...i, product: p, price };
        });
        const verification = rows.length === 1 && rows[0].product.gatewayVerification === true;
        const verificationRef = db2.collection("gatewayVerificationClaims").doc("UDECS_OWNER_GATEWAY_50");
        if (verification && (await tx.get(verificationRef)).exists)
          fail2("MANUAL_REVIEW", "Owner verification order already exists. Check My Orders; do not create another.");
        const subtotal = round(rows.reduce((s, i) => s + i.price * i.quantity, 0)), taxableAmount = verification ? 0 : round(rows.reduce((s, i) => s + (i.product.supplier === "rajkot" && i.product.gstExtra ? i.price * i.quantity : round(i.price * i.quantity / (1 + i.product.gstRate / 100))), 0)), totalGst = verification ? 0 : round(rows.reduce((s, i) => s + (i.product.supplier === "rajkot" && i.product.gstExtra ? round(i.price * i.quantity * i.product.gstRate / 100) : round(i.price * i.quantity - round(i.price * i.quantity / (1 + i.product.gstRate / 100)))), 0)), wb = data.state.toLowerCase().includes("bengal"), cgst = wb ? round(totalGst / 2) : 0, sgst = wb ? round(totalGst - cgst) : 0, igst = wb ? 0 : totalGst, shippingFee = verification || subtotal >= 1e3 && data.paymentMethod !== "cod" ? 0 : data.paymentMethod === "cod" ? 95 : 35, smallOrderDeliveryFee = 0, shoppingCharge = verification ? 0 : round(subtotal * 0.03), totalAmount = verification ? 50 : round(taxableAmount + totalGst + shippingFee + smallOrderDeliveryFee + shoppingCharge);
        if (Math.abs(totalAmount - data.expectedTotal) > 1e-3)
          fail2("PRICE_CHANGED", "Checkout total changed; review the new total before ordering");
        const now = (/* @__PURE__ */ new Date()).toISOString();
        const order = { ...data, ...verification ? { gatewayVerification: true, nonDelivery: true, taxReportingExcluded: true } : {}, customerUid: principal2.uid, items: rows.map((i) => ({ productId: i.productId, name: i.product.name, sku: i.product.sku, hsn: i.product.hsn || "", quantity: i.quantity, unitPrice: i.price, gstRate: verification ? 0 : i.product.gstRate, gstExtra: i.product.supplier === "rajkot" && i.product.gstExtra === true, taxableValue: verification ? 0 : round(i.product.supplier === "rajkot" && i.product.gstExtra ? i.price * i.quantity : i.price * i.quantity / (1 + i.product.gstRate / 100)), taxAmount: verification ? 0 : round(i.product.supplier === "rajkot" && i.product.gstExtra ? i.price * i.quantity * i.product.gstRate / 100 : i.price * i.quantity - round(i.price * i.quantity / (1 + i.product.gstRate / 100))), invoiceLineTotal: verification ? 0 : round(i.product.supplier === "rajkot" && i.product.gstExtra ? i.price * i.quantity + round(i.price * i.quantity * i.product.gstRate / 100) : i.price * i.quantity), totalPrice: i.price * i.quantity })), subtotal, taxableAmount, totalGst, cgst, sgst, igst, shippingFee, smallOrderDeliveryFee, shoppingCharge, shoppingChargeRate: verification || data.paymentMethod !== "payu" ? 0 : 0.023, chargeBasis: "items-subtotal-excluding-shipping", totalAmount, paymentStatus: "pending", orderStatus: data.paymentMethod === "cod" ? "processing" : "pending", payuTxnId: data.paymentMethod === "payu" ? "ORD_" + id.slice(10).replaceAll("-", "") : data.paymentMethod === "cod" ? "COD_ORDER_PLACED" : data.paymentMethod === "udecspay" ? `UPAY_${id.slice(-8)}` : `UPI_${id.slice(-8)}`, udecsPayLinkId: "", udecsPayUrl: "", courierName: "", trackingNumber: "", createdAt: now, updatedAt: now, stockReservations: rows.filter((i) => i.product.stockManaged !== false).map((i) => ({ productId: i.productId, quantity: i.quantity })), reservationState: "reserved" };
        delete order.expectedTotal;
        rows.forEach((i, n) => {
          if (i.product.stockManaged !== false)
            tx.update(refs[n], { stock: i.product.stock - i.quantity, updatedAt: now });
        });
        if (verification)
          tx.create(verificationRef, { orderId: id, ownerUid: principal2.uid, createdAt: now });
        if (order.whatsappConsent)
          order.whatsappConsent = { ...order.whatsappConsent, recordedAt: now };
        tx.create(db2.collection("orders").doc(id), order);
        const waEvent = receivedEvent(id, order);
        if (waEvent)
          tx.create(db2.collection("whatsappOrderOutbox").doc(waEvent.eventId), waEvent);
        const alert = createdAlert(id, order);
        if (alert)
          tx.create(db2.collection("orderAlertOutbox").doc(alert.eventId), alert);
        tx.create(ref, { hash, orderId: id, createdAt: now });
        return { order: { id, ...order }, replayed: false };
      });
    },
    async recover(key, principal2) {
      if (!principal2?.uid)
        fail2("FORBIDDEN", "Customer authorization required");
      if (typeof key !== "string" || !/^[-a-zA-Z0-9_]{32,128}$/.test(key))
        fail2("INVALID", "Invalid retry reference");
      const ref = db2.collection("orderRequests").doc(await digest(principal2.uid + ":" + key));
      return db2.runTransaction(async (tx) => {
        const request = await tx.get(ref);
        if (!request.exists)
          return { found: false };
        const old = await tx.get(db2.collection("orders").doc(request.data().orderId));
        if (!old.exists || old.data().customerUid !== principal2.uid)
          fail2("INCONSISTENT", "Previously saved order unavailable");
        return { found: true, order: { id: old.id, ...old.data() } };
      });
    },
    async cancel(orderId, adminPrincipal) {
      if (!adminPrincipal)
        fail2("FORBIDDEN", "Admin authorization required");
      if (typeof orderId !== "string" || !/^UDECS-ORD-[a-f0-9-]{36}$/.test(orderId))
        fail2("INVALID", "Invalid order ID");
      const ref = db2.collection("orders").doc(orderId);
      return db2.runTransaction(async (tx) => {
        const doc = await tx.get(ref);
        if (!doc.exists)
          fail2("NOT_FOUND", "Order unavailable");
        const o = doc.data();
        if (o.orderStatus === "cancelled" && o.reservationState === "released")
          return { id: doc.id, ...o };
        if (o.paymentMethod === "payu")
          fail2("MANUAL_REVIEW", "PayU order cancellation requires verified gateway review");
        if (!["pending", "processing", "packed"].includes(o.orderStatus) || o.paymentStatus !== "pending" || o.trackingNumber)
          fail2("MANUAL_REVIEW", "Dispatched/paid order requires manual review");
        if (o.reservationState !== "reserved" || !Array.isArray(o.stockReservations))
          fail2("LEGACY_ORDER", "Legacy order cancellation requires manual review");
        const refs = o.stockReservations.map((i) => db2.collection("products").doc(i.productId)), docs = refs.length ? await tx.getAll(...refs) : [];
        docs.forEach((d, n) => {
          if (!d.exists || !Number.isInteger(d.data().stock))
            fail2("INCONSISTENT", "Product missing; nothing cancelled");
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
__name2(orderService, "orderService");
var RESERVATION_GRACE_MS = 6 * 60 * 60 * 1e3;
var RESERVATION_ABANDON_MS = 24 * 60 * 60 * 1e3;
async function releaseStaleReservations(db2, nowMs = Date.now()) {
  const released = [], skipped = [];
  let candidates = [];
  try {
    candidates = await db2.reservedOrders(100);
  } catch (error) {
    return { released, skipped, error: String(error && error.message || "query-failed").slice(0, 80) };
  }
  for (const o of candidates) {
    if (o.orderStatus !== "pending" || o.paymentStatus !== "pending") {
      skipped.push({ id: o.id, why: "not-unpaid-pending" });
      continue;
    }
    if (!["udecspay", "upi"].includes(o.paymentMethod)) {
      skipped.push({ id: o.id, why: "other-method" });
      continue;
    }
    if (o.trackingNumber) {
      skipped.push({ id: o.id, why: "has-tracking" });
      continue;
    }
    const exp = o.udecsPayExpiresAt ? Date.parse(o.udecsPayExpiresAt) : NaN;
    const created = o.createdAt ? Date.parse(o.createdAt) : NaN;
    const stale = Number.isFinite(exp) ? nowMs - exp > RESERVATION_GRACE_MS : Number.isFinite(created) && nowMs - created > RESERVATION_ABANDON_MS;
    if (!stale) {
      skipped.push({ id: o.id, why: "within-grace" });
      continue;
    }
    try {
      await orderService(db2).cancel(o.id, "system:auto-release");
      released.push(o.id);
    } catch (error) {
      skipped.push({ id: o.id, why: String(error && error.message || "cancel-failed").slice(0, 80) });
    }
  }
  return { released, skipped };
}
__name(releaseStaleReservations, "releaseStaleReservations");
__name2(releaseStaleReservations, "releaseStaleReservations");
var publicOrder = /* @__PURE__ */ __name2((o) => {
  const { stockReservations, reservationState, cancelledBy, ...result } = o;
  return result;
}, "publicOrder");
var WA_OTP_CONFIG = { template: "udecs_login_otp", language: "en", phoneNumberId: "1393523580503157", apiVersion: "v23.0", ttlMs: 6e5, maxAttempts: 5, perPhoneDay: 5, resendCooldownMs: 6e4, monthlyCap: 850 };
function waPhone(raw) {
  let d = String(raw == null ? "" : raw).replace(/\D/g, "");
  if (d.length === 11 && d.startsWith("0"))
    d = d.slice(1);
  if (d.length === 10)
    d = "91" + d;
  if (!/^91[6-9][0-9]{9}$/.test(d))
    return null;
  return { digits: d, e164: "+" + d };
}
__name(waPhone, "waPhone");
__name2(waPhone, "waPhone");
function waEmail(raw) {
  const value = String(raw == null ? "" : raw).trim();
  if (value.length < 5 || value.length > 120)
    return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))
    return null;
  return value.toLowerCase();
}
__name(waEmail, "waEmail");
__name2(waEmail, "waEmail");
function waCode() {
  const a = new Uint8Array(4);
  crypto.getRandomValues(a);
  const n = (a[0] << 24 | a[1] << 16 | a[2] << 8 | a[3]) >>> 0;
  return String(n % 1e6).padStart(6, "0");
}
__name(waCode, "waCode");
__name2(waCode, "waCode");
async function waHmac(secret, message) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message)));
  return Array.from(sig).map((b) => b.toString(16).padStart(2, "0")).join("");
}
__name(waHmac, "waHmac");
__name2(waHmac, "waHmac");
async function waSignedJwt(payload, key) {
  const head = b64(JSON.stringify({ alg: "RS256", typ: "JWT" })), body = b64(JSON.stringify(payload));
  const pem = key.private_key.replace(/-----[^-]+-----/g, "").replace(/\s/g, "");
  const bytes = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const signing = await crypto.subtle.importKey("pkcs8", bytes, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const signed = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", signing, new TextEncoder().encode(head + "." + body)));
  return head + "." + body + "." + b64(String.fromCharCode(...signed));
}
__name(waSignedJwt, "waSignedJwt");
__name2(waSignedJwt, "waSignedJwt");
var waAdminTokens = /* @__PURE__ */ new Map();
async function waAdminToken(key, fetcher) {
  const cached = waAdminTokens.get(key.private_key_id);
  if (cached && Date.now() < cached.until)
    return cached.token;
  const now = Math.floor(Date.now() / 1e3);
  const assertion = await waSignedJwt({ iss: key.client_email, scope: "https://www.googleapis.com/auth/identitytoolkit", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 }, key);
  const r = await fetcher("https://oauth2.googleapis.com/token", { method: "POST", body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token)
    throw Error("Server credential unavailable");
  waAdminTokens.set(key.private_key_id, { token: j.access_token, until: Date.now() + Math.min(Number(j.expires_in) || 3600, 3600) * 1e3 - 6e4 });
  return j.access_token;
}
__name(waAdminToken, "waAdminToken");
__name2(waAdminToken, "waAdminToken");
async function waSendOtp(env, e164, code, fetcher = fetch) {
  if (!env.WHATSAPP_ACCESS_TOKEN)
    throw Error("OTP_SENDER_MISSING");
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
__name2(waSendOtp, "waSendOtp");
var WA_WELCOME_CONFIG = { template: "udecs_store_account_ready", language: "en", phoneNumberId: "1393523580503157", apiVersion: "v23.0", cardUrl: "https://udecs.store/udecs-welcome-card.jpg" };
function waGreetName(email) {
  const local = String(email || "").split("@")[0].trim().toLowerCase();
  if (/^[a-z]{2,12}$/.test(local))
    return local.charAt(0).toUpperCase() + local.slice(1);
  return "there";
}
__name(waGreetName, "waGreetName");
__name2(waGreetName, "waGreetName");
async function waSendWelcome(env, e164, name, fetcher = fetch) {
  if (env.WA_WELCOME_MODE !== "on")
    return null;
  if (!env.WHATSAPP_ACCESS_TOKEN)
    return null;
  const first = String(name || "").trim().split(/\s+/)[0].slice(0, 40) || "there";
  const r = await fetcher(`https://graph.facebook.com/${WA_WELCOME_CONFIG.apiVersion}/${WA_WELCOME_CONFIG.phoneNumberId}/messages`, {
    method: "POST",
    headers: { Authorization: "Bearer " + env.WHATSAPP_ACCESS_TOKEN, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to: e164.replace(/^\+/, ""), type: "template", template: { name: WA_WELCOME_CONFIG.template, language: { code: WA_WELCOME_CONFIG.language }, components: [{ type: "header", parameters: [{ type: "image", image: { link: WA_WELCOME_CONFIG.cardUrl } }] }, { type: "body", parameters: [{ type: "text", text: first }] }] } }),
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
__name2(waSendWelcome, "waSendWelcome");
async function waSendWelcomeCard(env, e164, fetcher = fetch) {
  if (env.WA_WELCOME_MODE !== "on")
    return null;
  if (!env.WHATSAPP_ACCESS_TOKEN)
    return null;
  const r = await fetcher(`https://graph.facebook.com/${WA_WELCOME_CONFIG.apiVersion}/${WA_WELCOME_CONFIG.phoneNumberId}/messages`, {
    method: "POST",
    headers: { Authorization: "Bearer " + env.WHATSAPP_ACCESS_TOKEN, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to: e164.replace(/^\+/, ""), type: "image", image: { link: WA_WELCOME_CONFIG.cardUrl } }),
    signal: AbortSignal.timeout(15e3)
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const err = Error("WELCOME_CARD_FAILED");
    err.metaStatus = r.status;
    err.metaCode = j?.error?.code || null;
    err.metaMessage = j?.error?.message || null;
    throw err;
  }
  return j?.messages?.[0]?.id || null;
}
__name(waSendWelcomeCard, "waSendWelcomeCard");
__name2(waSendWelcomeCard, "waSendWelcomeCard");
async function welcomeQueueEnsure(db2, entry) {
  if (!entry?.uid)
    return "none";
  const ref = db2.collection("welcomeQueue").doc(entry.uid);
  let result = "exists";
  await db2.runTransaction(async (tx) => {
    const cur = await tx.get(ref);
    if (!cur.exists) {
      tx.create(ref, {
        uid: entry.uid,
        email: entry.email || "",
        name: entry.name || "",
        phone: entry.phone || "",
        source: entry.source || "",
        createdAt: (/* @__PURE__ */ new Date()).toISOString(),
        emailState: entry.email ? "pending" : "none",
        waState: "none"
      });
      result = "created";
      return;
    }
    const d = cur.data() || {};
    const patch = {};
    if (!d.email && entry.email) {
      patch.email = entry.email;
      patch.emailState = "pending";
    }
    if (!d.phone && entry.phone)
      patch.phone = entry.phone;
    if (!d.name && entry.name)
      patch.name = entry.name;
    if (Object.keys(patch).length) {
      tx.update(ref, patch);
      result = "updated";
    }
  });
  return result;
}
__name(welcomeQueueEnsure, "welcomeQueueEnsure");
__name2(welcomeQueueEnsure, "welcomeQueueEnsure");
async function welcomeTakeWa(db2, uid) {
  if (!uid)
    return false;
  const ref = db2.collection("welcomeQueue").doc(uid);
  let take = false;
  await db2.runTransaction(async (tx) => {
    const cur = await tx.get(ref);
    if (!cur.exists) {
      tx.create(ref, { uid, email: "", name: "", phone: "", source: "claim", createdAt: (/* @__PURE__ */ new Date()).toISOString(), emailState: "none", waState: "sending" });
      take = true;
      return;
    }
    const d = cur.data() || {};
    if (d.waState === "sent" || d.waState === "sending")
      return;
    tx.update(ref, { waState: "sending" });
    take = true;
  });
  return take;
}
__name(welcomeTakeWa, "welcomeTakeWa");
__name2(welcomeTakeWa, "welcomeTakeWa");
async function welcomeMarkWa(db2, uid, state) {
  if (!uid)
    return;
  try {
    await db2.runTransaction(async (tx) => {
      const ref = db2.collection("welcomeQueue").doc(uid), cur = await tx.get(ref);
      if (!cur.exists)
        return;
      tx.update(ref, state === "sent" ? { waState: "sent", waSentAt: (/* @__PURE__ */ new Date()).toISOString() } : { waState: state });
    });
  } catch {
  }
}
__name(welcomeMarkWa, "welcomeMarkWa");
__name2(welcomeMarkWa, "welcomeMarkWa");
async function welcomeStart(env, db2, entry, fetcher = fetch) {
  try {
    await welcomeQueueEnsure(db2, entry);
  } catch (e) {
    console.error("WELCOME_QUEUE_FAILURE", JSON.stringify({ code: String(e?.code || e?.message || "ERR").slice(0, 60), status: e?.safeStatus || null }));
  }
  if (!entry?.phone)
    return;
  try {
    if (!await welcomeTakeWa(db2, entry.uid))
      return;
    await waSendWelcome(env, entry.phone, entry.name, fetcher);
    await welcomeMarkWa(db2, entry.uid, "sent");
  } catch (e) {
    console.error("WA_WELCOME_FAILURE", JSON.stringify({ code: String(e?.code || e?.message || "ERR").slice(0, 60), metaStatus: e?.metaStatus || null, metaCode: e?.metaCode || null }));
    await welcomeMarkWa(db2, entry.uid, "failed");
  }
}
__name(welcomeStart, "welcomeStart");
__name2(welcomeStart, "welcomeStart");
async function waLookupUser(env, adminToken, body, fetcher) {
  const r = await fetcher(`https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(env.FIREBASE_PROJECT_ID)}/accounts:lookup`, { method: "POST", headers: { Authorization: "Bearer " + adminToken, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok)
    throw Error("USER_LOOKUP_FAILED " + r.status + " " + (await r.text().catch(() => "")).slice(0, 160));
  const j = await r.json().catch(() => ({}));
  return j?.users?.[0] || null;
}
__name(waLookupUser, "waLookupUser");
__name2(waLookupUser, "waLookupUser");
async function waEnsureUser(env, key, e164, email, fetcher = fetch) {
  const adminToken = await waAdminToken(key, fetcher);
  const existing = await waLookupUser(env, adminToken, { phoneNumber: [e164] }, fetcher);
  if (existing?.localId) {
    if (existing.disabled === true)
      throw Error("ACCOUNT_DISABLED");
    return { localId: existing.localId, created: false };
  }
  const digits = e164.replace(/\D/g, ""), internal = `wa${digits}@phone.udecs.store`;
  let localId = "";
  if (email) {
    const byEmail = await waLookupUser(env, adminToken, { email: [email] }, fetcher);
    if (byEmail?.localId && byEmail.phoneNumber && byEmail.phoneNumber !== e164)
      throw Error("EMAIL_IN_USE");
    if (byEmail?.localId && !byEmail.phoneNumber) {
      const attach2 = await fetcher(`https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(env.FIREBASE_PROJECT_ID)}/accounts:update`, { method: "POST", headers: { Authorization: "Bearer " + adminToken, "Content-Type": "application/json" }, body: JSON.stringify({ localId: byEmail.localId, phoneNumber: e164 }) });
      if (!attach2.ok)
        throw Error("USER_PHONE_FAILED");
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
    if (!again?.localId)
      throw Error("USER_CREATE_FAILED");
    localId = again.localId;
  } else {
    localId = cj.localId;
  }
  const attach = await fetcher(`https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(env.FIREBASE_PROJECT_ID)}/accounts:update`, { method: "POST", headers: { Authorization: "Bearer " + adminToken, "Content-Type": "application/json" }, body: JSON.stringify({ localId, phoneNumber: e164 }) });
  if (!attach.ok)
    throw Error("USER_PHONE_FAILED");
  return { localId, created: true };
}
__name(waEnsureUser, "waEnsureUser");
__name2(waEnsureUser, "waEnsureUser");
async function waOtpRoute(path, request, env, reply, fetcher = fetch) {
  if (request.method !== "POST")
    return reply(405, { error: "Method not allowed" });
  if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json")
    return reply(400, { error: "JSON required" });
  const raw = await request.text();
  if (raw.length > 512)
    return reply(413, { error: "Request too large" });
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return reply(400, { error: "Invalid request" });
  }
  const phone = waPhone(body?.phone);
  if (!phone)
    return reply(400, { error: "Enter an Indian mobile number with +91." });
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const limiter = env.RATE_LIMITER.get(env.RATE_LIMITER.idFromName("waotp:" + ip));
  if (!(await limiter.fetch("https://limit/consume", { method: "POST" })).ok)
    return reply(429, { error: "Too many attempts. Wait a minute and try again." });
  if (String(env.WA_OTP_MODE || "") !== "on" || !env.WA_OTP_PEPPER)
    return reply(503, { error: "WhatsApp OTP is not set up yet." });
  const db2 = restDb(env.FIREBASE_PROJECT_ID, await sharedServerToken(env));
  const otpRef = db2.collection("waOtp").doc(phone.digits), now = Date.now();
  const istDay = new Date(now + 198e5).toISOString().slice(0, 10);
  if (path.endsWith("/start")) {
    const code2 = waCode(), monthRef = db2.collection("waOtpBudget").doc(istDay.slice(0, 7));
    let blocked = "", prevSent = 0, prevDayCount = 0, hadPrev = false;
    await db2.runTransaction(async (tx) => {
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
      const hash2 = await waHmac(env.WA_OTP_PEPPER, phone.digits + ":" + code2);
      const record = { hash: hash2, exp: now + WA_OTP_CONFIG.ttlMs, attempts: 0, lastSentAt: now, dayKey: istDay, dayCount: dayCount + 1, used: false };
      if (cur.exists)
        tx.update(otpRef, record);
      else
        tx.create(otpRef, record);
      const stamp = new Date(now).toISOString();
      if (budget.exists)
        tx.update(monthRef, { sent: sent + 1, updatedAt: stamp });
      else
        tx.create(monthRef, { sent: 1, updatedAt: stamp });
    });
    if (blocked === "cooldown")
      return reply(429, { error: "An OTP was just sent. Wait a minute before asking again." });
    if (blocked === "daily")
      return reply(429, { error: "Too many OTPs for this number today. Try again tomorrow." });
    if (blocked === "cap")
      return reply(429, { error: "Monthly WhatsApp OTP limit reached. Please use Google or email login." });
    try {
      await waSendOtp(env, phone.e164, code2, fetcher);
    } catch {
      try {
        await db2.runTransaction(async (tx) => {
          tx.update(otpRef, { hash: "", exp: 0, attempts: 0, lastSentAt: 0, dayKey: istDay, dayCount: prevDayCount, used: true });
          tx.update(monthRef, { sent: prevSent, updatedAt: new Date(now).toISOString() });
        });
      } catch {
      }
      return reply(502, { error: "We could not send the WhatsApp code just now. Please try again in a moment, or use Google or email login." });
    }
    return reply(200, { ok: true, phone: phone.e164, expiresInSeconds: WA_OTP_CONFIG.ttlMs / 1e3 });
  }
  const code = String(body?.code == null ? "" : body.code).trim();
  if (!/^[0-9]{6}$/.test(code))
    return reply(400, { error: "Enter the 6-digit code." });
  const hash = await waHmac(env.WA_OTP_PEPPER, phone.digits + ":" + code);
  let problem = "";
  await db2.runTransaction(async (tx) => {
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
  if (problem === "mismatch")
    return reply(401, { error: "That code is not correct." });
  if (problem === "expired")
    return reply(401, { error: "That code has expired. Request a new OTP." });
  if (problem === "used")
    return reply(409, { error: "That code was already used. Request a new OTP." });
  if (problem === "attempts")
    return reply(429, { error: "Too many wrong codes. Request a new OTP." });
  const key = JSON.parse(env.ORDER_SERVICE_ACCOUNT);
  if (key.project_id !== env.FIREBASE_PROJECT_ID)
    return reply(503, { error: "Sign-in is not available right now." });
  const email = waEmail(body?.email);
  const ensured = await waEnsureUser(env, key, phone.e164, email, fetcher);
  const localId = ensured.localId;
  const issued = Math.floor(now / 1e3);
  const token = await waSignedJwt({ iss: key.client_email, sub: key.client_email, aud: "https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit", iat: issued, exp: issued + 3600, uid: localId, wa_phone: phone.e164 }, key);
  if (ensured.created) {
    await welcomeStart(env, db2, { uid: localId, email, name: waGreetName(email), phone: phone.e164, source: "wa-otp" }, fetcher);
  }
  const hasPin = await pinHas(env, localId, fetcher).catch(() => false);
  return reply(200, { token, phone: phone.e164, isNew: ensured.created, hasPin });
}
__name(waOtpRoute, "waOtpRoute");
__name2(waOtpRoute, "waOtpRoute");
var EMAIL_OTP_CONFIG = { ttlMs: 6e5, maxAttempts: 5, perEmailDay: 5, resendCooldownMs: 6e4, monthlyCap: 2800, subject: "Your UDECS verification code", from: "UDECS STORE <otp@udecs.store>", replyTo: "udecs.store@gmail.com" };
var PIN_CONFIG = { maxAttempts: 5, lockMs1: 9e5, lockMs2: 36e5, killAfter: 10, notifyAfter: 3 };
function emNormalize(value) {
  const v = String(value == null ? "" : value).trim().toLowerCase();
  if (v.length < 5 || v.length > 120)
    return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v))
    return null;
  return v;
}
__name(emNormalize, "emNormalize");
__name2(emNormalize, "emNormalize");
function emKey(email) {
  return email.replace(/[^a-z0-9.@_-]/g, "_").slice(0, 200);
}
__name(emKey, "emKey");
__name2(emKey, "emKey");
async function emSendRaw(env, to, subject, text2, html, fetcher = fetch) {
  const payload = { from: env.EMAIL_FROM || EMAIL_OTP_CONFIG.from, to: [to], reply_to: EMAIL_OTP_CONFIG.replyTo, subject, text: text2 };
  if (typeof html === "string" && html)
    payload.html = html;
  let r;
  if (env.RESEND_OTP_KEY || env.RESEND_ORDER_ALERT_KEY) {
    r = await fetcher("https://api.resend.com/emails", { method: "POST", headers: { Authorization: "Bearer " + (env.RESEND_OTP_KEY || env.RESEND_ORDER_ALERT_KEY), "Content-Type": "application/json" }, body: JSON.stringify(payload), signal: AbortSignal.timeout(15e3) });
  } else if (env.MAIL_RELAY_URL && env.MAIL_RELAY_SECRET) {
    r = await fetcher(env.MAIL_RELAY_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ secret: env.MAIL_RELAY_SECRET, to, subject, text: text2 }), signal: AbortSignal.timeout(15e3) });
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
__name2(emSendRaw, "emSendRaw");
function emGreetName(email) {
  const local = String(email || "").split("@")[0].split("+")[0].trim().toLowerCase();
  if (/^[a-z]{2,12}$/.test(local))
    return local.charAt(0).toUpperCase() + local.slice(1);
  return "there";
}
__name(emGreetName, "emGreetName");
__name2(emGreetName, "emGreetName");
function emWelcomeText(name) {
  return "Hi " + name + ",\n\nYour UDECS STORE account is ready. Order updates and delivery alerts arrive on WhatsApp.\n\nShop: https://udecs.store\n\nCustomer support: +91 98454 85437\nOrders and login OTP: +91 86605 80564\nudecs.store@gmail.com\n\nUDECS";
}
__name(emWelcomeText, "emWelcomeText");
__name2(emWelcomeText, "emWelcomeText");
function emWelcomeHtml(name) {
  const n = String(name || "there");
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Welcome to UDECS STORE</title></head>
<body style="margin:0;padding:0;background:#eef4fa;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#eef4fa;border-collapse:collapse;">
<tr><td align="center" style="padding:18px 8px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;border-collapse:separate;background:#ffffff;border-radius:12px;overflow:hidden;">
  <tr><td style="padding:0;font-size:0;line-height:0;"><img src="https://udecs.store/udecs-welcome-card.jpg" width="600" alt="Welcome to UDECS STORE" style="display:block;width:100%;max-width:600px;height:auto;border:0;outline:none;text-decoration:none;"></td></tr>
  <tr><td style="padding:22px 22px 8px 22px;">
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;"><tr><td style="width:52px;height:4px;background:#d2622a;font-size:0;line-height:0;">&nbsp;</td></tr></table>
    <div style="font-family:Arial,Helvetica,sans-serif;font-size:19px;line-height:25px;font-weight:bold;color:#1f3a5f;padding-top:14px;">Welcome, ${n}</div>
    <div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:21px;color:#41556e;padding-top:10px;">Your UDECS STORE account is ready. Order updates and delivery alerts will arrive on WhatsApp. Your saved details come back the next time you sign in.</div>
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;margin-top:16px;"><tr>
      <td align="center" bgcolor="#d2622a" style="background:#d2622a;border-radius:8px;padding:11px 22px;">
        <a href="https://udecs.store" target="_blank" style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:18px;font-weight:bold;color:#ffffff;text-decoration:none;display:inline-block;">Shop Now</a>
      </td>
    </tr></table>
  </td></tr>
  <tr><td style="padding:6px 22px 22px 22px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;"><tr><td style="border-top:1px solid #e3eaf2;font-size:0;line-height:0;padding-top:18px;">&nbsp;</td></tr></table>
    <div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:20px;font-weight:bold;color:#1f3a5f;padding-top:10px;">udecs.store</div>
    <div style="font-family:Arial,Helvetica,sans-serif;font-size:10px;line-height:14px;letter-spacing:1px;color:#8a9cb2;padding-top:10px;">CUSTOMER SUPPORT</div>
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;"><tr>
      <td valign="middle" style="padding:3px 5px 0 0;"><img src="https://udecs.store/udecs-wa-mark.png" width="14" height="14" alt="WhatsApp" style="display:block;border:0;"></td>
      <td valign="middle" style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:19px;color:#26384f;padding-top:3px;">+91 98454 85437</td>
    </tr></table>
    <div style="font-family:Arial,Helvetica,sans-serif;font-size:10px;line-height:14px;letter-spacing:1px;color:#8a9cb2;padding-top:9px;">ORDERS &amp; LOGIN OTP</div>
    <div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:19px;color:#26384f;padding-top:3px;">+91 86605 80564</div>
    <div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:19px;color:#26384f;padding-top:9px;">udecs.store@gmail.com</div>
  </td></tr>
</table>
<div style="font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:16px;color:#8a9cb2;padding-top:12px;">UDECS STORE, udecs.store</div>
</td></tr>
</table>
</body></html>`;
}
__name(emWelcomeHtml, "emWelcomeHtml");
__name2(emWelcomeHtml, "emWelcomeHtml");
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
__name2(emHtml, "emHtml");
function emCodeText(code) {
  return "Your UDECS verification code is " + code + ".\n\nEnter it on udecs.store to finish signing in. The code expires in 10 minutes.\n\nShop on udecs.store: https://udecs.store\n\nIf you did not ask for this code, ignore this email. Nobody can use it without your email.\n\nUDECS\nCustomer support: +91 98454 85437\nOrders and login OTP: +91 86605 80564\nudecs.store@gmail.com";
}
__name(emCodeText, "emCodeText");
__name2(emCodeText, "emCodeText");
async function emEnsureUser(env, key, email, fetcher = fetch) {
  const adminToken = await waAdminToken(key, fetcher);
  const existing = await waLookupUser(env, adminToken, { email: [email] }, fetcher);
  if (existing?.localId) {
    if (existing.disabled === true)
      throw Error("ACCOUNT_DISABLED");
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
    if (!again?.localId)
      throw Error("USER_CREATE_FAILED");
    return { localId: again.localId, created: false };
  }
  await fetcher(`https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(env.FIREBASE_PROJECT_ID)}/accounts:update`, { method: "POST", headers: { Authorization: "Bearer " + adminToken, "Content-Type": "application/json" }, body: JSON.stringify({ localId, emailVerified: true }) });
  return { localId, created: true };
}
__name(emEnsureUser, "emEnsureUser");
__name2(emEnsureUser, "emEnsureUser");
async function pinHash(env, uid, pin) {
  return waHmac(env.WA_OTP_PEPPER, "pin:" + uid + ":" + pin);
}
__name(pinHash, "pinHash");
__name2(pinHash, "pinHash");
function pinTooEasy(pin) {
  if (!/^[0-9]{4}$/.test(pin))
    return true;
  if (/^([0-9])\1{3}$/.test(pin))
    return true;
  const seq = "0123456789";
  if (seq.includes(pin) || seq.split("").reverse().join("").includes(pin))
    return true;
  return ["1122", "1212", "2121", "1990", "1991", "1992", "1993", "1994", "1995", "1996", "1997", "1998", "1999", "2000", "1000", "1010", "0101"].includes(pin);
}
__name(pinTooEasy, "pinTooEasy");
__name2(pinTooEasy, "pinTooEasy");
var CATALOG_CHUNK_COUNT = 16;
var CATALOG_INDEX_COLLECTION = "catalogSearchChunks";
var CATALOG_INDEX_VERSION = 1;
function catalogChunkId(id) {
  let hash = 2166136261;
  for (const c of String(id))
    hash = Math.imul(hash ^ c.charCodeAt(0), 16777619) >>> 0;
  return String(hash % CATALOG_CHUNK_COUNT).padStart(2, "0");
}
__name(catalogChunkId, "catalogChunkId");
function catalogEntry(id, product) {
  if (!product || product.hidden === true || product.gatewayVerification === true)
    return null;
  return { id, name: String(product.name || ""), nameBn: String(product.nameBn || product.name || ""), sku: String(product.sku || ""), category: String(product.category || ""), hsn: String(product.hsn || ""), supplier: String(product.supplier || "") };
}
__name(catalogEntry, "catalogEntry");
function catalogNextChunk(before, id, product) {
  if (!before || before.version !== CATALOG_INDEX_VERSION || !Array.isArray(before.entries))
    throw Error("INDEX_NOT_INITIALIZED");
  const entry = catalogEntry(id, product);
  const entries = before.entries.filter((e) => e && e.id !== id);
  if (entry)
    entries.push(entry);
  entries.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const next = { version: CATALOG_INDEX_VERSION, entries };
  if (new TextEncoder().encode(JSON.stringify(next)).length > 7e5)
    throw Error("INDEX_CHUNK_FULL");
  return next;
}
__name(catalogNextChunk, "catalogNextChunk");
async function prepareCatalogIndex(tx, id, before, after) {
  if (JSON.stringify(catalogEntry(id, before)) === JSON.stringify(catalogEntry(id, after)))
    return () => {
    };
  const ref = db.collection(CATALOG_INDEX_COLLECTION).doc(catalogChunkId(id));
  const snap = await tx.get(ref);
  const next = catalogNextChunk(snap.exists ? snap.data() : null, id, after);
  return () => tx.set(ref, next);
}
__name(prepareCatalogIndex, "prepareCatalogIndex");
async function dbRead(db2, ref) {
  return await db2.runTransaction(async (tx) => await tx.get(ref));
}
__name(dbRead, "dbRead");
__name2(dbRead, "dbRead");
async function pinHas(env, uid, fetcher = fetch) {
  if (!uid)
    return false;
  const db2 = restDb(env.FIREBASE_PROJECT_ID, await sharedServerToken(env, fetcher), fetcher);
  const doc = await dbRead(db2, db2.collection("custPin").doc(uid));
  if (!doc.exists)
    return false;
  const d = doc.data() || {};
  return typeof d.hash === "string" && d.hash.length > 20;
}
__name(pinHas, "pinHas");
__name2(pinHas, "pinHas");
async function emAuthRoute(path, request, env, reply, fetcher = fetch) {
  if (request.method !== "POST")
    return reply(405, { error: "Method not allowed" });
  if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json")
    return reply(400, { error: "JSON required" });
  const raw = await request.text();
  if (raw.length > 1024)
    return reply(413, { error: "Request too large" });
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return reply(400, { error: "Invalid request" });
  }
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const limiter = env.RATE_LIMITER.get(env.RATE_LIMITER.idFromName("emauth:" + ip));
  if (!(await limiter.fetch("https://limit/consume", { method: "POST" })).ok)
    return reply(429, { error: "Too many attempts. Wait a minute and try again." });
  if (!env.WA_OTP_PEPPER)
    return reply(503, { error: "Sign-in is not set up yet." });
  const key = JSON.parse(env.ORDER_SERVICE_ACCOUNT);
  if (key.project_id !== env.FIREBASE_PROJECT_ID)
    return reply(503, { error: "Sign-in is not available right now." });
  const db2 = restDb(env.FIREBASE_PROJECT_ID, await sharedServerToken(env, fetcher), fetcher);
  const now = Date.now();
  const istDay = new Date(now + 198e5).toISOString().slice(0, 10);
  if (path === "/api/auth/em-otp/start") {
    const email = emNormalize(body?.email);
    if (!email)
      return reply(400, { error: "Enter your email address." });
    const startPhone = waPhone(body?.phone), startName = String(body?.name == null ? "" : body.name).trim().slice(0, 60);
    const code = waCode();
    const otpRef = db2.collection("emOtp").doc(emKey(email)), monthRef = db2.collection("emOtpBudget").doc(istDay.slice(0, 7));
    let blocked = "", prevSent = 0, prevDayCount = 0;
    await db2.runTransaction(async (tx) => {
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
      if (startPhone)
        record.phone = startPhone.e164;
      if (startName)
        record.name = startName;
      if (cur.exists)
        tx.update(otpRef, record);
      else
        tx.create(otpRef, record);
      const stamp = new Date(now).toISOString();
      if (budget.exists)
        tx.update(monthRef, { sent: sent + 1, updatedAt: stamp });
      else
        tx.create(monthRef, { sent: 1, updatedAt: stamp });
    });
    if (blocked === "cooldown")
      return reply(429, { error: "A code was just emailed. Wait a minute before asking again." });
    if (blocked === "daily")
      return reply(429, { error: "Too many codes for this email today. Try again tomorrow." });
    if (blocked === "cap")
      return reply(429, { error: "Email codes are used up for today. Use the WhatsApp code instead." });
    try {
      await emSendRaw(env, email, EMAIL_OTP_CONFIG.subject, emCodeText(code), emHtml(code), fetcher);
    } catch (e) {
      try {
        await db2.runTransaction(async (tx) => {
          tx.update(otpRef, { hash: "", exp: 0, attempts: 0, lastSentAt: 0, dayKey: istDay, dayCount: prevDayCount, used: true });
          tx.update(monthRef, { sent: prevSent, updatedAt: new Date(now).toISOString() });
        });
      } catch {
      }
      if (String(e?.message) === "EMAIL_NOT_CONFIGURED" || [401, 403, 404, 422].includes(Number(e?.providerStatus)))
        return reply(503, { error: "Email codes are not switched on yet. Use the WhatsApp code instead." });
      return reply(502, { error: "We could not email the code just now. Try again in a moment, or use the WhatsApp code." });
    }
    return reply(200, { ok: true, email, expiresInSeconds: EMAIL_OTP_CONFIG.ttlMs / 1e3 });
  }
  if (path === "/api/auth/em-otp/verify") {
    const email = emNormalize(body?.email);
    if (!email)
      return reply(400, { error: "Enter your email address." });
    const code = String(body?.code == null ? "" : body.code).trim();
    if (!/^[0-9]{6}$/.test(code))
      return reply(400, { error: "Enter the 6-digit code." });
    const otpRef = db2.collection("emOtp").doc(emKey(email));
    const hash = await waHmac(env.WA_OTP_PEPPER, email + ":" + code);
    let problem = "", otpPhone = "", otpName = "";
    await db2.runTransaction(async (tx) => {
      const cur = await tx.get(otpRef);
      if (!cur.exists) {
        problem = "expired";
        return;
      }
      const d = cur.data();
      if (typeof d.phone === "string")
        otpPhone = d.phone;
      if (typeof d.name === "string")
        otpName = d.name;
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
    if (problem === "expired")
      return reply(401, { error: "That code has expired. Ask for a new one." });
    if (problem === "used")
      return reply(409, { error: "That code was already used. Ask for a new one." });
    if (problem === "attempts")
      return reply(429, { error: "Too many wrong codes. Ask for a new one." });
    if (problem === "mismatch")
      return reply(401, { error: "That code did not match. Check the email and try again." });
    const ensured = await emEnsureUser(env, key, email, fetcher);
    const issued = Math.floor(now / 1e3);
    const token = await waSignedJwt({ iss: key.client_email, sub: key.client_email, aud: "https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit", iat: issued, exp: issued + 3600, uid: ensured.localId, email }, key);
    const hasPin = await pinHas(env, ensured.localId, fetcher).catch(() => false);
    if (ensured.created) {
      await welcomeStart(env, db2, { uid: ensured.localId, email, name: otpName || emGreetName(email), phone: otpPhone, source: "em-otp" }, fetcher);
    }
    return reply(200, { token, email, isNew: ensured.created, hasPin });
  }
  if (path === "/api/auth/pin/status") {
    const auth = request.headers.get("Authorization") || "";
    const idToken = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
    if (!idToken)
      return reply(401, { error: "Sign in first." });
    let who;
    try {
      who = await principal(idToken, env, fetcher);
    } catch {
      return reply(401, { error: "Sign in again to check your PIN." });
    }
    const hasPin = await pinHas(env, who.uid, fetcher).catch(() => false);
    return reply(200, { hasPin });
  }
  if (path === "/api/auth/pin/set") {
    const auth = request.headers.get("Authorization") || "";
    const idToken = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
    if (!idToken)
      return reply(401, { error: "Sign in first." });
    let who;
    try {
      who = await principal(idToken, env, fetcher);
    } catch {
      return reply(401, { error: "Sign in again to set your PIN." });
    }
    const pin = String(body?.pin == null ? "" : body.pin).trim();
    if (!/^[0-9]{4}$/.test(pin))
      return reply(400, { error: "Choose a 4-digit PIN." });
    if (pinTooEasy(pin))
      return reply(400, { error: "That PIN is too easy to guess. Choose four digits that are not repeated or in a row." });
    const hash = await pinHash(env, who.uid, pin);
    const deviceId = String(body?.deviceId || "").trim().slice(0, 100);
    const deviceHash = deviceId ? await waHmac(env.WA_OTP_PEPPER, "device:" + deviceId) : "";
    const ref = db2.collection("custPin").doc(who.uid);
    await db2.runTransaction(async (tx) => {
      const cur = await tx.get(ref);
      const prevDevices = cur.exists && Array.isArray(cur.data()?.devices) ? cur.data().devices.filter((x) => typeof x === "string") : [];
      const devices = deviceHash ? [.../* @__PURE__ */ new Set([...prevDevices, deviceHash])].slice(-5) : prevDevices;
      const record = { hash, setAt: now, attempts: 0, fails: 0, lockUntil: 0, lockLevel: 0, notified: false, updatedAt: new Date(now).toISOString(), devices };
      if (cur.exists)
        tx.update(ref, record);
      else
        tx.create(ref, record);
    });
    return reply(200, { ok: true, deviceBound: !!deviceHash });
  }
  if (path === "/api/auth/pin/bind") {
    const auth = request.headers.get("Authorization") || "";
    const idToken = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
    if (!idToken)
      return reply(401, { error: "Sign in first." });
    let who;
    try {
      who = await principal(idToken, env, fetcher);
    } catch {
      return reply(401, { error: "Sign in again to set up this device." });
    }
    const deviceId = String(body?.deviceId || "").trim().slice(0, 100);
    if (!deviceId)
      return reply(400, { error: "Device could not be identified." });
    const deviceHash = await waHmac(env.WA_OTP_PEPPER, "device:" + deviceId);
    const ref = db2.collection("custPin").doc(who.uid);
    let bound = false;
    await db2.runTransaction(async (tx) => {
      const cur = await tx.get(ref);
      if (!cur.exists)
        return;
      const prevDevices = Array.isArray(cur.data()?.devices) ? cur.data().devices.filter((x) => typeof x === "string") : [];
      const devices = [.../* @__PURE__ */ new Set([...prevDevices, deviceHash])].slice(-5);
      tx.update(ref, { devices, updatedAt: new Date(now).toISOString() });
      bound = true;
    });
    return reply(200, { ok: true, bound });
  }
  if (path === "/api/auth/pin/login") {
    const pin = String(body?.pin == null ? "" : body.pin).trim();
    const email = body?.email ? emNormalize(body.email) : null;
    const phoneRaw = body?.phone ? String(body.phone).trim() : "";
    const phone = phoneRaw ? waPhone(phoneRaw) : null;
    if (!/^[0-9]{4}$/.test(pin))
      return reply(400, { error: "Enter your 4-digit PIN." });
    if (!email && !phoneRaw)
      return reply(400, { error: "Enter your mobile number or email." });
    if (phoneRaw && !phone)
      return reply(400, { error: "Enter an Indian mobile number with +91." });
    const adminToken = await waAdminToken(key, fetcher);
    const lookup = email ? { email: [email] } : { phoneNumber: [phone.e164] };
    const user = await waLookupUser(env, adminToken, lookup, fetcher);
    if (!user?.localId)
      return reply(401, { error: 'PIN did not match. Try again, or use "Forgot PIN? Reset it" on the PIN screen.' });
    if (user.disabled === true)
      return reply(403, { error: "This account is closed. Contact support." });
    const uid = user.localId;
    const idLimiter = env.RATE_LIMITER.get(env.RATE_LIMITER.idFromName("pin:" + uid));
    if (!(await idLimiter.fetch("https://limit/consume", { method: "POST" })).ok)
      return reply(429, { error: "Too many PIN tries. Wait a few minutes." });
    const ref = db2.collection("custPin").doc(uid);
    let problem = "", waitMin = 0, lockNotice = false;
    const hash = await pinHash(env, uid, pin);
    const deviceId = String(body?.deviceId || "").trim().slice(0, 100);
    const deviceHash = deviceId ? await waHmac(env.WA_OTP_PEPPER, "device:" + deviceId) : "";
    await db2.runTransaction(async (tx) => {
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
        const devs = Array.isArray(d.devices) ? d.devices.filter((x) => typeof x === "string") : [];
        if (deviceHash && devs.length && !devs.includes(deviceHash)) {
          problem = "device";
          return;
        }
        const nextDevices = deviceHash ? [.../* @__PURE__ */ new Set([...devs, deviceHash])].slice(-5) : devs;
        tx.update(ref, { attempts: 0, fails: 0, lockUntil: 0, lockLevel: 0, notified: false, lastOkAt: now, devices: nextDevices });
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
    if (problem === "device")
      return reply(403, { error: "This device is not set up for PIN sign-in. Sign in once with your email and password on this device." });
    if (problem === "nopin")
      return reply(409, { error: "No PIN is set on this account. Sign in with your User ID and password to set a new PIN." });
    if (problem === "locked")
      return reply(429, { error: "Too many wrong PIN attempts. Try again in " + waitMin + ' minute(s), or use "Forgot PIN? Reset it".' });
    if (problem === "killed")
      return reply(429, { error: "Too many wrong PIN attempts, so the PIN was switched off. Sign in with your User ID and password to set a new PIN." });
    if (problem === "mismatch") {
      if (lockNotice) {
        try {
          const to = email || user.email || "";
          if (to)
            await emSendRaw(env, to, "UDECS: someone tried your PIN", "Someone entered the wrong PIN three times on your UDECS account.\n\nIf that was you, ignore this. If it was not, log in with a WhatsApp or email OTP and set a new PIN.\n\nUDECS\nCustomer support: +91 98454 85437", null, fetcher);
        } catch {
        }
      }
      return reply(401, { error: 'PIN did not match. Try again, or use "Forgot PIN? Reset it" on the PIN screen.' });
    }
    const issued = Math.floor(now / 1e3);
    const token = await waSignedJwt({ iss: key.client_email, sub: key.client_email, aud: "https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit", iat: issued, exp: issued + 3600, uid, ...phone ? { wa_phone: phone.e164 } : {}, ...email ? { email } : {} }, key);
    return reply(200, { token, uid, hasPin: true });
  }
  if (path === "/api/auth/welcome/claim") {
    const auth = request.headers.get("Authorization") || "";
    const idToken = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
    if (!idToken)
      return reply(401, { error: "Sign in first." });
    let who;
    try {
      who = await principal(idToken, env, fetcher);
    } catch {
      return reply(401, { error: "Sign in again." });
    }
    const adminToken = await waAdminToken(key, fetcher);
    const user = await waLookupUser(env, adminToken, { localId: [who.uid] }, fetcher).catch(() => null);
    if (!user?.localId)
      return reply(401, { error: "Sign in again." });
    const born = Number(user.createdAt) || 0;
    if (!born || now - born > 864e5)
      return reply(200, { ok: true, welcome: "not_new" });
    const claimPhone = who.phone || "";
    await welcomeStart(env, db2, { uid: who.uid, email: who.email || "", name: emGreetName(who.email || ""), phone: claimPhone, source: "claim" }, fetcher);
    return reply(200, { ok: true, welcome: "queued" });
  }
  return reply(404, { error: "Not found" });
}
__name(emAuthRoute, "emAuthRoute");
__name2(emAuthRoute, "emAuthRoute");
async function principal(token, env, fetcher = fetch) {
  if (!token)
    throw Error("SIGN_IN");
  let claims;
  try {
    claims = JSON.parse(atob(token.split(".")[1].replaceAll("-", "+").replaceAll("_", "/")));
  } catch {
    throw Error("SIGN_IN");
  }
  if (!["google.com", "password", "custom", "phone"].includes(claims.firebase?.sign_in_provider) || claims.aud !== env.FIREBASE_PROJECT_ID || claims.iss !== `https://securetoken.google.com/${env.FIREBASE_PROJECT_ID}` || claims.exp <= Date.now() / 1e3)
    throw Error("SIGN_IN");
  const r = await fetcher(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(env.FIREBASE_WEB_API_KEY)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken: token }) });
  if (!r.ok)
    throw Error("SIGN_IN");
  const j = await r.json(), u = j.users?.[0];
  if (!u?.localId || u.localId !== claims.sub || u.disabled)
    throw Error("SIGN_IN");
  const providers = Array.isArray(u.providerUserInfo) ? u.providerUserInfo.map((p) => p?.providerId) : [];
  const emailOk = !!(u.emailVerified && u.email && providers.some((p) => ["google.com", "password"].includes(p)));
  const phoneOk = !!(u.phoneNumber && providers.some((p) => ["custom", "phone"].includes(p)));
  if (!emailOk && !phoneOk)
    throw Error("SIGN_IN");
  return { uid: u.localId, email: emailOk ? u.email : phoneOk ? u.email || null : null, emailVerified: emailOk, phone: phoneOk ? u.phoneNumber : null };
}
__name(principal, "principal");
__name2(principal, "principal");
var PUBLIC_CARD_FIELDS = ["name", "nameBn", "sku", "category", "hsn", "supplier", "price", "wholesalePrice", "minWholesaleQty", "stock", "stockManaged", "minStockAlert", "listingType", "featured", "quantityStep", "minimumOrderQty", "weightKg", "supplierInStock", "rating", "reviewsCount", "updatedAt", "gstRate", "gstExtra", "hidden", "gatewayVerification", "thumbUrl", "photos"];
function publicJson(status, body, cacheSeconds) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": cacheSeconds ? `public, max-age=${cacheSeconds}, stale-while-revalidate=${cacheSeconds * 4}` : "no-store"
    }
  });
}
__name(publicJson, "publicJson");
function publicCard(p) {
  if (!p || p.hidden === true || p.gatewayVerification === true)
    return null;
  const num = /* @__PURE__ */ __name((v) => Number.isFinite(Number(v)) ? Number(v) : 0, "num");
  return {
    id: String(p.id || ""),
    name: String(p.name || ""),
    nameBn: String(p.nameBn || p.name || ""),
    sku: String(p.sku || ""),
    category: String(p.category || ""),
    hsn: String(p.hsn || ""),
    supplier: String(p.supplier || ""),
    price: num(p.price),
    wholesalePrice: num(p.wholesalePrice),
    minWholesaleQty: num(p.minWholesaleQty),
    stock: num(p.stock),
    stockManaged: p.stockManaged === true,
    minStockAlert: num(p.minStockAlert),
    listingType: String(p.listingType || ""),
    featured: p.featured === true,
    quantityStep: num(p.quantityStep) || 1,
    minimumOrderQty: num(p.minimumOrderQty) || 1,
    weightKg: num(p.weightKg),
    supplierInStock: p.supplierInStock !== false,
    rating: num(p.rating),
    reviewsCount: num(p.reviewsCount),
    updatedAt: String(p.updatedAt || ""),
    gstRate: num(p.gstRate),
    gstExtra: p.gstExtra === true,
    image: "/api/public/product-image?id=" + encodeURIComponent(String(p.id || "")),
    thumbUrl: String(p.thumbUrl || "")
  };
}
__name(publicCard, "publicCard");
async function publicDb(env, dbFactory, fetcher) {
  return dbFactory(env.FIREBASE_PROJECT_ID, await sharedServerToken(env, fetcher), fetcher);
}
__name(publicDb, "publicDb");
async function cachedPublic(request, cacheSeconds, build) {
  const cache = typeof caches !== "undefined" && caches.default ? caches.default : null;
  const key = new Request(request.url, { method: "GET" });
  if (cache) {
    try {
      const hit = await cache.match(key);
      if (hit)
        return hit;
    } catch {
    }
  }
  const res = await build();
  if (cache && res.status === 200) {
    try {
      await cache.put(key, res.clone());
    } catch {
    }
  }
  return res;
}
__name(cachedPublic, "cachedPublic");
async function buildPublicCatalog(env, dbFactory, fetcher) {
  const db2 = await publicDb(env, dbFactory, fetcher);
  const rows = [];
  let afterId = null;
  for (let page = 0; page < 6; page++) {
    const batch = await db2.productsCardPage(PUBLIC_CARD_FIELDS, 1600, afterId);
    if (!batch.length)
      break;
    rows.push(...batch);
    afterId = batch[batch.length - 1].id;
    if (batch.length < 1600)
      break;
  }
  const products = rows.map(publicCard).filter(Boolean);
  return publicJson(200, { version: 1, count: products.length, generatedAt: (/* @__PURE__ */ new Date()).toISOString(), products }, 300);
}
__name(buildPublicCatalog, "buildPublicCatalog");
var PUBLIC_CATALOG_KV_KEY = "pub:catalog:v1";
var PUBLIC_CATALOG_KV_TTL = 21600; // 6h: one rebuild = 1,119 Firestore reads, so 2h cost ~13.4k reads/day
var PUBLIC_CATALOG_BUILT_AT_KEY = "pub:catalog:builtAt";
async function purgePublicCatalog(env) {
  try {
    if (!env.MYSA_KV)
      return false;
    await env.MYSA_KV.delete(PUBLIC_CATALOG_KV_KEY);
    await env.MYSA_KV.delete(PUBLIC_CATALOG_BUILT_AT_KEY);
    return true;
  } catch {
    return false;
  }
}
__name(purgePublicCatalog, "purgePublicCatalog");
async function buildPublicCatalogCached(env, dbFactory, fetcher) {
  try {
    if (env.MYSA_KV) {
      const hit = await env.MYSA_KV.get(PUBLIC_CATALOG_KV_KEY);
      if (hit) {
        let fresh = true;
        try {
          const builtAt = Number(await env.MYSA_KV.get(PUBLIC_CATALOG_BUILT_AT_KEY) || 0);
          if (builtAt && Date.now() - builtAt > PUBLIC_CATALOG_KV_TTL * 1e3)
            fresh = false;
        } catch {
        }
        if (fresh)
          return new Response(hit, { status: 200, headers: {
            "Access-Control-Allow-Origin": "*",
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "public, max-age=300, stale-while-revalidate=1200",
            "X-Catalog-Source": "kv"
          } });
      }
    }
  } catch {
  }
  const res = await buildPublicCatalog(env, dbFactory, fetcher);
  if (res.status === 200) {
    try {
      res.headers.set("X-Catalog-Source", "built");
    } catch {
    }
    try {
      if (env.MYSA_KV) {
        const body = await res.clone().text();
        await env.MYSA_KV.put(PUBLIC_CATALOG_KV_KEY, body, { expirationTtl: PUBLIC_CATALOG_KV_TTL });
        await env.MYSA_KV.put(PUBLIC_CATALOG_BUILT_AT_KEY, String(Date.now()), { expirationTtl: PUBLIC_CATALOG_KV_TTL });
      }
    } catch {
    }
  }
  return res;
}
__name(buildPublicCatalogCached, "buildPublicCatalogCached");
var PUBLIC_SEO_KV_KEY = "pub:seo:v1";
var SEO_PAGE_IDS = ["home", "shop", "b2b", "product"];
async function buildPublicSeo(env, dbFactory, fetcher) {
  try {
    if (env.MYSA_KV) {
      const hit = await env.MYSA_KV.get(PUBLIC_SEO_KV_KEY);
      if (hit)
        return publicJson(200, { seo: JSON.parse(hit) }, 60);
    }
  } catch {
  }
  const db2 = await publicDb(env, dbFactory, fetcher);
  const snap = await db2.read("seoPages", "site");
  if (!snap.exists)
    return publicJson(200, { seo: {} }, 60);
  const d = snap.data() || {};
  const seo = {};
  for (const id of SEO_PAGE_IDS) {
    const page = d[id];
    if (page && typeof page === "object") {
      seo[id] = {
        title: String(page.title || "").slice(0, 200),
        description: String(page.description || "").slice(0, 400)
      };
    }
  }
  try {
    if (env.MYSA_KV && Object.keys(seo).length)
      await env.MYSA_KV.put(PUBLIC_SEO_KV_KEY, JSON.stringify(seo), { expirationTtl: 2592e3 });
  } catch {
  }
  return publicJson(200, { seo }, 60);
}
__name(buildPublicSeo, "buildPublicSeo");
var BANNER_SLOTS = ["hero-1", "hero-2", "hero-3"];
async function buildPublicBanners(env) {
  const banners = {};
  if (!env.MYSA_KV)
    return publicJson(200, { banners }, 30);
  for (const slot of BANNER_SLOTS) {
    try {
      const head = await env.MYSA_KV.get("banner:" + slot, { type: "arrayBuffer" });
      if (head && head.byteLength)
        banners[slot] = "/api/public/banner-image?slot=" + slot;
    } catch {
    }
  }
  return publicJson(200, { banners }, 30);
}
__name(buildPublicBanners, "buildPublicBanners");
var POLICY_IDS = ["shipping", "returns", "terms", "payment"];
var PUBLIC_POLICY_KV_PREFIX = "pub:policy:v1:";
async function buildPublicPolicy(env, dbFactory, fetcher, id) {
  if (!POLICY_IDS.includes(id))
    return publicJson(400, { error: "Invalid policy" });
  try {
    if (env.MYSA_KV) {
      const hit = await env.MYSA_KV.get(PUBLIC_POLICY_KV_PREFIX + id);
      if (hit)
        return publicJson(200, { policy: JSON.parse(hit) }, 60);
    }
  } catch {
  }
  const db2 = await publicDb(env, dbFactory, fetcher);
  const snap = await db2.read("policyPages", id);
  if (!snap.exists)
    return publicJson(404, { error: "Policy not found" });
  const d = snap.data() || {};
  const page = { id, title: String(d.title || "").slice(0, 160), body: String(d.body || ""), updatedAt: String(d.updatedAt || "") };
  try {
    if (env.MYSA_KV && page.body)
      await env.MYSA_KV.put(PUBLIC_POLICY_KV_PREFIX + id, JSON.stringify(page), { expirationTtl: 2592e3 });
  } catch {
  }
  return publicJson(200, { policy: page }, 60);
}
__name(buildPublicPolicy, "buildPublicPolicy");
async function buildPublicProduct(env, dbFactory, fetcher, id) {
  if (!/^[A-Za-z0-9_.:@-]{1,160}$/.test(id))
    return publicJson(400, { error: "Invalid product" });
  const db2 = await publicDb(env, dbFactory, fetcher);
  const doc = await db2.read("products", id);
  if (!doc.exists)
    return publicJson(404, { error: "Product not found" });
  const d = doc.data() || {};
  if (d.hidden === true || d.gatewayVerification === true)
    return publicJson(404, { error: "Product not found" });
  const out = { ...d, id };
  const inline = /* @__PURE__ */ __name((v) => typeof v === "string" && v.startsWith("data:"), "inline");
  const photos = [d.imageUrl, ...Array.isArray(d.photos) ? d.photos : []].filter((x) => typeof x === "string" && x);
  out.photos = photos.map((x, i) => inline(x) ? "/api/public/product-image?id=" + encodeURIComponent(id) + "&i=" + i : x);
  out.image = out.photos[0] || "";
  delete out.imageUrl;
  return publicJson(200, { product: out }, 60);
}
__name(buildPublicProduct, "buildPublicProduct");
async function buildPublicProductImage(env, dbFactory, fetcher, url) {
  const id = String(url.searchParams.get("id") || "").slice(0, 160);
  const index = Math.max(0, Math.min(9, Number(url.searchParams.get("i") || 0) || 0));
  if (!/^[A-Za-z0-9_.:@-]{1,160}$/.test(id))
    return publicJson(400, { error: "Invalid product" });
  const db2 = await publicDb(env, dbFactory, fetcher);
  const doc = await db2.read("products", id);
  if (!doc.exists)
    return publicJson(404, { error: "Product not found" });
  const d = doc.data() || {};
  if (d.hidden === true || d.gatewayVerification === true)
    return publicJson(404, { error: "Product not found" });
  const wantThumb = url.searchParams.get("kind") === "thumb";
  if (env.MYSA_KV) {
    try {
      const got = await env.MYSA_KV.getWithMetadata("photo:" + id + ":" + (wantThumb ? "t" + index : String(index)), { type: "arrayBuffer" });
      const hd = got && got.value;
      const ct = got && got.metadata && typeof got.metadata.ct === "string" && /^image\/(jpeg|png|webp)$/.test(got.metadata.ct) ? got.metadata.ct : "image/jpeg";
      if (hd && hd.byteLength) {
        return new Response(hd, { status: 200, headers: {
          "Content-Type": ct,
          "Cache-Control": "public, max-age=31536000, immutable",
          "Access-Control-Allow-Origin": "*",
          "Content-Length": String(hd.byteLength),
          "X-Photo-Source": wantThumb ? "thumb" : "master"
        } });
      }
    } catch {
    }
  }
  const list = [d.imageUrl, ...Array.isArray(d.photos) ? d.photos : []].filter((x) => typeof x === "string" && x);
  const raw = list[index] || list[0] || "";
  if (/^https?:\/\//i.test(raw)) {
    return new Response(null, { status: 302, headers: { Location: raw, "Cache-Control": "public, max-age=86400", "Access-Control-Allow-Origin": "*" } });
  }
  const m = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(raw);
  if (!m)
    return publicJson(404, { error: "No image" });
  let bytes;
  try {
    bytes = Uint8Array.from(atob(m[2].replace(/\s+/g, "")), (c) => c.charCodeAt(0));
  } catch {
    return publicJson(404, { error: "No image" });
  }
  return new Response(bytes, { status: 200, headers: { "Content-Type": m[1], "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800", "Access-Control-Allow-Origin": "*", "Content-Length": String(bytes.length) } });
}
__name(buildPublicProductImage, "buildPublicProductImage");
function router({ fetcher = fetch, dbFactory = restDb, verify = principal } = {}) {
  return { async fetch(request, env) {
    const origin = request.headers.get("Origin");
    const ALLOWED_ORIGINS = ["https://udecs.store", "https://www.udecs.store"];
    const headers = { ...(ALLOWED_ORIGINS.includes(origin) ? { "Access-Control-Allow-Origin": origin } : {}), "Vary": "Origin", "Cache-Control": "no-store", "Content-Type": "application/json" };
    const reply = /* @__PURE__ */ __name2((status, data) => new Response(JSON.stringify(data), { status, headers: status === 429 ? { ...headers, "Retry-After": String((data && Number(data.retryAfterSeconds)) || 60) } : headers }), "reply");
    if (!env.ENABLED || env.ENABLED !== "true")
      return reply(503, { error: "Order service not enabled" });
    if (!env.ORDER_SERVICE_ACCOUNT || !env.RATE_LIMITER || !env.FIREBASE_PROJECT_ID || !env.FIREBASE_WEB_API_KEY)
      return reply(503, { error: "Order service not configured" });
    const callbackPath = new URL(request.url).pathname;
    if (callbackPath === "/api/payu/return" && request.method === "POST") {
      try {
        const text2 = await request.text();
        if (text2.length > 16e3)
          throw Error("Too large");
        const p = new URLSearchParams(text2);
        for (const k of ["key", "txnid", "amount", "productinfo", "firstname", "email", "status", "hash", "udf1", "udf2", "udf3", "udf4", "udf5"])
          if (p.getAll(k).length !== 1)
            throw Error("Duplicate callback field");
        const id = p.get("udf1");
        if (!validId(id))
          throw Error("Invalid order");
        const db2 = dbFactory(env.FIREBASE_PROJECT_ID, await sharedServerToken(env), fetcher), service = paymentService(db2), o = await service.load(id), v = await verifyOrder(o, Object.fromEntries(p), fetcher);
        const paid = await service.apply(id, v);
        return new Response(paid ? "Payment verified and your order is saved. Open My Orders on udecs.store." : "Payment is not yet verified. Do not pay again. Open My Orders or contact support with your order ID.", { headers: { "Content-Type": "text/plain;charset=utf-8", "Cache-Control": "no-store" } });
      } catch {
        return new Response("Payment verification needs review. Do not pay again. Contact UDECS with your order ID.", { status: 202, headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" } });
      }
    }
    if (callbackPath === "/api/orders/udecs-pay/webhook" && request.method === "POST") {
      try {
        const raw = await request.text();
        if (raw.length > 8192)
          throw Error("Too large");
        const header = (request.headers.get("X-UDECS-Signature") || "").trim();
        const sig = /^sha256=([a-fA-F0-9]{64})$/.exec(header);
        if (!sig)
          throw Error("Missing signature");
        const secret = env.UDECS_PAY_WEBHOOK_SECRET;
        if (!secret)
          throw Error("Webhook secret not configured");
        const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
        const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(raw)));
        const hex = Array.from(mac, (x) => x.toString(16).padStart(2, "0")).join("");
        const given = sig[1].toLowerCase();
        let diff = 0;
        for (let i = 0; i < 64; i++)
          diff |= hex.charCodeAt(i) ^ given.charCodeAt(i);
        if (diff !== 0)
          throw Error("Signature mismatch");
        let body;
        try {
          body = JSON.parse(raw);
        } catch {
          throw Error("Invalid JSON");
        }
        if (body?.event !== "payment.paid")
          return reply(200, { ok: true, ignored: true });
        const hookOrderId = typeof body?.reference === "string" ? body.reference.trim() : "";
        const hookLinkId = typeof body?.linkId === "string" ? body.linkId.trim() : "";
        const hookTxnId = typeof body?.txnId === "string" ? body.txnId.trim().slice(0, 120) : "";
        if (!validId(hookOrderId) || !hookLinkId || hookLinkId.length > 200)
          throw Error("Invalid payment reference");
        if (typeof body?.currency === "string" && body.currency !== "INR")
          throw Error("Currency mismatch");
        const hookAmount = (Math.round(Number(body?.amount) * 100) / 100).toFixed(2);
        if (!/^[0-9]+\.[0-9]{2}$/.test(hookAmount))
          throw Error("Invalid amount");
        const hookDb = dbFactory(env.FIREBASE_PROJECT_ID, await sharedServerToken(env), fetcher);
        const outcome = await hookDb.runTransaction(async (tx) => {
          const ref = hookDb.collection("orders").doc(hookOrderId), d = await tx.get(ref);
          if (!d.exists)
            return { status: 404 };
          const o = d.data();
          if (o.paymentMethod !== "udecspay" || !o.udecsPayLinkId || o.udecsPayLinkId !== hookLinkId)
            return { status: 409, reason: "link" };
          if ((Math.round(Number(o.totalAmount) * 100) / 100).toFixed(2) !== hookAmount)
            return { status: 409, reason: "amount" };
          if (o.paymentStatus === "paid")
            return { status: 200, already: true, order: o };
          if (o.orderStatus === "cancelled")
            return { status: 409, reason: "cancelled" };
          const audit = hookDb.collection("payuOrderReceipts").doc("UPAY_" + hookLinkId), existing = await tx.get(audit);
          if (existing.exists)
            return { status: 200, already: true, order: o };
          const now = (/* @__PURE__ */ new Date()).toISOString();
          tx.create(audit, { orderId: hookOrderId, txnid: hookLinkId, reference: hookTxnId || hookLinkId, amount: hookAmount, state: "paid", verifiedAt: now, via: "udecspay-webhook" });
          tx.update(ref, { paymentStatus: "paid", orderStatus: o.orderStatus === "pending" ? "processing" : o.orderStatus, payuReference: hookTxnId || hookLinkId, paymentVerifiedAt: now, udecsPayTxnId: hookTxnId, udecsPayPaidAt: typeof body?.paidAt === "string" ? body.paidAt : now, udecsPayMethod: typeof body?.method === "string" ? body.method.slice(0, 40) : "", updatedAt: now });
          return { status: 200, already: false, order: { ...o, paymentStatus: "paid" } };
        });
        if (outcome.status !== 200)
          return reply(outcome.status, { ok: false, error: outcome.reason || "Order unavailable" });
        if (!outcome.already)
          await sendPaidReceipt(env, hookDb, hookOrderId, outcome.order, hookTxnId, hookAmount, fetcher);
        return reply(200, { ok: true, already: !!outcome.already });
      } catch (e) {
        console.error("UDECS_PAY_WEBHOOK_REJECTED", String(e?.message || e).slice(0, 120));
        return reply(400, { ok: false });
      }
    }
    if (!["https://udecs.store", "https://www.udecs.store"].includes(origin))
      return reply(403, { error: "Origin not allowed" });
    if (request.method === "OPTIONS")
      return new Response(null, { status: 204, headers: { ...headers, "Access-Control-Allow-Headers": "Content-Type, Authorization, Idempotency-Key", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" } });
    const authPath = new URL(request.url).pathname;
    if (authPath === "/api/auth/wa-otp/start" || authPath === "/api/auth/wa-otp/verify") {
      try {
        return await waOtpRoute(authPath, request, env, reply, fetcher);
      } catch (e) {
        console.error("WA_OTP_FAILURE", JSON.stringify({ path: authPath, code: String(e?.code || e?.message || "ERR").slice(0, 60), status: e?.metaStatus || null, metaCode: e?.metaCode || null, metaSub: e?.metaSub || null }));
        return reply(503, { error: "WhatsApp OTP is temporarily unavailable. Please use Google or email login." });
      }
    }
    if (authPath.startsWith("/api/auth/em-otp/") || authPath.startsWith("/api/auth/pin/") || authPath === "/api/auth/welcome/claim") {
      try {
        return await emAuthRoute(authPath, request, env, reply, fetcher);
      } catch (e) {
        console.error("EM_AUTH_FAILURE", JSON.stringify({ path: authPath, code: String(e?.code || e?.message || "ERR").slice(0, 400), providerStatus: e?.providerStatus || null }));
        if (String(e?.message) === "EMAIL_NOT_CONFIGURED")
          return reply(503, { error: "Email codes are not switched on yet. Use the WhatsApp code instead." });
        return reply(503, { error: "That sign-in is temporarily unavailable. Use the WhatsApp code or Google." });
      }
    }
    if (new URL(request.url).pathname === "/api/orders/track") {
      const notFound = /* @__PURE__ */ __name(() => reply(404, { error: "Order not found. Check the Order ID and registered mobile number." }), "notFound");
      try {
        if (request.method !== "POST")
          return reply(405, { error: "Method not allowed" });
        if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json")
          return reply(400, { error: "JSON required" });
        const text2 = await request.text();
        if (text2.length > 512)
          return reply(413, { error: "Request too large" });
        const ip = request.headers.get("CF-Connecting-IP") || "unknown";
        const rate = env.RATE_LIMITER.get(env.RATE_LIMITER.idFromName("track:" + ip));
        if (!(await rate.fetch("https://limit/consume", { method: "POST" })).ok)
          return reply(429, { error: "Too many requests. Wait before retrying." });
        let data;
        try {
          data = JSON.parse(text2);
        } catch {
          return notFound();
        }
        const rawId = typeof data?.orderId === "string" ? data.orderId.trim() : "";
        const orderId = rawId.replace(/^udecs-ord-/i, "UDECS-ORD-");
        const mobile = typeof data?.mobile === "string" ? data.mobile.replace(/\D/g, "").slice(-10) : "";
        if (!/^UDECS-ORD-[A-Za-z0-9-]{1,64}$/.test(orderId) || mobile.length !== 10)
          return notFound();
        const db2 = dbFactory(env.FIREBASE_PROJECT_ID, await sharedServerToken(env), fetcher);
        const found = await db2.track(orderId), o = found.exists ? found.data() : null;
        const phone = typeof o?.customerPhone === "string" ? o.customerPhone.replace(/\D/g, "").slice(-10) : "";
        if (!o || phone !== mobile)
          return notFound();
        return reply(200, { order: { orderId: found.id, orderStatus: typeof o.orderStatus === "string" && ["pending", "processing", "packed", "shipped", "delivered", "cancelled"].includes(o.orderStatus) ? o.orderStatus : "pending", courierName: typeof o.courierName === "string" ? o.courierName.slice(0, 120) : "", trackingNumber: typeof o.trackingNumber === "string" ? o.trackingNumber.slice(0, 60) : "", createdAt: typeof o.createdAt === "string" ? o.createdAt : "", updatedAt: typeof o.updatedAt === "string" ? o.updatedAt : "" } });
      } catch {
        return reply(503, { error: "Tracking temporarily unavailable. Try again shortly." });
      }
    }
    if (new URL(request.url).pathname === "/api/auth/admin/set-password") {
      const auth = request.headers.get("Authorization") || "";
      const idToken = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
      if (!idToken)
        return reply(401, { error: "Sign in as an owner first." });
      let who;
      try {
        who = await principal(idToken, env, fetcher);
      } catch {
        return reply(401, { error: "Sign in again to change a password." });
      }
      const allow = ["ecommerceunickdigital@gmail.com", "sksaharukhossain1996@gmail.com"];
      if (!allow.includes(String(who.email || "").toLowerCase()))
        return reply(403, { error: "Only an owner account can do this." });
      const payload = await request.json().catch(() => ({}));
      const target = emNormalize(String(payload?.email || ""));
      const pw = String(payload?.password == null ? "" : payload.password);
      if (!allow.includes(target))
        return reply(400, { error: "Unknown owner account." });
      if (pw.length < 10)
        return reply(400, { error: "Password too short." });
      try {
        const svcKey = JSON.parse(env.ORDER_SERVICE_ACCOUNT);
        const adminToken = await waAdminToken(svcKey, fetcher);
        const user = await waLookupUser(env, adminToken, { email: [target] }, fetcher);
        if (!user?.localId)
          return reply(404, { error: "Account not found." });
        const upd = await fetcher(`https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(env.FIREBASE_PROJECT_ID)}/accounts:update`, { method: "POST", headers: { Authorization: "Bearer " + adminToken, "Content-Type": "application/json" }, body: JSON.stringify({ localId: user.localId, password: pw, emailVerified: true }) });
        if (!upd.ok)
          return reply(400, { error: "Password update failed (" + upd.status + ")." });
        return reply(200, { ok: true, email: target });
      } catch (e) {
        console.error("ADMIN_SET_PASSWORD_FAILURE", String(e?.message || e).slice(0, 300));
        return reply(500, { error: "Password update failed on the server." });
      }
    }
    if (new URL(request.url).pathname === "/api/auth/admin/pin-reset") {
      const authHdr = request.headers.get("Authorization") || "";
      const idToken = authHdr.startsWith("Bearer ") ? authHdr.slice(7).trim() : "";
      if (!idToken)
        return reply(401, { error: "Sign in first." });
      let who;
      try {
        who = await principal(idToken, env, fetcher);
      } catch {
        return reply(401, { error: "Sign in again to reset the PIN." });
      }
      const allow = ["ecommerceunickdigital@gmail.com", "sksaharukhossain1996@gmail.com"];
      if (!allow.includes(String(who.email || "").toLowerCase()))
        return reply(403, { error: "Only an owner account can do this." });
      const payload = await request.json().catch(() => ({}));
      const wanted = emNormalize(String(payload?.email || "")) || String(who.email || "").toLowerCase();
      if (!allow.includes(wanted))
        return reply(400, { error: "Unknown owner account." });
      try {
        const db2 = restDb(env.FIREBASE_PROJECT_ID, await sharedServerToken(env, fetcher), fetcher);
        let targetUid = who.uid;
        if (wanted !== String(who.email || "").toLowerCase()) {
          const svcKey = JSON.parse(env.ORDER_SERVICE_ACCOUNT);
          const adminToken = await waAdminToken(svcKey, fetcher);
          const targetUser = await waLookupUser(env, adminToken, { email: [wanted] }, fetcher);
          if (!targetUser?.localId)
            return reply(404, { error: "Account not found." });
          targetUid = targetUser.localId;
        }
        const ref = db2.collection("custPin").doc(targetUid);
        await db2.runTransaction(async (tx) => {
          const cur = await tx.get(ref);
          if (cur.exists)
            tx.update(ref, { hash: "", pinClearedAt: (/* @__PURE__ */ new Date()).toISOString() });
        });
        const after = await dbRead(db2, ref);
        const d = after.exists ? after.data() || {} : {};
        const stillSet = typeof d.hash === "string" && d.hash.length > 20;
        return reply(200, { ok: true, cleared: true, email: wanted, hasPin: stillSet });
      } catch (e) {
        console.error("ADMIN_PIN_RESET_FAILURE", String(e?.message || e).slice(0, 200));
        return reply(503, { error: "PIN reset failed. Try again in a moment.", code: String(e?.message || "ERR").slice(0, 60) });
      }
    }
    if (new URL(request.url).pathname === "/api/auth/admin/attempt" || new URL(request.url).pathname === "/api/auth/admin/attempt-status") {
      try {
        if (request.method !== "POST")
          return reply(405, { error: "Method not allowed" });
        if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json")
          return reply(400, { error: "JSON required" });
        const text2 = await request.text();
        if (text2.length > 2e3)
          return reply(413, { error: "Request too large" });
        const ip = request.headers.get("CF-Connecting-IP") || "unknown";
        const rate = env.RATE_LIMITER.get(env.RATE_LIMITER.idFromName("adminlogin:" + ip));
        if (!(await rate.fetch("https://limit/consume", { method: "POST" })).ok)
          return reply(429, { error: "Too many requests. Try again in a few minutes." });
        const body = JSON.parse(text2 || "{}");
        const email = String(body && body.email || "").trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120)
          return reply(400, { error: "Valid email required" });
        const isStatus = new URL(request.url).pathname.endsWith("attempt-status");
        const now = Date.now(), key = await digest(email);
        const db2 = dbFactory(env.FIREBASE_PROJECT_ID, await sharedServerToken(env), fetcher);
        const ref = db2.collection("adminLoginAttempts").doc(key);
        const state = await db2.runTransaction(async (tx) => {
          const cur = await tx.get(ref);
          const d = cur.exists ? cur.data() : {};
          let fails = Number(d.fails) || 0, lockUntil = Number(d.lockUntil) || 0;
          const events = Array.isArray(d.events) ? d.events.slice(-19) : [];
          if (isStatus)
            return { fails, lockUntil };
          const ok = body && body.ok === true;
          const kind = body && body.kind === "pin" ? "pin" : "password";
          const ua = String(body && body.device || "").slice(0, 180);
          if (lockUntil > now) {
            events.push({ at: (/* @__PURE__ */ new Date(now)).toISOString(), ip, ok: false, kind, blocked: true, ua });
            if (cur.exists)
              tx.update(ref, { events });
            else
              tx.create(ref, { fails, lockUntil, events });
            return { fails, lockUntil };
          }
          if (ok) {
            fails = 0;
            lockUntil = 0;
          } else {
            fails += 1;
            if (fails >= 5) {
              lockUntil = now + 9e5;
              fails = 0;
            }
          }
          events.push({ at: (/* @__PURE__ */ new Date(now)).toISOString(), ip, ok, kind, ua });
          const record = { fails, lockUntil, events, updatedAt: (/* @__PURE__ */ new Date(now)).toISOString() };
          if (cur.exists)
            tx.update(ref, record);
          else
            tx.create(ref, record);
          return { fails, lockUntil };
        });
        return reply(200, { locked: state.lockUntil > now, lockedUntil: state.lockUntil || 0, fails: state.fails || 0 });
      } catch {
        return reply(503, { error: "Login check unavailable. Try again." });
      }
    }
    if (new URL(request.url).pathname === "/api/public/service-leads") {
      try {
        if (request.method !== "POST")
          return reply(405, { error: "Method not allowed" });
        if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json")
          return reply(400, { error: "JSON required" });
        const text2 = await request.text();
        if (text2.length > 8e3)
          return reply(413, { error: "Request too large" });
        const ip = request.headers.get("CF-Connecting-IP") || "unknown";
        const rate = env.RATE_LIMITER.get(env.RATE_LIMITER.idFromName("svc:" + ip));
        if (!(await rate.fetch("https://limit/consume", { method: "POST" })).ok)
          return reply(429, { error: "Too many requests. Please try again a little later." });
        let body;
        try {
          body = JSON.parse(text2);
        } catch {
          return reply(400, { error: "Invalid request" });
        }
        if (body && typeof body.companyWebsite === "string" && body.companyWebsite.trim())
          return reply(200, { ok: true });
        const input = cleanLeadInput(body);
        const now = (/* @__PURE__ */ new Date()).toISOString();
        const id = "web-" + crypto.randomUUID();
        const db2 = dbFactory(env.FIREBASE_PROJECT_ID, await sharedServerToken(env), fetcher);
        const ref = db2.collection("serviceLeads").doc(id);
        await db2.runTransaction(async (tx) => {
          const cur = await tx.get(ref);
          if (cur.exists)
            throw Error("Reference exists");
          tx.create(ref, { ...input, source: "customer_form", status: "New leads", statusHistory: [{ stage: "New leads", at: now, by: "customer_form" }], consent: true, createdAt: now, createdBy: "customer_form" });
        });
        return reply(200, { ok: true });
      } catch (e) {
        const msg = String(e && e.message || "");
        if (/required|valid|Choose|Check|Age|GSTIN/.test(msg))
          return reply(400, { error: msg.slice(0, 160) });
        return reply(503, { error: "The application could not be saved. Please try again or WhatsApp us." });
      }
    }
    const pubPath = new URL(request.url).pathname;
    if (pubPath.startsWith("/api/public/") && pubPath !== "/api/public/service-leads") {
      const pubUrl = new URL(request.url);
      const ip = request.headers.get("CF-Connecting-IP") || "unknown";
      const isRfq = pubPath === "/api/public/rfq";
      const limiter = env.RATE_LIMITER_PUBLIC ? env.RATE_LIMITER_PUBLIC.get(env.RATE_LIMITER_PUBLIC.idFromName("pub:" + ip)) : null;
      if (limiter) {
        try {
          const allowed = await limiter.fetch("https://limit/consume" + (isRfq ? "?max=8&window=60000" : "?max=240&window=60000"), { method: "POST" });
          if (!allowed.ok)
            return publicJson(429, { error: "Too many requests. Please try again in a minute." });
        } catch {
        }
      }
      try {
        if (isRfq) {
          if (request.method !== "POST")
            return publicJson(405, { error: "Method not allowed" });
          if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json")
            return publicJson(400, { error: "JSON required" });
          const raw = await request.text();
          if (raw.length > 16e3)
            return publicJson(413, { error: "Request too large" });
          let body;
          try {
            body = JSON.parse(raw);
          } catch {
            return publicJson(400, { error: "Invalid request" });
          }
          if (String(body && body.companyWebsite || "").trim())
            return publicJson(200, { ok: true });
          const need = /* @__PURE__ */ __name((v, min, max) => {
            const s = typeof v === "string" ? v.trim() : "";
            if (s.length < min || s.length > max)
              throw Error("INVALID");
            return s;
          }, "need");
          let input;
          try {
            input = {
              businessName: need(body.businessName, 2, 160),
              contactPerson: need(body.contactPerson, 2, 120),
              phone: need(body.phone, 7, 16),
              email: need(body.email, 5, 160),
              category: String(body.category || "").slice(0, 80),
              estVolume: String(body.estVolume || "").slice(0, 120),
              notes: String(body.notes || "").slice(0, 2e3),
              selectedProducts: (Array.isArray(body.selectedProducts) ? body.selectedProducts : []).slice(0, 100).map((x) => ({ id: String(x && x.id || "").slice(0, 120), sku: String(x && x.sku || "").slice(0, 60), name: String(x && x.name || "").slice(0, 200) }))
            };
            if (!/^\+?[0-9][0-9\s-]{6,15}$/.test(input.phone) || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(input.email))
              throw Error("INVALID");
          } catch {
            return publicJson(400, { error: "Please check the business name, phone and email." });
          }
          const db2 = await publicDb(env, dbFactory, fetcher);
          const now = (/* @__PURE__ */ new Date()).toISOString();
          const clientId = /^[A-Za-z0-9-]{6,80}$/.test(String(body.clientId || "")) ? String(body.clientId) : null;
          const id = clientId || "web-" + crypto.randomUUID();
          const ref = db2.collection("inquiries").doc(id);
          let existing = false;
          await db2.runTransaction(async (tx) => {
            const cur = await tx.get(ref);
            if (cur.exists) {
              existing = true;
              return;
            }
            tx.create(ref, { ...input, gstin: "", status: "new", createdAt: now, source: "web_rfq" });
          });
          return publicJson(existing ? 200 : 201, { ok: true, id, existing });
        }
        if (request.method !== "GET" && request.method !== "HEAD")
          return publicJson(405, { error: "Method not allowed" });
        if (pubPath === "/api/public/whatsapp-language") {
          let mode = "en";
          try {
            const snap = await dbFactory(env).collection("settings").doc("whatsappBot").get();
            const stored = snap.exists ? String(snap.data().languageMode || "en") : "en";
            if (["auto", "en", "hinglish", "hi"].includes(stored)) mode = stored;
          } catch (e) {
            console.error("WHATSAPP_LANGUAGE_READ_FAILURE", String(e && e.message || e).slice(0, 160));
          }
          return publicJson(200, { languageMode: mode });
        }
        if (pubPath.startsWith("/api/public/product-photo/")) {
          const parts = pubPath.split("/").filter(Boolean);
          const ref = parts[3] || "";
          const kind = parts[4] === "thumb" ? "thumb" : "master";
          if (!/^[A-Za-z0-9_-]{4,80}$/.test(ref))
            return publicJson(404, { error: "Not found" });
          let stored = null;
          try {
            if (env.MYSA_KV)
              stored = await env.MYSA_KV.get("photo:" + ref + ":" + kind, { type: "arrayBuffer" });
          } catch {
          }
          if (!stored)
            return publicJson(404, { error: "Not found" });
          return new Response(stored, { status: 200, headers: {
            "Content-Type": "image/jpeg",
            "Cache-Control": "public, max-age=31536000, immutable",
            "Access-Control-Allow-Origin": "*"
          } });
        }
        if (pubPath === "/api/public/catalog")
          return await cachedPublic(request, 300, () => buildPublicCatalogCached(env, dbFactory, fetcher));
        if (pubPath === "/api/public/product")
          return await cachedPublic(request, 60, () => buildPublicProduct(env, dbFactory, fetcher, String(pubUrl.searchParams.get("id") || "")));
        if (pubPath === "/api/public/product-image")
          return await cachedPublic(request, 86400, () => buildPublicProductImage(env, dbFactory, fetcher, pubUrl));
        if (pubPath === "/api/public/policy")
          return await cachedPublic(request, 60, () => buildPublicPolicy(env, dbFactory, fetcher, String(pubUrl.searchParams.get("id") || "")));
        if (pubPath === "/api/public/banners")
          return await cachedPublic(request, 30, () => buildPublicBanners(env));
        if (pubPath === "/api/public/seo")
          return await cachedPublic(request, 60, () => buildPublicSeo(env, dbFactory, fetcher));
        if (pubPath === "/api/public/banner-image") {
          const slot = String(pubUrl.searchParams.get("slot") || "");
          if (!BANNER_SLOTS.includes(slot))
            return publicJson(404, { error: "Not found" });
          let stored = null;
          try {
            if (env.MYSA_KV)
              stored = await env.MYSA_KV.get("banner:" + slot, { type: "arrayBuffer" });
          } catch {
          }
          if (!stored)
            return publicJson(404, { error: "Not found" });
          return new Response(stored, { status: 200, headers: {
            "Content-Type": "image/jpeg",
            "Cache-Control": "public, max-age=31536000, immutable",
            "Access-Control-Allow-Origin": "*"
          } });
        }
        return publicJson(404, { error: "Not found" });
      } catch (e) {
        console.error("PUBLIC_ROUTE_FAILURE", pubPath, String(e && e.message || e).slice(0, 160));
        return publicJson(503, { error: "This page is temporarily unavailable. Please try again." });
      }
    }
    try {
      const token = request.headers.get("Authorization")?.match(/^Bearer (.+)$/)?.[1], user = await verify(token, env, fetcher);
      const path = new URL(request.url).pathname;
      if (!["/api/orders/create", "/api/orders/mine", "/api/orders/recover", "/api/orders/cancel", "/api/orders/payment", "/api/orders/payment-status", "/api/orders/verification-product", "/api/orders/invoice-number", "/api/orders/pay-link", "/api/owner/order-archive", "/api/owner/service-leads", "/api/owner/service-leads/add", "/api/owner/service-leads/delete", "/api/owner/service-leads/status", "/api/owner/service-leads/publish", "/api/owner/stock-adjust", "/api/owner/product-patch", "/api/owner/customer-save", "/api/owner/customer-delete", "/api/owner/product-archive", "/api/owner/product-create", "/api/owner/product-photo", "/api/owner/order-update", "/api/owner/employee-save", "/api/owner/employee-delete", "/api/owner/expense-save", "/api/owner/expense-delete", "/api/owner/supplier-save", "/api/owner/supplier-delete", "/api/owner/account-save", "/api/owner/account-delete", "/api/owner/leads", "/api/owner/leads-save", "/api/owner/leads-delete", "/api/owner/account-txn-save", "/api/owner/account-txn-delete", "/api/owner/product-history", "/api/owner/investor-save", "/api/owner/investor-archive", "/api/owner/contact-save", "/api/owner/contact-archive", "/api/owner/gst-draft-save", "/api/owner/gst-draft-archive", "/api/owner/policy-save", "/api/owner/banner-photo", "/api/owner/banner-remove", "/api/owner/seo-save", "/api/owner/site-content-save", "/api/owner/company-save", "/api/owner/audit-log-save", "/api/owner/whatsapp-language", "/api/owner/followup-save", "/api/customer/profile-save", "/api/customer/shopping-save", "/api/customer/b2b-save", "/api/customer/b2b-close", "/api/customer/account-delete"].includes(path))
        return reply(404, { error: "Not found" });
      const rate = env.RATE_LIMITER.get(env.RATE_LIMITER.idFromName(user.uid));
      const allowed = await rate.fetch("https://limit/consume", { method: "POST" });
      if (!allowed.ok)
        return reply(429, { error: "Too many requests. Wait before retrying." });
      if (path === "/api/orders/cancel" && !["sksaharukhossain1996@gmail.com", "ecommerceunickdigital@gmail.com"].includes(user.email))
        return reply(403, { error: "Verified owner required for cancellation" });
      const serverToken = await sharedServerToken(env), db2 = dbFactory(env.FIREBASE_PROJECT_ID, serverToken, fetcher);
      if (path === "/api/orders/verification-product" && request.method === "POST") {
        if (user.uid !== "ZAN8rLkaeFNvIKz0WyAN2g2nHOJ2")
          return reply(403, { error: "Verified owner only" });
        await db2.runTransaction(async (tx) => {
          const ref = db2.collection("products").doc("UDECS_OWNER_GATEWAY_50"), old = await tx.get(ref);
          if (old.exists) {
            if (old.data().gatewayVerification !== true)
              throw Error("Product ID already exists");
            return;
          }
          tx.create(ref, { name: "Owner PayU gateway verification - NO DELIVERY", nameBn: "Owner PayU gateway verification - NO DELIVERY", nameHi: "Owner PayU gateway verification - NO DELIVERY", description: "Owner-only real-money gateway verification. INR50 total. No goods, no delivery, no tax invoice. Removed after successful payment.", descriptionBn: "Owner-only gateway verification. No delivery.", sku: "UDECS_OWNER_GATEWAY_50", category: "verification", price: 50, wholesalePrice: 50, minWholesaleQty: 1, stock: 1, stockManaged: false, minStockAlert: 0, gstRate: 0, gstExtra: false, hsn: "", featured: false, hidden: false, gatewayVerification: true, imageIcon: "i-box", imageUrl: "", rating: 0, reviewsCount: 0, ownerApprovalRef: "wamid.HBgMOTE3MzE5MTkwNTE0FQIAEhggQUNBOEIyQzM0QzYwRDhCNDg1RDUyNjJCRUY4NjhFQzkA", createdAt: (/* @__PURE__ */ new Date()).toISOString() });
        });
        return reply(200, { productId: "UDECS_OWNER_GATEWAY_50" });
      }
      if (path === "/api/orders/payment" && request.method === "GET") {
        if (env.CUSTOMER_PAYU_ENABLED !== "true")
          return reply(503, { error: "Customer PayU temporarily unavailable" });
        const o = await paymentService(db2).load(new URL(request.url).searchParams.get("orderId"), user);
        return reply(200, { order: o });
      }
      if (path === "/api/orders/payment-status" && request.method === "POST") {
        const b = await request.json(), o = await loadOrderAny(db2, b.orderId, user);
        if (o.paymentMethod === "udecspay") {
          const v2 = await udecsPayVerify(env, o, fetcher);
          if (v2.state === "paid")
            await udecsPayApply(db2, o.id, v2);
          const settled = await loadOrderAny(db2, o.id, user);
          if (settled.paymentStatus === "paid" && !settled.receiptSentAt)
            await sendPaidReceipt(env, db2, settled.id, settled, settled.payuReference || v2.reference || v2.id, (Math.round(Number(settled.totalAmount) * 100) / 100).toFixed(2), fetcher);
          return reply(200, { order: publicOrder(await loadOrderAny(db2, o.id, user)) });
        }
        const service = paymentService(db2), v = await verifyOrder(o, void 0, fetcher);
        await service.apply(o.id, v);
        return reply(200, { order: publicOrder(await service.load(o.id, user)) });
      }
      if (path === "/api/orders/invoice-number" && request.method === "POST") {
        if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json")
          return reply(400, { error: "JSON required" });
        const body2 = await request.text();
        if (body2.length > 512)
          return reply(413, { error: "Request too large" });
        let payload;
        try {
          payload = JSON.parse(body2);
        } catch {
          return reply(400, { error: "Invalid request" });
        }
        const orderId = typeof payload?.orderId === "string" ? payload.orderId.trim() : "";
        if (!validId(orderId))
          return reply(400, { error: "Invalid order" });
        const owners = ["sksaharukhossain1996@gmail.com", "ecommerceunickdigital@gmail.com"];
        const istDay = new Date(Date.now() + 198e5).toISOString().slice(0, 10).replace(/-/g, "");
        const outcome = await db2.runTransaction(async (tx) => {
          const orderRef = db2.collection("orders").doc(orderId), counterRef = db2.collection("invoiceCounters").doc(istDay);
          const order = await tx.get(orderRef);
          if (!order.exists)
            return { status: 404 };
          const d = order.data() || {};
          if (d.customerUid !== user.uid && !owners.includes(user.email))
            return { status: 403 };
          const existing = typeof d.invoiceNumber === "string" ? d.invoiceNumber.trim() : "";
          if (existing)
            return { status: 200, invoiceNumber: existing, reused: true };
          const counter = await tx.get(counterRef);
          const next = (counter.exists ? Number(counter.data().count) || 0 : 0) + 1;
          const invoiceNumber = "UDS-" + istDay + "/" + String(next).padStart(2, "0");
          const stamp = (/* @__PURE__ */ new Date()).toISOString();
          if (counter.exists)
            tx.update(counterRef, { count: next, updatedAt: stamp });
          else
            tx.create(counterRef, { count: next, createdAt: stamp, updatedAt: stamp });
          tx.update(orderRef, { invoiceNumber, invoiceIssuedAt: stamp });
          return { status: 200, invoiceNumber, reused: false, serial: next };
        });
        if (outcome.status === 404)
          return reply(404, { error: "Order not found" });
        if (outcome.status === 403)
          return reply(403, { error: "This order is not on your account." });
        return reply(200, { orderId, invoiceNumber: outcome.invoiceNumber, reused: !!outcome.reused });
      }
      if (path === "/api/orders/pay-link" && request.method === "POST") {
        if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json")
          return reply(400, { error: "JSON required" });
        const rawBody = await request.text();
        if (rawBody.length > 512)
          return reply(413, { error: "Request too large" });
        let body3;
        try {
          body3 = JSON.parse(rawBody);
        } catch {
          return reply(400, { error: "Invalid request" });
        }
        const payOrderId = typeof body3?.orderId === "string" ? body3.orderId.trim() : "";
        if (!validId(payOrderId))
          return reply(400, { error: "Invalid order" });
        const payOrder = await loadOrderAny(db2, payOrderId, user);
        if (payOrder.paymentMethod !== "udecspay")
          return reply(409, { error: "This order does not use UDECS Pay" });
        if (payOrder.paymentStatus === "paid")
          return reply(409, { error: "This order is already paid" });
        if (payOrder.orderStatus === "cancelled")
          return reply(409, { error: "This order was cancelled" });
        if (payOrder.udecsPayLinkId && payOrder.udecsPayUrl)
          return reply(200, { orderId: payOrderId, payUrl: payOrder.udecsPayUrl, linkId: payOrder.udecsPayLinkId, expiresAt: payOrder.udecsPayExpiresAt || null, reused: true });
        if (!env.UDECS_PAY_API_KEY)
          return reply(503, { error: "UDECS Pay is temporarily unavailable. Your order is saved; try again shortly." });
        let linkJson;
        try {
          linkJson = await udecsPayCreateLink(env, payOrder, fetcher);
        } catch {
          return reply(503, { error: "UDECS Pay is temporarily unavailable. Your order is saved; try again shortly." });
        }
        const expiresAt = linkJson.expiresAt;
        await db2.runTransaction(async (tx) => {
          const ref = db2.collection("orders").doc(payOrderId), cur = await tx.get(ref);
          if (cur.exists && !cur.data().udecsPayLinkId)
            tx.update(ref, { udecsPayLinkId: linkJson.id, udecsPayUrl: linkJson.url, udecsPayExpiresAt: expiresAt, updatedAt: (/* @__PURE__ */ new Date()).toISOString() });
        });
        return reply(200, { orderId: payOrderId, payUrl: linkJson.url, linkId: linkJson.id, expiresAt });
      }
      if (path.startsWith("/api/customer/")) {
        if (request.method !== "POST")
          return reply(405, { error: "Method not allowed" });
        if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json")
          return reply(400, { error: "JSON required" });
        const rawBody = await request.text();
        if (rawBody.length > 12e3)
          return reply(413, { error: "Request too large" });
        let body;
        try {
          body = JSON.parse(rawBody);
        } catch {
          return reply(400, { error: "Invalid request" });
        }
        const nowIso = (/* @__PURE__ */ new Date()).toISOString();
        const need = /* @__PURE__ */ __name((v, min, max) => {
          const t = typeof v === "string" ? v.trim() : "";
          if (t.length < min || t.length > max)
            throw Error("INVALID");
          return t;
        }, "need");
        const customerRef = db2.collection("customers").doc(user.uid);
        try {
          if (path === "/api/customer/profile-save") {
            if (!user.emailVerified || !user.email)
              return reply(403, { error: "Sign in with your verified email first." });
            const name = need(body.name, 2, 120);
            const phone = need(body.phone, 7, 16);
            if (!/^\+?[0-9]{7,15}$/.test(phone))
              return reply(400, { error: "Enter a valid phone number." });
            const gender = ["female", "male", "other", "prefer_not_to_say"].includes(body.gender) ? body.gender : null;
            if (!gender)
              return reply(400, { error: "Choose a gender option." });
            const address = need(body.address, 5, 500);
            const extra = body.extra && typeof body.extra === "object" ? body.extra : {};
            const patch = { name, phone, email: String(user.email).toLowerCase(), gender, address, source: "mysa", phoneVerified: false, noticeVersion: "customer-profile-v2", updatedAt: nowIso };
            const langs = ["english", "hindi", "bengali", "marathi", "telugu", "tamil", "gujarati", "urdu", "kannada", "odia", "malayalam", "punjabi", "assamese"];
            if (langs.includes(extra.commLanguage))
              patch.commLanguage = extra.commLanguage;
            if (["payu", "upi", "cod"].includes(extra.payPref))
              patch.payPref = extra.payPref;
            if (extra.notify && typeof extra.notify === "object")
              patch.notify = { whatsapp: extra.notify.whatsapp === true, sms: extra.notify.sms === true, email: extra.notify.email === true };
            const dob = typeof extra.dob === "string" ? extra.dob.trim() : "";
            if (dob) {
              if (!/^\d{4}-\d{2}-\d{2}$/.test(dob))
                return reply(400, { error: "Enter the date of birth as YYYY-MM-DD." });
              patch.dob = dob;
            }
            const altPhone = typeof extra.altPhone === "string" ? extra.altPhone.trim() : "";
            if (altPhone) {
              if (!/^\+?[0-9]{7,15}$/.test(altPhone))
                return reply(400, { error: "Enter a valid alternate phone." });
              patch.altPhone = altPhone;
            }
            if (typeof extra.landmark === "string" && extra.landmark.trim())
              patch.landmark = extra.landmark.trim().slice(0, 120);
            const gstin = typeof extra.gstin === "string" ? extra.gstin.trim().toUpperCase() : "";
            if (gstin) {
              if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin))
                return reply(400, { error: "Enter a valid GSTIN." });
              patch.gstin = gstin;
            }
            let saved = null;
            await db2.runTransaction(async (tx) => {
              const cur = await tx.get(customerRef);
              const keep = {};
              if (cur.exists) {
                const d = cur.data() || {};
                if (typeof d.cartJson === "string")
                  keep.cartJson = d.cartJson;
                if (typeof d.wishlistJson === "string")
                  keep.wishlistJson = d.wishlistJson;
                if (d.createdAt)
                  keep.createdAt = d.createdAt;
              }
              saved = { ...patch, ...keep };
              if (cur.exists)
                tx.update(customerRef, saved);
              else
                tx.create(customerRef, saved);
            });
            return reply(200, { profile: saved });
          }
          if (path === "/api/customer/shopping-save") {
            const cleanList = /* @__PURE__ */ __name((v) => {
              if (v == null)
                return null;
              if (typeof v !== "string" || v.length > 3900)
                throw Error("INVALID");
              let arr;
              try {
                arr = JSON.parse(v);
              } catch {
                throw Error("INVALID");
              }
              if (!Array.isArray(arr) || arr.length > 100)
                throw Error("INVALID");
              return JSON.stringify(arr.slice(0, 100));
            }, "cleanList");
            let cart, wish;
            try {
              cart = cleanList(body.cartJson);
              wish = cleanList(body.wishlistJson);
            } catch {
              return reply(400, { error: "The cart data could not be saved." });
            }
            if (cart === null && wish === null)
              return reply(400, { error: "Nothing to save." });
            const patch = { updatedAt: nowIso };
            if (cart !== null)
              patch.cartJson = cart;
            if (wish !== null)
              patch.wishlistJson = wish;
            let skipped = false;
            await db2.runTransaction(async (tx) => {
              const cur = await tx.get(customerRef);
              if (cur.exists)
                tx.update(customerRef, patch);
              else
                skipped = true;
            });
            return reply(200, { ok: true, skipped, savedAt: nowIso });
          }
          if (path === "/api/customer/b2b-save") {
            if (!user.emailVerified || !user.email)
              return reply(403, { error: "Sign in with your verified email first." });
            const businessName = need(body.businessName, 2, 160);
            const gstin = need(body.gstin, 15, 15).toUpperCase();
            const pan = need(body.pan, 10, 10).toUpperCase();
            if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin))
              return reply(400, { error: "Enter a valid 15-character GSTIN." });
            if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan))
              return reply(400, { error: "Enter a valid 10-character PAN." });
            if (gstin.slice(2, 12) !== pan)
              return reply(400, { error: "The PAN does not match the GSTIN." });
            const deliveryAddress = need(body.deliveryAddress, 5, 500);
            const contactName = need(body.contactName, 2, 120);
            const phoneCountryCode = need(body.phoneCountryCode, 2, 5);
            const phoneNational = need(body.phoneNational, 4, 14);
            if (!/^\+[1-9][0-9]{0,3}$/.test(phoneCountryCode))
              return reply(400, { error: "Enter the country code like +91." });
            if (!/^[0-9]{4,14}$/.test(phoneNational))
              return reply(400, { error: "Enter a valid phone number." });
            const value = { businessName, gstin, pan, deliveryAddress, contactName, phoneCountryCode, phoneNational, phone: phoneCountryCode + phoneNational, email: String(user.email).toLowerCase(), status: "pending", noticeVersion: "b2b-identity-v1", phoneVerified: false, updatedAt: nowIso };
            const ref = db2.collection("b2bRegistrations").doc(user.uid);
            await db2.runTransaction(async (tx) => {
              const cur = await tx.get(ref);
              if (cur.exists)
                tx.update(ref, value);
              else
                tx.create(ref, value);
            });
            return reply(200, { registration: value });
          }
          if (path === "/api/customer/b2b-close") {
            const ref = db2.collection("b2bRegistrations").doc(user.uid);
            await db2.runTransaction(async (tx) => {
              const cur = await tx.get(ref);
              if (cur.exists)
                tx.remove(ref);
            });
            return reply(200, { ok: true });
          }
          if (path === "/api/customer/account-delete") {
            let authDeleted = false;
            try {
              const key = JSON.parse(env.ORDER_SERVICE_ACCOUNT);
              const adminToken = await waAdminToken(key, fetcher);
              const del = await fetcher(`https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(env.FIREBASE_PROJECT_ID)}/accounts:delete`, { method: "POST", headers: { Authorization: "Bearer " + adminToken, "Content-Type": "application/json" }, body: JSON.stringify({ localId: user.uid }) });
              authDeleted = del.ok;
              if (!del.ok)
                console.error("ACCOUNT_DELETE_AUTH", String(del.status));
            } catch (e) {
              console.error("ACCOUNT_DELETE_AUTH", String(e && e.message || e).slice(0, 140));
            }
            return reply(200, { ok: true, authDeleted });
          }
        } catch (e) {
          if (String(e && e.message) === "INVALID")
            return reply(400, { error: "Please check the details you entered." });
          throw e;
        }
        return reply(404, { error: "Not found" });
      }
      if (path === "/api/owner/followup-save") {
        const owners = ["sksaharukhossain1996@gmail.com", "ecommerceunickdigital@gmail.com"];
        if (!owners.includes(String(user.email || "").toLowerCase()) || user.emailVerified !== true)
          return reply(403, { error: "Verified owner required" });
        if (request.method !== "POST")
          return reply(405, { error: "Method not allowed" });
        const fbody = await request.json().catch(() => null);
        const fkey = String(fbody && fbody.key || "").trim();
        if (!/^[A-Za-z0-9][A-Za-z0-9_:-]{0,127}$/.test(fkey))
          return reply(400, { error: "Follow-up key required." });
        const fi = fbody && fbody.input || {};
        const sources = ["customers", "orders", "investorLeads", "inquiries"];
        const statuses = ["new", "contacted", "qualified", "waiting", "won", "closed"];
        const source = String(fi.source || "");
        const status = String(fi.status || "");
        const note = String(fi.note || "");
        const dueDate = String(fi.dueDate || "");
        if (!sources.includes(source) || !statuses.includes(status) || note.length > 3e3 || !/^$|^\d{4}-\d{2}-\d{2}$/.test(dueDate))
          return reply(400, { error: "Review follow-up fields" });
        const expected = fbody && fbody.expected === null ? null : String(fbody && fbody.expected);
        const fnow = (/* @__PURE__ */ new Date()).toISOString();
        const fref = db2.collection("crmFollowUps").doc(fkey);
        const revision = "rev-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
        let failure = "";
        try {
          await db2.runTransaction(async (tx) => {
            const cur = await tx.get(fref);
            const current = cur.exists ? String(cur.data().revision) : null;
            if (current !== expected)
              throw Error("CHANGED");
            const record = { source, sourceId: String(fi.sourceId || "").slice(0, 160), status, note, dueDate, updatedBy: user.uid, updatedAt: fnow, revision };
            if (cur.exists)
              tx.update(fref, record);
            else
              tx.create(fref, record);
          });
        } catch (e) {
          failure = String(e && e.message || "ERR");
          if (failure === "CHANGED")
            return reply(409, { error: "Follow-up changed. Refresh before saving." });
          console.error("FOLLOWUP_SAVE_FAILURE", failure.slice(0, 200));
          return reply(503, { error: "Follow-up did not save on the server. Try again." });
        }
        const back = await fref.get().catch(() => null);
        return reply(200, { ok: true, id: fkey, row: back && back.exists ? { id: fkey, ...back.data() } : null });
      }
      if (path === "/api/owner/whatsapp-language") {
        const owners = ["sksaharukhossain1996@gmail.com", "ecommerceunickdigital@gmail.com"];
        if (!owners.includes(String(user.email || "").toLowerCase()) || user.emailVerified !== true) return reply(403, { error: "Verified owner required" });
        const ref = db.collection("settings").doc("whatsappBot");
        const modes = ["auto", "en", "hinglish", "hi"];
        if (request.method === "GET") {
          const snap = await ref.get();
          const stored = snap.exists ? String(snap.data().languageMode || "en") : "en";
          return reply(200, { ok: true, languageMode: modes.includes(stored) ? stored : "en" });
        }
        if (request.method !== "POST") return reply(405, { error: "Method not allowed" });
        const wbody = await request.json().catch(() => null);
        const mode = String(wbody && wbody.languageMode || "");
        if (!modes.includes(mode)) return reply(400, { error: "Choose Auto, English, Hinglish or Hindi." });
        await ref.set({ languageMode: mode, updatedAt: new Date().toISOString(), updatedBy: String(user.email || "") }, { merge: true });
        return reply(200, { ok: true, languageMode: mode });
      }
      if (path === "/api/owner/seo-save") {
        const seoOwners = ["sksaharukhossain1996@gmail.com", "ecommerceunickdigital@gmail.com"];
        if (!seoOwners.includes(String(user.email || "").toLowerCase()) || user.emailVerified !== true)
          return reply(403, { error: "Verified owner required" });
        if (request.method !== "POST")
          return reply(405, { error: "Method not allowed" });
        const sbody = await request.json().catch(() => null);
        const pages = sbody && sbody.pages;
        if (!pages || typeof pages !== "object" || Array.isArray(pages))
          return reply(400, { error: "SEO payload missing." });
        const clean = {};
        for (const id of SEO_PAGE_IDS) {
          const page = pages[id];
          if (!page || typeof page !== "object")
            continue;
          const title = String(page.title || "").slice(0, 200);
          const description = String(page.description || "").slice(0, 400);
          if (!title && !description)
            continue;
          clean[id] = { title, description };
        }
        if (!Object.keys(clean).length)
          return reply(400, { error: "Nothing to save - title ya description likho." });
        const snow = (/* @__PURE__ */ new Date()).toISOString();
        await db2.collection("seoPages").doc("site").set({ ...clean, updatedAt: snow, updatedBy: String(user.email || "") }, { merge: true });
        try {
          if (env.MYSA_KV)
            await env.MYSA_KV.delete(PUBLIC_SEO_KV_KEY);
        } catch {
        }
        return reply(200, { ok: true, updatedAt: snow });
      }
      if (path === "/api/owner/banner-photo" || path === "/api/owner/banner-remove") {
        const bannerOwners = ["sksaharukhossain1996@gmail.com", "ecommerceunickdigital@gmail.com"];
        if (!bannerOwners.includes(String(user.email || "").toLowerCase()) || user.emailVerified !== true)
          return reply(403, { error: "Verified owner required" });
        if (request.method !== "POST")
          return reply(405, { error: "Method not allowed" });
        if (!env.MYSA_KV)
          return reply(503, { error: "Banner storage is not configured." });
        const bbody = await request.json().catch(() => null);
        const bslot = String(bbody && bbody.slot || "").trim();
        if (!BANNER_SLOTS.includes(bslot))
          return reply(400, { error: "Unknown banner slot." });
        if (path === "/api/owner/banner-remove") {
          await env.MYSA_KV.delete("banner:" + bslot);
          return reply(200, { ok: true, slot: bslot, removed: true });
        }
        const bdata = String(bbody && bbody.dataUrl || "");
        const bm = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(bdata);
        if (!bm)
          return reply(400, { error: "Send a JPEG, PNG or WebP image." });
        const bbytes = Uint8Array.from(atob(bm[2]), (c) => c.charCodeAt(0));
        if (!bbytes.length || bbytes.length > 5242880)
          return reply(400, { error: "Banner photo must be under 5 MB." });
        await env.MYSA_KV.put("banner:" + bslot, bbytes, { metadata: { ct: "image/" + (bm[1] === "jpg" ? "jpeg" : bm[1]), by: String(user.email || "") } });
        return reply(200, { ok: true, slot: bslot, bytes: bbytes.length, url: "/api/public/banner-image?slot=" + bslot });
      }
      if (path === "/api/owner/policy-save") {
        const policyOwners = ["sksaharukhossain1996@gmail.com", "ecommerceunickdigital@gmail.com"];
        if (!policyOwners.includes(String(user.email || "").toLowerCase()) || user.emailVerified !== true)
          return reply(403, { error: "Verified owner required" });
        if (request.method !== "POST")
          return reply(405, { error: "Method not allowed" });
        const pbody = await request.json().catch(() => null);
        const pid = String(pbody && pbody.id || "").trim();
        if (!POLICY_IDS.includes(pid))
          return reply(400, { error: "Unknown policy page." });
        const ptitle = String(pbody && pbody.title || "").slice(0, 160);
        const ptext = String(pbody && pbody.body || "");
        if (!ptitle)
          return reply(400, { error: "Title is required." });
        if (ptext.length > 2e4)
          return reply(400, { error: "Policy text is too long (max 20000 characters)." });
        const pnow = (/* @__PURE__ */ new Date()).toISOString();
        await db2.collection("policyPages").doc(pid).set({ title: ptitle, body: ptext, updatedAt: pnow, updatedBy: String(user.email || "") }, { merge: true });
        try {
          if (env.MYSA_KV)
            await env.MYSA_KV.delete(PUBLIC_POLICY_KV_PREFIX + pid);
        } catch {
        }
        return reply(200, { ok: true, id: pid, updatedAt: pnow });
      }
      if (path === "/api/owner/site-content-save" || path === "/api/owner/company-save" || path === "/api/owner/audit-log-save") {
        const owners = ["sksaharukhossain1996@gmail.com", "ecommerceunickdigital@gmail.com"];
        if (!owners.includes(String(user.email || "").toLowerCase()) || user.emailVerified !== true)
          return reply(403, { error: "Verified owner required" });
        if (request.method !== "POST")
          return reply(405, { error: "Method not allowed" });
        const wbody = await request.json().catch(() => null);
        const wnow = (/* @__PURE__ */ new Date()).toISOString();
        const payload = wbody && wbody.data;
        if (!payload || typeof payload !== "object" || Array.isArray(payload))
          return reply(400, { error: "Settings payload missing." });
        const encoded = JSON.stringify(payload);
        if (encoded.length > 2e5)
          return reply(400, { error: "Settings payload too large." });
        if (path === "/api/owner/audit-log-save") {
          const logId = String(wbody && wbody.id || "").trim();
          if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(logId))
            return reply(400, { error: "Audit log id required." });
          const lref = db2.collection("auditLogs").doc(logId);
          const record2 = {
            timestamp: String(payload.timestamp || wnow).slice(0, 40),
            user: String(payload.user || user.email || "").slice(0, 160),
            role: String(payload.role || "").slice(0, 40),
            action: String(payload.action || "").slice(0, 160),
            module: String(payload.module || "SYSTEM").slice(0, 60),
            details: String(payload.details || "").slice(0, 2e3),
            ip: String(payload.ip || "127.0.0.1").slice(0, 60),
            actorUid: user.uid,
            at: wnow
          };
          try {
            await db2.runTransaction(async (tx) => {
              const cur = await tx.get(lref);
              if (cur.exists) {
                tx.update(lref, record2);
                return;
              }
              tx.create(lref, record2);
            });
          } catch (e) {
            console.error("AUDIT_LOG_SAVE_FAILURE", String(e && e.message || e).slice(0, 200));
            return reply(503, { error: "Log could not be saved on the server. Try again." });
          }
          return reply(200, { ok: true, id: logId });
        }
        const isCompany = path === "/api/owner/company-save";
        const cref = isCompany ? db2.collection("company").doc("info") : db2.collection("siteContent").doc("main");
        const record = { ...payload, updatedAt: wnow, updatedBy: user.uid };
        try {
          await db2.runTransaction(async (tx) => {
            const cur = await tx.get(cref);
            if (cur.exists)
              tx.update(cref, record);
            else
              tx.create(cref, record);
          });
        } catch (e) {
          console.error("SETTINGS_SAVE_FAILURE", String(e && e.message || e).slice(0, 200));
          return reply(503, { error: "Settings did not save on the server. Try again." });
        }
        const back = await cref.get().catch(() => null);
        const saved = back && back.exists ? back.data() : record;
        return reply(200, { ok: true, savedAt: String(saved.updatedAt || wnow), keys: Object.keys(saved).length });
      }
      if (path === "/api/owner/gst-draft-save" || path === "/api/owner/gst-draft-archive") {
        const owners = ["sksaharukhossain1996@gmail.com", "ecommerceunickdigital@gmail.com"];
        if (!owners.includes(String(user.email || "").toLowerCase()) || user.emailVerified !== true)
          return reply(403, { error: "Verified owner required" });
        if (request.method !== "POST")
          return reply(405, { error: "Method not allowed" });
        const gbody = await request.json().catch(() => null);
        const gid = String(gbody && gbody.id || "").trim();
        if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(gid))
          return reply(400, { error: "Draft id required." });
        const gref = db2.collection("gstInvoiceDrafts").doc(gid);
        const gaudit = db2.collection("gstInvoiceAudit").doc("GTA-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8));
        const gnow = (/* @__PURE__ */ new Date()).toISOString();
        const gstr = /* @__PURE__ */ __name((v) => String(v == null ? "" : v), "gstr");
        if (path === "/api/owner/gst-draft-archive") {
          const reason = gstr(gbody && gbody.reason).trim();
          if (!reason || reason.length > 500)
            return reply(400, { error: "Archive reason required (max 500 characters)." });
          const rev = Number(gbody && gbody.revision);
          let failure2 = "";
          try {
            await db2.runTransaction(async (tx) => {
              const cur = await tx.get(gref);
              if (!cur.exists)
                throw Error("MISSING");
              const d = cur.data();
              if (d.status !== "draft" || Number(d.revision) !== rev)
                throw Error("CHANGED");
              const after = { ...d, status: "archived", revision: rev + 1, updatedAt: gnow, updatedBy: user.uid, archiveReason: reason, auditId: gaudit.id };
              tx.set(gref, after);
              tx.create(gaudit, { draftId: gid, action: "archive", before: d, after, actorUid: user.uid, actorEmail: user.email, at: gnow });
            });
          } catch (e) {
            failure2 = String(e && e.message || "ERR");
            if (failure2 === "MISSING")
              return reply(404, { error: "Draft missing." });
            if (failure2 === "CHANGED")
              return reply(409, { error: "Invoice draft changed or was archived. Refresh before saving." });
            console.error("GST_ARCHIVE_FAILURE", failure2.slice(0, 200));
            return reply(503, { error: "Archive did not confirm on the server. Try again." });
          }
          const back2 = await gref.get().catch(() => null);
          return reply(200, { ok: true, id: gid, draft: back2 && back2.exists ? back2.data() : null });
        }
        const gi = gbody && gbody.input || {};
        const limits = [["invoiceNumber", 16], ["invoiceDate", 10], ["customerName", 120], ["recipientGstin", 15], ["placeOfSupply", 2], ["sourceOrderId", 128], ["note", 1e3]];
        const fields2 = {};
        for (const [key, max] of limits) {
          const raw = gi[key];
          if (typeof raw !== "string" || raw.length > max)
            return reply(400, { error: "Invalid " + key });
          fields2[key] = raw.trim();
        }
        if (!/^[A-Za-z0-9/-]{1,16}$/.test(fields2.invoiceNumber))
          return reply(400, { error: "Invoice number: 1-16 letters, digits, / or -." });
        if (!/^\d{4}-\d{2}-\d{2}$/.test(fields2.invoiceDate) || (/* @__PURE__ */ new Date(fields2.invoiceDate + "T00:00:00Z")).toISOString().slice(0, 10) !== fields2.invoiceDate)
          return reply(400, { error: "Enter a valid invoice date." });
        if (!fields2.customerName)
          return reply(400, { error: "Customer name required." });
        fields2.recipientGstin = fields2.recipientGstin.toUpperCase();
        if (fields2.recipientGstin && !/^\d{2}[A-Z0-9]{13}$/.test(fields2.recipientGstin))
          return reply(400, { error: "GSTIN must be 15 uppercase characters. Check it against the invoice; registration is not verified here." });
        if (!/^(0[1-9]|[12]\d|3[0-8]|97)$/.test(fields2.placeOfSupply))
          return reply(400, { error: "Enter a valid two-digit place-of-supply code from the invoice." });
        for (const k of ["taxableValue", "cgst", "sgst", "igst", "invoiceValue"]) {
          const v = Number(gi[k]);
          if (!Number.isFinite(v) || v < 0 || v > 1e8 || Math.abs(v * 100 - Math.round(v * 100)) > 1e-5)
            return reply(400, { error: "Amounts must be non-negative rupees with at most two decimals." });
          fields2[k] = v;
        }
        if (fields2.igst > 0 && (fields2.cgst > 0 || fields2.sgst > 0))
          return reply(400, { error: "IGST and CGST/SGST cannot both be entered for this draft invoice." });
        if (fields2.invoiceValue + 0.01 < fields2.taxableValue + fields2.cgst + fields2.sgst + fields2.igst)
          return reply(400, { error: "Invoice value cannot be below the recorded taxable value plus taxes." });
        const gopened = gbody && gbody.opened && Number.isFinite(Number(gbody.opened.revision)) ? Number(gbody.opened.revision) : null;
        let failure = "";
        let idem = false;
        try {
          await db2.runTransaction(async (tx) => {
            const cur = await tx.get(gref);
            const exists = cur.exists;
            const before = exists ? cur.data() : null;
            if (gopened !== null) {
              if (!exists)
                throw Error("MISSING");
              if (before.status !== "draft" || Number(before.revision) !== gopened)
                throw Error("CHANGED");
            } else if (exists) {
              const same = Object.keys(fields2).every((k) => JSON.stringify(before[k]) === JSON.stringify(fields2[k]));
              if (before.createdBy === user.uid && same) {
                idem = true;
                return;
              }
              throw Error("EXISTS");
            }
            const after = { ...fields2, status: "draft", revision: gopened !== null ? gopened + 1 : 1, createdBy: before ? before.createdBy : user.uid, createdAt: before ? before.createdAt : gnow, updatedBy: user.uid, updatedAt: gnow, auditId: gaudit.id };
            tx.set(gref, after);
            tx.create(gaudit, { draftId: gid, action: gopened !== null ? "edit" : "add", before, after, actorUid: user.uid, actorEmail: user.email, at: gnow });
          });
        } catch (e) {
          failure = String(e && e.message || "ERR");
          if (failure === "MISSING")
            return reply(404, { error: "Draft missing. Refresh." });
          if (failure === "CHANGED")
            return reply(409, { error: "Invoice draft changed or was archived. Refresh before saving." });
          if (failure === "EXISTS")
            return reply(409, { error: "Draft ID already exists. Refresh before retry." });
          console.error("GST_SAVE_FAILURE", failure.slice(0, 200));
          return reply(503, { error: "Save did not confirm on the server. Try again." });
        }
        const back = await gref.get().catch(() => null);
        return reply(200, { ok: true, id: gid, idempotent: idem, draft: back && back.exists ? back.data() : null });
      }
      if (path === "/api/owner/contact-save" || path === "/api/owner/contact-archive") {
        const owners = ["sksaharukhossain1996@gmail.com", "ecommerceunickdigital@gmail.com"];
        if (!owners.includes(String(user.email || "").toLowerCase()) || user.emailVerified !== true)
          return reply(403, { error: "Verified owner required" });
        if (request.method !== "POST")
          return reply(405, { error: "Method not allowed" });
        const cbody = await request.json().catch(() => null);
        const cid = String(cbody && cbody.id || "").trim();
        if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(cid))
          return reply(400, { error: "Contact id required." });
        const cref = db2.collection("crmManualContacts").doc(cid);
        const caudit = db2.collection("crmContactAudit").doc("CTA-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8));
        const cnow = (/* @__PURE__ */ new Date()).toISOString();
        const clean = /* @__PURE__ */ __name((v) => String(v == null ? "" : v).trim(), "clean");
        if (path === "/api/owner/contact-archive") {
          const reason = clean(cbody && cbody.reason);
          if (!reason || reason.length > 500)
            return reply(400, { error: "Enter archive reason (max 500 characters)." });
          const rev = Number(cbody && cbody.revision);
          let failure2 = "";
          try {
            await db2.runTransaction(async (tx) => {
              const cur = await tx.get(cref);
              if (!cur.exists || Number(cur.data().revision) !== rev || cur.data().status !== "active")
                throw Error("CHANGED");
              const before = cur.data();
              const after = { ...before, status: "archived", archiveReason: reason, revision: rev + 1, updatedBy: user.uid, updatedAt: cnow, auditId: caudit.id };
              tx.set(cref, after);
              tx.create(caudit, { contactId: cid, action: "archive", before, after, actorUid: user.uid, actorEmail: user.email, at: cnow });
            });
          } catch (e) {
            failure2 = String(e && e.message || "ERR");
            if (failure2 === "CHANGED")
              return reply(409, { error: "Contact changed or archived. Refresh." });
            console.error("CONTACT_ARCHIVE_FAILURE", failure2.slice(0, 200));
            return reply(503, { error: "Archive did not confirm on the server. Try again." });
          }
          const back2 = await cref.get().catch(() => null);
          return reply(200, { ok: true, id: cid, contact: back2 && back2.exists ? back2.data() : null });
        }
        const input = cbody && cbody.input || {};
        const kinds = ["sellers", "customers", "investors", "wholesale"];
        const kind = clean(input.kind);
        if (!kinds.includes(kind))
          return reply(400, { error: "Choose a contact list." });
        const name = clean(input.name);
        if (name.length < 2 || name.length > 120)
          return reply(400, { error: "Enter a name (2-120 characters)." });
        const phone = clean(input.phone);
        if (!/^\+?[0-9]{7,15}$/.test(phone))
          return reply(400, { error: "Enter a phone with country code, 7-15 digits." });
        const email = clean(input.email);
        if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
          return reply(400, { error: "Enter a valid email, or leave it blank." });
        const fields2 = { kind, name, company: clean(input.company).slice(0, 120), phone, email: email.slice(0, 120), city: clean(input.city).slice(0, 80), address: clean(input.address).slice(0, 300), sourceReference: clean(input.sourceReference).slice(0, 200), note: clean(input.note).slice(0, 1e3) };
        const opened = cbody && cbody.opened ? cbody.opened : null;
        let failure = "";
        let idem = false;
        try {
          await db2.runTransaction(async (tx) => {
            const cur = await tx.get(cref);
            const exists = cur.exists;
            const data = exists ? cur.data() : null;
            if (!opened) {
              if (exists) {
                const same = Object.keys(fields2).every((k) => String(data[k] || "") === String(fields2[k] || ""));
                if (data.createdBy === user.uid && same) {
                  idem = true;
                  return;
                }
                throw Error("EXISTS");
              }
            } else {
              if (!exists || Number(data.revision) !== Number(opened.revision) || data.status !== "active")
                throw Error("CHANGED");
              if (data.kind !== kind)
                throw Error("KIND");
            }
            const after = { ...fields2, source: "owner_manual", phoneVerified: false, emailVerified: false, createdBy: opened ? data.createdBy : user.uid, createdAt: opened ? data.createdAt : cnow, updatedBy: user.uid, updatedAt: cnow, status: "active", revision: opened ? Number(opened.revision) + 1 : 1, auditId: caudit.id };
            tx.set(cref, after);
            tx.create(caudit, { contactId: cid, action: opened ? "edit" : "add", before: data, after, actorUid: user.uid, actorEmail: user.email, at: cnow });
          });
        } catch (e) {
          failure = String(e && e.message || "ERR");
          if (failure === "EXISTS")
            return reply(409, { error: "Contact ID exists. Refresh." });
          if (failure === "CHANGED")
            return reply(409, { error: "Contact changed. Refresh." });
          if (failure === "KIND")
            return reply(409, { error: "Contact list cannot change. Create a separate contact instead." });
          console.error("CONTACT_SAVE_FAILURE", failure.slice(0, 200));
          return reply(503, { error: "Save did not confirm on the server. Try again." });
        }
        const back = await cref.get().catch(() => null);
        return reply(200, { ok: true, id: cid, idempotent: idem, contact: back && back.exists ? back.data() : null });
      }
      if (path === "/api/owner/investor-save" || path === "/api/owner/investor-archive") {
        const owners = ["sksaharukhossain1996@gmail.com", "ecommerceunickdigital@gmail.com"];
        if (!owners.includes(String(user.email || "").toLowerCase()) || user.emailVerified !== true)
          return reply(403, { error: "Verified owner required" });
        if (request.method !== "POST")
          return reply(405, { error: "Method not allowed" });
        const ibody = await request.json().catch(() => null);
        const iid = String(ibody && ibody.id || "").trim();
        if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(iid))
          return reply(400, { error: "Lead id required." });
        const iref = db2.collection("investorLeads").doc(iid);
        const iaudit = db2.collection("auditLogs").doc("AUD-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8));
        const inow = (/* @__PURE__ */ new Date()).toISOString();
        if (path === "/api/owner/investor-archive") {
          const expect = ibody && ibody.expect || {};
          let failure = "";
          try {
            await db2.runTransaction(async (tx) => {
              const cur = await tx.get(iref);
              if (!cur.exists || cur.data().archived)
                throw Error("MISSING");
              const data = cur.data();
              for (const key of ["name", "company", "email", "phone", "city", "amount", "message", "approved"]) {
                if (data[key] !== expect[key])
                  throw Error("CHANGED");
              }
              tx.update(iref, { archived: true, archivedBy: user.uid, archivedAt: inow, updatedAt: inow });
              tx.create(iaudit, { action: "INVESTOR_LEAD_ARCHIVED", details: "Archived lead " + iid + "; original details and deck approval retained", userId: user.uid, actorEmail: user.email, timestamp: inow });
            });
          } catch (e) {
            failure = String(e && e.message || "ERR");
            if (failure === "MISSING")
              return reply(404, { error: "Lead is missing or already archived. Refresh." });
            if (failure === "CHANGED")
              return reply(409, { error: "Lead changed. Refresh and confirm again." });
            console.error("INVESTOR_ARCHIVE_FAILURE", failure.slice(0, 200));
            return reply(503, { error: "Archive did not confirm on the server. Try again." });
          }
          return reply(200, { ok: true, id: iid, archived: true });
        }
        const input = ibody && ibody.input || {};
        const createdAt = String(ibody && ibody.createdAt || inow);
        const name = String(input.name || "").trim(), company = String(input.company || "").trim(), email = String(input.email || "").trim(), city = String(input.city || "").trim(), phone = String(input.phone || "").trim();
        if (!name || !company || !email || !city || !/^\+?[0-9]{7,15}$/.test(phone))
          return reply(400, { error: "Enter name, company, email, city and a valid phone." });
        const record = { name: name.slice(0, 120), company: company.slice(0, 120), email: email.slice(0, 120), phone: phone.slice(0, 20), city: city.slice(0, 80), amount: String(input.amount || "").slice(0, 40), message: String(input.message || "").slice(0, 2e3), approved: false, createdAt, createdBy: user.uid };
        let idem = false;
        try {
          await db2.runTransaction(async (tx) => {
            const cur = await tx.get(iref);
            if (cur.exists) {
              const d = cur.data();
              if (d.createdBy === user.uid && d.createdAt === createdAt) {
                idem = true;
                return;
              }
              throw Error("EXISTS");
            }
            tx.create(iref, record);
            tx.create(iaudit, { action: "INVESTOR_LEAD_ADDED", details: "Added lead " + iid, userId: user.uid, actorEmail: user.email, timestamp: inow });
          });
        } catch (e) {
          const m = String(e && e.message || "ERR");
          if (m === "EXISTS")
            return reply(409, { error: "Lead reference already exists." });
          console.error("INVESTOR_SAVE_FAILURE", m.slice(0, 200));
          return reply(503, { error: "Save did not confirm on the server. Try again." });
        }
        return reply(200, { ok: true, id: iid, idempotent: idem, lead: record });
      }
      if (path === "/api/owner/product-history") {
        const owners = ["sksaharukhossain1996@gmail.com", "ecommerceunickdigital@gmail.com"];
        if (!owners.includes(String(user.email || "").toLowerCase()) || user.emailVerified !== true)
          return reply(403, { error: "Verified owner required" });
        let hpid = "";
        try {
          hpid = String(new URL(request.url).searchParams.get("productId") || "").trim();
        } catch {
        }
        if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(hpid))
          return reply(400, { error: "productId required" });
        let raw = [];
        try {
          raw = await db2.productAudit(hpid);
        } catch (e) {
          console.error("PRODUCT_HISTORY_FAILURE", String(e && e.message || e).slice(0, 200));
          return reply(503, { error: "History could not be loaded. Try again." });
        }
        const rows = raw.map((x) => ({ id: x.id, at: String(x.at || ""), action: String(x.action || ""), actorEmail: String(x.actorEmail || ""), beforeSku: String(x.before && x.before.sku || ""), afterSku: String(x.after && x.after.sku || ""), beforePrice: Number(x.before && x.before.price || 0), afterPrice: Number(x.after && x.after.price || 0) })).sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 20);
        const skuHistory = rows.filter((r) => r.beforeSku && r.afterSku && r.beforeSku !== r.afterSku).map((r) => ({ at: r.at, from: r.beforeSku, to: r.afterSku, by: r.actorEmail }));
        return reply(200, { ok: true, productId: hpid, skuHistory, changes: rows });
      }
      if (path === "/api/owner/account-save" || path === "/api/owner/account-delete" || path === "/api/owner/account-txn-save" || path === "/api/owner/account-txn-delete") {
        const owners = ["sksaharukhossain1996@gmail.com", "ecommerceunickdigital@gmail.com"];
        if (!owners.includes(String(user.email || "").toLowerCase()) || user.emailVerified !== true)
          return reply(403, { error: "Verified owner required" });
        if (request.method !== "POST")
          return reply(405, { error: "Method not allowed" });
        const abody = await request.json().catch(() => null);
        const anow = (/* @__PURE__ */ new Date()).toISOString();
        const aid = String(abody && abody.id || "").trim();
        if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(aid))
          return reply(400, { error: "Record id required." });
        const isTxn = path.indexOf("account-txn-") >= 0;
        const isDelete = path.slice(-7) === "-delete";
        const coll = isTxn ? "accountTxns" : "accounts";
        const auditColl = isTxn ? "accountTxnAudit" : "accountAudit";
        const aref = db2.collection(coll).doc(aid);
        const aaudit = db2.collection(auditColl).doc((isTxn ? "TXA-" : "ACA-") + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8));
        if (isDelete) {
          try {
            await db2.runTransaction(async (tx) => {
              const cur = await tx.get(aref);
              if (!cur.exists)
                throw Error("NOT_FOUND");
              tx.update(aref, { deleted: true, deletedAt: anow, deletedBy: user.uid, updatedAt: anow });
              tx.create(aaudit, { recordId: aid, action: "delete", before: cur.data() || {}, actorUid: user.uid, actorEmail: user.email, at: anow });
            });
          } catch (e) {
            if (String(e && e.message) === "NOT_FOUND")
              return reply(404, { error: (isTxn ? "Transaction" : "Account") + " not found." });
            console.error("ACCOUNT_DELETE_FAILURE", String(e && e.message || e).slice(0, 200));
            return reply(503, { error: "Delete did not confirm on the server. Try again." });
          }
          return reply(200, { ok: true, id: aid, deleted: true });
        }
        let arecord;
        if (isTxn) {
          const adate = String(abody && abody.date || "").trim();
          if (!/^\d{4}-\d{2}-\d{2}$/.test(adate))
            return reply(400, { error: "Pick a valid transaction date." });
          const aaccountId = String(abody && abody.accountId || "").trim();
          if (!aaccountId)
            return reply(400, { error: "Select the account for this transaction." });
          const atype = String(abody && abody.type || "").trim().toLowerCase();
          if (atype !== "credit" && atype !== "debit")
            return reply(400, { error: "Choose credit or debit." });
          const aamount = Number(abody && abody.amount);
          if (!Number.isFinite(aamount) || aamount <= 0)
            return reply(400, { error: "Enter an amount greater than zero." });
          arecord = { date: adate, accountId: aaccountId.slice(0, 128), type: atype, amount: aamount, party: String(abody && abody.party || "").trim().slice(0, 120), mode: String(abody && abody.mode || "other").trim().slice(0, 20), ref: String(abody && abody.ref || "").trim().slice(0, 60), note: String(abody && abody.note || "").trim().slice(0, 300), updatedAt: anow, updatedBy: user.uid };
        } else {
          const aname = String(abody && abody.name || "").trim().slice(0, 120);
          if (aname.length < 2)
            return reply(400, { error: "Enter the bank / account name." });
          const aopen = Number(abody && abody.openingBalance || 0);
          arecord = { name: aname, holder: String(abody && abody.holder || "").trim().slice(0, 120), accountNumber: String(abody && abody.accountNumber || "").replace(/\s+/g, "").slice(0, 34), type: String(abody && abody.type || "Current").trim().slice(0, 20), ifsc: String(abody && abody.ifsc || "").trim().toUpperCase().slice(0, 15), branch: String(abody && abody.branch || "").trim().slice(0, 80), openingBalance: Number.isFinite(aopen) ? aopen : 0, openingDate: /^\d{4}-\d{2}-\d{2}$/.test(String(abody && abody.openingDate || "")) ? String(abody.openingDate) : "", note: String(abody && abody.note || "").trim().slice(0, 300), active: !(abody && abody.active === false), updatedAt: anow, updatedBy: user.uid };
        }
        try {
          await db2.runTransaction(async (tx) => {
            const cur = await tx.get(aref);
            if (cur.exists) {
              tx.update(aref, arecord);
              tx.create(aaudit, { recordId: aid, action: "update", before: cur.data() || {}, after: arecord, actorUid: user.uid, actorEmail: user.email, at: anow });
            } else {
              tx.create(aref, { ...arecord, createdAt: anow, createdBy: user.uid, deleted: false });
              tx.create(aaudit, { recordId: aid, action: "create", after: arecord, actorUid: user.uid, actorEmail: user.email, at: anow });
            }
          });
        } catch (e) {
          console.error("ACCOUNT_SAVE_FAILURE", String(e && e.message || e).slice(0, 200));
          return reply(503, { error: "Could not save on the server. Try again." });
        }
        const aback = await aref.get().catch(() => null);
        return reply(200, { ok: true, id: aid, record: aback && aback.exists ? aback.data() : arecord });
      }
      if (path === "/api/owner/leads" || path === "/api/owner/leads-save" || path === "/api/owner/leads-delete") {
        const owners = ["sksaharukhossain1996@gmail.com", "ecommerceunickdigital@gmail.com"];
        if (!owners.includes(String(user.email || "").toLowerCase()) || user.emailVerified !== true)
          return reply(403, { error: "Verified owner required" });
        if (path === "/api/owner/leads" && request.method === "GET") {
          try {
            const rows = await db2.salesLeads(600);
            return reply(200, { ok: true, leads: rows, count: rows.length, scope: "owner-read" });
          } catch {
            return reply(503, { error: "Lead list could not be loaded. Try again." });
          }
        }
        if (request.method !== "POST")
          return reply(405, { error: "Method not allowed" });
        const lbody = await request.json().catch(() => null);
        const lid = String(lbody && lbody.id || "").trim();
        if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(lid))
          return reply(400, { error: "Record id required." });
        const lref = db2.collection("salesLeads").doc(lid);
        const lnow = (/* @__PURE__ */ new Date()).toISOString();
        const laudit = db2.collection("salesLeadAudit").doc("SLA-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8));
        if (path === "/api/owner/leads-delete") {
          try {
            await db2.runTransaction(async (tx) => {
              const cur = await tx.get(lref);
              if (!cur.exists)
                throw Error("NOT_FOUND");
              tx.update(lref, { deleted: true, updatedAt: lnow, updatedBy: user.uid });
              tx.create(laudit, { recordId: lid, action: "delete", before: cur.data() || {}, actorUid: user.uid, actorEmail: user.email, at: lnow });
            });
          } catch (e) {
            if (String(e && e.message) === "NOT_FOUND")
              return reply(404, { error: "Lead not found." });
            return reply(503, { error: "Could not delete on the server. Try again." });
          }
          return reply(200, { ok: true, id: lid, deleted: true });
        }
        const txt = /* @__PURE__ */ __name((v, n) => String(v == null ? "" : v).trim().slice(0, n), "txt");
        const lbusiness = txt(lbody.business, 140);
        if (lbusiness.length < 2)
          return reply(400, { error: "Business / dukaan ka naam likhiye." });
        const lphone = String(lbody.phone || "").replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "");
        if (!/^\d{10}$/.test(lphone))
          return reply(400, { error: "Phone number 10 ank ka hona chahiye." });
        const lrecord = {
          business: lbusiness,
          contact: txt(lbody.contact, 120),
          phone: lphone,
          area: txt(lbody.area, 160),
          state: txt(lbody.state, 60) || "West Bengal",
          country: txt(lbody.country, 60) || "India",
          businessType: txt(lbody.businessType, 60),
          source: txt(lbody.source, 60),
          status: txt(lbody.status, 40) || "naya",
          nextFollowUp: /^\d{4}-\d{2}-\d{2}$/.test(String(lbody.nextFollowUp || "")) ? String(lbody.nextFollowUp) : "",
          note: txt(lbody.note, 600),
          updatedAt: lnow,
          updatedBy: user.uid
        };
        try {
          await db2.runTransaction(async (tx) => {
            const cur = await tx.get(lref);
            if (cur.exists) {
              tx.update(lref, lrecord);
              tx.create(laudit, { recordId: lid, action: "update", before: cur.data() || {}, after: lrecord, actorUid: user.uid, actorEmail: user.email, at: lnow });
            } else {
              tx.create(lref, { ...lrecord, createdAt: lnow, createdBy: user.uid, deleted: false });
              tx.create(laudit, { recordId: lid, action: "create", after: lrecord, actorUid: user.uid, actorEmail: user.email, at: lnow });
            }
          });
        } catch (e) {
          console.error("LEAD_SAVE_FAILURE", String(e && e.message || e).slice(0, 200));
          return reply(503, { error: "Could not save on the server. Try again." });
        }
        const lback = await lref.get().catch(() => null);
        return reply(200, { ok: true, id: lid, record: lback && lback.exists ? lback.data() : lrecord });
      }
      if (path === "/api/owner/supplier-save" || path === "/api/owner/supplier-delete") {
        const owners = ["sksaharukhossain1996@gmail.com", "ecommerceunickdigital@gmail.com"];
        if (!owners.includes(String(user.email || "").toLowerCase()) || user.emailVerified !== true)
          return reply(403, { error: "Verified owner required" });
        if (request.method !== "POST")
          return reply(405, { error: "Method not allowed" });
        const sbody = await request.json().catch(() => null);
        const snow = (/* @__PURE__ */ new Date()).toISOString();
        const sid = String(sbody && sbody.id || "").trim();
        if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(sid))
          return reply(400, { error: "Supplier id required." });
        const sref = db2.collection("suppliers").doc(sid);
        const saudit = db2.collection("supplierAudit").doc("SUA-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8));
        if (path === "/api/owner/supplier-delete") {
          try {
            await db2.runTransaction(async (tx) => {
              const cur = await tx.get(sref);
              if (!cur.exists)
                throw Error("NOT_FOUND");
              tx.update(sref, { deleted: true, deletedAt: snow, deletedBy: user.uid, updatedAt: snow });
              tx.create(saudit, { supplierId: sid, action: "delete", before: cur.data() || {}, actorUid: user.uid, actorEmail: user.email, at: snow });
            });
          } catch (e) {
            if (String(e && e.message) === "NOT_FOUND")
              return reply(404, { error: "Supplier not found." });
            console.error("SUPPLIER_DELETE_FAILURE", String(e && e.message || e).slice(0, 200));
            return reply(503, { error: "Delete did not confirm on the server. Try again." });
          }
          return reply(200, { ok: true, id: sid, deleted: true });
        }
        const name = String(sbody && sbody.name || "").trim().slice(0, 120);
        if (name.length < 2)
          return reply(400, { error: "Enter the supplier name." });
        const contactPerson = String(sbody && sbody.contactPerson || "").trim().slice(0, 80);
        const phone = String(sbody && sbody.phone || "").trim().slice(0, 30);
        const email = String(sbody && sbody.email || "").trim().slice(0, 120);
        if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
          return reply(400, { error: "Enter a valid supplier email, or leave it blank." });
        const gstin = String(sbody && sbody.gstin || "").trim().toUpperCase().slice(0, 20);
        const address = String(sbody && sbody.address || "").trim().slice(0, 300);
        const city = String(sbody && sbody.city || "").trim().slice(0, 60);
        const state = String(sbody && sbody.state || "").trim().slice(0, 60);
        const pincode = String(sbody && sbody.pincode || "").trim().slice(0, 10);
        const supplies = String(sbody && sbody.supplies || "").trim().slice(0, 120);
        const paymentTerms = String(sbody && sbody.paymentTerms || "").trim().slice(0, 60);
        const note = String(sbody && sbody.note || "").trim().slice(0, 500);
        const outstandingRaw = Number(sbody && sbody.outstanding);
        const outstanding = Number.isFinite(outstandingRaw) ? outstandingRaw : 0;
        const active = !(sbody && sbody.active === false);
        const record = { name, contactPerson, phone, email, gstin, address, city, state, pincode, supplies, paymentTerms, outstanding, note, active, updatedAt: snow, updatedBy: user.uid };
        try {
          await db2.runTransaction(async (tx) => {
            const cur = await tx.get(sref);
            if (cur.exists) {
              tx.update(sref, record);
              tx.create(saudit, { supplierId: sid, action: "update", before: cur.data() || {}, after: record, actorUid: user.uid, actorEmail: user.email, at: snow });
            } else {
              tx.create(sref, { ...record, createdAt: snow, createdBy: user.uid, deleted: false });
              tx.create(saudit, { supplierId: sid, action: "create", after: record, actorUid: user.uid, actorEmail: user.email, at: snow });
            }
          });
        } catch (e) {
          console.error("SUPPLIER_SAVE_FAILURE", String(e && e.message || e).slice(0, 200));
          return reply(503, { error: "Supplier could not be saved on the server. Try again." });
        }
        const back = await sref.get().catch(() => null);
        return reply(200, { ok: true, id: sid, supplier: back && back.exists ? back.data() : record });
      }
      if (path === "/api/owner/expense-save" || path === "/api/owner/expense-delete") {
        const owners = ["sksaharukhossain1996@gmail.com", "ecommerceunickdigital@gmail.com"];
        if (!owners.includes(String(user.email || "").toLowerCase()) || user.emailVerified !== true)
          return reply(403, { error: "Verified owner required" });
        if (request.method !== "POST")
          return reply(405, { error: "Method not allowed" });
        const body = await request.json().catch(() => null);
        const now = (/* @__PURE__ */ new Date()).toISOString();
        const id = String(body && body.id || "").trim();
        if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(id))
          return reply(400, { error: "Expense id required." });
        const ref = db2.collection("expenses").doc(id);
        const auditRef = db2.collection("expenseAudit").doc("EXA-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8));
        if (path === "/api/owner/expense-delete") {
          try {
            await db2.runTransaction(async (tx) => {
              const cur = await tx.get(ref);
              if (!cur.exists)
                throw Error("NOT_FOUND");
              tx.update(ref, { deleted: true, deletedAt: now, deletedBy: user.uid, updatedAt: now });
              tx.create(auditRef, { expenseId: id, action: "delete", before: cur.data() || {}, actorUid: user.uid, actorEmail: user.email, at: now });
            });
          } catch (e) {
            if (String(e && e.message) === "NOT_FOUND")
              return reply(404, { error: "Expense not found." });
            console.error("EXPENSE_DELETE_FAILURE", String(e && e.message || e).slice(0, 200));
            return reply(503, { error: "Delete did not confirm on the server. Try again." });
          }
          return reply(200, { ok: true, id, deleted: true });
        }
        const date = String(body && body.date || "").trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date))
          return reply(400, { error: "Pick a valid expense date." });
        const category = String(body && body.category || "").trim().slice(0, 40);
        if (category.length < 2)
          return reply(400, { error: "Enter an expense category." });
        const vendor = String(body && body.vendor || "").trim().slice(0, 120);
        const amount = Number(body && body.amount);
        const gstAmount = Number(body && body.gstAmount || 0);
        const paymentMode = String(body && body.paymentMode || "cash");
        if (!Number.isInteger(amount) || amount < 1)
          return reply(400, { error: "Enter an amount of at least 1 rupee." });
        if (!Number.isInteger(gstAmount) || gstAmount < 0 || gstAmount > amount)
          return reply(400, { error: "GST amount must be 0 or less than the total amount." });
        if (!["cash", "upi", "bank", "card", "other"].includes(paymentMode))
          return reply(400, { error: "Choose a valid payment mode." });
        const doc = {
          date,
          category,
          vendor,
          amount,
          gstAmount,
          paymentMode,
          note: String(body && body.note || "").slice(0, 500),
          receiptUrl: String(body && body.receiptUrl || "").slice(0, 500),
          updatedAt: now,
          updatedBy: user.uid,
          deleted: false
        };
        try {
          await db2.runTransaction(async (tx) => {
            const cur = await tx.get(ref);
            const before = cur.exists ? cur.data() || null : null;
            if (cur.exists)
              tx.update(ref, doc);
            else
              tx.create(ref, { ...doc, createdAt: now, createdBy: user.uid });
            tx.create(auditRef, { expenseId: id, action: cur.exists ? "update" : "create", before, after: doc, actorUid: user.uid, actorEmail: user.email, at: now });
          });
        } catch (e) {
          console.error("EXPENSE_SAVE_FAILURE", String(e && e.message || e).slice(0, 200));
          return reply(503, { error: "Save did not confirm on the server. Try again." });
        }
        const fresh = await dbRead(db2, ref);
        const d = fresh.exists ? fresh.data() || {} : {};
        return reply(200, { ok: true, id, verified: { date: String(d.date || ""), category: String(d.category || ""), amount: Number(d.amount) || 0, gstAmount: Number(d.gstAmount) || 0, paymentMode: String(d.paymentMode || "") } });
      }
      if (path === "/api/owner/employee-save" || path === "/api/owner/employee-delete") {
        const owners = ["sksaharukhossain1996@gmail.com", "ecommerceunickdigital@gmail.com"];
        if (!owners.includes(String(user.email || "").toLowerCase()) || user.emailVerified !== true)
          return reply(403, { error: "Verified owner required" });
        if (request.method !== "POST")
          return reply(405, { error: "Method not allowed" });
        const body = await request.json().catch(() => null);
        const now = (/* @__PURE__ */ new Date()).toISOString();
        const id = String(body && body.id || "").trim();
        if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(id))
          return reply(400, { error: "Employee id required." });
        const ref = db2.collection("hrEmployees").doc(id);
        if (path === "/api/owner/employee-delete") {
          try {
            await db2.runTransaction(async (tx) => {
              const cur = await tx.get(ref);
              if (!cur.exists)
                throw Error("NOT_FOUND");
              tx.update(ref, { deleted: true, deletedAt: now, deletedBy: user.uid, status: "resigned", updatedAt: now });
            });
          } catch (e) {
            if (String(e && e.message) === "NOT_FOUND")
              return reply(404, { error: "Employee not found." });
            console.error("EMPLOYEE_DELETE_FAILURE", String(e && e.message || e).slice(0, 200));
            return reply(503, { error: "Delete did not confirm on the server. Try again." });
          }
          return reply(200, { ok: true, id, deleted: true });
        }
        const name = String(body && body.name || "").trim().slice(0, 80);
        const email = String(body && body.email || "").trim().toLowerCase().slice(0, 120);
        const phone = String(body && body.phone || "").replace(/\D/g, "").slice(-10);
        const role = String(body && body.role || "inventory");
        const department = String(body && body.department || "").trim().slice(0, 60);
        const baseSalary = Number(body && body.baseSalary || 0);
        const joiningDate = String(body && body.joiningDate || "").trim().slice(0, 20);
        const status = String(body && body.status || "active");
        if (name.length < 2)
          return reply(400, { error: "Enter the employee name." });
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email))
          return reply(400, { error: "Enter a valid email or leave it blank." });
        if (!["manager", "inventory", "accountant"].includes(role))
          return reply(400, { error: "Choose a valid role. Owner access cannot be added here." });
        if (!["active", "on_leave", "resigned"].includes(status))
          return reply(400, { error: "Choose a valid status." });
        if (!Number.isInteger(baseSalary) || baseSalary < 0)
          return reply(400, { error: "Enter a monthly salary of 0 or more." });
        const doc = {
          name,
          email,
          phone,
          role,
          department,
          baseSalary,
          joiningDate,
          status,
          employeeCode: String(body && body.employeeCode || "").slice(0, 40),
          designation: String(body && body.designation || "").slice(0, 80),
          bankAccount: String(body && body.bankAccount || "").slice(0, 40),
          updatedAt: now,
          updatedBy: user.uid,
          deleted: false
        };
        const auditRef = db2.collection("hrChangeAudit").doc("HRA-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8));
        try {
          await db2.runTransaction(async (tx) => {
            const cur = await tx.get(ref);
            const before = cur.exists ? cur.data() || {} : null;
            if (cur.exists)
              tx.update(ref, doc);
            else
              tx.create(ref, { ...doc, createdAt: now, createdBy: user.uid });
            tx.create(auditRef, { employeeId: id, action: cur.exists ? "update" : "create", before, after: doc, actorUid: user.uid, actorEmail: user.email, at: now });
          });
        } catch (e) {
          console.error("EMPLOYEE_SAVE_FAILURE", String(e && e.message || e).slice(0, 200));
          return reply(503, { error: "Save did not confirm on the server. Try again." });
        }
        const fresh = await dbRead(db2, ref);
        const d = fresh.exists ? fresh.data() || {} : {};
        return reply(200, { ok: true, id, verified: { name: String(d.name || name), role: String(d.role || role), status: String(d.status || status) } });
      }
      if (path === "/api/owner/order-update") {
        const owners = ["sksaharukhossain1996@gmail.com", "ecommerceunickdigital@gmail.com"];
        if (!owners.includes(String(user.email || "").toLowerCase()) || user.emailVerified !== true)
          return reply(403, { error: "Verified owner required" });
        if (request.method !== "POST")
          return reply(405, { error: "Method not allowed" });
        const body = await request.json().catch(() => null);
        const orderId = String(body && body.orderId || "").trim();
        if (!/^UDECS-ORD-[A-Za-z0-9-]{1,64}$/.test(orderId))
          return reply(400, { error: "Order required." });
        const now = (/* @__PURE__ */ new Date()).toISOString();
        const ref = db2.collection("orders").doc(orderId);
        const auditRef = db2.collection("orderChangeAudit").doc("OCA-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8));
        let applied = {};
        try {
          await db2.runTransaction(async (tx) => {
            const cur = await tx.get(ref);
            if (!cur.exists)
              throw Error("NOT_FOUND");
            const before = cur.data() || {};
            const patch = { updatedAt: now };
            if (body.orderStatus !== void 0) {
              const st = String(body.orderStatus);
              if (!["pending", "processing", "packed", "shipped", "delivered"].includes(st))
                throw Error("BAD_STATUS");
              patch.orderStatus = st;
            }
            if (body.courierName !== void 0)
              patch.courierName = String(body.courierName).trim().slice(0, 120);
            if (body.trackingNumber !== void 0)
              patch.trackingNumber = String(body.trackingNumber).trim().slice(0, 60);
            if (body.note !== void 0)
              patch.ownerNote = String(body.note).trim().slice(0, 500);
            if (body.shippingAddress !== void 0) {
              const a = String(body.shippingAddress).trim().slice(0, 500);
              if (a.length < 5)
                throw Error("BAD_ADDRESS");
              patch.shippingAddress = a;
            }
            if (body.city !== void 0)
              patch.city = String(body.city).trim().slice(0, 120);
            if (body.state !== void 0)
              patch.state = String(body.state).trim().slice(0, 120);
            if (body.pincode !== void 0) {
              const pc = String(body.pincode).replace(/\D/g, "");
              if (pc.length !== 6)
                throw Error("BAD_PINCODE");
              patch.pincode = pc;
            }
            if (Object.keys(patch).length <= 1)
              throw Error("NOTHING_TO_SAVE");
            patch.updatedBy = user.uid;
            tx.update(ref, patch);
            tx.create(auditRef, { orderId, before: { orderStatus: before.orderStatus, courierName: before.courierName, trackingNumber: before.trackingNumber, shippingAddress: before.shippingAddress, city: before.city, state: before.state, pincode: before.pincode }, after: patch, actorUid: user.uid, actorEmail: user.email, at: now });
            applied = patch;
          });
        } catch (e) {
          const m = String(e && e.message || "ERR");
          if (m === "NOT_FOUND")
            return reply(404, { error: "Order not found." });
          if (m === "BAD_STATUS")
            return reply(400, { error: "Choose a valid order status. Use Delete to cancel an order." });
          if (m === "BAD_ADDRESS")
            return reply(400, { error: "Enter a full shipping address." });
          if (m === "BAD_PINCODE")
            return reply(400, { error: "PIN code must be 6 digits." });
          if (m === "NOTHING_TO_SAVE")
            return reply(400, { error: "Nothing to save." });
          console.error("ORDER_UPDATE_FAILURE", m.slice(0, 200));
          return reply(503, { error: "Save did not confirm on the server. Try again." });
        }
        const fresh = await dbRead(db2, ref);
        const d = fresh.exists ? fresh.data() || {} : {};
        return reply(200, { ok: true, orderId, verified: { orderStatus: String(d.orderStatus || ""), courierName: String(d.courierName || ""), trackingNumber: String(d.trackingNumber || ""), ownerNote: String(d.ownerNote || ""), shippingAddress: String(d.shippingAddress || ""), city: String(d.city || ""), state: String(d.state || ""), pincode: String(d.pincode || "") } });
      }
      if (path === "/api/owner/product-photo") {
        const owners = ["sksaharukhossain1996@gmail.com", "ecommerceunickdigital@gmail.com"];
        if (!owners.includes(String(user.email || "").toLowerCase()) || user.emailVerified !== true)
          return reply(403, { error: "Verified owner required" });
        if (request.method !== "POST")
          return reply(405, { error: "Method not allowed" });
        if (!env.MYSA_KV)
          return reply(503, { error: "Photo storage is not configured." });
        const body = await request.json().catch(() => null);
        const ref = String(body && body.ref || "").trim();
        const kind = body && body.kind === "thumb" ? "thumb" : "master";
        const index = Math.max(0, Math.min(5, Number(body && body.index) || 0));
        const dataUrl = String(body && body.dataUrl || "");
        if (!/^[A-Za-z0-9_-]{4,80}$/.test(ref))
          return reply(400, { error: "Invalid photo reference." });
        const m = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
        if (!m)
          return reply(400, { error: "Send a JPEG, PNG or WebP image." });
        const bytes = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
        const cap = kind === "thumb" ? 120000 : 5242880;
        if (!bytes.length || bytes.length > cap)
          return reply(400, { error: kind === "thumb" ? "Thumbnail is too large." : "Photo is larger than 5 MB." });
        const ext = m[1] === "jpg" ? "jpeg" : m[1];
        const key = "photo:" + ref + ":" + (kind === "thumb" ? "t" + index : String(index));
        await env.MYSA_KV.put(key, bytes, { metadata: { ct: "image/" + ext } });
        return reply(200, { ok: true, ref, kind, index, bytes: bytes.length, url: "/api/public/product-image?id=" + encodeURIComponent(ref) + "&i=" + index + (kind === "thumb" ? "&kind=thumb" : "") });
      }
      if (path === "/api/owner/product-create") {
        const owners = ["sksaharukhossain1996@gmail.com", "ecommerceunickdigital@gmail.com"];
        if (!owners.includes(String(user.email || "").toLowerCase()) || user.emailVerified !== true)
          return reply(403, { error: "Verified owner required" });
        if (request.method !== "POST")
          return reply(405, { error: "Method not allowed" });
        const body = await request.json().catch(() => null);
        const p = body && body.product;
        if (!p || typeof p !== "object")
          return reply(400, { error: "Product details required." });
        const id = String(p.id || "").trim();
        if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(id))
          return reply(400, { error: "Invalid product id." });
        const name = String(p.name || "").trim().slice(0, 160);
        if (name.length < 2)
          return reply(400, { error: "Enter the product name." });
        const category = ["kitchen", "sports", "wholesale", "industrial"].includes(String(p.category)) ? String(p.category) : "kitchen";
        const price = Number(p.price), wp = Number(p.wholesalePrice), stock = Number(p.stock), alert = Number(p.minStockAlert), gst = Number(p.gstRate), mrp = Number(p.originalPrice || 0);
        if (!Number.isFinite(price) || Math.abs(price * 100 - Math.round(price * 100)) > 1e-6 || price < 1)
          return reply(400, { error: "Enter a selling price of at least 1 rupee, up to 2 decimals." });
        if (!Number.isFinite(wp) || Math.abs(wp * 100 - Math.round(wp * 100)) > 1e-6 || wp < 0)
          return reply(400, { error: "Enter a wholesale price of 0 or more, up to 2 decimals." });
        if (!Number.isInteger(stock) || stock < 0)
          return reply(400, { error: "Enter a whole stock quantity of 0 or more." });
        if (!Number.isInteger(alert) || alert < 0)
          return reply(400, { error: "Enter a low-stock alert of 0 or more." });
        if (![0, 5, 12, 18, 28].includes(gst))
          return reply(400, { error: "GST rate must be 0, 5, 12, 18 or 28 percent." });
        if (mrp > 0 && price > mrp)
          return reply(400, { error: "Selling price cannot be more than MRP." });
        const hsn = String(p.hsn || "").trim();
        if (!/^[0-9]{4,8}$/.test(hsn))
          return reply(400, { error: "HSN must be 4 to 8 digits." });
        const sku = String(p.sku || "").trim().slice(0, 60);
        if (sku.length < 2)
          return reply(400, { error: "Enter a SKU." });
        const photos = Array.isArray(p.photos) ? p.photos.filter((x) => typeof x === "string" && x.length <= 500).slice(0, 10) : [];
        const now = (/* @__PURE__ */ new Date()).toISOString();
        const doc = {
          name,
          nameBn: String(p.nameBn || name).slice(0, 160),
          nameHi: String(p.nameHi || name).slice(0, 160),
          category,
          sku,
          hsn,
          price,
          originalPrice: mrp > 0 ? mrp : 0,
          wholesalePrice: wp,
          minWholesaleQty: Number.isInteger(Number(p.minWholesaleQty)) ? Number(p.minWholesaleQty) : 1,
          stock,
          minStockAlert: alert,
          rating: 0,
          reviewsCount: 0,
          imageIcon: String(p.imageIcon || "i-box").slice(0, 40),
          imageUrl: String(p.imageUrl || "").slice(0, 500),
          thumbUrl: String(p.thumbUrl || "").slice(0, 500),
          photos,
          description: String(p.description || "").slice(0, 4e3),
          descriptionBn: String(p.descriptionBn || p.description || "").slice(0, 4e3),
          gstRate: gst,
          featured: p.featured === true,
          gstExtra: p.gstExtra === true,
          minimumOrderQty: Number.isInteger(Number(p.minimumOrderQty)) ? Number(p.minimumOrderQty) : 1,
          quantityStep: Number.isInteger(Number(p.quantityStep)) ? Number(p.quantityStep) : 1,
          hidden: false,
          source: "admin",
          createdBy: user.uid,
          createdAt: now,
          updatedAt: now
        };
        const ref = db2.collection("products").doc(id);
        const auditRef = db2.collection("productChangeAudit").doc("PCA-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8));
        try {
          await db2.runTransaction(async (tx) => {
            const cur = await tx.get(ref);
            if (cur.exists)
              throw Error("EXISTS");
            const indexWrite = await prepareCatalogIndex(tx, id, null, doc);
            tx.create(ref, doc);
            indexWrite();
            tx.create(auditRef, { productId: id, action: "create", after: doc, actorUid: user.uid, actorEmail: user.email, at: now });
          });
        } catch (e) {
          const m = String(e && e.message || "ERR");
          if (m === "EXISTS")
            return reply(409, { error: "A product with this id already exists." });
          console.error("PRODUCT_CREATE_FAILURE", m.slice(0, 200));
          return reply(503, { error: "Save did not confirm on the server. Try again." });
        }
        const fresh = await dbRead(db2, ref);
        const d = fresh.exists ? fresh.data() || {} : {};
        await purgePublicCatalog(env);
        return reply(200, { ok: true, id, name: String(d.name || name), sku: String(d.sku || sku) });
      }
      if (path === "/api/owner/product-archive") {
        const owners = ["sksaharukhossain1996@gmail.com", "ecommerceunickdigital@gmail.com"];
        if (!owners.includes(String(user.email || "").toLowerCase()) || user.emailVerified !== true)
          return reply(403, { error: "Verified owner required" });
        if (request.method !== "POST")
          return reply(405, { error: "Method not allowed" });
        const body = await request.json().catch(() => null);
        const productId = String(body && body.productId || "").trim();
        if (!productId || productId.length > 120)
          return reply(400, { error: "Product required." });
        const now = (/* @__PURE__ */ new Date()).toISOString();
        const ref = db2.collection("products").doc(productId);
        const auditRef = db2.collection("productChangeAudit").doc("PCA-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8));
        try {
          await db2.runTransaction(async (tx) => {
            const cur = await tx.get(ref);
            if (!cur.exists)
              throw Error("NOT_FOUND");
            const before = cur.data() || {};
            if (before.supplier === "rajkot" || before.stockManaged === false || before.gatewayVerification === true)
              throw Error("LOCKED");
            const patch = { hidden: true, archiveReason: "Owner reviewed removal from catalog", archivedBy: user.uid, archivedAt: now, updatedAt: now, productChangeAuditId: auditRef.id };
            const indexWrite = await prepareCatalogIndex(tx, productId, before, { ...before, ...patch });
            tx.update(ref, patch);
            indexWrite();
            tx.create(auditRef, { productId, action: "archive", before: { hidden: before.hidden, name: before.name }, after: patch, actorUid: user.uid, actorEmail: user.email, at: now });
          });
        } catch (e) {
          const m = String(e && e.message || "ERR");
          if (m === "NOT_FOUND")
            return reply(404, { error: "Product not found." });
          if (m === "LOCKED")
            return reply(409, { error: "Supplier-linked, hidden or verification products cannot be deleted here." });
          console.error("PRODUCT_ARCHIVE_FAILURE", m.slice(0, 200));
          return reply(503, { error: "Delete did not confirm on the server. Try again." });
        }
        const fresh = await dbRead(db2, ref);
        const d = fresh.exists ? fresh.data() || {} : {};
        await purgePublicCatalog(env);
        return reply(200, { ok: true, productId, hidden: d.hidden === true });
      }
      if (path === "/api/owner/customer-save" || path === "/api/owner/customer-delete") {
        const owners = ["sksaharukhossain1996@gmail.com", "ecommerceunickdigital@gmail.com"];
        if (!owners.includes(String(user.email || "").toLowerCase()) || user.emailVerified !== true)
          return reply(403, { error: "Verified owner required" });
        if (request.method !== "POST")
          return reply(405, { error: "Method not allowed" });
        const body = await request.json().catch(() => null);
        const now = (/* @__PURE__ */ new Date()).toISOString();
        if (path === "/api/owner/customer-delete") {
          const id = String(body && body.id || "").trim();
          if (!id || id.length > 160)
            return reply(400, { error: "Customer required." });
          const ref2 = db2.collection("customers").doc(id);
          try {
            await db2.runTransaction(async (tx) => {
              const cur = await tx.get(ref2);
              if (!cur.exists)
                throw Error("NOT_FOUND");
              tx.update(ref2, { deleted: true, deletedAt: now, deletedBy: user.uid, updatedAt: now });
            });
          } catch (e) {
            if (String(e && e.message) === "NOT_FOUND")
              return reply(404, { error: "Customer not found." });
            console.error("CUSTOMER_DELETE_FAILURE", String(e && e.message || e).slice(0, 200));
            return reply(503, { error: "Delete did not confirm on the server. Try again." });
          }
          return reply(200, { ok: true, id, deleted: true });
        }
        const name = String(body && body.name || "").trim().slice(0, 80);
        const phone = String(body && body.phone || "").replace(/\D/g, "").slice(-10);
        const email = String(body && body.email || "").trim().slice(0, 120).toLowerCase();
        const gstin = String(body && body.gstin || "").trim().toUpperCase().slice(0, 20);
        const address = String(body && body.address || "").trim().slice(0, 400);
        const type = String(body && body.type || "retail").toLowerCase() === "b2b" ? "b2b" : "retail";
        if (name.length < 2)
          return reply(400, { error: "Enter the customer name." });
        if (phone.length !== 10)
          return reply(400, { error: "Enter a 10-digit mobile number." });
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email))
          return reply(400, { error: "Enter a valid email or leave it blank." });
        if (gstin && gstin.length !== 15)
          return reply(400, { error: "GSTIN must be 15 characters." });
        const wanted = String(body && body.id || "").trim();
        const docId = wanted || "ADM-" + phone + "-" + Date.now().toString(36);
        const ref = db2.collection("customers").doc(docId);
        const patch = { name, phone, email, gstin, address, type, source: "admin", updatedAt: now, updatedBy: user.uid };
        try {
          await db2.runTransaction(async (tx) => {
            const cur = await tx.get(ref);
            if (cur.exists)
              tx.update(ref, { ...patch, deleted: false });
            else
              tx.create(ref, { ...patch, createdAt: now });
          });
        } catch (e) {
          console.error("CUSTOMER_SAVE_FAILURE", String(e && e.message || e).slice(0, 200));
          return reply(503, { error: "Save did not confirm on the server. Try again." });
        }
        const fresh = await dbRead(db2, ref);
        const d = fresh.exists ? fresh.data() || {} : {};
        return reply(200, { ok: true, id: docId, name: String(d.name || name), phone: String(d.phone || phone) });
      }
      if (path === "/api/owner/stock-adjust" || path === "/api/owner/product-patch") {
        const owners = ["sksaharukhossain1996@gmail.com", "ecommerceunickdigital@gmail.com"];
        if (!owners.includes(String(user.email || "").toLowerCase()) || user.emailVerified !== true)
          return reply(403, { error: "Verified owner required" });
        if (request.method !== "POST")
          return reply(405, { error: "Method not allowed" });
        const body = await request.json().catch(() => null);
        const productId = String(body && body.productId || "").trim();
        if (!productId || productId.length > 120)
          return reply(400, { error: "Product required" });
        const now = (/* @__PURE__ */ new Date()).toISOString();
        const ref = db2.collection("products").doc(productId);
        const auditRef = db2.collection("productChangeAudit").doc("PCA-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8));
        let applied = null, failure = "";
        try {
          await db2.runTransaction(async (tx) => {
            const cur = await tx.get(ref);
            if (!cur.exists)
              throw Error("NOT_FOUND");
            const before = cur.data() || {};
            if (before.stockManaged === false)
              throw Error("STOCK_NOT_MANAGED");
            let patch, action;
            if (path === "/api/owner/stock-adjust") {
              const delta = Number(body && body.delta);
              if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 1e5)
                throw Error("BAD_DELTA");
              const reason = String(body && body.reason || "").trim().slice(0, 200);
              if (reason.length < 3)
                throw Error("REASON");
              const nextStock = Math.max(0, (Number(before.stock) || 0) + delta);
              patch = { stock: nextStock, updatedAt: now, stockAdjustedAt: now, stockAdjustedBy: user.uid, stockAdjustReason: reason };
              action = "stock";
              applied = { stock: nextStock, delta, reason };
            } else {
              const b = body || {};
              patch = { updatedAt: now };
              const beforePrice = Number(before.price) || 0;
              const beforeMrp = Number(before.originalPrice) || 0;
              let nextPrice = beforePrice, nextMrp = beforeMrp;
              if (b.stock !== void 0) {
                const stock = Number(b.stock);
                if (!Number.isInteger(stock) || stock < 0 || stock > 1e7)
                  throw Error("BAD_STOCK");
                patch.stock = stock;
              }
              if (b.minStockAlert !== void 0) {
                const minStockAlert = Number(b.minStockAlert);
                if (!Number.isInteger(minStockAlert) || minStockAlert < 0 || minStockAlert > 1e5)
                  throw Error("BAD_THRESHOLD");
                patch.minStockAlert = minStockAlert;
              }
              if (b.price !== void 0) {
                const price = Number(b.price);
                if (!Number.isInteger(price) || price < 1 || price > 1e8)
                  throw Error("BAD_PRICE");
                nextPrice = price;
                patch.price = price;
              }
              if (b.originalPrice !== void 0) {
                const mrp = Number(b.originalPrice);
                if (!Number.isInteger(mrp) || mrp < 0 || mrp > 1e8)
                  throw Error("BAD_MRP");
                nextMrp = mrp;
                patch.originalPrice = mrp;
              }
              if (b.name !== void 0) {
                const nm = String(b.name).trim().slice(0, 160);
                if (nm.length < 2)
                  throw Error("BAD_NAME");
                patch.name = nm;
              }
              if (b.description !== void 0) {
                patch.description = String(b.description).trim().slice(0, 4e3);
              }
              if (b.wholesalePrice !== void 0) {
                const wp = Number(b.wholesalePrice);
                if (!Number.isInteger(wp) || wp < 0 || wp > 1e8)
                  throw Error("BAD_WHOLESALE");
                patch.wholesalePrice = wp;
              }
              if (b.hsn !== void 0) {
                const hsn = String(b.hsn).trim();
                if (!/^[0-9]{4,8}$/.test(hsn))
                  throw Error("BAD_HSN");
                patch.hsn = hsn;
              }
              if (b.gstRate !== void 0) {
                const g = Number(b.gstRate);
                if (![0, 5, 12, 18, 28].includes(g))
                  throw Error("BAD_GST");
                patch.gstRate = g;
              }
              if (b.sku !== void 0) {
                const newSku = String(b.sku).trim().slice(0, 60);
                if (newSku.length < 2)
                  throw Error("BAD_SKU");
                const currentSku = String(before.sku || "");
                if (newSku !== currentSku) {
                  const clash = await db2.findBySku(newSku);
                  if (clash.some((x) => x.id !== productId))
                    throw Error("SKU_TAKEN:" + (clash.find((x) => x.id !== productId)?.name || "another product"));
                  const prev = Array.isArray(before.previousSkus) ? before.previousSkus.filter((x) => typeof x === "string") : [];
                  patch.sku = newSku;
                  patch.previousSkus = [.../* @__PURE__ */ new Set([...prev, currentSku])].filter(Boolean).slice(-20);
                  patch.skuChangedAt = now;
                }
              }
              if (b.category !== void 0) {
                const cat = String(b.category);
                if (!["kitchen", "sports", "wholesale", "industrial"].includes(cat))
                  throw Error("BAD_CATEGORY");
                patch.category = cat;
              }
              if (b.imageUrl !== void 0)
                patch.imageUrl = String(b.imageUrl).trim().slice(0, 500);
              if (b.photos !== void 0) {
                if (!Array.isArray(b.photos))
                  throw Error("BAD_PHOTOS");
                patch.photos = b.photos.filter((x) => typeof x === "string" && x.length <= 500).slice(0, 10);
              }
              if (b.brand !== void 0)
                patch.brand = String(b.brand).trim().slice(0, 80);
              if (b.barcode !== void 0) {
                const bc = String(b.barcode).trim();
                if (bc && !/^[0-9A-Za-z-]{6,40}$/.test(bc))
                  throw Error("BAD_BARCODE");
                patch.barcode = bc;
              }
              if (b.hidden !== void 0) {
                if (typeof b.hidden !== "boolean")
                  throw Error("BAD_HIDDEN");
                patch.hidden = b.hidden;
                patch.hiddenAt = b.hidden ? now : null;
              }
              if (patch.price !== void 0 || patch.originalPrice !== void 0) {
                if (nextMrp > 0 && nextPrice > nextMrp)
                  throw Error("PRICE_ABOVE_MRP");
                if (nextPrice < 1)
                  throw Error("BAD_PRICE");
                patch.priceUpdatedAt = now;
                patch.priceUpdatedBy = user.uid;
              }
              if (Object.keys(patch).length <= 1)
                throw Error("NOTHING_TO_SAVE");
              action = "fields";
              applied = { stock: patch.stock, minStockAlert: patch.minStockAlert, price: patch.price, originalPrice: patch.originalPrice };
            }
            const indexWrite = await prepareCatalogIndex(tx, productId, before, { ...before, ...patch });
            tx.update(ref, patch);
            indexWrite();
            tx.create(auditRef, { productId, action, before: { stock: before.stock, minStockAlert: before.minStockAlert }, after: patch, actorUid: user.uid, actorEmail: user.email, at: now });
          });
        } catch (e) {
          failure = String(e && e.message || "ERR");
          if (failure === "NOT_FOUND")
            return reply(404, { error: "Product not found." });
          if (failure === "STOCK_NOT_MANAGED")
            return reply(409, { error: "Stock for this product is managed by the supplier, not here." });
          if (failure === "REASON")
            return reply(400, { error: "Enter a short reason (at least 3 characters)." });
          if (failure === "BAD_DELTA")
            return reply(400, { error: "Enter a whole number change, not zero." });
          if (failure === "BAD_THRESHOLD")
            return reply(400, { error: "Enter a low-stock alert of 0 or more." });
          if (failure === "BAD_STOCK")
            return reply(400, { error: "Enter a whole stock quantity of 0 or more." });
          if (failure === "BAD_PRICE")
            return reply(400, { error: "Enter a selling price of at least 1 rupee." });
          if (failure === "BAD_MRP")
            return reply(400, { error: "Enter a valid MRP." });
          if (failure === "PRICE_ABOVE_MRP")
            return reply(400, { error: "Selling price cannot be more than MRP. Fix the MRP first." });
          if (failure === "NOTHING_TO_SAVE")
            return reply(400, { error: "Nothing to save." });
          if (failure === "BAD_NAME")
            return reply(400, { error: "Enter the product name (at least 2 characters)." });
          if (failure === "BAD_WHOLESALE")
            return reply(400, { error: "Enter a whole wholesale price of 0 or more." });
          if (failure === "BAD_HSN")
            return reply(400, { error: "HSN must be 4 to 8 digits." });
          if (failure === "BAD_GST")
            return reply(400, { error: "GST rate must be 0, 5, 12, 18 or 28 percent." });
          if (failure === "BAD_CATEGORY")
            return reply(400, { error: "Choose a valid category." });
          if (failure === "BAD_SKU")
            return reply(400, { error: "Enter a SKU of at least 2 characters." });
          if (failure.startsWith("SKU_TAKEN:"))
            return reply(409, { error: "This SKU is already used by " + failure.slice(10) + "." });
          if (failure === "BAD_PHOTOS")
            return reply(400, { error: "Photos must be a list of image links." });
          if (failure === "BAD_BARCODE")
            return reply(400, { error: "Barcode must be 6-40 letters, digits or dashes." });
          console.error("STOCK_WRITE_FAILURE", failure.slice(0, 200));
          return reply(503, { error: "Save did not confirm on the server. Try again." });
        }
        const fresh = await dbRead(db2, ref);
        const d = fresh.exists ? fresh.data() || {} : {};
        await purgePublicCatalog(env);
        return reply(200, { ok: true, ...applied, verified: { stock: Number(d.stock) || 0, minStockAlert: Number(d.minStockAlert) || 0, price: Number(d.price) || 0, originalPrice: Number(d.originalPrice) || 0, name: String(d.name || ""), category: String(d.category || ""), imageUrl: String(d.imageUrl || ""), brand: String(d.brand || ""), barcode: String(d.barcode || ""), photos: Array.isArray(d.photos) ? d.photos.length : 0, hidden: d.hidden === true }, auditId: auditRef.id });
      }
      if (path === "/api/owner/order-archive") {
        const owners = ["sksaharukhossain1996@gmail.com", "ecommerceunickdigital@gmail.com"];
        if (!owners.includes(user.email) || user.emailVerified !== true)
          return reply(403, { error: "Verified owner required" });
        const stateRef = db2.collection("orderArchiveState").doc("visibility");
        const since = new Date(Date.now() - 90 * 864e5).toISOString();
        const supported = /* @__PURE__ */ __name(async () => db2.recentOrderIds(since, 200), "supported");
        if (request.method === "GET") {
          const [state, supportedIds] = await Promise.all([db2.runTransaction(async (tx) => tx.get(stateRef)), supported()]);
          const archivedIds = state.exists && Array.isArray(state.data().archivedIds) ? state.data().archivedIds.filter((x) => typeof x === "string").slice(0, 500) : [];
          return reply(200, { archivedIds, supportedIds, scope: "visibility-only" });
        }
        if (request.method === "POST") {
          const body = await request.json().catch(() => null);
          if (!body || typeof body.archived !== "boolean" || !Array.isArray(body.orderIds))
            return reply(400, { error: "Invalid archive request" });
          const wanted = body.orderIds.filter((x) => typeof x === "string" && validId(x)).slice(0, 500);
          const allowed2 = new Set(await supported());
          const next = await db2.runTransaction(async (tx) => {
            const cur = await tx.get(stateRef);
            const prev = cur.exists && Array.isArray(cur.data().archivedIds) ? cur.data().archivedIds.filter((x) => typeof x === "string") : [];
            const set = new Set(prev);
            for (const id of wanted) {
              if (!allowed2.has(id))
                continue;
              if (body.archived)
                set.add(id);
              else
                set.delete(id);
            }
            const archivedIds = [...set].slice(0, 500);
            const now = (/* @__PURE__ */ new Date()).toISOString();
            if (cur.exists)
              tx.update(stateRef, { archivedIds, updatedAt: now, updatedBy: user.uid });
            else
              tx.create(stateRef, { archivedIds, updatedAt: now, updatedBy: user.uid });
            return archivedIds;
          });
          return reply(200, { archivedIds: next, supportedIds: [...allowed2], scope: "visibility-only" });
        }
        return reply(405, { error: "Method not allowed" });
      }
      if (path === "/api/owner/service-leads") {
        const owners = ["sksaharukhossain1996@gmail.com", "ecommerceunickdigital@gmail.com"];
        if (!owners.includes(user.email) || user.emailVerified !== true)
          return reply(403, { error: "Verified owner required" });
        if (request.method !== "GET")
          return reply(405, { error: "Method not allowed" });
        const leads = await db2.serviceLeads(201);
        return reply(200, { leads, count: leads.length, scope: "owner-read" });
      }
      if (path.startsWith("/api/owner/service-leads/") && request.method === "POST") {
        try {
          const owners = ["sksaharukhossain1996@gmail.com", "ecommerceunickdigital@gmail.com"];
          if (!owners.includes(user.email) || user.emailVerified !== true)
            return reply(403, { error: "Verified owner required" });
          const body = await request.json().catch(() => null);
          const rawId = body && typeof body.id === "string" ? body.id : "";
          if (!/^(manual|import|web)-[A-Za-z0-9-]{1,80}$/.test(rawId))
            return reply(400, { error: "Invalid lead reference" });
          const ref = db2.collection("serviceLeads").doc(rawId), pub = db2.collection("serviceReviewsPublic").doc(rawId);
          const now = (/* @__PURE__ */ new Date()).toISOString();
          const readBack = /* @__PURE__ */ __name(async () => {
            const cur = await db2.read("serviceLeads", rawId);
            return cur.exists ? { id: cur.id, ...cur.data() } : null;
          }, "readBack");
          if (path === "/api/owner/service-leads/add") {
            const input = cleanLeadInput(body);
            const source = body && body.source === "owner_csv" ? "owner_csv" : "owner_manual";
            await db2.runTransaction(async (tx) => {
              const cur = await tx.get(ref);
              if (cur.exists)
                throw Error("Reference already exists. Nothing overwritten.");
              tx.create(ref, { ...input, source, status: "New leads", statusHistory: [{ stage: "New leads", at: now, by: user.uid }], consent: true, createdAt: now, createdBy: user.uid });
            });
            const lead = await readBack();
            if (!lead || lead.source !== source)
              return reply(503, { error: "Save unverified. Refresh before retrying." });
            return reply(200, { ok: true, lead });
          }
          if (path === "/api/owner/service-leads/delete") {
            const before = await db2.read("serviceLeads", rawId);
            if (!before.exists)
              return reply(200, { ok: true, id: rawId, alreadyGone: true });
            if (before.data().deletedAt)
              return reply(200, { ok: true, id: rawId, alreadyGone: true });
            const pubBefore = await db2.read("serviceReviewsPublic", rawId);
            await db2.runTransaction(async (tx) => {
              tx.update(ref, { deletedAt: now, deletedBy: user.uid, deletedReason: "owner_delete" });
              if (pubBefore.exists)
                tx.update(pub, { hidden: true, hiddenAt: now });
            });
            const left = await readBack();
            if (!left || !left.deletedAt)
              return reply(503, { error: "Delete unverified. Refresh before retrying." });
            return reply(200, { ok: true, id: rawId, softDeleted: true });
          }
          if (path === "/api/owner/service-leads/status") {
            const next = body && typeof body.next === "string" ? body.next : "";
            if (!SERVICE_STAGES.includes(next))
              return reply(400, { error: "Choose a listed stage." });
            let rating = 0, review = "";
            if (next === "Customer feedback") {
              rating = Number(body && body.rating);
              review = body && typeof body.review === "string" ? body.review.trim() : "";
              if (!Number.isInteger(rating) || rating < 1 || rating > 5)
                return reply(400, { error: "Choose 1 to 5 stars." });
              if (!review || review.length > 2e3 || /[\u0000-\u001f]/.test(review))
                return reply(400, { error: "Enter the customer review, up to 2000 characters." });
            }
            await db2.runTransaction(async (tx) => {
              const cur = await tx.get(ref);
              if (!cur.exists)
                throw Error("Entry no longer exists.");
              const d = cur.data(), current = typeof d.status === "string" ? d.status : "New leads";
              if (current === next)
                return;
              if (SERVICE_STAGES.indexOf(next) !== SERVICE_STAGES.indexOf(current) + 1)
                throw Error("Move one stage at a time.");
              const history = Array.isArray(d.statusHistory) ? d.statusHistory : [{ stage: current, at: typeof d.createdAt === "string" ? d.createdAt : now, by: "legacy" }];
              tx.update(ref, { status: next, statusUpdatedAt: now, statusUpdatedBy: user.uid, statusHistory: [...history, { stage: next, at: now, by: user.uid }], ...next === "Customer feedback" ? { rating, review } : {} });
            });
            const lead = await readBack();
            if (!lead || lead.status !== next)
              return reply(503, { error: "Status save unverified. Refresh before retrying." });
            return reply(200, { ok: true, lead });
          }
          if (path === "/api/owner/service-leads/publish") {
            const publish = body && body.publish === true;
            let displayName = "";
            if (publish) {
              displayName = body && typeof body.displayName === "string" ? body.displayName.trim() : "";
              if (body && body.permission !== true)
                return reply(400, { error: "Customer permission for public display is required." });
              if (!displayName || displayName.length > 80 || /[\u0000-\u001f]/.test(displayName))
                return reply(400, { error: "Review the public display name." });
            }
            const pubBefore = await db2.read("serviceReviewsPublic", rawId);
            await db2.runTransaction(async (tx) => {
              const cur = await tx.get(ref);
              if (!cur.exists)
                throw Error("Lead no longer exists.");
              const d = cur.data(), p = pubBefore;
              if (publish) {
                const rating = Number(d.rating), review = typeof d.review === "string" ? d.review : "";
                if (!Number.isInteger(rating) || rating < 1 || rating > 5 || !review)
                  throw Error("Record customer feedback before publishing it.");
                const record = { displayName, rating, review, publishedAt: now };
                if (p.exists)
                  tx.update(pub, record);
                else
                  tx.create(pub, record);
                tx.update(ref, { reviewPublished: true, publicDisplayName: displayName, reviewPublicationPermission: true, reviewPublishedBy: user.uid, reviewPublishedAt: now });
              } else {
                if (p.exists)
                  tx.remove(pub);
                tx.update(ref, { reviewPublished: false, publicDisplayName: "", reviewPublicationPermission: false, reviewPublishedBy: user.uid, reviewPublishedAt: now });
              }
            });
            const lead = await readBack();
            if (!lead || lead.reviewPublished === true !== publish)
              return reply(503, { error: "Publication state unverified. Refresh before retrying." });
            return reply(200, { ok: true, lead });
          }
          return reply(404, { error: "Not found" });
        } catch (e) {
          return reply(503, { error: "The lead change did not save. Refresh and try again." });
        }
      }
      if (path === "/api/orders/mine" && request.method === "GET") {
        const cursor = new URL(request.url).searchParams.get("cursor");
        if (cursor && cursor.length > 1024)
          return reply(400, { error: "Invalid order cursor" });
        const page = await db2.ownedOrders(user.uid, cursor);
        return reply(200, { orders: page.orders.map(publicOrder), nextCursor: page.nextCursor });
      }
      if (path === "/api/orders/cancel" && request.method === "POST") {
        if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json")
          return reply(400, { error: "JSON required" });
        const text2 = await request.text();
        if (text2.length > 512)
          return reply(413, { error: "Request too large" });
        const data = JSON.parse(text2);
        return reply(200, { order: publicOrder(await orderService(db2).cancel(data.orderId, user.uid)) });
      }
      if (path === "/api/orders/recover" && request.method === "GET") {
        const result = await orderService(db2).recover(request.headers.get("Idempotency-Key"), user);
        return reply(200, result.found ? { found: true, order: publicOrder(result.order) } : { found: false });
      }
      if (path === "/api/orders/create" && request.method === "POST") {
        if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json")
          return reply(400, { error: "JSON required" });
        const text2 = await request.text();
        if (new TextEncoder().encode(text2).length > 32768)
          return reply(413, { error: "Request too large" });
        const data = JSON.parse(text2);
        if (data.paymentMethod === "payu" && env.CUSTOMER_PAYU_ENABLED !== "true")
          return reply(503, { error: "Customer PayU temporarily unavailable. No order created." });
        const result = await orderService(db2).create(data, request.headers.get("Idempotency-Key"), user);
        kickAlerts(env, db2, fetcher);
        if (result.order.paymentMethod === "udecspay") {
          const o = result.order;
          if (!o.udecsPayLinkId) {
            if (!env.UDECS_PAY_API_KEY)
              return reply(503, { error: "UDECS Pay is temporarily unavailable. Your order is saved; contact support with your order ID to complete payment." });
            let pj;
            try {
              pj = await udecsPayCreateLink(env, o, fetcher);
            } catch {
              return reply(503, { error: "UDECS Pay is temporarily unavailable. Your order is saved; contact support with your order ID to complete payment." });
            }
            await db2.runTransaction(async (tx) => {
              const ref = db2.collection("orders").doc(o.id), cur = await tx.get(ref);
              if (cur.exists && !cur.data().udecsPayLinkId)
                tx.update(ref, { udecsPayLinkId: pj.id, udecsPayUrl: pj.url, udecsPayExpiresAt: pj.expiresAt, updatedAt: (/* @__PURE__ */ new Date()).toISOString() });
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
      if (e.message === "SIGN_IN")
        return reply(401, { error: "Verified email customer sign-in required" });
      const status = { COD_PAUSED: 409, REGISTRATION_REQUIRED: 409, INVALID: 400, UNSUPPORTED: 400, WHOLESALE_REVIEW: 409, CONFLICT: 409, PRICE_CHANGED: 409, OUT_OF_STOCK: 409, QUOTE_REQUIRED: 409, PRODUCT_CHANGED: 409, PRODUCT_INVALID: 409, FORBIDDEN: 403, NOT_FOUND: 404, MANUAL_REVIEW: 409, LEGACY_ORDER: 409 }[e.code] || 503;
      return reply(status, { code: e.code || "UNAVAILABLE", error: status === 503 ? "Order not confirmed. Keep the same request reference and contact support if needed." : e.message });
    }
  } };
}
__name(router, "router");
__name2(router, "router");
var localServerTokens = /* @__PURE__ */ new WeakMap();
async function sharedServerToken(env) {
  const cached = localServerTokens.get(env);
  if (cached && Date.now() < cached.until)
    return cached.token;
  const service = env.RATE_LIMITER.get(env.RATE_LIMITER.idFromName("__order_oauth_cache"));
  const r = await service.fetch("https://internal/oauth");
  if (!r.ok)
    throw Error("Server credential unavailable");
  const j = await r.json();
  if (!j.token || !j.until || Date.now() >= j.until)
    throw Error("Server credential unavailable");
  localServerTokens.set(env, j);
  return j.token;
}
__name(sharedServerToken, "sharedServerToken");
__name2(sharedServerToken, "sharedServerToken");
function alertDiagnostic(error, stage) {
  const known = ["ABORTED", "RESOURCE_EXHAUSTED", "PERMISSION_DENIED", "UNAUTHENTICATED", "FAILED_PRECONDITION", "UNAVAILABLE", "DEADLINE_EXCEEDED", "DATABASE_ERROR"];
  let code = known.includes(error?.safeStatus) ? error.safeStatus : "UNCLASSIFIED";
  if (error?.message === "ORDER_ALERTS_MISSING_KEY")
    code = "MISSING_SENDER_KEY";
  if (error?.message === "Server credential unavailable")
    code = "SERVER_AUTH_UNAVAILABLE";
  const httpStatus = Number.isInteger(error?.safeHttpStatus) && error.safeHttpStatus >= 400 && error.safeHttpStatus <= 599 ? error.safeHttpStatus : null;
  const operation = ["runQuery", "beginTransaction", "batchGet", "commit", "rollback", "other"].includes(error?.safeOperation) ? error.safeOperation : null;
  return { stage, code, httpStatus, operation };
}
__name(alertDiagnostic, "alertDiagnostic");
__name2(alertDiagnostic, "alertDiagnostic");
var worker_default = { ...router(), async scheduled(event, env, ctx) {
  ctx.waitUntil((async () => {
    let stage = "server_auth";
    try {
      const token = await sharedServerToken(env);
      stage = "outbox_processing";
      const db2 = restDb(env.FIREBASE_PROJECT_ID, token);
      const result = await runAlerts(env, { db: db2 });
      console.log("ORDER_ALERTS_RESULT", JSON.stringify(result));
      stage = "reservation_sweep";
      const swept = await releaseStaleReservations(db2);
      console.log("RESERVATION_SWEEP", JSON.stringify(swept));
    } catch (error) {
      console.error("ORDER_ALERTS_FAILURE", JSON.stringify(alertDiagnostic(error, stage)));
      throw Error("Order alert sender failed; inspect safe stage/code log");
    }
  })());
} };
var ownerTestDb = /* @__PURE__ */ __name(async (env) => restDb(env.FIREBASE_PROJECT_ID, await sharedServerToken(env)), "ownerTestDb");
var isolatedOwnerRoute = ownerTestRouter({
  verify: principal,
  loadCurrent: async (env) => loadFixture(env, await ownerTestDb(env)),
  store: (env) => ({ claim: async (...a) => isolatedStore(await ownerTestDb(env), { recipientKey: waRecipientKey }).claim(...a), recheck: async (...a) => isolatedStore(await ownerTestDb(env), { recipientKey: waRecipientKey }).recheck(...a), finish: async (...a) => isolatedStore(await ownerTestDb(env), { recipientKey: waRecipientKey }).finish(...a) }),
  prepare: async (env, c) => prepareFixture(await ownerTestDb(env), c),
  readiness: async (env) => env.WA_TEMPLATE_SENDER.ownerTestReadiness(),
  sender: async (env, s) => env.WA_TEMPLATE_SENDER.sendOwnerFixture(s)
});
var preservedOrderFetch = worker_default.fetch;
var activeCtx = null;
function kickAlerts(env, db2, fetcher) {
  if (!activeCtx || typeof activeCtx.waitUntil !== "function")
    return;
  try {
    activeCtx.waitUntil(
      (async () => {
        try {
          const result = await runAlerts(env, { db: db2, fetcher });
          console.log("ORDER_ALERTS_KICK", JSON.stringify(result));
        } catch (error) {
          console.error("ORDER_ALERTS_KICK_FAILURE", JSON.stringify(alertDiagnostic(error, "kick")));
        }
      })()
    );
  } catch {
  }
}
__name(kickAlerts, "kickAlerts");
worker_default = { ...worker_default, async fetch(request, env, ctx) {
  activeCtx = ctx || null;
  const path = new URL(request.url).pathname;
  if (path.startsWith("/api/whatsapp/owner-test"))
    return await isolatedOwnerRoute(request, env) || new Response("Not found", { status: 404 });
  return preservedOrderFetch(request, env, ctx);
} };
var PublicRateLimit = /* @__PURE__ */ __name(class {
  static {
    __name2(this, "PublicRateLimit");
  }
  constructor(ctx, env) {
    this.env = env;
    this.ctx = ctx;
    this.sql = ctx.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS limits (id INTEGER PRIMARY KEY, start INTEGER NOT NULL, count INTEGER NOT NULL)");
  }
  async fetch(request) {
    const url = new URL(request.url);
    const max = Math.max(1, Math.min(600, Number(url.searchParams.get("max")) || 60));
    const windowMs = Math.max(1e3, Math.min(36e5, Number(url.searchParams.get("window")) || 6e4));
    const now = Date.now();
    const row = this.sql.exec("SELECT start,count FROM limits WHERE id=1").toArray()[0];
    if (!row || now - row.start >= windowMs) {
      this.sql.exec("INSERT OR REPLACE INTO limits(id,start,count) VALUES(1,?,1)", now);
      return new Response("ok");
    }
    if (row.count >= max) {
      const retry = Math.max(1, Math.ceil((row.start + windowMs - now) / 1e3));
      return new Response("rate limited", { status: 429, headers: { "Retry-After": String(retry) } });
    }
    this.sql.exec("UPDATE limits SET count=count+1 WHERE id=1");
    return new Response("ok");
  }
}, "PublicRateLimit");
var CustomerRateLimit = /* @__PURE__ */ __name(class {
  static {
    __name2(this, "CustomerRateLimit");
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
        if (!this.refresh)
          this.refresh = (async () => {
            const key = JSON.parse(this.env.ORDER_SERVICE_ACCOUNT);
            if (key.project_id !== this.env.FIREBASE_PROJECT_ID)
              throw Error("Invalid project");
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
    if (row.count >= 10)
      return new Response("rate limited", { status: 429 });
    this.sql.exec("UPDATE limits SET count=count+1 WHERE id=1");
    return new Response("ok");
  }
}, "CustomerRateLimit");
var WhatsAppOrders = /* @__PURE__ */ __name(class extends WorkerEntrypoint {
  async persistReceipt(receipt) {
    return receiptPersistenceAdapter(this.env, receipt);
  }
  async persistOptOut(event) {
    validateWaStopEvent(event);
    if (!this.env.ORDER_SERVICE_ACCOUNT || !this.env.FIREBASE_PROJECT_ID)
      throw Error("Suppression unavailable");
    const db2 = restDb(this.env.FIREBASE_PROJECT_ID, await sharedServerToken(this.env));
    return persistWaStop(db2, event);
  }
  async dispatchOwnerTest(eventId) {
    if (this.env.WHATSAPP_ORDER_MODE !== "owner-test" || !this.env.WA_TEMPLATE_SENDER)
      throw Error("Owner test mode is not enabled");
    const db2 = restDb(this.env.FIREBASE_PROJECT_ID, await sharedServerToken(this.env));
    return dispatchOne(eventId, { store: eventLedger(db2, { recipientKey: waRecipientKey }), sender: (input) => this.env.WA_TEMPLATE_SENDER.sendReceived(input) });
  }
}, "WhatsAppOrders");
async function receiptPersistenceAdapter(env, receipt) {
  if (!env.ORDER_SERVICE_ACCOUNT || !env.FIREBASE_PROJECT_ID)
    throw Error("Receipts unavailable");
  const db2 = restDb(env.FIREBASE_PROJECT_ID, await sharedServerToken(env));
  const result = await persistReceipt(db2, receipt);
  await reconcileIsolatedReceipt(db2, receipt);
  return result;
}
__name(receiptPersistenceAdapter, "receiptPersistenceAdapter");
var MYSA_IST_MS = 5.5 * 3600 * 1e3;
var MYSA_OWNER_FALLBACK = "917319190514";
function mysaIstDay(ts) {
  return new Date(Number(ts) + MYSA_IST_MS).toISOString().slice(0, 10);
}
__name(mysaIstDay, "mysaIstDay");
function mysaIstMonthStart(now) {
  const d = mysaIstDay(now);
  return Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, 1) - MYSA_IST_MS;
}
__name(mysaIstMonthStart, "mysaIstMonthStart");
function mysaIstDayStart(now) {
  const d = mysaIstDay(now);
  return Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10))) - MYSA_IST_MS;
}
__name(mysaIstDayStart, "mysaIstDayStart");
function mysaInr(n) {
  const v = Math.round(Number(n) || 0);
  return "\u20B9" + v.toLocaleString("en-IN");
}
__name(mysaInr, "mysaInr");
function mysaVal(v) {
  if (!v || typeof v !== "object")
    return null;
  if ("stringValue" in v)
    return v.stringValue;
  if ("integerValue" in v)
    return Number(v.integerValue);
  if ("doubleValue" in v)
    return Number(v.doubleValue);
  if ("booleanValue" in v)
    return Boolean(v.booleanValue);
  if ("timestampValue" in v)
    return v.timestampValue;
  if ("nullValue" in v)
    return null;
  if ("mapValue" in v)
    return mysaDoc(v.mapValue);
  if ("arrayValue" in v)
    return (v.arrayValue.values || []).map(mysaVal);
  return null;
}
__name(mysaVal, "mysaVal");
function mysaDoc(fields2) {
  const out = {};
  for (const [k, v] of Object.entries(fields2 || {}))
    out[k] = mysaVal(v);
  return out;
}
__name(mysaDoc, "mysaDoc");
function mysaFields(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === null || v === void 0)
      out[k] = { nullValue: null };
    else if (typeof v === "string")
      out[k] = { stringValue: v };
    else if (typeof v === "boolean")
      out[k] = { booleanValue: v };
    else if (typeof v === "number")
      out[k] = Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
    else if (Array.isArray(v))
      out[k] = { arrayValue: { values: v.map((x) => ({ stringValue: String(x) })) } };
    else
      out[k] = { stringValue: String(v) };
  }
  return out;
}
__name(mysaFields, "mysaFields");
async function mysaRunQuery(env, structuredQuery) {
  const token = await sharedServerToken(env);
  const url = "https://firestore.googleapis.com/v1/projects/" + encodeURIComponent(env.FIREBASE_PROJECT_ID) + "/databases/(default)/documents:runQuery";
  const r = await fetch(url, {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({ structuredQuery }),
    signal: AbortSignal.timeout(9e3)
  });
  if (!r.ok)
    throw Error("mysa_read_failed");
  const rows = await r.json();
  return (Array.isArray(rows) ? rows : [rows]).filter((x) => x && x.document).map((x) => ({
    id: String(x.document.name || "").split("/").pop(),
    data: mysaDoc(x.document.fields)
  }));
}
__name(mysaRunQuery, "mysaRunQuery");
async function mysaCount(env, structuredQuery) {
  try {
    const token = await sharedServerToken(env);
    const url = "https://firestore.googleapis.com/v1/projects/" + encodeURIComponent(env.FIREBASE_PROJECT_ID) + "/databases/(default)/documents:runAggregationQuery";
    const r = await fetch(url, {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({ structuredAggregationQuery: { structuredQuery, aggregations: [{ alias: "n", count: {} }] } }),
      signal: AbortSignal.timeout(9e3)
    });
    if (!r.ok)
      return null;
    const rows = await r.json();
    const first = (Array.isArray(rows) ? rows : [rows]).find((x) => x && x.result);
    const v = first && first.result && first.result.aggregateFields && first.result.aggregateFields.n;
    return v ? Number(mysaVal(v)) : null;
  } catch {
    return null;
  }
}
__name(mysaCount, "mysaCount");
async function mysaWrite(env, collectionId, doc) {
  const token = await sharedServerToken(env);
  const url = "https://firestore.googleapis.com/v1/projects/" + encodeURIComponent(env.FIREBASE_PROJECT_ID) + "/databases/(default)/documents/" + collectionId;
  const r = await fetch(url, {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({ fields: mysaFields(doc) }),
    signal: AbortSignal.timeout(9e3)
  });
  if (!r.ok)
    throw Error("mysa_write_failed");
  return await r.json();
}
__name(mysaWrite, "mysaWrite");
function mysaShort(name, n = 42) {
  const t = String(name || "").replace(/\s+/g, " ").trim();
  return t.length > n ? t.slice(0, n - 1) + "\u2026" : t;
}
__name(mysaShort, "mysaShort");
function mysaSum(orders, pick) {
  let total = 0, count = 0;
  for (const o of orders) {
    const v = Number(pick(o));
    if (!Number.isFinite(v) || v < 0)
      continue;
    total += v;
    count++;
  }
  return { total, count };
}
__name(mysaSum, "mysaSum");
async function mysaSnapshot(env) {
  const now = Date.now();
  const dayStart = mysaIstDayStart(now);
  const monthStart = mysaIstMonthStart(now);
  const lowWhere = { fieldFilter: { field: { fieldPath: "stock" }, op: "LESS_THAN_OR_EQUAL", value: { integerValue: "5" } } };
  const outWhere = { fieldFilter: { field: { fieldPath: "stock" }, op: "LESS_THAN_OR_EQUAL", value: { integerValue: "0" } } };
  const readLow = /* @__PURE__ */ __name(async () => {
    try {
      return await mysaRunQuery(env, { from: [{ collectionId: "products" }], where: lowWhere, limit: 300 });
    } catch {
      try {
        const all = await mysaRunQuery(env, { from: [{ collectionId: "products" }], select: { fields: [{ fieldPath: "name" }, { fieldPath: "stock" }, { fieldPath: "sku" }] }, limit: 1200 });
        return all.filter((p) => Number(p.data.stock) <= 5);
      } catch {
        return null;
      }
    }
  }, "readLow");
  const [orders, pending, lowStock, lowCount, outCount, catalogCount] = await Promise.all([
    mysaRunQuery(env, {
      from: [{ collectionId: "orders" }],
      where: { fieldFilter: { field: { fieldPath: "createdAt" }, op: "GREATER_THAN_OR_EQUAL", value: { stringValue: new Date(monthStart).toISOString() } } },
      orderBy: [{ field: { fieldPath: "createdAt" }, direction: "DESCENDING" }],
      limit: 400
    }).catch(() => null),
    mysaRunQuery(env, {
      from: [{ collectionId: "orders" }],
      where: { fieldFilter: { field: { fieldPath: "orderStatus" }, op: "IN", value: { arrayValue: { values: ["pending", "processing", "packed"].map((x) => ({ stringValue: x })) } } } },
      limit: 200
    }).catch(() => null),
    readLow(),
    mysaCount(env, { from: [{ collectionId: "products" }], where: lowWhere }),
    mysaCount(env, { from: [{ collectionId: "products" }], where: outWhere }),
    mysaCount(env, { from: [{ collectionId: "products" }] })
  ]);
  return { now, dayStart, monthStart, orders, pending, lowStock, lowCount, outCount, catalogCount };
}
__name(mysaSnapshot, "mysaSnapshot");
function mysaReal(list) {
  return (list || []).filter((o) => {
    const d = o.data || {};
    if (String(d.orderStatus || "") === "cancelled")
      return false;
    if (d.isTest === true || d.test === true)
      return false;
    return true;
  });
}
__name(mysaReal, "mysaReal");
function mysaSales(snap) {
  if (!snap.orders)
    return null;
  const all = mysaReal(snap.orders);
  const today = all.filter((o) => {
    const t = Date.parse(o.data.createdAt || "");
    return Number.isFinite(t) && t >= snap.dayStart;
  });
  const paidToday = today.filter((o) => String(o.data.paymentStatus || "") === "paid");
  const paidMonth = all.filter((o) => String(o.data.paymentStatus || "") === "paid");
  const gstMonth = mysaSum(paidMonth, (o) => o.data.totalGst);
  return {
    todayCount: today.length,
    todayRecorded: mysaSum(today, (o) => o.data.totalAmount).total,
    todayCollected: mysaSum(paidToday, (o) => o.data.totalAmount).total,
    monthCount: all.length,
    monthCollected: mysaSum(paidMonth, (o) => o.data.totalAmount).total,
    monthPending: mysaSum(all.filter((o) => String(o.data.paymentStatus || "") !== "paid"), (o) => o.data.totalAmount),
    gstMonth: gstMonth.total,
    truncated: snap.orders.length >= 400
  };
}
__name(mysaSales, "mysaSales");
function mysaPending(snap) {
  if (!snap.pending)
    return null;
  const open = mysaReal(snap.pending);
  const by = /* @__PURE__ */ __name((s) => open.filter((o) => String(o.data.orderStatus || "") === s).length, "by");
  const oldest = open.map((o) => o.data.createdAt).filter(Boolean).sort()[0] || null;
  return { total: open.length, pending: by("pending"), processing: by("processing"), packed: by("packed"), oldest };
}
__name(mysaPending, "mysaPending");
async function mysaStockScan(env) {
  try {
    const fields2 = [{ fieldPath: "name" }, { fieldPath: "stock" }, { fieldPath: "sku" }, { fieldPath: "stockManaged" }];
    let rows = [];
    for (let offset = 0; offset < 3e3; offset += 300) {
      const page = await mysaRunQuery(env, { from: [{ collectionId: "products" }], select: { fields: fields2 }, offset, limit: 300 });
      rows = rows.concat(page);
      if (page.length < 300)
        break;
    }
    if (!rows.length)
      return null;
    const sellable = rows.filter((p) => p.data.stockManaged !== false);
    const low = sellable.filter((p) => Number(p.data.stock) <= 5);
    return { rows: low, lowCount: low.length, outCount: low.filter((p) => Number(p.data.stock) <= 0).length, scanned: rows.length };
  } catch {
    return null;
  }
}
__name(mysaStockScan, "mysaStockScan");
function mysaStock(snap) {
  if (!snap.lowStock)
    return null;
  const rows = snap.lowStock.map((p) => ({ name: mysaShort(p.data.name || p.id), stock: Number(p.data.stock) || 0, sku: String(p.data.sku || "") }));
  rows.sort((a, b) => a.stock - b.stock);
  const scan = snap.stockScan;
  const low = scan ? scan.lowCount : Number.isFinite(snap.lowCount) ? snap.lowCount : rows.length;
  const out = scan ? scan.outCount : Number.isFinite(snap.outCount) ? snap.outCount : rows.filter((r) => r.stock <= 0).length;
  const running = rows.filter((r) => r.stock > 0).slice(0, 5);
  return { low, out, runningLow: Math.max(0, low - out), running, total: snap.catalogCount };
}
__name(mysaStock, "mysaStock");
async function mysaWebSearch(env, query) {
  const key = env.TAVILY_API_KEY;
  if (!key)
    return null;
  try {
    const r = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
      body: JSON.stringify({ api_key: key, query, max_results: 5, search_depth: "basic", include_answer: true }),
      signal: AbortSignal.timeout(15e3)
    });
    if (!r.ok)
      return { error: "http_" + r.status };
    const j = await r.json();
    return { answer: typeof j.answer === "string" ? j.answer : "", results: Array.isArray(j.results) ? j.results.slice(0, 5).map((x) => ({ title: String(x.title || ""), url: String(x.url || ""), snippet: String(x.content || "").slice(0, 220) })) : [] };
  } catch {
    return { error: "network" };
  }
}
__name(mysaWebSearch, "mysaWebSearch");
function mysaSearchQuery(text2) {
  return String(text2).replace(/^mysa[\s:,.-]*/i, "").replace(/google\s*(may|me|par|pe)?/gi, " ").replace(/\b(search|sarch|dhundo|dhoondo|khojo|check|dekh)\b/gi, " ").replace(/\b(karo|kar|karke|kro|ka|ki|ke|ko|hai|please|plz|karwa|karva)\b/gi, " ").replace(/\s+/g, " ").trim();
}
__name(mysaSearchQuery, "mysaSearchQuery");
function mysaDomain(text2) {
  const m = String(text2 || "").match(/\b([a-z0-9][a-z0-9-]*\.(?:store|com|in|net|org|shop|co\.in|site|online))\b/i);
  return m ? m[1].toLowerCase() : null;
}
__name(mysaDomain, "mysaDomain");
function mysaSearchReply(query, res, extra) {
  extra = extra || {};
  if (res === null)
    return "Boss, web search ka access abhi pending hai (ek approval baaki hai). Approve hote hi main seedha Google results check kar ke bataungi.";
  if (res.error)
    return "Boss, search abhi fail hua (" + res.error + "). Thodi der baad phir poochho - main andaza nahi dungi.";
  const lines = [];
  if (extra.domain) {
    const live = extra.siteStatus ? "HTTP " + extra.siteStatus + " (site chal rahi hai)" : "site khul nahi payi";
    const found = extra.domainSeen ? "aur search results me bhi aa rahi hai" : "par search results me nahi aayi (indexing/SEO check karna padega)";
    lines.push("Boss, " + extra.domain + ": " + live + ", " + found + ".");
  } else {
    lines.push('Boss, web par "' + query + '" ke liye ye mila:');
  }
  if (res.answer && !extra.domain)
    lines.push(res.answer.slice(0, 320));
  const seen = /* @__PURE__ */ new Set();
  if (extra.domain)
    lines.push("Web results:");
  for (const x of res.results) {
    let host = "";
    try {
      host = new URL(x.url).hostname.replace(/^www\./, "");
    } catch {
    }
    if (!host || seen.has(host))
      continue;
    seen.add(host);
    lines.push("- " + (x.title || host) + " (" + host + ")");
    if (lines.length >= 7)
      break;
  }
  if (!res.results.length)
    lines.push("Koi result nahi mila.");
  lines.push("Note: ye public web results hain; Google Search Console ka indexing data main nahi dekh sakti.");
  return lines.join("\n").slice(0, 1400);
}
__name(mysaSearchReply, "mysaSearchReply");
function mysaPolicyAnswer(q) {
  const has = /* @__PURE__ */ __name((re) => re.test(q), "has");
  const wantsNumbers = has(/pending|kitna|kitne|collection|sale|sales|hisab|hisaab|report|total/);
  if (has(/free shipping|shipping|shipping charge|kitne din|kab tak pahunch|kab tak aayega|delivery time|delivery charge|dispatch ke baad/)) {
    return "Boss, shipping (udecs.store policy, 08-10-2026 se):\n- Online orders Rs 1,000+ par free shipping.\n- India-wide, dispatch ke baad 5-7 din, guaranteed date nahi.\n- COD eligible orders par (dispatch se pehle seller confirm karta hai), COD par flat Rs 95 delivery charge.\n- Har order par 3% shopping charge.";
  }
  if (has(/return|refund|wapas|exchange/)) {
    return "Boss, return/refund:\n- Retail: unused product 7 din me return.\n- B2B wholesale: dispatch ke baad return nahi; dispatch se pehle cancel, refund 5-7 din.\n- Refund parcel hamare paas pahunchne ke 5-7 din baad process hota hai.";
  }
  if (has(/\bcod\b|cash on delivery|payment method|payu|\bupi\b|online payment|shopping charge/) && !wantsNumbers) {
    return "Boss, payment: COD (eligible orders, dispatch se pehle confirm, flat Rs 95 delivery charge), PayU online (card/net banking) aur direct UPI QR.\nHar order par 3% shopping charge. Online orders Rs 1,000+ par free shipping. Price me GST included, har order ke saath GST invoice (GSTIN 19AODPH1519N1ZS).";
  }
  if (has(/invoice|tax bill|gst invoice|bill chahiye/)) {
    return "Boss, har order ke saath GST invoice jata hai, price me GST included hai, GSTIN 19AODPH1519N1ZS.";
  }
  if (has(/support|contact|helpline|customer care|complaint|shikayat/)) {
    return "Boss, customer support: WhatsApp +91 9845485437 aur udecs.store@gmail.com. Support hours kahin publish nahi hain, isliye main unka waqt nahi bataungi.";
  }
  return null;
}
__name(mysaPolicyAnswer, "mysaPolicyAnswer");
function mysaAnswer(text2, snap) {
  const q = String(text2 || "").toLowerCase();
  const sales = mysaSales(snap);
  const pending = mysaPending(snap);
  const stock = mysaStock(snap);
  const day = mysaIstDay(snap.now).split("-").reverse().join("-");
  if (/assalam|alaikum|salam|salaam|adaab|namaste|namaskar|good (morning|afternoon|evening)|^hi\b|^hii+\b|^hello\b|^hey\b/.test(q) && q.length <= 40) {
    return "Wa alaikum assalam, Boss. Bataiye kya dekhna hai - aaj ki sale, pending orders, stock, GST, ya poora report?";
  }
  if (/(customer|grahak|client|custmer).*(sms|message|msg|reply|jawab|whatsapp|likh)|(sms|message|msg).*(customer|grahak|client|custmer)/.test(q)) {
    return "Boss, customer ke messages ka jawab customer flow deta hai (udecs-api ka sales chat). Mysa owner line par wo messages mujhe dikhte nahi, isliye main unka jawab nahi de sakti. Owner line par main aapke business numbers, orders, stock, GST aur policy ke sawal handle karti hoon.";
  }
  if (/(live ?meet|meeting|meet(ing)? karna|video call|voice call|live call|camera on|zoom|google meet|mic se|bol kar baat|live baat)/.test(q) && !/order|sale|stock|gst|report|payment/.test(q)) {
    return "Boss, WhatsApp par main live voice ya video meeting nahi kar sakti - yahan likh kar baat hoti hai.\nLive meeting Management software ke andar Meeting Room tab se hoti hai: wahan chaar AI agent (Lead, Accounts, Content, Editor) se type ya mic se baat hoti hai, aur staff/clients ke saath video call.\nMeeting Room tab khol lijiye - wahi jagah hai.";
  }
  if (/(log ?in|login|sign ?in|open karo|kholo|khol do|kholna|portal|screenshot|browser|website par|call karo|phone karo|email bhejo|mail bhejo|whatsapp par bhejo)/.test(q)) {
    return "Boss, ye kaam abhi nahi kar sakti - portal login, browser, screenshot, call ya email Phase 2 me aayega.\nAbhi main data se jawab deti hoon: sale, orders, stock, GST figure, daily report, web search.";
  }
  if (/(kya kya|kaun kaun|kya kar sakti|kaam kar sakti|kar sakti ho|capabilit|tumse kya|aap kar sakti)/.test(q)) {
    return 'Boss, abhi main ye kar sakti hoon:\n1. Sale - aaj/is mahine ka collection\n2. Orders - pending/processing/packed, purana order\n3. Stock - kitne product low ya khatam\n4. GST - paid orders par estimate\n5. Daily report - ek message me poora summary\n6. Web search - "google me udecs.store search karo"\n7. General sawal - business salah\n\nYe nahi kar sakti (Phase 2): portal login, browser/screenshot, call, email bhejna, payment ya order change.';
  }
  if (/mysa|baat karni|bat karni|tum kaun|tumhara naam|who are you|tumse bat/.test(q) && !/order|sale|stock|gst|report/.test(q)) {
    return 'Haan Boss, main Mysa hoon - aapki UDECS assistant. Poochh sakte ho:\n- "aaj ki sale" / "is mahine collection"\n- "pending orders" / "stock" / "GST"\n- "report" (roz ka summary)\n- "google me udecs.store search karo" (web check)\nPayment, order change ya customer ko message main nahi karti - wo aapke haath me rehta hai.';
  }
  if (/^(hi|hii+|hello|hey|namaste|salam|salaam)\b/.test(q) || /help|madad|kya kar sakti/.test(q)) {
    return 'Boss, main Mysa hoon. Poochh sakte ho:\n- "aaj ki sale" / "is mahine collection"\n- "pending orders"\n- "stock" / "kya khatam ho raha hai"\n- "GST"\n- "report"\nSab number live data se aate hain. Payment, order change ya customer ko message - ye main nahi karti, aapke haath me rehta hai.';
  }
  if (/report|summary|hisab|hisaab/.test(q))
    return mysaReport(snap);
  if (/stock|khatam|inventory|maal/.test(q)) {
    if (!stock)
      return "Boss, stock data abhi padh nahi payi (connection problem). Andaza number nahi dungi - thodi der baad poochho.";
    const bits = [];
    if (stock.total)
      bits.push("catalog me " + stock.total + " products hain");
    bits.push(stock.runningLow + " ka stock 1-5 ke beech hai");
    bits.push(stock.out + " ka stock 0 set hai (inme catalog stock update nahi hua - supplier se aata hai)");
    let msg = "Boss, " + bits.join(", ") + ".";
    if (stock.running.length)
      msg += "\nLow stock: " + stock.running.map((r) => r.name + ": " + r.stock).join(", ") + ".";
    return msg + "\nDetail Stock Update tab me.";
  }
  const policy = mysaPolicyAnswer(q);
  if (policy)
    return policy;
  if (/pending|\borders?\b|dispatch|packed|delivery/.test(q)) {
    if (!pending)
      return "Boss, orders data abhi padh nahi payi (connection problem). Koi andaza number nahi dungi.";
    const oldest = pending.oldest ? String(pending.oldest).slice(0, 10) : "date unknown";
    return "Boss, open orders: " + pending.total + " (pending " + pending.pending + ", processing " + pending.processing + ", packed " + pending.packed + ").\nSabse purana: " + oldest + ".\nDispatch jo pending hai use pehle nikalo. Detail Orders tab me.";
  }
  if (/gst|tax|gstr/.test(q)) {
    if (!sales)
      return "Boss, GST ka number abhi nahi de sakti - orders data read nahi hua.";
    return "Boss, " + mysaIstDay(snap.now).slice(0, 7) + " ke paid orders par collected GST (estimate): " + mysaInr(sales.gstMonth) + ".\nFiling se pehle GST tab ke register se exact figure verify karna. GSTR-1 ki date 11, GSTR-3B ki 20.";
  }
  if (/sale|sales|bikri|kamai|collection|kitna|kitni|revenue|turnover/.test(q)) {
    if (!sales)
      return "Boss, sale ka data abhi padh nahi payi (connection problem). Andaza number nahi dungi.";
    return "Boss, live hisaab (" + day + "):\n- Aaj: " + sales.todayCount + " order, recorded " + mysaInr(sales.todayRecorded) + ", collected " + mysaInr(sales.todayCollected) + ".\n- Is mahine: " + sales.monthCount + " order, collected " + mysaInr(sales.monthCollected) + (sales.monthPending.count ? ", payment pending " + mysaInr(sales.monthPending.total) + " (" + sales.monthPending.count + (sales.monthPending.count === 1 ? " order)" : " orders)") : "") + ".\nYeh numbers abhi orders data se padhe hain" + (sales.truncated ? " (400 orders ki limit tak - bada total dashboard me dekho)" : "") + ".";
  }
  return null;
}
__name(mysaAnswer, "mysaAnswer");
function mysaReport(snap) {
  const sales = mysaSales(snap);
  const pending = mysaPending(snap);
  const stock = mysaStock(snap);
  const day = mysaIstDay(snap.now).split("-").reverse().join("-");
  const lines = ["Mysa daily report - " + day];
  if (sales) {
    lines.push("Sale: aaj " + sales.todayCount + " order, collected " + mysaInr(sales.todayCollected) + " (recorded " + mysaInr(sales.todayRecorded) + ").");
    lines.push("Mahina: " + sales.monthCount + " order, collected " + mysaInr(sales.monthCollected) + (sales.monthPending.count ? ", pending payment " + mysaInr(sales.monthPending.total) : "") + ".");
  } else {
    lines.push("Sale: data read nahi hua - koi andaza number nahi.");
  }
  if (pending) {
    lines.push("Orders: " + pending.total + " open (pending " + pending.pending + ", processing " + pending.processing + ", packed " + pending.packed + ").");
  } else {
    lines.push("Orders: data read nahi hua.");
  }
  if (stock) {
    lines.push("Stock: " + stock.runningLow + " products 1-5 par (low)" + (stock.out ? ", " + stock.out + " ka stock 0 set hai" : "") + ".");
    if (stock.running.length)
      lines.push("Low: " + stock.running.slice(0, 3).map((r) => mysaShort(r.name, 28) + " (" + r.stock + ")").join(", ") + ".");
  } else {
    lines.push("Stock: data read nahi hua.");
  }
  lines.push(sales ? "GST (paid orders, estimate): " + mysaInr(sales.gstMonth) + "." : "GST: data read nahi hua.");
  lines.push("Kuch bhi change nahi kiya - sirf padha.");
  return lines.join("\n");
}
__name(mysaReport, "mysaReport");
async function mysaRemember(env, question, answer, meta) {
  try {
    if (!env.MYSA_KV)
      return;
    const ts = (/* @__PURE__ */ new Date()).toISOString();
    const m = meta || {};
    const key = "mem:" + ts + ":" + Math.random().toString(36).slice(2, 8);
    await env.MYSA_KV.put(key, JSON.stringify({ ts, source: String(m.source || "unknown"), from: String(m.from || ""), question: String(question || "").slice(0, 400), answer: String(answer || "").slice(0, 900) }), { expirationTtl: 60 * 60 * 24 * 30 });
    await env.MYSA_KV.put("mem:last", ts, { expirationTtl: 60 * 60 * 24 * 30 });
  } catch {
  }
}
__name(mysaRemember, "mysaRemember");
async function mysaRecentMemory(env, limit = 6) {
  try {
    if (!env.MYSA_KV)
      return [];
    const list = await env.MYSA_KV.list({ prefix: "mem:", limit: 1e3 });
    const keys = list.keys.map((k) => k.name).filter((k) => k !== "mem:last").sort().reverse().slice(0, limit);
    const out = [];
    for (const k of keys) {
      const v = await env.MYSA_KV.get(k);
      if (v)
        out.push(JSON.parse(v));
    }
    return out;
  } catch {
    return [];
  }
}
__name(mysaRecentMemory, "mysaRecentMemory");
async function mysaSendText(env, to, body) {
  const token = env.WHATSAPP_ACCESS_TOKEN;
  if (!token)
    return { ok: false, code: "NO_TOKEN" };
  const r = await fetch("https://graph.facebook.com/v23.0/" + PHONE_ID + "/messages", {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to, type: "text", text: { preview_url: false, body: String(body).slice(0, 3500) } }),
    signal: AbortSignal.timeout(15e3)
  });
  const j = await r.json().catch(() => ({}));
  const mid = j?.messages?.[0]?.id || null;
  if (r.ok && mid)
    return { ok: true, id: mid, httpStatus: r.status };
  if (r.ok)
    return { ok: false, code: "NO_MESSAGE_ID", httpStatus: r.status, detail: String(j?.error?.message || "accepted without message id").slice(0, 200) };
  return { ok: false, code: String(j?.error?.code || r.status), httpStatus: r.status, detail: String(j?.error?.message || "").slice(0, 200) };
}
__name(mysaSendText, "mysaSendText");
var MYSA_POLICY_FACTS = "Policy (verified from udecs.store policy pages, effective 08-10-2026): Payment - COD on eligible orders (seller confirms before dispatch; COD has a flat Rs 95 delivery charge), PayU online and direct UPI QR. Every order carries a 3% shopping charge; online orders of Rs 1,000 or more get free shipping. Shipping - India-wide, 5-7 days after dispatch, no guaranteed date. GST - GST is included in the price, every order gets a GST invoice, GSTIN 19AODPH1519N1ZS. Returns - retail: unused product returnable within 7 days; B2B wholesale: no return after dispatch (cancel before dispatch, refund in 5-7 days); refunds are processed 5-7 days after the parcel reaches us. Support - WhatsApp +91 9845485437, udecs.store@gmail.com.";
function mysaIsTestOrder(o) {
  const d = o && o.data || {};
  if (d.isTest === true || d.test === true)
    return true;
  return /test/i.test(String(d.customerName || ""));
}
__name(mysaIsTestOrder, "mysaIsTestOrder");
function mysaReportV2(snap) {
  const money = /* @__PURE__ */ __name((n) => "\u20B9" + Math.round(Number(n || 0)).toLocaleString("en-IN"), "money");
  const dayStart = snap.dayStart;
  const yStart = dayStart - 864e5;
  const stamp = /* @__PURE__ */ __name((o) => Date.parse(o.data.createdAt || ""), "stamp");
  const orders = snap.orders ? mysaReal(snap.orders).filter((o) => !mysaIsTestOrder(o)) : null;
  const stock = mysaStock(snap);
  const sales = mysaSales(snap);
  const pend = mysaPending(snap);
  const inWin = /* @__PURE__ */ __name((o, a, b) => {
    const t = stamp(o);
    return Number.isFinite(t) && t >= a && t < b;
  }, "inWin");
  const yOrders = orders ? orders.filter((o) => inWin(o, yStart, dayStart)) : null;
  const yPaid = yOrders ? yOrders.filter((o) => String(o.data.paymentStatus || "") === "paid") : null;
  const tOrders = orders ? orders.filter((o) => inWin(o, dayStart, dayStart + 864e5)) : null;
  const yCount = yOrders ? yOrders.length : null;
  const yCollected = yPaid ? mysaSum(yPaid, (o) => o.data.totalAmount).total : null;
  const yRecorded = yOrders ? mysaSum(yOrders, (o) => o.data.totalAmount).total : null;
  const tCount = tOrders ? tOrders.length : null;
  const monthStart = Date.parse(mysaIstDay(snap.now).slice(0, 7) + "-01T00:00:00+05:30");
  const monthUnpaid = orders ? orders.filter((o) => inWin(o, monthStart, monthStart + 32 * 864e5) && String(o.data.paymentStatus || "") !== "paid") : null;
  const pendTotal = monthUnpaid ? mysaSum(monthUnpaid, (o) => o.data.totalAmount).total : sales ? sales.monthPending.total : null;
  const pendCount = monthUnpaid ? monthUnpaid.length : sales ? sales.monthPending.count : null;
  const openRows = Array.isArray(snap.pending) ? mysaReal(snap.pending).filter((o) => !mysaIsTestOrder(o)) : null;
  const openPending = openRows ? mysaSum(openRows, (o) => o.data.totalAmount).total : null;
  const openCount = openRows ? openRows.length : null;
  const low = stock ? stock.runningLow : null;
  const out = stock ? stock.out : null;
  const lowNames = stock && stock.running.length ? stock.running.slice(0, 3).map((r) => r.name + " (" + r.stock + ")").join(", ") : "";
  const d = mysaIstDay(snap.now).split("-");
  const lines = ["Mysa report - " + d[2] + "-" + d[1] + " (kal ka)"];
  lines.push(yOrders ? "Kal ki sale: " + yCount + " order, " + money(yCollected) + " collected" : "Kal ki sale: data read nahi hua");
  const todayPart = tOrders ? "Aaj: " + tCount + " naya order" : "Aaj: data read nahi hua";
  const openPart = openCount !== null ? " | Open: " + openCount + " (" + money(openPending) + " pending)" : "";
  lines.push(todayPart + openPart);
  lines.push(sales ? "Is mahine ka unpaid: " + money(pendTotal) + " (" + pendCount + " order)" : "Is mahine ka unpaid: data read nahi hua");
  const outNum = Number(out) || 0;
  const outPart = stock && outNum > 0 && outNum < 50 ? ", " + outNum + " out" : "";
  const testCount = Array.isArray(snap.orders) ? snap.orders.filter((o) => mysaIsTestOrder(o)).length : null;
  const testPart = testCount !== null && testCount > 0 ? " | Test: " + testCount : "";
  lines.push(stock ? "Kam stock: " + low + " low (1-5)" + outPart + (lowNames ? " - " + lowNames : "") + testPart : "Kam stock: data read nahi hua" + testPart);
  const hasContent = Boolean(
    (yCount || 0) > 0 || (yCollected || 0) > 0 || (tCount || 0) > 0 || (pendTotal || 0) > 0 || (low || 0) > 0 || Number(out) > 0 && Number(out) < 50 || sales === null || stock === null
  );
  return { text: lines.slice(0, 5).join("\n"), hasContent, facts: { yCount, yCollected, tCount, pendTotal, pendCount, low, out, openOrders: openCount, testOrders: testCount } };
}
__name(mysaReportV2, "mysaReportV2");
function mysaTemplateParamText(value) {
  return String(value == null ? "" : value).replace(/\r/g, "").split("\n").map((l) => l.trim()).filter(Boolean).join(" | ").slice(0, 900);
}
__name(mysaTemplateParamText, "mysaTemplateParamText");
async function reportTemplateEnabled(env) {
  try {
    if (String(env.MYSA_REPORT_TEMPLATE_SEND || "").toLowerCase() === "true")
      return true;
    if (env.MYSA_KV && String(await env.MYSA_KV.get("cfg:reportTemplateSend") || "").toLowerCase() === "true")
      return true;
  } catch {
  }
  return false;
}
__name(reportTemplateEnabled, "reportTemplateEnabled");
async function mysaSendTemplate(env, to, name, lang, params) {
  const token = env.WHATSAPP_ACCESS_TOKEN;
  if (!token)
    return { ok: false, code: "NO_TOKEN" };
  const template = { name, language: { code: lang } };
  if (params && params.length)
    template.components = [{ type: "body", parameters: params.map((t) => ({ type: "text", text: mysaTemplateParamText(t) })) }];
  const r = await fetch("https://graph.facebook.com/v23.0/" + PHONE_ID + "/messages", {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to, type: "template", template }),
    signal: AbortSignal.timeout(15e3)
  });
  const j = await r.json().catch(() => ({}));
  const mid = j?.messages?.[0]?.id || null;
  const sentParams = template.components ? template.components[0].parameters.map((p) => p.text) : [];
  if (r.ok && mid)
    return { ok: true, id: mid, httpStatus: r.status, sentParams };
  const e = j?.error || {};
  const errInfo = { httpStatus: r.status, errorCode: e.code == null ? null : String(e.code), errorType: e.type || null, errorSubcode: e.error_subcode == null ? null : String(e.error_subcode), errorUserTitle: e.error_user_title || null, errorUserMsg: e.error_user_msg || null, errorData: e.error_data ? String(e.error_data.details || JSON.stringify(e.error_data)).slice(0, 600) : null, fbtraceId: e.fbtrace_id || j?.fbtrace_id || null, errorMessage: String(e.message || "").slice(0, 400), sentParams };
  if (r.ok)
    return { ok: false, code: "NO_MESSAGE_ID", httpStatus: r.status, detail: "accepted without message id", sentParams, metaError: errInfo };
  return { ok: false, code: String(e.code || r.status), httpStatus: r.status, detail: String(e.message || "").slice(0, 400), sentParams, metaError: errInfo };
}
__name(mysaSendTemplate, "mysaSendTemplate");
async function mysaReportRun(env, opts) {
  const out = await mysaReportRunInner(env, opts);
  try {
    if (env.MYSA_KV && out.mode !== "dry") {
      await env.MYSA_KV.put("rep:last", JSON.stringify({ at: out.at, path: out.path, sent: out.sent, code: out.code, messageId: out.messageId || null, httpStatus: out.httpStatus || null, sentParams: out.sentParams || null, metaError: out.metaError || null, windowOpen: out.windowOpen, template: out.template || null, lastInbound: out.lastInbound || null, lastInboundSource: out.lastInboundSource || null }), { expirationTtl: 604800 });
    }
  } catch {
  }
  return out;
}
__name(mysaReportRun, "mysaReportRun");
async function mysaReportRunInner(env, opts) {
  const mode = opts && opts.mode || "auto";
  const out = { mode, at: (/* @__PURE__ */ new Date()).toISOString(), path: null, sent: false, code: null, text: null, windowOpen: false, lastInbound: null, hasContent: null };
  let snap;
  try {
    snap = await mysaSnapshot(env);
  } catch (e) {
    out.path = "snapshot-failed";
    out.code = String(e && e.message || e).slice(0, 120);
    return out;
  }
  try {
    snap.stockScan = await mysaStockScan(env);
  } catch {
  }
  const rep = mysaReportV2(snap);
  out.text = rep.text;
  out.hasContent = rep.hasContent;
  out.facts = rep.facts;
  const to = env.MYSA_OWNER_PHONE || MYSA_OWNER_FALLBACK;
  let last = null, lastSrc = null;
  try {
    if (env.MYSA_KV) {
      last = await env.MYSA_KV.get("wa:lastInbound");
      if (last)
        lastSrc = "wa:lastInbound";
      else
        lastSrc = "none";
    }
  } catch {
  }
  out.lastInbound = last || null;
  out.lastInboundSource = lastSrc;
  out.windowOpen = Boolean(last && Number.isFinite(Date.parse(last)) && Date.now() - Date.parse(last) < 24 * 3600 * 1e3);
  if (mode === "dry") {
    out.path = out.windowOpen ? "would-send-freeform" : "would-send-template";
    if (!rep.hasContent)
      out.path = "would-skip-empty";
    return out;
  }
  if (!rep.hasContent && mode !== "text") {
    out.path = "skip-empty";
    return out;
  }
  if (mode === "text" || mode === "auto" && out.windowOpen) {
    const r2 = await mysaSendText(env, to, rep.text);
    out.path = "freeform";
    out.sent = r2.ok;
    out.code = r2.code || null;
    out.messageId = r2.id || null;
    if (r2.ok)
      return out;
  }
  if (!await reportTemplateEnabled(env)) {
    out.path = "template-disabled";
    out.code = "flag-off";
    return out;
  }
  const day = mysaIstDay(Date.now());
  const month = day.slice(0, 7);
  let sentDay = null, used = 0;
  try {
    if (env.MYSA_KV) {
      sentDay = await env.MYSA_KV.get("rep:tplDay");
      used = Number(await env.MYSA_KV.get("rep:tplMonth:" + month) || 0);
    }
  } catch {
  }
  const cap = Number(env.MYSA_REPORT_TPL_CAP || 6);
  let sharedSent = null;
  const sharedCap = Number(env.MYSA_WA_MONTHLY_SEND_CAP || WA_OTP_CONFIG.monthlyCap || 850);
  try {
    const budgetDb = restDb(env.FIREBASE_PROJECT_ID, await sharedServerToken(env));
    const b = await dbRead(budgetDb, budgetDb.collection("waOtpBudget").doc(month));
    sharedSent = b.exists ? Number(b.data().sent) || 0 : 0;
  } catch {
  }
  out.sharedSent = sharedSent;
  out.sharedCap = sharedCap;
  if (sentDay === day) {
    out.path = "skip-template-already-today";
    return out;
  }
  if (used >= cap) {
    out.path = "skip-template-monthly-cap";
    out.code = "cap:" + cap;
    return out;
  }
  if (sharedSent !== null && sharedSent >= sharedCap) {
    out.path = "skip-wa-budget-cap";
    out.code = "wa-budget:" + sharedCap;
    return out;
  }
  const name = env.MYSA_REPORT_TEMPLATE || "update_ready";
  const lang = env.MYSA_REPORT_TEMPLATE_LANG || "en";
  const r = await mysaSendTemplate(env, to, name, lang, [rep.text]);
  out.path = "template";
  out.sent = r.ok;
  out.code = r.code || null;
  out.detail = r.detail || null;
  out.messageId = r.id || null;
  out.sentParams = r.sentParams || null;
  out.metaError = r.metaError || null;
  out.template = name + ":" + lang;
  try {
    if (env.MYSA_KV) {
      if (r.ok) {
        await env.MYSA_KV.put("rep:tplDay", day, { expirationTtl: 172800 });
        await env.MYSA_KV.put("rep:tplMonth:" + month, String(used + 1), { expirationTtl: 3456e3 });
      }
      if (r.ok) {
        try {
          const budgetDb = restDb(env.FIREBASE_PROJECT_ID, await sharedServerToken(env));
          const ref = budgetDb.collection("waOtpBudget").doc(month);
          await budgetDb.runTransaction(async (tx) => {
            const cur = await tx.get(ref);
            const n = cur.exists ? Number(cur.data().sent) || 0 : 0;
            const stamp = (/* @__PURE__ */ new Date()).toISOString();
            if (cur.exists)
              tx.update(ref, { sent: n + 1, updatedAt: stamp, lastReportTemplateAt: stamp });
            else
              tx.create(ref, { sent: 1, updatedAt: stamp, lastReportTemplateAt: stamp });
          });
        } catch {
        }
      }
    }
  } catch {
  }
  if (!r.ok) {
    try {
      await mysaWrite(env, "mysaOutbox", { ts: (/* @__PURE__ */ new Date()).toISOString(), to, body: rep.text, state: "pending", code: String(r.code || "") });
    } catch {
    }
  }
  return out;
}
__name(mysaReportRunInner, "mysaReportRunInner");
function mysaFactsLine(snap) {
  const sales = mysaSales(snap);
  const pending = mysaPending(snap);
  const stock = mysaStock(snap);
  const day = mysaIstDay(snap.now).split("-").reverse().join("-");
  const bits = ["Today (IST): " + day + "."];
  if (sales) {
    bits.push("Sales today: " + sales.todayCount + " orders, recorded " + mysaInr(sales.todayRecorded) + ", collected " + mysaInr(sales.todayCollected) + ".");
    bits.push("This month: " + sales.monthCount + " orders, collected " + mysaInr(sales.monthCollected) + ", payment pending " + mysaInr(sales.monthPending.total) + ".");
    bits.push("GST estimate on paid orders this month: " + mysaInr(sales.gstMonth) + ".");
  } else {
    bits.push("Sales data could not be read.");
  }
  if (pending)
    bits.push("Open orders: " + pending.total + " (pending " + pending.pending + ", processing " + pending.processing + ", packed " + pending.packed + ").");
  if (stock)
    bits.push("Catalog: " + (stock.total || "?") + " products; " + stock.runningLow + " with stock 1-5; " + stock.out + " with stock 0 (stock not maintained in catalog).");
  return bits.join(" ");
}
__name(mysaFactsLine, "mysaFactsLine");
async function mysaAiAnswer(env, text2, snap) {
  if (!env.AI || typeof env.AI.run !== "function")
    return null;
  const sys = 'You are Mysa, a female business assistant for the owner of UDECS (Indian e-commerce store udecs.store). Address him as Boss and start every reply with "Boss,". Reply in Hinglish, maximum 4 short lines. Always use feminine Hindi verb forms: chahti hoon, jaanti hoon, sakti hoon, dungi - never chahta/jaanta. Use ONLY the facts given; never invent numbers, prices, statuses or dates. If the facts do not answer the question, say in one line that you do not have that data, then give one practical next step. Never promise to do work yourself (no "main kar dungi", "turant karungi") - you can only report figures and suggest. Never say you will pay, refund, change an order or message a customer - the owner does that. State facts first, in short sentences; do not start a sentence with "Jaanti hoon" or "Chahti hoon"; avoid repeating "mujhe lagta hai". No markdown, no bullet symbols. Address the owner as "aap" with matching verb forms ("aap dekh sakte hain"), never "aap ... sakti hoon"; "sakti hoon" only for yourself. One point per sentence, and never repeat a point in a second sentence.';
  const facts = mysaFactsLine(snap) + " " + MYSA_POLICY_FACTS;
  const models = ["@cf/openai/gpt-oss-20b", "@cf/openai/gpt-oss-20b", "@cf/meta/llama-3.3-70b-instruct-fp8-fast"];
  for (const model of models) {
    try {
      const out = await env.AI.run(model, {
        messages: [{ role: "system", content: sys }, { role: "user", content: "Facts: " + facts + "\n\nOwner asks: " + text2 }],
        max_tokens: model.indexOf("gpt-oss") >= 0 ? 900 : 220,
        temperature: 0.3
      });
      const r = typeof out === "string" ? out : out && (out.response || out.result && (out.result.response || out.result) || out.choices && out.choices[0] && (out.choices[0].message && out.choices[0].message.content || out.choices[0].text) || "") || "";
      const t = String(r || "").trim();
      if (t)
        return { text: t.slice(0, 1200), model };
    } catch {
    }
  }
  return null;
}
__name(mysaAiAnswer, "mysaAiAnswer");
async function mysaDedupe(env, question, answer, meta) {
  try {
    if (!env.MYSA_KV)
      return answer;
    const src = String(meta && meta.source || "unknown");
    if (src !== "whatsapp")
      return answer;
    const norm = String(question || "").toLowerCase().replace(/\s+/g, " ").trim().slice(0, 200);
    const lastQ = await env.MYSA_KV.get("last:question");
    await env.MYSA_KV.put("last:question", norm, { expirationTtl: 900 });
    if (lastQ && lastQ === norm) {
      return String(answer) + '\n\n(Yahi sawal abhi poocha tha - jawab wahi hai. Kuch specific poochho, jaise "GST kitna jama hua" ya "kaunsa stock khatam".)';
    }
  } catch {
  }
  return answer;
}
__name(mysaDedupe, "mysaDedupe");
function mysaProductIntent(text2) {
  const t = String(text2 || "");
  if (/\bsku\b/i.test(t))
    return true;
  if (/(product|item|maal|saaman)/i.test(t) && /(order|karna|chahiye|details|price|rate|stock|bhej|batao|dikhao|link)/i.test(t))
    return true;
  if (/order karna hai|details bhejiye|details bhejo|price kya hai|rate kya hai|iska rate|iska price|iska link/i.test(t))
    return true;
  return false;
}
__name(mysaProductIntent, "mysaProductIntent");
var MYSA_STOP = /* @__PURE__ */ new Set(["mujhe", "yeh", "yah", "product", "item", "maal", "order", "karna", "karni", "hai", "hain", "ka", "ki", "ke", "ko", "se", "mein", "details", "bhejiye", "bhejo", "bhej", "dijiye", "price", "rate", "stock", "kya", "batao", "bata", "chahiye", "iska", "uska", "link", "dikhao", "please", "pls", "sku", "rupees", "aur", "par", "liye", "karo", "kar", "dena", "de", "do"]);
function mysaProductTokens(text2) {
  return String(text2 || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length >= 4 && !MYSA_STOP.has(w));
}
__name(mysaProductTokens, "mysaProductTokens");
function mysaProductReply(p) {
  const money = /* @__PURE__ */ __name((n) => "Rs " + Number(n || 0).toLocaleString("en-IN"), "money");
  const lines = ["Boss, ye product mila:", String(p.name || "") + " (SKU " + String(p.sku || "") + ")"];
  if (String(p.supplier || "") === "rajkot") {
    lines.push("Wholesale price: " + money(p.wholesalePrice) + " per piece, minimum " + (Number(p.minWholesaleQty) || 100) + " pcs" + (p.gstExtra === true ? " (GST extra " + (Number(p.gstRate) || 0) + "%)" : " (GST included)") + ".");
  } else {
    lines.push("Price: " + money(p.price) + " (GST included).");
  }
  const stock = Number(p.stock || 0);
  lines.push("Stock: " + (stock > 0 ? stock + " pcs" : "0 (abhi out of stock)"));
  lines.push("Link: https://udecs.store/products/" + String(p.id || "") + "/");
  return lines.join("\n");
}
__name(mysaProductReply, "mysaProductReply");
async function mysaProductLookup(env, text2) {
  const raw = String(text2 || "");
  const db2 = restDb(env.FIREBASE_PROJECT_ID, await sharedServerToken(env));
  const skuMatch = /sku[^a-z0-9]{0,3}([a-z0-9][a-z0-9_.-]{2,80})/i.exec(raw);
  let found = null;
  if (skuMatch) {
    const tries = [skuMatch[1], skuMatch[1].toUpperCase(), skuMatch[1].toLowerCase()];
    for (const t of tries) {
      const rows = await db2.findBySku(t);
      if (rows.length) {
        found = rows[0];
        break;
      }
    }
  }
  if (!found) {
    const tokens2 = mysaProductTokens(raw);
    if (!tokens2.length)
      return null;
    const cards = await db2.productsCardPage(PUBLIC_CARD_FIELDS, 1600);
    let best = null, bestScore = 0;
    for (const c of cards) {
      if (c.hidden === true || c.gatewayVerification === true)
        continue;
      const name = String(c.name || "").toLowerCase();
      let score = 0;
      for (const tok of tokens2)
        if (name.includes(tok))
          score++;
      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    }
    if (!best || bestScore < Math.min(2, tokens2.length))
      return null;
    found = best;
  }
  return mysaProductReply(found);
}
__name(mysaProductLookup, "mysaProductLookup");
async function mysaRespond(env, text2, meta) {
  const t = String(text2 || "").trim().slice(0, 1500);
  if (!t)
    return { reply: 'Boss, text me likho - jaise "aaj ki sale".', state: "draft-conversation" };
  if (/excel|xlsx|spreadsheet|supplier|research|trending|tranding|product list|list banao|document/i.test(t))
    return { handoff: true };
  if (/google|\bsearch\b|sarch|dhundo|dhoondo|khojo/i.test(t)) {
    const q = mysaSearchQuery(t) || t;
    const domain = mysaDomain(t);
    let siteStatus = null;
    if (domain) {
      try {
        const r = await fetch("https://" + domain, { method: "GET", redirect: "follow", signal: AbortSignal.timeout(9e3) });
        siteStatus = r.status;
      } catch {
        siteStatus = 0;
      }
    }
    const res = await mysaWebSearch(env, domain ? domain : q);
    const domainSeen = Boolean(res && res.results && res.results.some((x) => String(x.url || "").toLowerCase().includes(domain || "\0")));
    const out = mysaSearchReply(q, res, { domain, siteStatus, domainSeen });
    await mysaRemember(env, t, out, meta);
    return { reply: String(out).slice(0, 1400), state: "draft-conversation" };
  }
  if (mysaProductIntent(t)) {
    let productReply = null;
    try {
      productReply = await mysaProductLookup(env, t);
    } catch {
      productReply = null;
    }
    const out = productReply || "Boss, is naam ya SKU ka product catalog me nahi mila. Exact SKU ya poora naam bhejo, main price, stock aur link de dungi.";
    await mysaRemember(env, t, out, meta);
    return { reply: String(out).slice(0, 1400), state: "draft-conversation" };
  }
  let snap;
  try {
    snap = await mysaSnapshot(env);
  } catch {
    return { reply: "Boss, abhi data read nahi ho paya (connection problem). Koi andaza number nahi dungi - thodi der baad poochho.", state: "draft-conversation" };
  }
  const answer = mysaAnswer(t, snap);
  if (answer) {
    const out = await mysaDedupe(env, t, answer, meta);
    await mysaRemember(env, t, out, meta);
    return { reply: String(out).slice(0, 1400), state: "draft-conversation" };
  }
  const aiRes = await mysaAiAnswer(env, t, snap);
  const aiAnswer = aiRes ? aiRes.text : null;
  const finalText = aiAnswer || 'Boss, iska pakka jawab mere paas nahi hai - main check karke bataungi. Abhi main aaj/mahine ki sale, pending orders, kam stock, GST estimate, daily report, product price/stock/link aur web search ("google me udecs.store search karo") de sakti hoon.';
  await mysaRemember(env, t, finalText, meta);
  return { reply: String(finalText).slice(0, 1400), state: "draft-conversation", model: aiRes ? aiRes.model : "rule" };
}
__name(mysaRespond, "mysaRespond");
var DAY = 24 * 60 * 60 * 1e3;
var IST_MS = 5.5 * 60 * 60 * 1e3;
var mayaInr = /* @__PURE__ */ __name((n) => "\u20B9" + Math.round(n).toLocaleString("en-IN"), "mayaInr");
var startOfDay = /* @__PURE__ */ __name((t) => Math.floor((Number(t) + IST_MS) / DAY) * DAY - IST_MS, "startOfDay");
var startOfMonth = /* @__PURE__ */ __name((t) => {
  const d = new Date(Number(t) + IST_MS);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) - IST_MS;
}, "startOfMonth");
var sum = /* @__PURE__ */ __name((list) => list.reduce((total, item) => total + Number(item.amount || 0), 0), "sum");
function mayaEmptyBook() {
  return { entries: [], pending: [], banks: [] };
}
__name(mayaEmptyBook, "mayaEmptyBook");
var mayaWelcome = "Boss, Maya hazir hai. Hisaab ka kaam:\nkharcha 1200 diesel\nincome 4500 order\npending Rahul 8000\npaid Rahul\nbank SBI 45000\nsummary\nKuch bhi likho.";
var helpText = "Main ye kar sakti hoon:\nkharcha <amount> <kis cheez par>\nincome <amount> <kahan se>\npending <naam> <amount>\npaid <naam>\nbank <naam> <balance>\nsummary - aaj ka short hisaab\nPaisa move ya payment main khud nahi karti.";
function summary(book, now) {
  const t0 = startOfDay(now);
  const m0 = startOfMonth(now);
  const todayExp = sum(book.entries.filter((e) => e.kind === "expense" && e.at >= t0));
  const todayInc = sum(book.entries.filter((e) => e.kind === "income" && e.at >= t0));
  const monthExp = sum(book.entries.filter((e) => e.kind === "expense" && e.at >= m0));
  const open = book.pending.filter((p) => !p.paid);
  const net = todayInc - todayExp;
  return [
    "Boss, aaj ka hisaab:",
    "Kharcha: " + mayaInr(todayExp),
    "Income: " + mayaInr(todayInc),
    "Net aaj: " + (net >= 0 ? "+" : "-") + mayaInr(Math.abs(net)),
    "Pending: " + mayaInr(sum(open)) + " (" + open.length + " log)",
    "Bank: " + mayaInr(sum(book.banks)),
    "Is mahine ka kharcha: " + mayaInr(monthExp)
  ].join("\n");
}
__name(summary, "summary");
var STOP = /^(kharcha|kharch|karcha|expense|spent|income|sale|kamai|aay|received|mila|rs|rupaye|rupees|ka|par|me|hai|se|ki|ko)$/;
function noteFrom(raw) {
  let seenAmount = false;
  return raw.toLowerCase().replace(/[\u20b9,]/g, " ").split(/\s+/).filter((word) => {
    if (!word)
      return false;
    if (/^\d+(\.\d+)?$/.test(word)) {
      if (seenAmount)
        return true;
      seenAmount = true;
      return false;
    }
    return !STOP.test(word);
  }).join(" ").trim();
}
__name(noteFrom, "noteFrom");
function nameFrom(text2) {
  return text2.split(" ").filter(Boolean).map((word) => {
    if (/^(sbi|hdfc|icici|idfc|pnb|bob|uco|rbl|idbi|axis|yes|au)$/.test(word))
      return word.toUpperCase();
    if (/^[a-z]{2,5}$/.test(word) && !/[aeiou]/.test(word))
      return word.toUpperCase();
    return word.charAt(0).toUpperCase() + word.slice(1);
  }).join(" ");
}
__name(nameFrom, "nameFrom");
function mayaRespond(book, raw, now = Date.now()) {
  const s = String(raw || "").toLowerCase().replace(/[\u20b9,]/g, " ").replace(/\s+/g, " ").trim();
  const numbers = (s.match(/\d+(?:\.\d+)?/g) || []).map(Number);
  const amount = numbers.length ? numbers[0] : null;
  if (!s)
    return { book, text: "Kuch likho Boss." };
  if (/(live ?meet|meeting|video call|voice call|live call|camera|zoom|google meet|mic se)/.test(s)) {
    return { book, text: "Boss, main WhatsApp par live meeting ya call nahi kar sakti - yahan likh kar hisaab aur sawal chalte hain.\nLive meeting Management software > Meeting Room tab me hai: AI team (Lead, Accounts, Content, Editor) se type/mic se baat, aur staff ke saath video call." };
  }
  if (/^(hi|hii|hlo|hello|hey|namaste|salam)\b/.test(s) || s.includes("help") || s.includes("madad") || s.includes("kya kar sakti")) {
    return { book, text: helpText };
  }
  if (s.includes("summary") || s.includes("summery") || s.includes("report") || s.includes("hisaab batao") || s.includes("aaj ka hisaab") || s.includes("status")) {
    return { book, text: summary(book, now) };
  }
  const paidMatch = s.match(/^(?:paid|paisa mila|mil gaya|received from)\s+([a-z][a-z .]*)$/);
  if (paidMatch) {
    const key = paidMatch[1].trim();
    const found = book.pending.find((p) => !p.paid && p.name.toLowerCase().startsWith(key.split(" ")[0]));
    if (!found)
      return { book, text: '"' + nameFrom(key) + '" ka koi pending nahi mila Boss. "pending" likho to list bheju.' };
    const next = { ...book, pending: book.pending.map((p) => p.id === found.id ? { ...p, paid: true } : p) };
    const rest = next.pending.filter((p) => !p.paid);
    return { book: next, text: found.name + ": " + mayaInr(found.amount) + " mila. Pending ab " + mayaInr(sum(rest)) + " (" + rest.length + " log)." };
  }
  if (s.includes("bank") || s.includes("balance") || s.includes("account")) {
    if (amount === null) {
      const lines = book.banks.map((b) => b.name + ": " + mayaInr(b.amount));
      return { book, text: "Bank balance:\n" + lines.join("\n") + "\nTotal: " + mayaInr(sum(book.banks)) };
    }
    const words = s.replace(/bank|balance|account|me|hai|ka|rs|rupaye/g, " ").split(" ").filter(Boolean);
    const label = words.find((w) => !/^\d+(\.\d+)?$/.test(w)) || "Bank";
    const existing = book.banks.find((b) => b.name.toLowerCase() === label);
    const name = existing ? existing.name : nameFrom(label);
    const banks = existing ? book.banks.map((b) => b.name.toLowerCase() === label ? { ...b, amount } : b) : [...book.banks, { id: "b" + book.banks.length + 1 + "-" + now, name, amount }];
    return { book: { ...book, banks }, text: name + ": " + mayaInr(amount) + " set. Total bank " + mayaInr(sum(banks)) + "." };
  }
  if (s.includes("pending") || s.includes("baki") || s.includes("baaki") || s.includes("udhaar") || s.includes("due")) {
    if (amount === null) {
      const open2 = book.pending.filter((p) => !p.paid);
      if (!open2.length)
        return { book, text: "Koi pending nahi hai Boss. Sab clear." };
      const lines = open2.map((p) => p.name + ": " + mayaInr(p.amount));
      return { book, text: "Pending:\n" + lines.join("\n") + "\nTotal: " + mayaInr(sum(open2)) };
    }
    const words = s.replace(/pending|baki|baaki|udhaar|due|se|ka|rs|rupaye/g, " ").split(" ").filter(Boolean);
    const label = words.find((w) => !/^\d+(\.\d+)?$/.test(w)) || "Customer";
    const name = nameFrom(label);
    const existing = book.pending.find((p) => !p.paid && p.name.toLowerCase() === label);
    if (existing && existing.amount === amount) {
      const open2 = book.pending.filter((p) => !p.paid);
      return { book, text: existing.name + " ka " + mayaInr(amount) + " pehle se pending hai. Total pending " + mayaInr(sum(open2)) + " (" + open2.length + " log)." };
    }
    const pending = existing ? book.pending.map((p) => p.id === existing.id ? { ...p, amount: p.amount + amount } : p) : [...book.pending, { id: "p" + book.pending.length + 1 + "-" + now, name, amount, at: now, paid: false }];
    const open = pending.filter((p) => !p.paid);
    const line = existing ? name + ": " + mayaInr(amount) + " aur add. Uska total " + mayaInr(existing.amount + amount) + "." : name + " se " + mayaInr(amount) + " pending note.";
    return { book: { ...book, pending }, text: line + " Total pending " + mayaInr(sum(open)) + " (" + open.length + " log)." };
  }
  if (s.includes("kharcha") || s.includes("kharch") || s.includes("karcha") || s.includes("expense") || s.includes("spent")) {
    if (amount === null) {
      const t0 = startOfDay(now);
      const m0 = startOfMonth(now);
      const today2 = sum(book.entries.filter((e) => e.kind === "expense" && e.at >= t0));
      const month = sum(book.entries.filter((e) => e.kind === "expense" && e.at >= m0));
      return { book, text: "Aaj ka kharcha " + mayaInr(today2) + ".\nIs mahine " + mayaInr(month) + "." };
    }
    const note = noteFrom(raw) || "other";
    const entries = [...book.entries, { id: "e" + book.entries.length + 1 + "-" + now, kind: "expense", amount, note, at: now }];
    const today = sum(entries.filter((e) => e.kind === "expense" && e.at >= startOfDay(now)));
    return { book: { ...book, entries }, text: "Note: kharcha " + mayaInr(amount) + " " + note + ". Aaj ka kharcha " + mayaInr(today) + "." };
  }
  if (s.includes("income") || s.includes("sale") || s.includes("kamai") || s.includes("aay") || s.includes("received") || s.includes("mila") || s.includes("order")) {
    if (amount === null) {
      const m0 = startOfMonth(now);
      const month2 = sum(book.entries.filter((e) => e.kind === "income" && e.at >= m0));
      return { book, text: "Is mahine income " + mayaInr(month2) + "." };
    }
    const note = noteFrom(raw) || "order";
    const entries = [...book.entries, { id: "e" + book.entries.length + 1 + "-" + now, kind: "income", amount, note, at: now }];
    const month = sum(entries.filter((e) => e.kind === "income" && e.at >= startOfMonth(now)));
    return { book: { ...book, entries }, text: "Note: income " + mayaInr(amount) + " " + note + ". Is mahine income " + mayaInr(month) + "." };
  }
  return { book, text: "Samajh nahi aaya Boss. Aise likho:\nkharcha 500 diesel\nincome 2000 order\npending Rahul 5000\nbank SBI 45000\nsummary" };
}
__name(mayaRespond, "mayaRespond");
var MAYA_DAY = 24 * 60 * 60 * 1e3;
var MAYA_IST = 5.5 * 60 * 60 * 1e3;
var mayaStartOfDay = /* @__PURE__ */ __name((t) => Math.floor((Number(t) + MAYA_IST) / MAYA_DAY) * MAYA_DAY - MAYA_IST, "mayaStartOfDay");
var mayaStartOfMonth = /* @__PURE__ */ __name((t) => {
  const d = new Date(Number(t) + MAYA_IST);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) - MAYA_IST;
}, "mayaStartOfMonth");
var mayaAt = /* @__PURE__ */ __name((o) => new Date(o && o.createdAt).getTime(), "mayaAt");
var mayaReal = /* @__PURE__ */ __name((o) => !(o && o.test), "mayaReal");
var mayaPaid = /* @__PURE__ */ __name((o) => String(o && o.paymentStatus || "") === "paid", "mayaPaid");
var mayaSum = /* @__PURE__ */ __name((list) => list.reduce((t, o) => t + Number(o && o.amount || 0), 0), "mayaSum");
function mayaSalesFromSnapshot(snap, now = Date.now()) {
  const t0 = mayaStartOfDay(now);
  const y0 = t0 - MAYA_DAY;
  const monthStart = Math.max(mayaStartOfMonth(now), snap.monthStart ? new Date(snap.monthStart).getTime() : 0);
  const month = (snap.ordersSinceMonthStart || []).filter((o) => mayaReal(o) && Number.isFinite(mayaAt(o)) && mayaAt(o) >= monthStart);
  const today = month.filter((o) => mayaAt(o) >= t0);
  const yesterday = month.filter((o) => mayaAt(o) >= y0 && mayaAt(o) < t0);
  const openOrders = (snap.openOrders || []).filter(mayaReal);
  const unpaid = openOrders.filter((o) => !mayaPaid(o));
  return {
    todayCount: today.length,
    todayCollected: mayaSum(today.filter(mayaPaid)),
    yesterdayCount: yesterday.length,
    yesterdayCollected: mayaSum(yesterday.filter(mayaPaid)),
    monthCount: month.length,
    monthCollected: mayaSum(month.filter(mayaPaid)),
    openCount: openOrders.length,
    openPending: mayaSum(unpaid),
    pendingCount: unpaid.length
  };
}
__name(mayaSalesFromSnapshot, "mayaSalesFromSnapshot");
function mayaDayLabel(t) {
  return new Date(Number(t) + MAYA_IST).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
}
__name(mayaDayLabel, "mayaDayLabel");
function mayaDailySummary(book, snap, now = Date.now()) {
  const sales = mayaSalesFromSnapshot(snap, now);
  const t0 = mayaStartOfDay(now);
  const y0 = t0 - MAYA_DAY;
  const m0 = mayaStartOfMonth(now);
  const entries = Array.isArray(book && book.entries) ? book.entries : [];
  const banks = Array.isArray(book && book.banks) ? book.banks : [];
  const spent = /* @__PURE__ */ __name((from) => entries.filter((e) => e && e.kind === "expense" && Number(e.at) >= from).reduce((t, e) => t + Number(e.amount || 0), 0), "spent");
  const bank = banks.reduce((t, b) => t + Number(b && b.amount || 0), 0);
  const net = sales.monthCollected - spent(m0);
  return [
    "Maya - " + mayaDayLabel(now) + ", 9 baje",
    "Kal sale: " + sales.yesterdayCount + " order, " + mayaInr(sales.yesterdayCollected) + " collected",
    "Mahina: " + sales.monthCount + " order, " + mayaInr(sales.monthCollected) + " | pending " + mayaInr(sales.openPending) + " (" + sales.pendingCount + ")",
    "Kharcha: kal " + mayaInr(spent(y0)) + ", mahina " + mayaInr(spent(m0)),
    "Bank " + mayaInr(bank) + " | Mahina net " + (net >= 0 ? "+" : "-") + mayaInr(Math.abs(net))
  ].join("\n");
}
__name(mayaDailySummary, "mayaDailySummary");
function mayaSalesFromSnap(snap) {
  const row = /* @__PURE__ */ __name((o) => ({ id: o.id, createdAt: o.data.createdAt || null, orderStatus: o.data.orderStatus || null, paymentStatus: o.data.paymentStatus || null, amount: Number(o.data.totalAmount) || 0, customer: String(o.data.customerName || "").slice(0, 40), test: mysaIsTestOrder(o) }), "row");
  return {
    monthStart: new Date(snap.monthStart).toISOString(),
    ordersSinceMonthStart: (snap.orders || []).map(row),
    openOrders: Array.isArray(snap.pending) ? snap.pending.map(row) : [],
    fetchedAt: Date.now()
  };
}
__name(mayaSalesFromSnap, "mayaSalesFromSnap");
async function mayaSalesSnapshot(env) {
  const snap = await mysaSnapshot(env);
  return mayaSalesFromSnap(snap);
}
__name(mayaSalesSnapshot, "mayaSalesSnapshot");
async function mayaBookFor(env, from) {
  const key = "maya:book:" + String(from || "").replace(/\D/g, "");
  try {
    if (env.MYSA_KV) {
      const raw = await env.MYSA_KV.get(key);
      if (raw) {
        const b = JSON.parse(raw);
        if (b && Array.isArray(b.entries))
          return b;
      }
    }
  } catch {
  }
  return mayaEmptyBook();
}
__name(mayaBookFor, "mayaBookFor");
async function mysaTemplateInfo(env, name, lang) {
  const out = { name, lang, ok: false, status: null, languages: [], bodyParams: null, waba: null, at: (/* @__PURE__ */ new Date()).toISOString(), code: null, detail: null, cached: false };
  try {
    if (env.MYSA_KV) {
      const c = await env.MYSA_KV.get("rep:tplCheck");
      if (c) {
        const j = JSON.parse(c);
        if (j && j.name === name && Number.isFinite(Date.parse(j.at)) && Date.now() - Date.parse(j.at) < 6 * 3600 * 1e3)
          return { ...j, cached: true };
      }
    }
  } catch {
  }
  const token = env.WHATSAPP_ACCESS_TOKEN;
  if (!token) {
    out.code = "no_token";
    return out;
  }
  let waba = env.MYSA_WABA_ID || null;
  if (!waba && env.MYSA_KV) {
    try {
      const c = await env.MYSA_KV.get("wa:wabaId");
      if (c && /^[0-9]{6,25}$/.test(c))
        waba = c;
    } catch {
    }
  }
  if (!waba) {
    out.code = "no_waba_id";
    return out;
  }
  try {
    const r = await fetch("https://graph.facebook.com/v23.0/" + waba + "/message_templates?name=" + encodeURIComponent(name) + "&fields=name,status,language,components,category", { headers: { Authorization: "Bearer " + token }, signal: AbortSignal.timeout(15e3) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      out.code = "graph:" + String(j && j.error && j.error.code || r.status);
      out.detail = String(j && j.error && j.error.message || "").slice(0, 160);
      return out;
    }
    const list = Array.isArray(j && j.data) ? j.data : [];
    out.languages = list.map((t) => t.language);
    const pick = list.find((t) => String(t.language || "").toLowerCase() === String(lang).toLowerCase()) || list[0] || null;
    if (!pick) {
      out.code = "template_missing";
      return out;
    }
    out.status = pick.status || null;
    out.lang = pick.language || lang;
    out.bodyParams = (pick.components || []).filter((c) => c.type === "BODY").map((c) => (String(c.text || "").match(/\{\{\d+\}\}/g) || []).length)[0] || 0;
    out.waba = waba;
    out.ok = out.status === "APPROVED" && out.bodyParams >= 1;
    if (!out.ok)
      out.code = out.status !== "APPROVED" ? "status:" + String(out.status || "unknown") : "params:0";
  } catch (e) {
    out.code = "fetch:" + String(e && e.message || e).slice(0, 60);
    return out;
  }
  try {
    if (env.MYSA_KV)
      await env.MYSA_KV.put("rep:tplCheck", JSON.stringify(out), { expirationTtl: 21600 });
  } catch {
  }
  return out;
}
__name(mysaTemplateInfo, "mysaTemplateInfo");
async function mysaOutboxPut(env, day, text2, code) {
  try {
    if (!env.MYSA_KV)
      return;
    const prev = await mysaOutboxGet(env);
    const attempts = prev && prev.day === day ? Number(prev.attempts || 0) + 1 : 1;
    await env.MYSA_KV.put("rep:outbox", JSON.stringify({ day, text: text2, code: code || null, at: (/* @__PURE__ */ new Date()).toISOString(), attempts }), { expirationTtl: 604800 });
  } catch {
  }
}
__name(mysaOutboxPut, "mysaOutboxPut");

// The daily report text is archived before any send, and kept whatever happens
// (sent, failed or skipped), so the exact words can always be checked later.
async function mysaReportArchivePut(env, day, text2, meta) {
  try {
    if (!env.MYSA_KV)
      return;
    const record = { day, text: text2, at: (/* @__PURE__ */ new Date()).toISOString(), ...meta || {} };
    await env.MYSA_KV.put("rep:archive:" + day, JSON.stringify(record), { expirationTtl: 2592000 });
    await env.MYSA_KV.put("rep:archive:last", JSON.stringify(record), { expirationTtl: 2592000 });
  } catch {
  }
}
__name(mysaReportArchivePut, "mysaReportArchivePut");
async function mysaReportArchiveGet(env, day) {
  try {
    if (!env.MYSA_KV)
      return null;
    const raw = await env.MYSA_KV.get(day ? "rep:archive:" + day : "rep:archive:last");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
__name(mysaReportArchiveGet, "mysaReportArchiveGet");
// Scheduled WhatsApp sends are OFF unless the owner turns them on. The report
// is still generated and archived every morning.
async function scheduledSendEnabled(env) {
  const v = String(env.MYSA_SCHEDULED_SEND || "").trim().toLowerCase();
  return v === "1" || v === "true" || v === "on" || v === "yes";
}
__name(scheduledSendEnabled, "scheduledSendEnabled");
async function mysaOutboxGet(env) {
  try {
    if (!env.MYSA_KV)
      return null;
    const r = await env.MYSA_KV.get("rep:outbox");
    return r ? JSON.parse(r) : null;
  } catch {
    return null;
  }
}
__name(mysaOutboxGet, "mysaOutboxGet");
async function mysaOutboxClear(env) {
  try {
    if (env.MYSA_KV)
      await env.MYSA_KV.delete("rep:outbox");
  } catch {
  }
}
__name(mysaOutboxClear, "mysaOutboxClear");
async function mysaMorningTemplateSend(env, to, text2) {
  if (!await reportTemplateEnabled(env))
    return { sent: false, path: "template-disabled", code: "flag-off" };
  const day = mysaIstDay(Date.now());
  const month = day.slice(0, 7);
  let sentDay = null, used = 0;
  try {
    if (env.MYSA_KV) {
      sentDay = await env.MYSA_KV.get("rep:tplDay");
      used = Number(await env.MYSA_KV.get("rep:tplMonth:" + month) || 0);
    }
  } catch {
  }
  const cap = Number(env.MYSA_REPORT_TPL_CAP || 6);
  if (sentDay === day)
    return { sent: false, path: "skip-template-already-today" };
  if (used >= cap)
    return { sent: false, path: "skip-template-monthly-cap", code: "cap:" + cap };
  const name = env.MYSA_REPORT_TEMPLATE || "update_ready";
  const lang = env.MYSA_REPORT_TEMPLATE_LANG || "en";
  const info = await mysaTemplateInfo(env, name, lang);
  if (!info.ok) {
    return { sent: false, path: "template-unverified", code: info.code || "unverified", template: name + ":" + lang, check: { status: info.status, languages: info.languages, bodyParams: info.bodyParams, waba: info.waba, detail: info.detail } };
  }
  const r = await mysaSendTemplate(env, to, name, info.lang || lang, [text2]);
  if (r.ok) {
    try {
      if (env.MYSA_KV) {
        await env.MYSA_KV.put("rep:tplDay", day, { expirationTtl: 172800 });
        await env.MYSA_KV.put("rep:tplMonth:" + month, String(used + 1), { expirationTtl: 3456e3 });
      }
    } catch {
    }
  }
  return { sent: Boolean(r.ok), path: "template", code: r.code || null, detail: r.detail || null, messageId: r.id || null, httpStatus: r.httpStatus || null, sentParams: r.sentParams || null, metaError: r.metaError || null, template: name + ":" + (info.lang || lang), check: { status: info.status, bodyParams: info.bodyParams } };
}
__name(mysaMorningTemplateSend, "mysaMorningTemplateSend");
async function morningRunCombined(env) {
  try {
    const to = env.MYSA_OWNER_PHONE || MYSA_OWNER_FALLBACK;
    const snap = await mysaSnapshot(env);
    const book = await mayaBookFor(env, to);
    const text2 = mayaDailySummary(book, mayaSalesFromSnap(snap)).slice(0, 3900);
    let windowOpen = false;
    try {
      if (env.MYSA_KV) {
        const last = await env.MYSA_KV.get("wa:lastInbound");
        windowOpen = Boolean(last && Number.isFinite(Date.parse(last)) && Date.now() - Date.parse(last) < 24 * 3600 * 1e3);
      }
    } catch {
    }
    const todayIst = mysaIstDay(Date.now());
    await mysaReportArchivePut(env, todayIst, text2, { stage: "generated" });
    if (!await scheduledSendEnabled(env)) {
      const skipped = { sent: false, path: "skip-scheduled-send-off", text: text2, messages: 0 };
      await mysaReportArchivePut(env, todayIst, text2, { stage: "skipped", path: skipped.path });
      try {
        if (env.MYSA_KV)
          await env.MYSA_KV.put("rep:last", JSON.stringify({ at: (/* @__PURE__ */ new Date()).toISOString(), path: skipped.path, sent: false, combined: true, text: text2 }), { expirationTtl: 604800 });
      } catch {
      }
      return skipped;
    }
    let out = null, freeformFail = null;
    if (windowOpen) {
      const r = await mysaSendText(env, to, text2);
      if (r && r.ok) {
        out = { sent: true, path: "combined-freeform", code: null, messageId: r.id || null, httpStatus: r.httpStatus || null, text: text2, messages: 1 };
        await mysaOutboxClear(env);
      } else {
        freeformFail = { code: r && r.code || null, httpStatus: r && r.httpStatus || null, detail: r && r.detail || null };
      }
    }
    if (!out) {
      const pending = await mysaOutboxGet(env);
      const pendingToday = pending && pending.day === todayIst ? pending : null;
      const t = await mysaMorningTemplateSend(env, to, pendingToday ? pendingToday.text : text2);
      out = { sent: Boolean(t.sent), path: pendingToday && t.sent ? "outbox-template" : t.path, code: t.code || null, detail: t.detail || null, messageId: t.messageId || null, httpStatus: t.httpStatus || null, sentParams: t.sentParams || null, metaError: t.metaError || null, template: t.template || null, check: t.check || null, text: pendingToday ? pendingToday.text : text2, messages: t.sent ? 1 : 0 };
      if (freeformFail) {
        out.path = "freeform-failed->" + String(out.path || "template");
        out.freeform = freeformFail;
        out.code = out.code || freeformFail.code;
      }
      if (t.sent)
        await mysaOutboxClear(env);
      else
        await mysaOutboxPut(env, todayIst, out.text, out.code);
      out.outbox = t.sent ? null : await mysaOutboxGet(env);
    }
    try {
      if (env.MYSA_KV)
        await env.MYSA_KV.put("rep:last", JSON.stringify({ at: (/* @__PURE__ */ new Date()).toISOString(), path: out.path, sent: out.sent, code: out.code || null, messageId: out.messageId || null, httpStatus: out.httpStatus || null, sentParams: out.sentParams || null, metaError: out.metaError || null, freeform: out.freeform || null, combined: true, template: out.template || null, check: out.check || null, outbox: out.outbox || null }), { expirationTtl: 604800 });
    } catch {
    }
    await mysaReportArchivePut(env, todayIst, out.text || text2, { stage: out.sent ? "sent" : "not-sent", path: out.path || null, code: out.code || null, messageId: out.messageId || null });
    return out;
  } catch (e) {
    return { sent: false, path: "error", code: String(e && e.message || e).slice(0, 120), messages: 0 };
  }
}
__name(morningRunCombined, "morningRunCombined");
var MAYA_OWNERS = ["917319190514", "919845485437"];
function mayaIsOwner(from) {
  const d = String(from || "").replace(/\D/g, "");
  return MAYA_OWNERS.some((p) => d.endsWith(p.slice(-10)));
}
__name(mayaIsOwner, "mayaIsOwner");
async function mayaHandle(env, from, body) {
  const key = "maya:book:" + String(from || "").replace(/\D/g, "");
  let book = await mayaBookFor(env, from);
  if (!book || !Array.isArray(book.entries))
    book = mayaEmptyBook();
  const res = mayaRespond(book, body);
  try {
    if (env.MYSA_KV)
      await env.MYSA_KV.put(key, JSON.stringify(res.book), { expirationTtl: 60 * 60 * 24 * 180 });
  } catch {
  }
  return { reply: String(res.text || "").slice(0, 1400), state: "maya" };
}
__name(mayaHandle, "mayaHandle");
var MysaAgent = /* @__PURE__ */ __name(class extends WorkerEntrypoint {
  async ping() {
    const out = { ok: true, ai: Boolean(this.env.AI), tavily: Boolean(this.env.TAVILY_API_KEY), fs: Boolean(this.env.ORDER_SERVICE_ACCOUNT), kv: Boolean(this.env.MYSA_KV) };
    try {
      if (this.env.MYSA_KV) {
        const n = Number(await this.env.MYSA_KV.get("ping:count") || 0) + 1;
        await this.env.MYSA_KV.put("ping:count", String(n), { expirationTtl: 86400 });
        out.pingCount = n;
      }
    } catch (e) {
      out.kvError = String(e && e.message || e);
    }
    return out;
  }
  async reply(message) {
    const raw = message?.text;
    const text2 = String(typeof raw === "string" ? raw : raw && raw.body || "").trim();
    if (!text2)
      return { handoff: true };
    const from = String(message?.from || "");
    if (mayaIsOwner(from) && /^\s*(maya|maaya|mya|may)\b/i.test(text2)) {
      const body = text2.replace(/^\s*(maya|maaya|mya|may)\b[,\s:\-]*/i, "").trim();
      if (!body)
        return { reply: mayaWelcome, state: "maya" };
      return await mayaHandle(this.env, from, body);
    }
    try {
      if (this.env.MYSA_KV && from.replace(/\D/g, "").endsWith(MYSA_OWNER_FALLBACK.slice(-10))) {
        await this.env.MYSA_KV.put("wa:lastInbound", (/* @__PURE__ */ new Date()).toISOString(), { expirationTtl: 172800 });
      }
    } catch {
    }
    return await mysaRespond(this.env, text2, { source: "whatsapp", from });
  }
}, "MysaAgent");
var __mysaPrevFetch = worker_default.fetch;
var __mysaPrevScheduled = worker_default.scheduled;
worker_default = {
  ...worker_default,
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/api/internal/review") {
      const reviewKey = request.headers.get("x-review-key") || "";
      const mysaKeyHdr = request.headers.get("x-mysa-key") || "";
      const allowed = env.INTERNAL_REVIEW_KEY && reviewKey === env.INTERNAL_REVIEW_KEY || env.MYSA_AGENT_KEY && mysaKeyHdr === env.MYSA_AGENT_KEY;
      if (!allowed)
        return new Response("Forbidden", { status: 403 });
      if (request.method !== "GET")
        return new Response("Method not allowed", { status: 405 });
      try {
        const snap = await mysaSnapshot(env);
        try {
          snap.stockScan = await mysaStockScan(env);
        } catch {
        }
        const requestedSection = url.searchParams.get("section");
        // Only the sections this endpoint implements are served. Anything else
        // (for example a section that was removed) answers 404 instead of
        // silently returning the default summary.
        const KNOWN_SECTIONS = ["summary", "orders", "report", "template", "catalogState", "catalogPurge", "reportTemplateFlag", "mysaState", "reportDry", "reportSend", "morning"];
        if (requestedSection && !KNOWN_SECTIONS.includes(requestedSection))
          return new Response(JSON.stringify({ ok: false, error: "Unknown section" }), { status: 404, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
        const section = requestedSection || "summary";
        const row = /* @__PURE__ */ __name((o) => ({ id: o.id, createdAt: o.data.createdAt || null, orderStatus: o.data.orderStatus || null, paymentStatus: o.data.paymentStatus || null, amount: Number(o.data.totalAmount) || 0, customer: String(o.data.customerName || "").slice(0, 40), test: mysaIsTestOrder(o) }), "row");
        const sum2 = /* @__PURE__ */ __name((a) => Math.round(a.reduce((n, o) => n + o.amount, 0) * 100) / 100, "sum");
        const monthAll = (snap.orders || []).map(row);
        const openAll = Array.isArray(snap.pending) ? snap.pending.map(row) : null;
        const monthReal = monthAll.filter((o) => !o.test && o.orderStatus !== "cancelled");
        const monthTest = monthAll.filter((o) => o.test);
        const openReal = openAll ? openAll.filter((o) => !o.test && o.orderStatus !== "cancelled") : null;
        const monthUnpaidReal = monthReal.filter((o) => o.paymentStatus !== "paid");
        const scan = snap.stockScan || null;
        const body = {
          ok: true,
          generatedAt: (/* @__PURE__ */ new Date()).toISOString(),
          monthStart: new Date(snap.monthStart).toISOString(),
          counts: {
            monthOrdersReal: monthReal.length,
            monthOrdersTest: monthTest.length,
            openOrdersReal: openReal ? openReal.length : null,
            lowStockReal: scan ? scan.lowCount : snap.lowCount ?? null,
            outOfStockReal: scan ? scan.outCount : snap.outCount ?? null,
            stockScanComplete: Boolean(scan),
            catalog: snap.catalogCount ?? null
          },
          money: {
            monthRecorded: sum2(monthReal),
            monthCollected: sum2(monthReal.filter((o) => o.paymentStatus === "paid")),
            monthUnpaidThisMonth: sum2(monthUnpaidReal),
            openOrdersPending: openReal ? sum2(openReal) : null,
            testOrdersExcluded: sum2(monthTest)
          }
        };
        if (section === "orders") {
          body.ordersSinceMonthStart = monthReal;
          body.testOrders = monthTest;
          body.openOrders = openReal;
          body.monthUnpaidThisMonth = monthUnpaidReal;
        }
        if (section === "report") {
          const rep = mysaReportV2(snap);
          body.reportText = rep.text;
          body.reportHasContent = rep.hasContent;
          body.reportFacts = rep.facts;
        }
        if (section === "template") {
          const tname = env.MYSA_REPORT_TEMPLATE || "update_ready";
          const tlang = env.MYSA_REPORT_TEMPLATE_LANG || "en";
          const info = await mysaTemplateInfo(env, tname, tlang);
          body.template = info;
          body.env = { name: tname, lang: tlang, cap: Number(env.MYSA_REPORT_TPL_CAP || 6), wabaEnv: env.MYSA_WABA_ID || null };
          body.outbox = await mysaOutboxGet(env);
          return new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
        }
        if (section === "catalogState") {
          const builtAt = env.MYSA_KV ? await env.MYSA_KV.get(PUBLIC_CATALOG_BUILT_AT_KEY) : null;
          const raw = env.MYSA_KV ? await env.MYSA_KV.get(PUBLIC_CATALOG_KV_KEY) : null;
          let generatedAt = null, count = null;
          try {
            const j = JSON.parse(raw || "{}");
            generatedAt = j.generatedAt || null;
            count = typeof j.count === "number" ? j.count : null;
          } catch {
          }
          body.catalog = { kvPresent: Boolean(raw), builtAt: builtAt ? Number(builtAt) : null, builtAgeSeconds: builtAt ? Math.round((Date.now() - Number(builtAt)) / 1e3) : null, generatedAt, count, ttlSeconds: PUBLIC_CATALOG_KV_TTL };
          return new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
        }
        if (section === "catalogPurge") {
          if (url.searchParams.get("go") !== "1") {
            body.error = "purge-not-confirmed";
            return new Response(JSON.stringify(body), { status: 400, headers: { "Content-Type": "application/json" } });
          }
          const before = env.MYSA_KV ? await env.MYSA_KV.get(PUBLIC_CATALOG_BUILT_AT_KEY) : null;
          const purged = await purgePublicCatalog(env);
          const rebuild = await buildPublicCatalogCached(env, restDb, fetch);
          const after = env.MYSA_KV ? await env.MYSA_KV.get(PUBLIC_CATALOG_BUILT_AT_KEY) : null;
          let gen = null;
          try {
            gen = JSON.parse(await rebuild.clone().text()).generatedAt || null;
          } catch {
          }
          body.purge = { purged, builtAtBefore: before ? Number(before) : null, builtAtAfter: after ? Number(after) : null, rebuiltGeneratedAt: gen };
          return new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
        }
        if (section === "reportTemplateFlag") {
          const envFlag = String(env.MYSA_REPORT_TEMPLATE_SEND || "");
          const kvFlag = env.MYSA_KV ? await env.MYSA_KV.get("cfg:reportTemplateSend") : null;
          const want = url.searchParams.get("set");
          if (want === "on" || want === "off") {
            if (url.searchParams.get("go") !== "1") {
              body.error = "set-not-confirmed";
              return new Response(JSON.stringify(body), { status: 400, headers: { "Content-Type": "application/json" } });
            }
            await env.MYSA_KV.put("cfg:reportTemplateSend", want === "on" ? "true" : "false");
            body.set = want;
          }
          body.reportTemplateFlag = { envValue: envFlag || null, kvValue: kvFlag || null, enabled: await reportTemplateEnabled(env) };
          return new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
        }
        if (section === "mysaState") {
          const last = env.MYSA_KV ? await env.MYSA_KV.get("rep:last") : null;
          const inbound = env.MYSA_KV ? await env.MYSA_KV.get("wa:lastInbound") : null;
          const month = new Date(Date.now() + 198e5).toISOString().slice(0, 7);
          body.repLast = last ? JSON.parse(last) : null;
          body.lastInbound = inbound || null;
          body.outbox = await mysaOutboxGet(env).catch(() => null);
          body.reportArchive = await mysaReportArchiveGet(env).catch(() => null);
          body.scheduledSend = await scheduledSendEnabled(env);
          body.tplDay = env.MYSA_KV ? await env.MYSA_KV.get("rep:tplDay") : null;
          body.tplMonthUsed = env.MYSA_KV ? Number(await env.MYSA_KV.get("rep:tplMonth:" + month) || 0) : null;
          return new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
        }
        if (section === "reportDry") {
          body.dry = await mysaReportRun(env, { mode: "dry" });
          return new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
        }
        if (section === "reportSend") {
          if (url.searchParams.get("go") !== "1") {
            body.error = "send-not-confirmed";
            return new Response(JSON.stringify(body), { status: 400, headers: { "Content-Type": "application/json" } });
          }
          body.send = await morningRunCombined(env);
          const last = env.MYSA_KV ? await env.MYSA_KV.get("rep:last") : null;
          body.repLast = last ? JSON.parse(last) : null;
          return new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
        }
        if (section === "morning") {
          const book = await mayaBookFor(env, "917319190514");
          body.morningText = mayaDailySummary(book, mayaSalesFromSnap(snap)).slice(0, 3900);
          body.morningLines = body.morningText.split("\n").length;
          body.morningMessages = 1;
        }
        return new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
      } catch {
        return new Response(JSON.stringify({ ok: false, error: "Review data could not be loaded" }), { status: 500, headers: { "Content-Type": "application/json" } });
      }
    }
    if (url.pathname === "/api/mysa/report" || url.pathname === "/api/mysa/ask" || url.pathname === "/api/mysa/orders" || url.pathname === "/api/mysa/memory" || url.pathname === "/api/mysa/try" || url.pathname === "/api/mysa/report-send" || url.pathname === "/api/mysa/maya") {
      const key = request.headers.get("x-mysa-key") || "";
      if (!env.MYSA_AGENT_KEY || key !== env.MYSA_AGENT_KEY)
        return new Response("Forbidden", { status: 403 });
      if (url.pathname === "/api/mysa/maya") {
        const mode = url.searchParams.get("mode") || "ask";
        const from = url.searchParams.get("from") || "917319190514";
        const q = url.searchParams.get("q") || "";
        const bookKey = "maya:book:" + from.replace(/\D/g, "");
        if (mode === "reset") {
          if (env.MYSA_KV)
            await env.MYSA_KV.delete(bookKey);
          return new Response(JSON.stringify({ ok: true, reset: bookKey }), { headers: { "Content-Type": "application/json" } });
        }
        if (mode === "daily") {
          const snap = await mayaSalesSnapshot(env);
          const book = await mayaBookFor(env, from);
          return new Response(JSON.stringify({ ok: true, from, text: mayaDailySummary(book, snap) }), { headers: { "Content-Type": "application/json" } });
        }
        if (mode === "book") {
          const rawBook = env.MYSA_KV ? await env.MYSA_KV.get(bookKey) : null;
          return new Response(JSON.stringify({ ok: true, book: rawBook ? JSON.parse(rawBook) : null }), { headers: { "Content-Type": "application/json" } });
        }
        const owner = mayaIsOwner(from);
        const r = owner && /^\s*(maya|maaya|mya|may)\b/i.test(q) ? await mayaHandle(env, from, q.replace(/^\s*(maya|maaya|mya|may)\b[,\s:\-]*/i, "").trim()) : { reply: null, state: "not-maya" };
        return new Response(JSON.stringify({ ok: true, from, owner, state: r.state, reply: r.reply }), { headers: { "Content-Type": "application/json" } });
      }
      try {
        const snap = await mysaSnapshot(env);
        if (url.pathname === "/api/mysa/report-send") {
          const mode = url.searchParams.get("mode") || "dry";
          if (mode === "state") {
            const last = env.MYSA_KV ? await env.MYSA_KV.get("rep:last") : null;
            const inbound = env.MYSA_KV ? await env.MYSA_KV.get("wa:lastInbound") : null;
            const month = new Date(Date.now() + 198e5).toISOString().slice(0, 7);
            let waBudget = null;
            try {
              const budgetDb = restDb(env.FIREBASE_PROJECT_ID, await sharedServerToken(env));
              const b = await dbRead(budgetDb, budgetDb.collection("waOtpBudget").doc(month));
              waBudget = b.exists ? { month, sent: Number(b.data().sent) || 0, lastReportTemplateAt: b.data().lastReportTemplateAt || null } : { month, sent: 0 };
            } catch {
            }
            const reportTpl = env.MYSA_KV ? Number(await env.MYSA_KV.get("rep:tplMonth:" + month) || 0) : null;
            return new Response(JSON.stringify({ ok: true, last: last ? JSON.parse(last) : null, lastInbound: inbound || null, waBudget, reportTemplateSendsThisMonth: reportTpl, reportTemplateCap: Number(env.MYSA_REPORT_TPL_CAP || 6) }), { headers: { "Content-Type": "application/json" } });
          }
          if (mode === "template-state") {
            const name = env.MYSA_REPORT_TEMPLATE || "update_ready";
            if (!env.WHATSAPP_ACCESS_TOKEN)
              return new Response(JSON.stringify({ ok: false, error: "no token" }), { headers: { "Content-Type": "application/json" } });
            const phoneId = env.MYSA_WA_PHONE_ID || WA_OTP_CONFIG.phoneNumberId;
            let waba = env.MYSA_WABA_ID || null, phoneInfo = null, wabaError = null, wabaSource = waba ? "env" : null;
            if (!waba && env.MYSA_KV) {
              try {
                const cached = await env.MYSA_KV.get("wa:wabaId");
                if (cached && /^[0-9]{6,25}$/.test(cached)) {
                  waba = cached;
                  wabaSource = "kv";
                }
              } catch {
              }
            }
            if (!waba) {
              const businessId = env.MYSA_WA_BUSINESS_ID || "2201691143944747";
              const wr = await fetch("https://graph.facebook.com/v23.0/" + businessId + "/owned_whatsapp_business_accounts?fields=id,name,currency&limit=5", { headers: { Authorization: "Bearer " + env.WHATSAPP_ACCESS_TOKEN }, signal: AbortSignal.timeout(15e3) });
              const wj = await wr.json().catch(() => ({}));
              const list2 = Array.isArray(wj?.data) ? wj.data : [];
              phoneInfo = { phoneNumberId: phoneId, businessId, wabaCount: list2.length };
              if (list2.length) {
                waba = String(list2[0].id);
                wabaSource = "business";
                phoneInfo.wabaName = list2[0].name || null;
                try {
                  if (env.MYSA_KV)
                    await env.MYSA_KV.put("wa:wabaId", waba, { expirationTtl: 2592e3 });
                } catch {
                }
              } else {
                wabaError = String(wj?.error?.message || "no WhatsApp business account returned for this business").slice(0, 200);
              }
            }
            if (!waba)
              return new Response(JSON.stringify({ ok: false, error: wabaError, phoneInfo }), { headers: { "Content-Type": "application/json" } });
            const r3 = await fetch("https://graph.facebook.com/v23.0/" + waba + "/message_templates?name=" + encodeURIComponent(name) + "&fields=name,status,language,components,category", { headers: { Authorization: "Bearer " + env.WHATSAPP_ACCESS_TOKEN }, signal: AbortSignal.timeout(15e3) });
            const j = await r3.json().catch(() => ({}));
            const list = Array.isArray(j?.data) ? j.data : [];
            const out = list.map((t) => ({ name: t.name, status: t.status, language: t.language, category: t.category, body: (t.components || []).filter((c) => c.type === "BODY").map((c) => String(c.text || "").slice(0, 400)), bodyParams: (t.components || []).filter((c) => c.type === "BODY").map((c) => (String(c.text || "").match(/{{\d+}}/g) || []).length) }));
            return new Response(JSON.stringify({ ok: r3.ok, httpStatus: r3.status, waba, wabaSource, phoneInfo, templates: out, error: r3.ok ? null : String(j?.error?.message || "").slice(0, 200) }), { headers: { "Content-Type": "application/json" } });
          }
          if (mode === "orders") {
            const snap2 = await mysaSnapshot(env);
            const rows = (snap2.orders || []).map((o) => ({ id: o.id, createdAt: o.data.createdAt || null, orderStatus: o.data.orderStatus || null, paymentStatus: o.data.paymentStatus || null, amount: o.data.totalAmount || null, customer: String(o.data.customerName || "").slice(0, 40), test: mysaIsTestOrder(o) }));
            const openRows = Array.isArray(snap2.pending) ? snap2.pending.map((o) => ({ id: o.id, createdAt: o.data.createdAt || null, orderStatus: o.data.orderStatus || null, paymentStatus: o.data.paymentStatus || null, amount: o.data.totalAmount || null, test: mysaIsTestOrder(o) })) : null;
            const monthUnpaid = (snap2.orders || []).filter((o) => String(o.data.paymentStatus || "") !== "paid");
            return new Response(JSON.stringify({ ok: true, monthStart: new Date(snap2.monthStart).toISOString(), ordersSinceMonthStart: rows, openOrders: openRows, unpaidThisMonth: monthUnpaid.map((o) => ({ id: o.id, createdAt: o.data.createdAt || null, orderStatus: o.data.orderStatus || null, paymentStatus: o.data.paymentStatus || null, amount: o.data.totalAmount || null })) }), { headers: { "Content-Type": "application/json" } });
          }
          if (mode === "outbox") {
            const ob = await mysaOutboxGet(env);
            return new Response(JSON.stringify({ ok: true, mode: "outbox", sent: false, outbox: ob }), { headers: { "Content-Type": "application/json" } });
          }
          if (mode === "resend") {
            const ob = await mysaOutboxGet(env);
            if (!ob || !ob.text)
              return new Response(JSON.stringify({ ok: true, mode: "resend", sent: false, error: "outbox-empty" }), { headers: { "Content-Type": "application/json" } });
            const toR = env.MYSA_OWNER_PHONE || MYSA_OWNER_FALLBACK;
            let windowOpenR = false;
            try {
              if (env.MYSA_KV) {
                const lastR = await env.MYSA_KV.get("wa:lastInbound");
                windowOpenR = Boolean(lastR && Number.isFinite(Date.parse(lastR)) && Date.now() - Date.parse(lastR) < 24 * 3600 * 1e3);
              }
            } catch {
            }
            let resend;
            if (windowOpenR) {
              const fr = await mysaSendText(env, toR, ob.text);
              resend = { sent: Boolean(fr && fr.ok), path: "resend-freeform", code: fr && fr.code || null, detail: fr && fr.detail || null, template: null };
            } else {
              const tr = await mysaMorningTemplateSend(env, toR, ob.text);
              resend = { sent: Boolean(tr.sent), path: "resend-" + String(tr.path || "template"), code: tr.code || null, detail: tr.detail || null, template: tr.template || null, check: tr.check || null };
            }
            if (resend.sent)
              await mysaOutboxClear(env);
            else
              await mysaOutboxPut(env, ob.day, ob.text, resend.code || null);
            return new Response(JSON.stringify({ ok: true, mode: "resend", day: ob.day, attempts: Number(ob.attempts || 0), sent: resend.sent, path: resend.path, code: resend.code || null, detail: resend.detail || null, template: resend.template || null, check: resend.check || null, outbox: resend.sent ? null : await mysaOutboxGet(env) }), { headers: { "Content-Type": "application/json" } });
          }
          const r2 = await mysaReportRun(env, { mode });
          return new Response(JSON.stringify({ ok: true, result: r2 }), { headers: { "Content-Type": "application/json" } });
        }
        if (url.pathname === "/api/mysa/report") {
          return new Response(JSON.stringify({ ok: true, report: mysaReport(snap) }), { headers: { "Content-Type": "application/json" } });
        }
        if (url.pathname === "/api/mysa/try") {
          const model = url.searchParams.get("m") || "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
          const q2 = url.searchParams.get("q") || "business kaise badhau";
          const snapT = await mysaSnapshot(env);
          const facts = mysaFactsLine(snapT) + " " + MYSA_POLICY_FACTS;
          const t0 = Date.now();
          let out = null, err = null;
          try {
            out = await env.AI.run(model, { messages: [
              { role: "system", content: 'You are Mysa, a female business assistant for the owner of UDECS (Indian e-commerce store udecs.store). Address him as Boss and start every reply with "Boss,". Reply in Hinglish, maximum 4 short lines. Always use feminine Hindi verb forms: chahti hoon, jaanti hoon, sakti hoon, dungi - never chahta/jaanta. Use ONLY the facts given; never invent numbers, prices, statuses or dates. If the facts do not answer the question, say in one line that you do not have that data, then give one practical next step. Never promise to do work yourself (no "main kar dungi", "turant karungi") - you can only report figures and suggest. Never say you will pay, refund, change an order or message a customer - the owner does that. State facts first, in short sentences; do not start a sentence with "Jaanti hoon" or "Chahti hoon"; avoid repeating "mujhe lagta hai". No markdown, no bullet symbols. Address the owner as "aap" with matching verb forms ("aap dekh sakte hain"), never "aap ... sakti hoon"; "sakti hoon" only for yourself. One point per sentence, and never repeat a point in a second sentence.' },
              { role: "user", content: "Facts: " + facts + "\n\nOwner asks: " + q2 }
            ], max_tokens: 220, temperature: 0.3 });
          } catch (e) {
            err = String(e && e.message || e);
          }
          const text2 = typeof out === "string" ? out : out && (out.response || out.result && (out.result.response || out.result) || out.choices && out.choices[0] && (out.choices[0].message && out.choices[0].message.content || out.choices[0].text) || "") || "";
          return new Response(JSON.stringify({ ok: !err, model, ms: Date.now() - t0, answer: String(text2).slice(0, 600), error: err }), { headers: { "Content-Type": "application/json" } });
        }
        if (url.pathname === "/api/mysa/memory") {
          const rows = await mysaRecentMemory(env, 6);
          return new Response(JSON.stringify({ ok: true, memory: rows }), { headers: { "Content-Type": "application/json" } });
        }
        if (url.pathname === "/api/mysa/orders") {
          const rows = (snap.pending || []).map((o) => ({
            id: o.id,
            createdAt: o.data.createdAt || null,
            total: Number(o.data.totalAmount) || 0,
            paymentStatus: o.data.paymentStatus || null,
            orderStatus: o.data.orderStatus || null,
            customer: o.data.customerName || null,
            city: o.data.city || null
          })).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
          return new Response(JSON.stringify({ ok: true, count: rows.length, orders: rows }), { headers: { "Content-Type": "application/json" } });
        }
        const q = url.searchParams.get("q") || "";
        const r = await mysaRespond(env, q, { source: "test", from: "http" });
        return new Response(JSON.stringify({ ok: true, answer: r.reply || null, model: r.model || null, handoff: Boolean(r.handoff) }), { headers: { "Content-Type": "application/json" } });
      } catch {
        return new Response(JSON.stringify({ ok: false, error: "mysa_failed" }), { status: 500, headers: { "Content-Type": "application/json" } });
      }
    }
    return __mysaPrevFetch(request, env, ctx);
  },
  async scheduled(event, env, ctx) {
    await __mysaPrevScheduled.call(worker_default, event, env, ctx);
    if (event.cron !== "30 3 * * *")
      return;
    ctx.waitUntil((async () => {
      try {
        const m = await morningRunCombined(env);
        console.log("MORNING_MESSAGE", JSON.stringify({ sent: m.sent, path: m.path, code: m.code || null, messages: m.messages, template: m.template || null, check: m.check || null, outbox: m.outbox ? { day: m.outbox.day, attempts: m.outbox.attempts } : null }));
        if (m.path === "window-closed" || m.path === "error")
          return;
      } catch (error) {
        console.error("MORNING_MESSAGE_FAILURE", String(error && error.message || "unknown").slice(0, 120));
        return;
      }
    })());
  }
};
export {
  CustomerRateLimit,
  MysaAgent,
  PublicRateLimit,
  WhatsAppOrders,
  worker_default as default,
  principal,
  receiptPersistenceAdapter,
  router
};
//# sourceMappingURL=mysa-orders.js.map
