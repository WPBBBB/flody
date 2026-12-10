import { createServer } from "node:http";
import { mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { timingSafeEqual } from "node:crypto";
import makeWASocket, { DisconnectReason, useMultiFileAuthState } from "@whiskeysockets/baileys";

const port = Number(process.env.PORT || 8080);
const secret = process.env.WHATSAPP_BRIDGE_SECRET;
const authDir = process.env.AUTH_DIR || "/data/auth";
const metaPath = process.env.META_PATH || "/data/whatsapp-state.json";
if (!secret || secret.length < 32) throw new Error("WHATSAPP_BRIDGE_SECRET must contain at least 32 characters.");

let socket = null;
let qr = null;
let connected = false;
let phoneNumber = null;
let pairedAt = null;
let lastConnectedAt = null;
let lastError = null;
let intentionalDisconnect = false;
let starting = null;
let reconnectTimer = null;

async function loadMetadata() {
  try {
    const value = JSON.parse(await readFile(metaPath, "utf8"));
    pairedAt = typeof value.pairedAt === "string" ? value.pairedAt : null;
    lastConnectedAt = typeof value.lastConnectedAt === "string" ? value.lastConnectedAt : null;
  } catch {}
}

async function saveMetadata() {
  await mkdir(dirname(metaPath), { recursive: true });
  await writeFile(metaPath, JSON.stringify({ pairedAt, lastConnectedAt }), { mode: 0o600 });
}

async function startSocket() {
  if (starting) return starting;
  starting = (async () => {
    intentionalDisconnect = false;
    await mkdir(authDir, { recursive: true, mode: 0o700 });
    const { state, saveCreds } = await useMultiFileAuthState(authDir);
    const next = makeWASocket({ auth: state, printQRInTerminal: false, syncFullHistory: false, markOnlineOnConnect: false });
    socket = next;
    next.ev.on("creds.update", saveCreds);
    next.ev.on("connection.update", async ({ connection, lastDisconnect, qr: nextQr }) => {
      if (socket !== next) return;
      if (nextQr) { qr = nextQr; connected = false; lastError = null; }
      if (connection === "open") {
        qr = null;
        connected = true;
        lastError = null;
        const id = next.user?.id || "";
        phoneNumber = id.split(":")[0].split("@")[0] || null;
        const now = new Date().toISOString();
        if (!pairedAt) pairedAt = now;
        lastConnectedAt = now;
        await saveMetadata();
      }
      if (connection === "close") {
        connected = false;
        const statusCode = lastDisconnect?.error?.output?.statusCode;
        const loggedOut = statusCode === DisconnectReason.loggedOut;
        socket = null;
        if (intentionalDisconnect) return;
        if (loggedOut) {
          qr = null;
          phoneNumber = null;
          pairedAt = null;
          lastError = "تم تسجيل خروج جلسة واتساب. أعد الاقتران باستخدام QR.";
          await rm(authDir, { recursive: true, force: true });
          await saveMetadata();
          return;
        }
        lastError = statusCode ? `انقطع الاتصال (${statusCode}). جارٍ إعادة الاتصال.` : "انقطع الاتصال. جارٍ إعادة الاتصال.";
        clearTimeout(reconnectTimer);
        reconnectTimer = setTimeout(() => void startSocket().catch((error) => { lastError = error.message; }), 1800);
      }
    });
  })().finally(() => { starting = null; });
  return starting;
}

function authorized(request) {
  const provided = request.headers["x-bridge-secret"];
  if (typeof provided !== "string") return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function jsonBody(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 32768) throw new Error("Request too large.");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function respond(response, status, body) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  response.end(JSON.stringify(body));
}

const server = createServer(async (request, response) => {
  if (!authorized(request)) return respond(response, 401, { error: "Unauthorized." });
  const url = new URL(request.url || "/", "http://localhost");
  if (request.method === "GET" && url.pathname === "/status") {
    return respond(response, 200, { connected, phoneNumber: connected ? phoneNumber : null, pairedAt: connected ? pairedAt : null, lastConnectedAt, qr: connected ? null : qr, lastError });
  }
  if (request.method === "POST" && url.pathname === "/pair") {
    if (connected) return respond(response, 409, { error: "يوجد رقم واتساب مقترن ونشط حالياً." });
    try { await startSocket(); return respond(response, 200, { ok: true }); }
    catch { lastError = "تعذر بدء اتصال واتساب."; return respond(response, 500, { error: lastError }); }
  }
  if (request.method === "POST" && url.pathname === "/disconnect") {
    intentionalDisconnect = true;
    clearTimeout(reconnectTimer);
    const current = socket;
    socket = null;
    connected = false;
    qr = null;
    phoneNumber = null;
    pairedAt = null;
    lastError = null;
    try { await current?.logout(); } catch {}
    try { current?.end(new Error("Session unlinked by administrator.")); } catch {}
    await rm(authDir, { recursive: true, force: true });
    await saveMetadata();
    return respond(response, 200, { ok: true });
  }
  if (request.method === "POST" && url.pathname === "/messages") {
    if (!connected || !socket) return respond(response, 503, { error: "رقم واتساب غير متصل حالياً. افتح إعدادات الواتساب وأعد الاقتران." });
    let body;
    try { body = await jsonBody(request); } catch { return respond(response, 400, { error: "بيانات الرسالة غير صالحة." }); }
    const phone = typeof body?.phone === "string" ? body.phone.replace(/\D/g, "") : "";
    const message = typeof body?.message === "string" ? body.message.trim() : "";
    if (!/^\d{8,15}$/.test(phone) || !message || message.length > 2000) return respond(response, 400, { error: "رقم المستلم أو نص الرسالة غير صالح." });
    try {
      const result = await socket.sendMessage(`${phone}@s.whatsapp.net`, { text: message });
      return respond(response, 200, { ok: true, messageId: result?.key?.id || null });
    } catch {
      return respond(response, 502, { error: "تعذر إرسال الرسالة من واتساب. تحقق من اتصال الهاتف." });
    }
  }
  return respond(response, 404, { error: "Not found." });
});

await loadMetadata();
await mkdir(dirname(authDir), { recursive: true, mode: 0o700 });
try { await readFile(join(authDir, "creds.json")); void startSocket().catch(() => { lastError = "تعذر استعادة جلسة واتساب المحفوظة."; }); } catch {}
server.listen(port, "0.0.0.0", () => console.log(`Flody WhatsApp bridge listening on ${port}`));

async function shutdown() {
  intentionalDisconnect = true;
  clearTimeout(reconnectTimer);
  try { socket?.end(new Error("Service shutdown.")); } catch {}
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5000).unref();
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
