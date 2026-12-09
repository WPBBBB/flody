"use client";

import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { ArrowLeft, Download, LoaderCircle } from "lucide-react";
import QRCode from "qrcode";

export type CaseReceiptData = {
  id: string;
  caseNumber: string;
  subject: string;
  summary: string;
  requesterName?: string;
  concernedEntity?: string;
};

export function CaseReceipt({ data, onContinue }: { data: CaseReceiptData; onContinue: () => void }) {
  const receiptRef = useRef<HTMLElement>(null);
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [qrUrl, setQrUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const target = `${window.location.origin}/citizen/track/${encodeURIComponent(data.id)}`;
    setQrUrl(target);
    QRCode.toDataURL(target, { width: 360, margin: 2, errorCorrectionLevel: "H", color: { dark: "#111827", light: "#ffffff" } })
      .then((value) => { if (active) setQrDataUrl(value); })
      .catch(() => { if (active) setError("تعذر إنشاء رمز المتابعة."); });
    return () => { active = false; };
  }, [data.id]);

  async function downloadPdf() {
    if (!receiptRef.current || !qrDataUrl) return;
    setBusy(true); setError("");
    try { await saveReceiptPdf(receiptRef.current, data.caseNumber); }
    catch (caught) { setError(caught instanceof Error ? `تعذر إنشاء ملف PDF: ${caught.message}` : "تعذر إنشاء ملف PDF."); }
    finally { setBusy(false); }
  }

  return <div className="case-receipt-wrap">
    <ReceiptDocument refElement={receiptRef} data={data} qrUrl={qrUrl} qrDataUrl={qrDataUrl} />
    {error && <p className="citizen-message citizen-message-error" role="alert">{error}</p>}
    <button type="button" className="button button-primary case-receipt-download" onClick={() => void downloadPdf()} disabled={busy || !qrDataUrl}>
      {busy ? <LoaderCircle className="spin" size={16} /> : <Download size={16} />}
      {busy ? "جارٍ تجهيز ملف PDF..." : "تحميل البيانات PDF"}
    </button>
    <button type="button" className="button button-outline case-receipt-continue" onClick={onContinue}>متابعة <ArrowLeft size={16} /></button>
  </div>;
}

function ReceiptDocument({ refElement, data, qrUrl, qrDataUrl }: { refElement?: React.Ref<HTMLElement>; data: CaseReceiptData; qrUrl: string; qrDataUrl: string }) {
  return <section ref={refElement} className="case-receipt-document" aria-label="إيصال تقديم الحالة">
      <img className="case-receipt-logo" src="/brand/flody.png" alt="Flody" />
      <h2>تم رفع حالتك بنجاح</h2>
      <p className="case-receipt-number-label">رقم حالة الطلب</p>
      <b className="case-receipt-number" dir="ltr">{data.caseNumber}</b>
      <div className="case-receipt-info">
        {data.requesterName && <p><b>صاحب الطلب:</b><span>{data.requesterName}</span></p>}
        {data.subject && <p><b>موضوع الطلب:</b><span>{data.subject}</span></p>}
        {data.concernedEntity && <p><b>الجهة المعنية:</b><span>{data.concernedEntity}</span></p>}
        {data.summary && <p className="case-receipt-summary"><b>مختصر عن الطلب:</b><span>{data.summary}</span></p>}
      </div>
      <div className="case-receipt-qr-area">
        <p>امسح الرمز لمتابعة نسبة إنجاز طلبك</p>
        {qrDataUrl ? <img className="case-receipt-qr" src={qrDataUrl} alt="رمز QR لمتابعة الطلب" /> : <span className="case-receipt-qr-loading"><LoaderCircle className="spin" size={24} /></span>}
        <small>تسجيل الدخول بحساب صاحب الطلب مطلوب لعرض الحالة.</small>
        {qrUrl && <span className="case-receipt-url" dir="ltr">{qrUrl}</span>}
      </div>
      <footer>Flody · بوابة متابعة الطلبات</footer>
    </section>
}

async function saveReceiptPdf(element: HTMLElement, caseNumber: string) {
  await document.fonts.ready;
  await Promise.all(Array.from(element.querySelectorAll("img"), (image) => image.decode().catch(() => undefined)));
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas"), import("jspdf")]);
  const canvas = await html2canvas(element, { scale: 2, backgroundColor: "#ffffff", useCORS: true, logging: false });
  const image = canvas.toDataURL("image/png");
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  let width = 190;
  let height = (canvas.height * width) / canvas.width;
  if (height > 277) { height = 277; width = (canvas.width * height) / canvas.height; }
  pdf.addImage(image, "PNG", (210 - width) / 2, (297 - height) / 2, width, height, undefined, "FAST");
  pdf.save(`Flody-${caseNumber}.pdf`);
}

export function CaseReceiptDownloadButton({ data }: { data: CaseReceiptData }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function download() {
    setBusy(true); setError("");
    const host = document.createElement("div");
    host.className = "case-receipt-export-host";
    host.setAttribute("aria-hidden", "true");
    document.body.appendChild(host);
    const root = createRoot(host);
    try {
      const qrUrl = `${window.location.origin}/citizen/track/${encodeURIComponent(data.id)}`;
      const qrDataUrl = await QRCode.toDataURL(qrUrl, { width: 360, margin: 2, errorCorrectionLevel: "H", color: { dark: "#111827", light: "#ffffff" } });
      root.render(<ReceiptDocument data={data} qrUrl={qrUrl} qrDataUrl={qrDataUrl} />);
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      const element = host.querySelector<HTMLElement>(".case-receipt-document");
      if (!element) throw new Error("تعذر تجهيز بيانات الإيصال.");
      await saveReceiptPdf(element, data.caseNumber);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "تعذر إنشاء ملف PDF.");
    } finally {
      root.unmount();
      host.remove();
      setBusy(false);
    }
  }

  return <span className="case-receipt-row-download"><button type="button" className="button button-outline" onClick={() => void download()} disabled={busy}><Download size={14} />{busy ? "جارٍ تجهيز PDF..." : "تحميل الطلب"}</button>{error && <small role="alert">{error}</small>}</span>;
}
