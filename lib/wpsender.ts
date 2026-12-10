type WPSenderResult = { ok: true } | { ok: false; status?: number; reason: string };

export async function sendWPSenderMessage(phone: string, message: string): Promise<WPSenderResult> {
  const apiKey = process.env.WPSENDERX_API_KEY;
  const senderNumber = process.env.WPSENDERX_SENDER_NUMBER?.replace(/\D/g, "");
  const endpoint = process.env.WPSENDERX_SEND_URL || "https://backendapi.wpsenderx.com/api/messages/send";
  if (!apiKey || !senderNumber || !/^\d{10,15}$/.test(senderNumber)) return { ok: false, reason: "خدمة إرسال واتساب غير مهيأة." };

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "X-API-Key": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({ sender_number: senderNumber, number: phone, message }),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    const body = await response.text();
    if (!response.ok) {
      let reason = "رفض WPSenderX الطلب.";
      try {
        const result = JSON.parse(body) as { message?: unknown; error?: unknown; detail?: unknown };
        const candidate = [result.message, result.error, result.detail].find((value): value is string => typeof value === "string" && value.trim().length > 0);
        if (candidate) reason = candidate
          .replaceAll(apiKey, "[مفتاح محذوف]")
          .replaceAll(senderNumber, "[رقم محذوف]")
          .replaceAll(phone, "[رقم محذوف]")
          .replace(/\b\d{6}\b/g, "[رمز محذوف]")
          .slice(0, 240);
      } catch {
        // Keep HTML and raw provider payloads out of application logs and client responses.
      }
      console.error("WPSenderX send failed", { status: response.status, reason });
      return { ok: false, status: response.status, reason };
    }
    return { ok: true };
  } catch (error) {
    console.error("WPSenderX request failed", error instanceof Error ? error.message : "network error");
    return { ok: false, reason: "تعذر الاتصال بخدمة واتساب." };
  }
}
