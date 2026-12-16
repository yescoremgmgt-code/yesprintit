// Razorpay payment gateway.
//
// Keys are entered in Admin → Settings → Online payments (stored in the store's database),
// or set as server environment variables RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET /
// RAZORPAY_WEBHOOK_SECRET (these win over the admin screen).
// Test keys start with rzp_test_ — no real money moves. Live keys start with rzp_live_.

import crypto from 'node:crypto';

const API = process.env.RAZORPAY_API_BASE || 'https://api.razorpay.com/v1'; // override only for automated tests

const safeEqual = (a, b) => typeof a === 'string' && typeof b === 'string' && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

/**
 * getConf() returns { key_id, key_secret, webhook_secret, enabled } — read fresh on every call,
 * so saving new keys in admin takes effect immediately (no restart).
 */
export function createGateway(getConf) {
  const conf = () => {
    const env = process.env;
    if (env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET) {
      return { key_id: env.RAZORPAY_KEY_ID, key_secret: env.RAZORPAY_KEY_SECRET, webhook_secret: env.RAZORPAY_WEBHOOK_SECRET || '', enabled: true, from_env: true };
    }
    const c = getConf() || {};
    return { key_id: c.razorpay_key_id || '', key_secret: c.razorpay_key_secret || '', webhook_secret: c.razorpay_webhook_secret || '', enabled: !!c.enabled, from_env: false };
  };
  const isEnabled = () => {
    const c = conf();
    return !!(c.enabled && c.key_id && c.key_secret);
  };
  const mode = () => (conf().key_id.startsWith('rzp_live_') ? 'live' : 'test');

  async function call(method, path, body) {
    const c = conf();
    if (!c.key_id || !c.key_secret) throw new Error('Razorpay keys are not set');
    let res;
    try {
      res = await fetch(API + path, {
        method,
        headers: { 'Content-Type': 'application/json', Authorization: 'Basic ' + Buffer.from(`${c.key_id}:${c.key_secret}`).toString('base64') },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(15000),
      });
    } catch (e) {
      throw new Error('Could not reach Razorpay — check the internet connection. ' + (e.message || ''));
    }
    const text = await res.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: { description: text.slice(0, 200) } };
    }
    if (!res.ok) {
      const msg = data?.error?.description || `HTTP ${res.status}`;
      const err = new Error(res.status === 401 ? 'Razorpay rejected the keys (wrong Key ID or Key Secret)' : `Razorpay: ${msg}`);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  return {
    name: 'razorpay',
    isEnabled,
    mode,
    publicConfig: () => (isEnabled() ? { name: 'razorpay', enabled: true, key: conf().key_id, mode: mode() } : { name: 'manual', enabled: false }),
    adminStatus: () => {
      const c = conf();
      return { from_env: c.from_env, enabled: isEnabled(), mode: c.key_id ? mode() : null, has_webhook_secret: !!c.webhook_secret };
    },
    /** amount in rupees → Razorpay order (amount in paise) */
    async createOrder(amountRupees, receipt, notes = {}) {
      const data = await call('POST', '/orders', { amount: Math.round(amountRupees * 100), currency: 'INR', receipt: String(receipt).slice(0, 40), notes });
      return { gateway_order_id: data.id, amount: data.amount, currency: data.currency, key: conf().key_id };
    },
    /** checkout returns signature = HMAC_SHA256(order_id + "|" + payment_id, key_secret) */
    verifySignature({ gateway_order_id, payment_id, signature }) {
      const expected = crypto.createHmac('sha256', conf().key_secret).update(`${gateway_order_id}|${payment_id}`).digest('hex');
      return safeEqual(signature, expected);
    },
    verifyWebhook(rawBody, signature) {
      const s = conf().webhook_secret;
      if (!s) return false;
      return safeEqual(signature, crypto.createHmac('sha256', s).update(rawBody).digest('hex'));
    },
    fetchPayment: (id) => call('GET', `/payments/${encodeURIComponent(id)}`),
    orderPayments: (orderId) => call('GET', `/orders/${encodeURIComponent(orderId)}/payments`),
    capture: (id, amountPaise) => call('POST', `/payments/${encodeURIComponent(id)}/capture`, { amount: amountPaise, currency: 'INR' }),
    /** quick check used by the "Test connection" button */
    async test() {
      await call('GET', '/orders?count=1');
      return { ok: true, mode: mode() };
    },
  };
}
