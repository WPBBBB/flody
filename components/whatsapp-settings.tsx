"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { Check, CircleAlert, Clock3, Link2, LoaderCircle, MessageCircle, RefreshCw, ShieldCheck, Unlink } from "lucide-react";
import { toEnglishDigits } from "@/lib/number-format";

type Status = { configured: boolean; connected: boolean; phoneNumber: string | null; pairedAt: string | null; lastConnectedAt: string | null; qr: string | null; lastError: string | null };
const initialStatus: Status = { configured: false, connected: false, phoneNumber: null, pairedAt: null, lastConnectedAt: null, qr: null, lastError: null };

async function readResponse(response: Response) {
  const result = await response.json().catch(() => null) as { error?: string } | null;
  if (!response.ok) throw new Error(result?.error || "تعذر الاتصال بالخادم.");
  return result;
}

function formatDate(value: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("ar-IQ-u-nu-latn", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Baghdad" }).format(new Date(value));
}

export function WhatsAppSettings() {
  const [status, setStatus] = useState(initialStatus);
  const [qrImage, setQrImage] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [pairRequested, setPairRequested] = useState(false);
  const wasConnected = useRef<boolean | null>(null);

  const loadStatus = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const result = await readResponse(await fetch("/api/admin/whatsapp/status", { cache: "no-store" })) as Status;
      setStatus(result);
      if (wasConnected.current === false && result.connected) setSuccess("تم اقتران رقم واتساب بنجاح.");
      wasConnected.current = result.connected;
      if (result.qr || result.connected) setPairRequested(false);
      setError(result.lastError || "");
      setQrImage(result.qr ? await QRCode.toDataURL(result.qr, { width: 280, margin: 2, errorCorrectionLevel: "M" }) : "");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "تعذر تحميل حالة واتساب.");
    } finally { if (!quiet) setLoading(false); }
  }, []);

  useEffect(() => { void loadStatus(); }, [loadStatus]);
  useEffect(() => {
    if (!status.configured || status.connected) return;
    const timer = window.setInterval(() => void loadStatus(true), 2500);
    return () => window.clearInterval(timer);
  }, [status.configured, status.connected, loadStatus]);

  async function pair() {
    setBusy(true); setPairRequested(true); setError(""); setSuccess("");
    try { await readResponse(await fetch("/api/admin/whatsapp/pair", { method: "POST" })); await loadStatus(true); }
    catch (reason) { setPairRequested(false); setError(reason instanceof Error ? reason.message : "تعذر بدء الاقتران."); }
    finally { setBusy(false); }
  }

  async function disconnect() {
    setBusy(true); setPairRequested(false); setError(""); setSuccess(""); setConfirmDisconnect(false);
    try { await readResponse(await fetch("/api/admin/whatsapp/disconnect", { method: "POST" })); setSuccess("تم إلغاء اقتران رقم واتساب."); await loadStatus(true); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "تعذر إلغاء الاقتران."); }
    finally { setBusy(false); }
  }

  return <section className="whatsapp-settings">
    <header className="whatsapp-settings-heading"><div><h2>إعدادات الواتساب</h2></div><button type="button" className="button button-outline whatsapp-refresh" disabled={loading || busy} onClick={() => void loadStatus()}><RefreshCw size={15} /> تحديث الحالة</button></header>

    {!status.configured && !loading && <div className="whatsapp-setup-warning"><CircleAlert size={19} /><div><b>خدمة الاقتران تحتاج إلى إعداد على الخادم</b><p>يعمل اتصال QR على خدمة مستمرة مع مساحة تخزين دائمة، ثم تُربط هنا بمفاتيح الخادم. أضف إعدادات WHATSAPP_BRIDGE إلى Vercel وشغّل خدمة whatsapp-bridge على VPS.</p></div></div>}

    {error && <p className="users-feedback users-error" role="alert">{error}</p>}
    {success && <p className="whatsapp-success" role="status"><Check size={16} />{success}</p>}

    <section className="panel whatsapp-status-panel">
      <div className="whatsapp-status-icon"><MessageCircle size={22} /></div>
      <div className="whatsapp-status-copy"><h3>رقم إرسال رموز التحقق</h3><p>يُستخدم الرقم المقترن لإرسال رموز استعادة كلمة المرور وتسجيل دخول المواطنين.</p></div>
      <div className={`whatsapp-state-pill ${status.connected ? "whatsapp-state-online" : "whatsapp-state-offline"}`}><i />{loading ? "جارٍ التحقق" : status.connected ? "نشط" : "غير مقترن"}</div>
      <div className="whatsapp-status-details">
        <div><span>رقم الهاتف</span><b dir="ltr">{status.phoneNumber ? toEnglishDigits(status.phoneNumber) : "—"}</b></div>
        <div><span>تاريخ الاقتران</span><b dir="ltr">{formatDate(status.pairedAt)}</b></div>
        <div><span>آخر اتصال</span><b dir="ltr">{formatDate(status.lastConnectedAt)}</b></div>
      </div>
      <div className="whatsapp-status-actions">{status.connected ? <button type="button" className="button button-danger" disabled={busy} onClick={() => setConfirmDisconnect(true)}><Unlink size={16} /> إلغاء الاقتران</button> : <button type="button" className="button button-primary" disabled={busy || !status.configured} onClick={() => void pair()}>{busy ? <LoaderCircle className="loading-spinner" size={16} /> : <Link2 size={16} />} اقتران رقم واتساب</button>}</div>
    </section>

    {status.configured && !status.connected && status.qr && <section className="panel whatsapp-qr-panel"><div className="whatsapp-qr-copy"><span className="whatsapp-qr-icon"><ShieldCheck size={19} /></span><h3>امسح رمز QR لربط الرقم</h3><p>افتح واتساب في هاتفك، ثم اختر <b>الأجهزة المرتبطة ← ربط جهاز</b> وامسح الرمز.</p><small><Clock3 size={13} /> يتغير رمز الاقتران تلقائياً عند انتهاء صلاحيته.</small></div>{qrImage ? <img className="whatsapp-qr-image" src={qrImage} alt="رمز QR لاقتران واتساب" /> : <div className="whatsapp-qr-loading"><LoaderCircle className="loading-spinner" size={24} /></div>}</section>}
    {status.configured && pairRequested && !status.connected && !status.qr && !loading && <div className="whatsapp-waiting"><LoaderCircle className="loading-spinner" size={16} /> بانتظار إنشاء رمز الاقتران…</div>}

    <div className="whatsapp-security-note"><ShieldCheck size={15} /><span>بيانات جلسة واتساب تحفظ في خدمة الربط على الخادم. لا تشارك رمز QR؛ فهو يمنح الجهاز صلاحية الوصول إلى حسابك.</span></div>

    {confirmDisconnect && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setConfirmDisconnect(false); }}><section className="modal-card whatsapp-confirm-modal" role="alertdialog" aria-modal="true" aria-labelledby="whatsapp-confirm-title"><span className="whatsapp-confirm-icon"><Unlink size={20} /></span><h3 id="whatsapp-confirm-title">إلغاء اقتران واتساب؟</h3><p>سيتوقف إرسال رموز التحقق من هذا الرقم حتى تقترن به مجدداً.</p><div className="form-actions"><button type="button" className="button button-danger" disabled={busy} onClick={() => void disconnect()}>{busy ? "جارٍ الإلغاء…" : "إلغاء الاقتران"}</button><button type="button" className="button button-outline" disabled={busy} onClick={() => setConfirmDisconnect(false)}>رجوع</button></div></section></div>}
  </section>;
}
