export const rememberSessionCookieName = "flody-remember-session";
export const sessionCookieMaxAge = 400 * 24 * 60 * 60;

export function isRememberedSessionCookie(value: string | undefined) {
  return value === "1";
}

export function hasRememberedBrowserSession() {
  return typeof document !== "undefined"
    && document.cookie.split("; ").some((cookie) => cookie.startsWith(`${rememberSessionCookieName}=1`));
}
