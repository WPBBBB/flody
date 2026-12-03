import { toEnglishDigits } from "@/lib/number-format";

export function normalizeIraqiMobileNumber(value: string) {
  const raw = toEnglishDigits(value.trim()).replace(/[\s().-]/g, "");
  let digits = raw.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("964")) digits = digits.slice(3);
  if (digits.startsWith("0")) digits = digits.slice(1);
  if (!/^7[578]\d{8}$/.test(digits)) return null;
  return `+964${digits}`;
}
