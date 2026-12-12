import { config } from '../config.js';
/** Normalises Indian mobile numbers to 10 digits; returns null when invalid. */
export function normalizeMobile(input) {
  if (input == null) return null;
  let d = String(input).replace(/[\s\-().]/g, '');
  if (d.startsWith('+')) d = d.slice(1);
  if (d.startsWith(config.DEFAULT_COUNTRY_CODE) && d.length === 10 + config.DEFAULT_COUNTRY_CODE.length) d = d.slice(config.DEFAULT_COUNTRY_CODE.length);
  if (d.startsWith('0') && d.length === 11) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}
export const toInternational = (mobile) => `${config.DEFAULT_COUNTRY_CODE}${mobile}`;
