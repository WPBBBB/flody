export type DeviceAccount = {
  id: string;
  full_name: string;
  username: string;
  role: string;
};

const storageKey = "flody-device-accounts-v1";

export function readDeviceAccounts(): DeviceAccount[] {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(storageKey) ?? "[]");
    if (!Array.isArray(value)) return [];
    return value.filter((item): item is DeviceAccount =>
      item && typeof item.id === "string" && typeof item.full_name === "string" && typeof item.username === "string" && typeof item.role === "string",
    ).slice(0, 12);
  } catch {
    return [];
  }
}

export function rememberDeviceAccount(account: DeviceAccount): DeviceAccount[] {
  const accounts = readDeviceAccounts().filter((item) => item.id !== account.id);
  const next = [account, ...accounts].slice(0, 12);
  try { window.localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* Device storage may be disabled. */ }
  return next;
}
