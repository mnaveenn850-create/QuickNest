#!/usr/bin/env node
/*
 * SMTP / OTP-email diagnostic. Safe by design:
 *   - never prints the SMTP password, username, JWT secret or any OTP;
 *   - by default it only CHECKS configuration and logs in to the mail server
 *     (transporter.verify) — it sends nothing;
 *   - it sends mail only when you pass --send <address>, to that ONE address,
 *     and refuses if the address belongs to a resident or maintenance-staff
 *     account (use a dedicated test mailbox).
 *
 * Usage (from the backend folder):
 *   node scripts/smtp-diagnostic.js
 *   node scripts/smtp-diagnostic.js --send my-test-mailbox@example.com
 *
 * Exit codes: 0 all good · 1 configuration problem · 2 cannot connect/log in · 3 send failed
 */
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const crypto = require('crypto');
const sendEmail = require('../utils/sendEmail');
const { renderEmail } = require('../utils/emailTemplate');

const sendIdx = process.argv.indexOf('--send');
const sendTo = sendIdx > -1 ? process.argv[sendIdx + 1] : null;
const ok = (s) => console.log(`  [ OK ] ${s}`);
const warn = (s) => console.log(`  [WARN] ${s}`);
const bad = (s) => console.log(`  [FAIL] ${s}`);

(async () => {
  console.log('\n1. Configuration (values are never printed)');
  const need = { SMTP_HOST: 'host', SMTP_PORT: 'port', SMTP_USER: 'username', SMTP_PASS: 'password / app password', SMTP_FROM: 'sender address' };
  let configProblem = false;
  Object.entries(need).forEach(([k, label]) => {
    if (process.env[k]) ok(`${k} (${label}) is configured`);
    else { bad(`${k} (${label}) is NOT configured`); configProblem = true; }
  });
  if (process.env.SMTP_PASSWORD && !process.env.SMTP_PASS) { bad('SMTP_PASSWORD is set but the app reads SMTP_PASS — rename it'); configProblem = true; }
  const port = Number(process.env.SMTP_PORT);
  if (process.env.SMTP_PORT && !Number.isInteger(port)) { bad('SMTP_PORT is not a number'); configProblem = true; }
  if (port === 465) ok('port 465: the app uses implicit TLS for it');
  else if (port === 587) ok('port 587: STARTTLS (recommended for Gmail)');
  else if (process.env.SMTP_PORT) warn(`unusual SMTP port (${port})`);
  if (/[:/]/.test(process.env.SMTP_HOST || '')) { bad('SMTP_HOST must be a bare host name (no "smtp://" or path)'); configProblem = true; }
  const raw = require('fs').readFileSync(path.resolve(__dirname, '../.env'), 'utf8');
  ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS'].forEach((k) => {
    const line = raw.split(/\r?\n/).find((l) => l.startsWith(`${k}=`)) || '';
    const val = line.slice(k.length + 1);
    if (/^\s|\s$/.test(val)) warn(`${k} has leading/trailing spaces in .env`);
    if (/^["'].*["']$/.test(val.trim())) warn(`${k} is wrapped in quotes in .env`);
  });
  const from = process.env.SMTP_FROM || '';
  const fromAddr = (from.match(/<([^>]+)>/) || [null, from])[1] || '';
  if (process.env.SMTP_FROM && !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(fromAddr)) { bad('SMTP_FROM does not contain a valid email address'); configProblem = true; }
  if (/your-smtp|example\.com/i.test(from)) { bad('SMTP_FROM still looks like the .env.example placeholder'); configProblem = true; }
  if (configProblem) { console.log('\nFix the configuration problems above in backend/.env and run again.\n'); process.exit(1); }

  console.log('\n2. Connect + log in to the mail server (no email is sent)');
  const mail = await sendEmail.checkMailReady({ force: true });
  if (!mail.ok) {
    bad(`could not log in: ${mail.error}`);
    if (/535|BadCredentials|Username and Password not accepted/i.test(mail.error)) {
      console.log('\n  The mail provider rejected the saved login. For Gmail this means the App Password is no longer valid.');
      console.log('  Fix: Google Account > Security > 2-Step Verification > App passwords > create a new one,');
      console.log('  put it in backend/.env as SMTP_PASS (no quotes), restart the server, then run this again.');
    }
    console.log('');
    process.exit(2);
  }
  ok('connected, upgraded to TLS where offered, and authenticated');

  if (!sendTo) {
    console.log('\n3. Test email: skipped. To send ONE test message to a dedicated mailbox run:');
    console.log('   node scripts/smtp-diagnostic.js --send your-test-mailbox@example.com\n');
    return;
  }

  console.log('\n3. Test email');
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(sendTo)) { bad('that is not a valid email address'); process.exit(1); }
  try {
    const mysql = require('mysql2/promise');
    const db = await mysql.createConnection({ host: process.env.DB_HOST, port: process.env.DB_PORT, user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: process.env.DB_NAME });
    const [rows] = await db.query('SELECT role FROM users WHERE email = ?', [sendTo.toLowerCase()]);
    await db.end();
    if (rows.some((r) => r.role !== 'admin')) { bad('that address belongs to a registered resident/staff account. Use a dedicated test mailbox.'); process.exit(1); }
  } catch (e) {
    warn(`could not check whether the address is a registered user (${sendEmail.safeError(e)})`);
  }

  // A throwaway code that exists nowhere else: it cannot sign anyone in.
  const demo = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  try {
    const info = await sendEmail({
      to: sendTo,
      subject: 'Smart Apartment: email test (not a real sign-in code)',
      html: renderEmail({
        heading: 'Email test',
        bodyLines: [
          'This is a test of the Smart Apartment email service. The number below is a sample only and cannot be used to sign in:',
          'If you received this message, outgoing email is working.',
        ],
        highlight: demo,
      }),
    });
    ok('the SMTP server ACCEPTED the message');
    console.log(`  message id : ${info.messageId}`);
    console.log(`  accepted   : ${info.accepted.length} recipient(s)`);
    console.log(`  server says: ${info.response}`);
    console.log('\n  Now check that mailbox (and its Spam folder). "Accepted" means the provider took the message;');
    console.log('  only the mailbox can confirm it arrived.\n');
  } catch (e) {
    bad(`send failed: ${sendEmail.safeError(e)}`);
    process.exit(3);
  }
})().catch((e) => { console.error(`Unexpected error: ${sendEmail.safeError(e)}`); process.exit(1); });
