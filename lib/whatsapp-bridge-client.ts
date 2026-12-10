export type WhatsAppBridgeState = {
  configured: boolean;
  connected: boolean;
  phoneNumber: string | null;
  pairedAt: string | null;
  lastConnectedAt: string | null;
  qr: string | null;
  lastError: string | null;
};

function bridgeConfig() {
  const url = process.env.WHATSAPP_BRIDGE_URL?.replace(/\/$/, "");
  const secret = process.env.WHATSAPP_BRIDGE_SECRET;
  return url && secret ? { url, secret } : null;
}

export async function getWhatsAppBridgeState(): Promise<WhatsAppBridgeState> {
  const config = bridgeConfig();
  if (!config) return { configured: false, connected: false, phoneNumber: null, pairedAt: null, lastConnectedAt: null, qr: null, lastError: null };
  const response = await fetch(`${config.url}/status`, { headers: { "X-Bridge-Secret": config.secret }, cache: "no-store", signal: AbortSignal.timeout(8000) });
  const result = await response.json().catch(() => null) as Omit<WhatsAppBridgeState, "configured"> | null;
  if (!response.ok || !result) throw new Error("تعذر الاتصال بخدمة واتساب.");
  return { ...result, configured: true };
}

export async function controlWhatsAppBridge(action: "pair" | "disconnect") {
  const config = bridgeConfig();
  if (!config) throw new Error("خدمة واتساب غير مهيأة على الخادم.");
  const response = await fetch(`${config.url}/${action}`, { method: "POST", headers: { "X-Bridge-Secret": config.secret }, cache: "no-store", signal: AbortSignal.timeout(10_000) });
  const result = await response.json().catch(() => null) as { error?: unknown } | null;
  if (!response.ok) throw new Error(typeof result?.error === "string" ? result.error : "تعذر تنفيذ العملية على خدمة واتساب.");
}
