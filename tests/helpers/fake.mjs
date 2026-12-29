// In-memory stand-ins for Supabase, Stripe and Resend, so the API code runs with no network and no real money.
// Tables are arrays in `db`; each test starts from reset().
export const db = {};
export const reset = () => {
  for (const k of Object.keys(db)) delete db[k];
  Object.assign(db, {
    bookings: [], booking_waivers: [], booking_returns: [], catalog: [], fleet: [], fleet_log: [], team: [], operators: [], partners: [], promo_codes: [], qr_codes: [],
    change_requests: [], email_optouts: [], interest: [], interest_hits: [],
    files: new Map(), emails: [], intents: {}, created: [], canceled: [], refunds: [], captures: [], customers: [], failing: null
  });
};
reset();

// Columns that must be unique together, as in supabase/schema.sql
const UNIQUE = { interest: ['offering_id', 'email'] };

class Query {
  constructor(table) { this.t = table; this.f = []; this.op = 'select'; }
  select(_cols, opts) { if (opts?.head) this.head = true; if (opts?.count) this.count = true; return this; }
  insert(row) { this.op = 'insert'; this.row = row; return this; }
  update(patch) { this.op = 'update'; this.patch = patch; return this; }
  upsert(row) { this.op = 'upsert'; this.row = row; return this; }
  delete() { this.op = 'delete'; return this; }
  eq(k, v) { this.f.push((r) => r[k] === v); return this; }
  in(k, vs) { this.f.push((r) => vs.includes(r[k])); return this; }
  gte(k, v) { this.f.push((r) => r[k] != null && r[k] >= v); return this; }
  lte(k, v) { this.f.push((r) => r[k] != null && r[k] <= v); return this; }
  gt(k, v) { this.f.push((r) => r[k] != null && r[k] > v); return this; }
  lt(k, v) { this.f.push((r) => r[k] != null && r[k] < v); return this; }
  is(k, v) { this.f.push((r) => (r[k] ?? null) === v); return this; }
  not(k, op, v) { if (op === 'is' && v === null) this.f.push((r) => r[k] != null); return this; }
  contains(k, vs) { this.f.push((r) => vs.every((v) => (r[k] || []).includes(v))); return this; }
  range(a, b) { this.from = a; this.to = b; return this; }
  or() { return this; } order() { return this; } limit() { return this; }
  maybeSingle() { this.one = true; return this; }
  single() { this.one = true; return this; }
  run() {
    if (db.failing?.(this.t, this.op)) return { data: null, count: null, error: { code: 'XX000', message: `${this.t} is down` } };
    const rows = (db[this.t] ||= []);
    if (this.op === 'insert') {
      const r = { created_at: new Date().toISOString(), ...this.row };
      const keys = UNIQUE[this.t];
      if (keys && rows.some((x) => keys.every((k) => x[k] === r[k]))) return { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint' } };
      rows.push(r);
      return { data: this.one ? r : [r], error: null };
    }
    if (this.op === 'upsert') {
      const i = rows.findIndex((r) => r.id === this.row.id);
      if (i >= 0) rows[i] = { ...rows[i], ...this.row }; else rows.push(this.row);
      return { data: null, error: null };
    }
    let hit = rows.filter((r) => this.f.every((fn) => fn(r)));
    if (this.from != null && this.op === 'select') hit = hit.slice(this.from, this.to + 1);
    if (this.op === 'update') { hit.forEach((r) => Object.assign(r, this.patch)); return { data: this.one ? hit[0] || null : hit, error: null }; }
    if (this.op === 'delete') { db[this.t] = rows.filter((r) => !hit.includes(r)); return { data: hit, error: null }; }
    if (this.head) return { data: null, count: hit.length, error: null };
    return { data: this.one ? hit[0] || null : hit, ...(this.count ? { count: hit.length } : {}), error: null };
  }
  then(ok, bad) { return Promise.resolve().then(() => this.run()).then(ok, bad); }
}

export const supabase = {
  from: (t) => new Query(t),
  // A portal sign-in: the token "user:<email>" stands for that person
  auth: { getUser: async (token) => (String(token).startsWith('user:') ? { data: { user: { email: token.slice(5) } }, error: null } : { data: null, error: { message: 'bad token' } }) },
  storage: { from: (bucket) => ({
    upload: async (path, buffer, opts) => { db.files.set(`${bucket}/${path}`, { buffer, type: opts?.contentType }); return { error: null }; },
    download: async (path) => (db.files.has(`${bucket}/${path}`) ? { data: new Blob([db.files.get(`${bucket}/${path}`).buffer]), error: null } : { data: null, error: { message: 'not found' } }),
    remove: async (paths) => { paths.forEach((p) => db.files.delete(`${bucket}/${p}`)); return { error: null }; },
    createSignedUrls: async (paths) => ({ data: paths.map((path) => ({ path, signedUrl: `https://files.test/${path}` })) }),
    getPublicUrl: (path) => ({ data: { publicUrl: `https://files.test/storage/v1/object/public/${bucket}/${path}` } })
  }) }
};

export const stripe = {
  // A Stripe event "signed" with the word valid is accepted; anything else is refused, as a bad signature would be
  webhooks: { constructEvent: (raw, signature) => { if (signature !== 'valid') throw new Error('No signatures found matching the expected signature'); return JSON.parse(raw); } },
  customers: { create: async (a) => { db.customers.push(a); return { id: `cus_${db.customers.length}`, ...a }; } },
  refunds: { create: async (a) => { db.refunds.push(a); return { id: `re_${db.refunds.length}`, ...a }; }, list: async () => ({ data: [] }) },
  paymentIntents: {
    create: async (a, opts) => { const intent = { id: `pi_test${db.created.length + 1}`, client_secret: `secret_${db.created.length + 1}`, status: 'requires_payment_method', ...a }; db.created.push({ ...a, key: opts?.idempotencyKey }); db.intents[intent.id] = intent; return intent; },
    retrieve: async (id) => { if (!db.intents[id]) throw new Error('No such payment_intent'); return db.intents[id]; },
    capture: async (id, a) => { db.captures.push({ id, ...a }); return {}; },
    cancel: async (id) => { db.canceled.push(id); return { status: 'canceled' }; }
  }
};

export const resend = { emails: { send: async (mail) => { db.emails.push(mail); return { data: { id: `email_${db.emails.length}` }, error: null }; } } };
