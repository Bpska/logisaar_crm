/** Digits-only international number (Meta Cloud API `to` format). Bare 10-digit numbers default to India. */
export function toWaId(raw: string, defaultCountryCode = '91'): string {
  const digits = raw.replace(/\D/g, '').replace(/^0+/, '');
  return digits.length === 10 ? `${defaultCountryCode}${digits}` : digits;
}

/** E.164 representation as stored in conversations.participant_address. */
export function toE164(raw: string, defaultCountryCode = '91'): string {
  return `+${toWaId(raw, defaultCountryCode)}`;
}

/** Last 10 digits: used to match a WhatsApp wa_id against differently formatted stored numbers. */
export function phoneSuffix(raw: string): string {
  return raw.replace(/\D/g, '').slice(-10);
}
