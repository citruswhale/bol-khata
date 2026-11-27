// All SQL lives here. The dialog engine and routes only call these functions.

import crypto from 'node:crypto';

const TZ = 'Asia/Kolkata';
const BALANCE_SQL = `coalesce(sum(case when e.type = 'credit' then e.amount else -e.amount end), 0)::int`;

export function createRepo(db) {
  const one = async (sql, params) => (await db.query(sql, params)).rows[0] || null;
  const many = async (sql, params) => (await db.query(sql, params)).rows;

  const repo = {
    db,

    // ---------- shop ----------
    getShop: () => one('select * from shop where id = 1'),
    async updateShop(patch) {
      const fields = ['name', 'language', 'upi_id', 'owner_phone', 'setup_done'].filter((f) => f in patch);
      if (!fields.length) return repo.getShop();
      const sets = fields.map((f, i) => `${f} = $${i + 1}`).join(', ');
      return one(`update shop set ${sets} where id = 1 returning *`, fields.map((f) => patch[f]));
    },

    // ---------- customers ----------
    listCustomers: () => many('select * from customers order by id'),
    async customersWithBalance() {
      return many(
        `select c.*, ${BALANCE_SQL} as balance,
                max(e.created_at) as last_entry_at,
                count(e.id) filter (where e.status = 'pending')::int as pending_count
           from customers c
           left join entries e on e.customer_id = c.id and e.deleted_at is null
          group by c.id
          order by balance desc, c.name`
      );
    },
    getCustomer: (id) => one('select * from customers where id = $1', [id]),
    getCustomerByToken: (token) => one('select * from customers where pay_token = $1', [token]),
    async createCustomer({ name, nickname = null, phone = null }) {
      const token = crypto.randomBytes(6).toString('base64url');
      return one(
        'insert into customers (name, nickname, phone, pay_token) values ($1, $2, $3, $4) returning *',
        [name, nickname, phone, token]
      );
    },
    async updateCustomer(id, patch) {
      const fields = ['name', 'nickname', 'phone'].filter((f) => f in patch);
      if (!fields.length) return repo.getCustomer(id);
      const sets = fields.map((f, i) => `${f} = $${i + 2}`).join(', ');
      return one(`update customers set ${sets} where id = $1 returning *`, [id, ...fields.map((f) => patch[f])]);
    },
    async balanceOf(customerId) {
      const r = await one(
        `select ${BALANCE_SQL} as balance from entries e where e.customer_id = $1 and e.deleted_at is null`,
        [customerId]
      );
      return r ? r.balance : 0;
    },

    // ---------- entries ----------
    async addEntry(e) {
      return one(
        `insert into entries (customer_id, type, amount, item, transcript, audio_url, confidence, status, source, created_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, coalesce($10::timestamptz, now())) returning *`,
        [
          e.customerId, e.type, e.amount, e.item || null, e.transcript || null, e.audioUrl || null,
          e.confidence ?? null, e.status || 'saved', e.source || 'voice', e.createdAt || null,
        ]
      );
    },
    getEntry: (id) => one('select * from entries where id = $1', [id]),
    async correctEntry(id, amount) {
      return one(
        `update entries set original_amount = coalesce(original_amount, amount), amount = $2, edited_at = now()
          where id = $1 and deleted_at is null returning *`,
        [id, amount]
      );
    },
    async updateEntry(id, patch) {
      const fields = ['amount', 'type', 'item', 'customer_id', 'status'].filter((f) => f in patch);
      if (!fields.length) return repo.getEntry(id);
      const sets = fields.map((f, i) => `${f} = $${i + 2}`).join(', ');
      return one(`update entries set ${sets}, edited_at = now() where id = $1 returning *`, [
        id,
        ...fields.map((f) => patch[f]),
      ]);
    },
    deleteEntry: (id) => one('update entries set deleted_at = now() where id = $1 and deleted_at is null returning *', [id]),
    restoreEntry: (id) => one('update entries set deleted_at = null where id = $1 returning *', [id]),
    entriesFor: (customerId, limit = 200) =>
      many(
        `select * from entries where customer_id = $1 and deleted_at is null order by created_at desc limit $2`,
        [customerId, limit]
      ),
    recentEntries: (limit = 30) =>
      many(
        `select e.*, c.name as customer_name, c.nickname as customer_nickname
           from entries e join customers c on c.id = e.customer_id
          where e.deleted_at is null order by e.created_at desc limit $1`,
        [limit]
      ),

    // ---------- summaries ----------
    async todaySummary() {
      const t = await one(
        `select coalesce(sum(amount) filter (where type = 'credit'), 0)::int as credit,
                coalesce(sum(amount) filter (where type = 'payment'), 0)::int as collected,
                count(*) filter (where type = 'credit')::int as credit_count,
                count(*) filter (where type = 'payment')::int as payment_count
           from entries
          where deleted_at is null
            and (created_at at time zone '${TZ}')::date = (now() at time zone '${TZ}')::date`
      );
      const outstanding = await one(
        `select coalesce(sum(case when type = 'credit' then amount else -amount end), 0)::int as total
           from entries where deleted_at is null`
      );
      const top = (await repo.customersWithBalance()).filter((c) => c.balance > 0).slice(0, 3);
      return { ...t, outstanding: outstanding.total, top };
    },
    async weekSeries(days = 7) {
      return many(
        `with d as (
           select generate_series(0, $1 - 1) as ago
         )
         select to_char(((now() at time zone '${TZ}')::date - d.ago), 'YYYY-MM-DD') as day,
                coalesce(sum(e.amount) filter (where e.type = 'credit'), 0)::int as credit,
                coalesce(sum(e.amount) filter (where e.type = 'payment'), 0)::int as collected
           from d
           left join entries e
             on e.deleted_at is null
            and (e.created_at at time zone '${TZ}')::date = (now() at time zone '${TZ}')::date - d.ago
          group by d.ago order by d.ago desc`,
        [days]
      );
    },

    // ---------- audio ----------
    async saveAudio({ mime, data, durationMs }) {
      const r = await one('insert into audio_clips (mime, data, duration_ms) values ($1, $2, $3) returning id', [
        mime,
        data,
        durationMs ?? null,
      ]);
      return r.id;
    },
    getAudio: (id) => one('select * from audio_clips where id = $1', [id]),

    // ---------- reminders ----------
    addReminder: (r) =>
      one(
        `insert into reminders (customer_id, balance, message, link, channel, status)
         values ($1, $2, $3, $4, $5, $6) returning *`,
        [r.customerId, r.balance, r.message, r.link, r.channel, r.status]
      ),
    remindersFor: (customerId) =>
      many('select * from reminders where customer_id = $1 order by created_at desc limit 20', [customerId]),
    lastReminders: () =>
      many(
        `select distinct on (customer_id) customer_id, created_at, channel, status
           from reminders order by customer_id, created_at desc`
      ),

    // ---------- demo ----------
    async wipe() {
      await db.exec(
        `delete from reminders; delete from entries; delete from audio_clips; delete from customers;
         update shop set name = '', language = 'hi', upi_id = null, owner_phone = null, setup_done = false where id = 1;`
      );
    },
  };
  return repo;
}
