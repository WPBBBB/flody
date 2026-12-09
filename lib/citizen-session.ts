import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { sessionCookieMaxAge } from "@/lib/supabase/session-persistence";

export const citizenCookieName = "flody-citizen-session";
const sessionDurationSeconds = 60 * 60 * 24 * 30;

function getSessionSecret() {
  const value = process.env.CITIZEN_SESSION_SECRET;
  if (!value || value.length < 32) throw new Error("CITIZEN_SESSION_SECRET must contain at least 32 characters.");
  return value;
}

export function isCitizenSessionConfigured() {
  return Boolean(process.env.CITIZEN_SESSION_SECRET && process.env.CITIZEN_SESSION_SECRET.length >= 32);
}

function sign(value: string) {
  return createHmac("sha256", getSessionSecret()).update(value).digest("hex");
}

export function createCitizenSessionToken(userId: string, rememberSession = false) {
  const duration = rememberSession ? sessionCookieMaxAge : sessionDurationSeconds;
  const payload = Buffer.from(JSON.stringify({ userId, exp: Math.floor(Date.now() / 1000) + duration })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function readCitizenSessionToken(token: string | undefined | null) {
  if (!token) return null;
  try {
    const [payload, signature] = token.split(".");
    if (!payload || !signature) return null;
    const expected = Buffer.from(sign(payload), "hex");
    const received = Buffer.from(signature, "hex");
    if (expected.length !== received.length || !timingSafeEqual(expected, received)) return null;
    const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { userId?: string; exp?: number };
    if (!decoded.userId || !/^[0-9a-f-]{36}$/i.test(decoded.userId) || !decoded.exp || decoded.exp <= Math.floor(Date.now() / 1000)) return null;
    return decoded.userId;
  } catch {
    return null;
  }
}

export async function getCitizenSessionUserId() {
  const jar = await cookies();
  return readCitizenSessionToken(jar.get(citizenCookieName)?.value);
}

export function setCitizenSessionCookie(response: NextResponse, userId: string, rememberSession = false) {
  response.cookies.set(citizenCookieName, createCitizenSessionToken(userId, rememberSession), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    ...(rememberSession ? { maxAge: sessionCookieMaxAge } : {}),
  });
  return response;
}

export function clearCitizenSessionCookie(response: NextResponse) {
  response.cookies.set(citizenCookieName, "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 0 });
  return response;
}
