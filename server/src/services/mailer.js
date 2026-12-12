import nodemailer from 'nodemailer';
import { config } from '../config.js';

let transporter;
const getTransport = () => {
  if (!config.SMTP_HOST) return null;
  transporter ??= nodemailer.createTransport({
    host: config.SMTP_HOST, port: config.SMTP_PORT, secure: config.SMTP_PORT === 465,
    auth: config.SMTP_USER ? { user: config.SMTP_USER, pass: config.SMTP_PASS } : undefined,
  });
  return transporter;
};

/** Sends mail when SMTP is configured; otherwise prints to the server log (dev) and returns false. */
export async function sendMail({ to, subject, text }) {
  const t = getTransport();
  if (!t) {
    if (process.env.NODE_ENV !== 'test') console.log(`[mail:not-configured] to=${to} subject="${subject}"\n${text}`);
    return false;
  }
  await t.sendMail({ from: config.MAIL_FROM, to, subject, text });
  return true;
}
