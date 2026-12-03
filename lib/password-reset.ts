import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { normalizeIraqiMobileNumber } from "@/lib/phone-format";

export function normalizeIraqiMobile(value: string) {
  const e164 = normalizeIraqiMobileNumber(value);
  return e164 ? { e164 } : null;
}

function secret() {
  const value = process.env.PASSWORD_RESET_OTP_SECRET;
  if (!value || value.length < 32) throw new Error("PASSWORD_RESET_OTP_SECRET must contain at least 32 characters.");
  return value;
}

export function isResetSecretConfigured() {
  return Boolean(process.env.PASSWORD_RESET_OTP_SECRET && process.env.PASSWORD_RESET_OTP_SECRET.length >= 32);
}

export function hashResetValue(value: string, context: string) {
  return createHmac("sha256", secret()).update(`${context}:${value}`).digest("hex");
}

export function safeHashEqual(left: string, right: string) {
  const a = Buffer.from(left, "hex");
  const b = Buffer.from(right, "hex");
  return a.length === b.length && a.length > 0 && timingSafeEqual(a, b);
}

export function createOtp() {
  return randomInt(0, 1_000_000).toString().padStart(6, "0");
}

export function createResetToken() {
  return randomBytes(32).toString("base64url");
}
