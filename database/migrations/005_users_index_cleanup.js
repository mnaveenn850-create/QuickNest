/*
 * 005 — users table index cleanup (+ unique staff_code)
 *
 * WHY: earlier runs of sequelize.sync({ alter: true }) added a brand-new
 * identical UNIQUE index on users.email and users.phone every time
 * (email, email_2 … email_31, phone, phone_2 …). MySQL allows 64 indexes per
 * table, and users hit that ceiling, so no new index could be added.
 *
 * WHAT THIS DOES (and only this):
 *   1. Finds single-column UNIQUE indexes on `email` and on `phone`.
 *   2. Keeps exactly ONE of each (prefers uq_users_email / uq_users_phone,
 *      the names used by database/schema.sql) and drops the rest.
 *   3. Adds a UNIQUE index on staff_code (NULLs allowed) if it is missing.
 *
 * WHAT IT NEVER TOUCHES: the PRIMARY key, idx_users_role_status, any
 * multi-column index, any index that is not a single-column unique on
 * email/phone, and anything on other tables.
 *
 * SAFETY CHECKS (it aborts, changing nothing, if any fails):
 *   - every foreign key that references `users` must reference user_id (so
 *     no FK can depend on an email/phone index);
 *   - `users` must have no outbound foreign keys;
 *   - there must be no duplicate emails, phones or staff codes in the data.
 *
 * USAGE (from the project root):
 *   node database/migrations/005_users_index_cleanup.js            # dry run
 *   node database/migrations/005_users_index_cleanup.js --apply    # do it
 * Safe to run more than once.
 */
const path = require('path');

const BACKEND = path.resolve(__dirname, '../../backend');
const load = (m) => require(require.resolve(m, { paths: [BACKEND] }));
load('dotenv').config({ path: path.join(BACKEND, '.env') });
const mysql = load('mysql2/promise');

const APPLY = process.argv.includes('--apply');
const KEEP_PREFERRED = { email: 'uq_users_email', phone: 'uq_users_phone' };

(async () => {
  const db = await mysql.createConnection({
    host: process.env.DB_HOST, port: process.env.DB_PORT, user: process.env.DB_USER,
    password: process.env.DB_PASSWORD, database: process.env.DB_NAME,
  });
  const schema = process.env.DB_NAME;
  const q = async (sql, params) => (await db.query(sql, params))[0];

  const loadIndexes = async () => {
    const rows = await q(
      'SELECT index_name AS name, non_unique AS non_unique, seq_in_index AS seq, column_name AS col FROM information_schema.statistics WHERE table_schema=? AND table_name="users" ORDER BY index_name, seq_in_index',
      [schema],
    );
    const map = {};
    rows.forEach((r) => {
      map[r.name] = map[r.name] || { name: r.name, unique: !r.non_unique, cols: [] };
      map[r.name].cols.push(r.col);
    });
    return Object.values(map);
  };

  // ---- safety checks -------------------------------------------------
  const problems = [];
  const refs = await q(
    'SELECT table_name AS t, column_name AS c, referenced_column_name AS rc FROM information_schema.key_column_usage WHERE table_schema=? AND referenced_table_name="users"',
    [schema],
  );
  refs.filter((r) => r.rc !== 'user_id').forEach((r) => problems.push(`FK ${r.t}.${r.c} references users.${r.rc}, not user_id`));
  const outbound = await q(
    'SELECT constraint_name AS n FROM information_schema.key_column_usage WHERE table_schema=? AND table_name="users" AND referenced_table_name IS NOT NULL',
    [schema],
  );
  if (outbound.length) problems.push('users has outbound foreign keys; review manually');
  const dup = async (col, where = '') => (await q(`SELECT ${col} FROM users ${where} GROUP BY ${col} HAVING COUNT(*) > 1`)).length;
  if (await dup('email')) problems.push('duplicate emails exist in users');
  if (await dup('phone')) problems.push('duplicate phones exist in users');
  if (await dup('staff_code', 'WHERE staff_code IS NOT NULL')) problems.push('duplicate staff_code values exist');
  if (problems.length) {
    console.error('ABORTED, nothing changed:\n - ' + problems.join('\n - '));
    await db.end();
    process.exit(1);
  }

  // ---- plan ----------------------------------------------------------
  const before = await loadIndexes();
  const toDrop = [];
  const kept = [];
  ['email', 'phone'].forEach((col) => {
    const group = before.filter((i) => i.unique && i.cols.length === 1 && i.cols[0] === col);
    if (!group.length) { problems.push(`no unique index on ${col} exists; refusing to continue`); return; }
    const keep = group.find((i) => i.name === KEEP_PREFERRED[col]) || group.sort((a, b) => a.name.localeCompare(b.name))[0];
    kept.push(keep.name);
    group.filter((i) => i !== keep).forEach((i) => toDrop.push(i.name));
  });
  if (problems.length) { console.error(problems.join('\n')); await db.end(); process.exit(1); }

  const hasStaffUnique = before.some((i) => i.unique && i.cols.length === 1 && i.cols[0] === 'staff_code');
  console.log(`indexes on users now: ${before.length}`);
  console.log(`keep (unique):        ${kept.join(', ')}`);
  console.log(`untouched:            ${before.filter((i) => !i.unique || i.cols.length !== 1 || !['email', 'phone'].includes(i.cols[0])).map((i) => i.name).join(', ')}`);
  console.log(`duplicates to drop:   ${toDrop.length}`);
  console.log(`staff_code unique:    ${hasStaffUnique ? 'already present' : 'will be added (uq_users_staff_code)'}`);

  if (!APPLY) { console.log('\nDRY RUN: nothing changed. Re-run with --apply.'); await db.end(); return; }

  if (toDrop.length) {
    await db.query(`ALTER TABLE users ${toDrop.map((n) => `DROP INDEX \`${n}\``).join(', ')}`);
  }
  if (!hasStaffUnique) {
    await db.query('ALTER TABLE users ADD UNIQUE KEY `uq_users_staff_code` (`staff_code`)');
  }

  // ---- verify --------------------------------------------------------
  const after = await loadIndexes();
  const uEmail = after.filter((i) => i.unique && i.cols.join() === 'email');
  const uPhone = after.filter((i) => i.unique && i.cols.join() === 'phone');
  const ok = uEmail.length === 1 && uPhone.length === 1 && after.some((i) => i.name === 'PRIMARY') && after.some((i) => i.name === 'idx_users_role_status');
  console.log(`\nindexes on users after: ${after.length}  (${after.map((i) => `${i.name}[${i.unique ? 'U' : 'I'}:${i.cols.join('+')}]`).join('  ')})`);
  if (!ok) { console.error('VERIFICATION FAILED, review the table immediately'); process.exitCode = 1; }
  else console.log('Verified: one unique email, one unique phone, primary key and role/status index intact.');
  await db.end();
})().catch((e) => { console.error(e); process.exit(1); });
