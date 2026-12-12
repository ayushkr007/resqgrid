export const OTP_LENGTH = 6;

/** Keeps digits only (also converts Odia digits ୦–୯ typed on an Odia keyboard). */
export function digitsOnly(value: string): string {
  return value
    .replace(/[୦-୯]/g, (d) => String(d.charCodeAt(0) - 0x0b66))
    .replace(/\D/g, '');
}

/** A pasted code ("482 913", "OTP: 482913") → 6 digits, or null if it does not hold exactly one code. */
export function parsePastedOtp(text: string): string[] | null {
  const digits = digitsOnly(text);
  return digits.length === OTP_LENGTH ? digits.split('') : null;
}

/**
 * Applies typed input to one box. Typing several digits at once (fast typing, SMS autofill)
 * spreads them over the following boxes. Returns the new boxes and which box to focus next.
 */
export function applyOtpInput(boxes: readonly string[], index: number, raw: string): { boxes: string[]; focus: number } {
  const digits = digitsOnly(raw);
  const next = [...boxes];
  if (digits.length === 0) {
    next[index] = '';
    return { boxes: next, focus: index };
  }
  let i = index;
  for (const d of digits) {
    if (i >= OTP_LENGTH) break;
    next[i] = d;
    i++;
  }
  return { boxes: next, focus: Math.min(i, OTP_LENGTH - 1) };
}

/** Indian mobile without +91: 10 digits starting 6–9 (same rule as the contracts). */
export const isIndianMobile = (v: string): boolean => /^[6-9]\d{9}$/.test(v);

/** "+91 98765 43210" for display. */
export function formatMobile(v: string): string {
  return v.length === 10 ? `+91 ${v.slice(0, 5)} ${v.slice(5)}` : `+91 ${v}`;
}
