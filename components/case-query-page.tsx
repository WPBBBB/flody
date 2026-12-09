"use client";

import { useEffect, useRef, useState } from "react";
import { Download, Eye, FileText, Filter, Maximize2, Search, Trash2, X } from "lucide-react";
import { toEnglishDigits } from "@/lib/number-format";

type ArchiveCase = {
  id: string;
  case_number: string;
  case_type: string;
  status: string;
  requester_name: string;
  requester_phone: string;
  subject: string;
  request_summary: string;
  request_details: string;
  concerned_entity: string;
  incoming_number: string | null;
  incoming_date: string | null;
  outgoing_number: string | null;
  outgoing_date: string | null;
  created_at: string;
  [key: string]: unknown;
};

type ArchiveFile = { id: string; category: string; name: string; mime_type: string; size_bytes: number; download_url: string | null };
type ArchiveBook = { number?: string; date?: string; time?: string };
type CaseEvent = { id: string; event_type: string; previous_status: string | null; new_status: string | null; note: string | null; actor_name: string; created_at: string };
type ArchiveDetail = { case: ArchiveCase; attachments: ArchiveFile[]; activity: CaseEvent[] };

const pageSize = 20;
const statusLabels: Record<string, string> = { completed: "مكتمل", rejected: "مرفوض", postponed: "مؤجل", pending: "قيد الانتظار", approved: "تم تأكيد الطلب", in_progress: "قيد الإجراء" };
const typeLabels: Record<string, string> = { incoming_outgoing: "وارد وصادر", citizen_request: "طلب مواطن", employee_request: "طلب موظف" };
const fileLabels: Record<string, string> = { request: "مرفق الطلب", incoming: "مرفق الكتاب الوارد", outgoing: "مرفق الكتاب الصادر" };
function getActivityTone(event: CaseEvent) {
  if (event.event_type === "created") return "created";
  if (event.event_type === "data_updated") return "updated";
  if (event.new_status === "approved") return "approved";
  if (event.new_status === "in_progress") return "progress";
  if (event.new_status === "completed") return "completed";
  if (event.new_status === "rejected") return "rejected";
  if (event.new_status === "postponed") return "postponed";
  return "default";
}

function getActivityTitle(event: CaseEvent) {
  if (event.event_type === "created") return "استلام الطلب";
  if (event.event_type === "data_updated") return "تعديل بيانات الطلب";
  if (event.new_status === "approved") return "تأكيد الطلب وتحويله إلى بريد المكتب";
  if (event.new_status === "in_progress") return "تأكيد مدير المكتب وبدء الإجراء";
  if (event.new_status === "completed") return "إنهاء الإجراء";
  if (event.new_status === "rejected") return "رفض الطلب";
  if (event.new_status === "postponed") return "تأجيل الطلب";
  return "تغيير حالة الطلب";
}

function formatDate(value: string) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-GB", { dateStyle: "short", timeStyle: "short", numberingSystem: "latn" }).format(new Date(value));
}

function formatDay(value: string | null) {
  if (!value) return "—";
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "numeric", year: "numeric", numberingSystem: "latn" }).format(date);
}

function getBooks(value: unknown, legacyNumber: string | null, legacyDate: string | null): ArchiveBook[] {
  if (Array.isArray(value) && value.length) return value as ArchiveBook[];
  return legacyNumber || legacyDate ? [{ number: legacyNumber ?? "", date: legacyDate ?? "" }] : [];
}

export function CaseQueryPage() {
  const [cases, setCases] = useState<ArchiveCase[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [detail, setDetail] = useState<ArchiveDetail | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const selectedId = selectedIds.length === 1 ? selectedIds[0] : "";

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { cache: "no-store" }).then(async (response) => {
      if (!response.ok) return;
      const result = await response.json();
      if (active) setIsAdmin(result.user?.role === "admin");
    }).catch(() => { if (active) setIsAdmin(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      void (async () => {
        setLoading(true); setError("");
        try {
          const params = new URLSearchParams({ page: String(page), q: query, status });
          const response = await fetch(`/api/cases/archive?${params}`, { cache: "no-store" });
          const result = await response.json();
          if (!response.ok) throw new Error(result.error ?? "تعذر تحميل الحالات.");
          if (active) { setCases(result.cases ?? []); setTotal(result.total ?? 0); setTotalPages(result.totalPages ?? 1); }
        } catch (cause) { if (active) setError(cause instanceof Error ? cause.message : "تعذر الاتصال بالخادم."); }
        finally { if (active) setLoading(false); }
      })();
    }, query ? 250 : 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [page, query, status]);

  async function openPreview(id = selectedId) {
    if (!id) { setError("حدد حالة واحدة لمعاينتها."); return; }
    setSelectedIds([id]);
    setBusy(true); setError(""); setDetail(null);
    try {
      const response = await fetch(`/api/cases/archive?id=${encodeURIComponent(id)}`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "تعذر تحميل تفاصيل الحالة.");
      setDetail(result as ArchiveDetail);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "تعذر الاتصال بالخادم."); }
    finally { setBusy(false); }
  }

  async function downloadData() {
    if (!selectedId) { setError("حدد حالة واحدة لتنزيل بياناتها."); return; }
    const selected = cases.find((item) => item.id === selectedId);
    if (!selected) return;
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/cases/archive?id=${encodeURIComponent(selected.id)}&download=1`, { cache: "no-store" });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.error ?? "تعذر تنزيل بيانات الحالة.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `case_${toEnglishDigits(selected.case_number)}_data.json`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "تعذر الاتصال بالخادم."); }
    finally { setBusy(false); }
  }

  async function deleteSelected() {
    if (!isAdmin) return;
    if (!selectedIds.length) { setError("حدد حالة واحدة على الأقل لحذفها."); return; }
    if (!window.confirm(`سيتم حذف ${selectedIds.length} حالة ومرفقاتها نهائياً. هل تريد المتابعة؟`)) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/cases/archive", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: selectedIds }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "تعذر حذف الحالات.");
      setSelectedIds([]);
      setDetail(null);
      const params = new URLSearchParams({ page: String(page), q: query, status });
      const refreshed = await fetch(`/api/cases/archive?${params}`, { cache: "no-store" });
      const refreshedResult = await refreshed.json();
      if (!refreshed.ok) throw new Error(refreshedResult.error ?? "تم الحذف، وتعذر تحديث القائمة.");
      setCases(refreshedResult.cases ?? []);
      setTotal(refreshedResult.total ?? 0);
      setTotalPages(refreshedResult.totalPages ?? 1);
      if (page > Number(refreshedResult.totalPages ?? 1)) setPage(Number(refreshedResult.totalPages ?? 1));
      if (result.storageWarning) setError(`حُذفت الحالات، لكن تعذر حذف بعض ملفات التخزين: ${result.storageWarning}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذر الاتصال بالخادم.");
    } finally { setBusy(false); }
  }

  function toggleSelected(id: string) {
    setSelectedIds((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id]);
  }

  function toggleVisibleSelection() {
    const ids = cases.map((item) => item.id);
    setSelectedIds((current) => ids.every((id) => current.includes(id))
      ? current.filter((id) => !ids.includes(id))
      : [...new Set([...current, ...ids])]);
  }

  return <div className="section-page case-query-page">
    <div className="page-title-row"><div><h1>استعلام عن الحالات</h1><p>الحالات المكتملة والمرفوضة والمؤجلة وسجل مراحلها.</p></div></div>
    <section className="panel case-query-toolbar">
      <div className="case-query-actions"><button type="button" className="button button-primary" onClick={() => void openPreview()} disabled={busy || selectedIds.length !== 1}><Eye size={15} /> معاينة</button><button type="button" className="button button-outline" onClick={() => void downloadData()} disabled={busy || selectedIds.length !== 1}><Download size={15} /> تحميل البيانات</button>{isAdmin && <button type="button" className="button button-danger" onClick={() => void deleteSelected()} disabled={busy || !selectedIds.length}><Trash2 size={15} /> حذف{selectedIds.length ? ` (${toEnglishDigits(String(selectedIds.length))})` : ""}</button>}{busy && <span className="case-query-busy" role="status">جارٍ تحميل البيانات...</span>}</div>
      <div className="case-query-filters"><label className="search-field"><Search size={16} /><input value={query} onChange={(event) => { setQuery(toEnglishDigits(event.target.value)); setPage(1); setSelectedIds([]); }} placeholder="ابحث برقم الحالة أو الهاتف أو الاسم أو أرقام الكتب أو الجهة..." aria-label="بحث في الحالات" /></label><label className="case-query-status"><Filter size={15} /><select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); setSelectedIds([]); }} aria-label="تصفية حسب الحالة"><option value="all">كل الحالات المؤرشفة</option><option value="completed">مكتمل</option><option value="rejected">مرفوض</option><option value="postponed">مؤجل</option></select></label></div>
    </section>
    {error && <p className="users-feedback users-error" role="alert">{error}</p>}
    <section className="panel case-query-table-panel"><div className="table-scroll"><table className="mail-table case-query-table"><thead><tr><th className="inbox-select-cell"><input type="checkbox" aria-label="تحديد الحالات الظاهرة" checked={cases.length > 0 && cases.every((item) => selectedIds.includes(item.id))} onChange={toggleVisibleSelection} /></th><th>رقم الحالة</th><th>اسم صاحب الطلب</th><th>الموضوع</th><th>الجهة المعنية</th><th>الحالة</th><th>تاريخ التسجيل</th></tr></thead><tbody>
      {loading ? Array.from({ length: 10 }, (_, index) => <tr key={`query-skeleton-${index}`} className="skeleton-table-row"><td><span className="skeleton-circle" /></td><td><span className="skeleton-line skeleton-line-wide" /></td><td><span className="skeleton-line" /></td><td><span className="skeleton-line" /></td><td><span className="skeleton-line" /></td><td><span className="skeleton-line" /></td><td><span className="skeleton-line" /></td></tr>) : cases.map((item) => <tr key={item.id} className={selectedIds.includes(item.id) ? "case-query-selected" : ""} onDoubleClick={() => void openPreview(item.id)}><td className="inbox-select-cell"><input type="checkbox" aria-label={`تحديد الحالة ${item.case_number}`} checked={selectedIds.includes(item.id)} onChange={() => toggleSelected(item.id)} /></td><td className="mail-code" dir="ltr">{toEnglishDigits(item.case_number)}</td><td>{item.requester_name}</td><td>{item.subject || "—"}</td><td>{item.concerned_entity || "—"}</td><td><span className={`status-pill status-${item.status === "completed" ? "green" : item.status === "rejected" ? "red" : "amber"}`}><i />{statusLabels[item.status] ?? item.status}</span></td><td dir="ltr">{formatDay(item.created_at)}</td></tr>)}
    </tbody></table></div>{!loading && !cases.length && <div className="inbox-empty">{error ? "" : "لا توجد حالات مكتملة أو مرفوضة أو مؤجلة."}</div>}<div className="inbox-count">عدد الحالات: <b>{loading ? "…" : toEnglishDigits(String(total))}</b></div><div className="inbox-pagination"><button type="button" className="button button-outline" disabled={loading || page <= 1} onClick={() => { setSelectedIds([]); setPage((value) => value - 1); }}>السابق</button><span>صفحة {toEnglishDigits(String(page))} من {toEnglishDigits(String(totalPages))}</span><button type="button" className="button button-outline" disabled={loading || page >= totalPages} onClick={() => { setSelectedIds([]); setPage((value) => value + 1); }}>التالي</button></div></section>

    {(busy && !detail || detail) && <ArchivePreview detail={detail} loading={busy && !detail} downloading={busy} onClose={() => { setDetail(null); setBusy(false); }} onDownloadAll={() => void downloadData()} />}
  </div>;
}

function Detail({ label, value, ltr = false }: { label: string; value: string; ltr?: boolean }) {
  return <div className="case-detail-item"><span>{label}</span><b dir={ltr ? "ltr" : undefined}>{value}</b></div>;
}

function ArchivePreview({ detail, loading, downloading, onClose, onDownloadAll }: { detail: ArchiveDetail | null; loading: boolean; downloading: boolean; onClose: () => void; onDownloadAll: () => void }) {
  const [activeFile, setActiveFile] = useState<ArchiveFile | null>(null);
  const [attachmentsHeight, setAttachmentsHeight] = useState(30);
  const [zoomOpen, setZoomOpen] = useState(false);
  const previewPaneRef = useRef<HTMLDivElement>(null);
  const caseItem = detail?.case;
  const incomingBooks = caseItem ? getBooks(caseItem.incoming_books, caseItem.incoming_number, caseItem.incoming_date) : [];
  const outgoingBooks = caseItem ? getBooks(caseItem.outgoing_books, caseItem.outgoing_number, caseItem.outgoing_date) : [];

  useEffect(() => {
    setActiveFile(detail?.attachments[0] ?? null);
    setAttachmentsHeight(30);
    setZoomOpen(false);
  }, [detail?.case.id, detail?.attachments]);

  function resizeAttachments(event: React.PointerEvent<HTMLDivElement>) {
    if (event.buttons !== 1 || !previewPaneRef.current) return;
    const rect = previewPaneRef.current.getBoundingClientRect();
    setAttachmentsHeight(Math.min(58, Math.max(16, ((event.clientY - rect.top) / rect.height) * 100)));
  }

  function keyboardResize(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === "ArrowUp") { event.preventDefault(); setAttachmentsHeight((value) => Math.min(58, value + 3)); }
    if (event.key === "ArrowDown") { event.preventDefault(); setAttachmentsHeight((value) => Math.max(16, value - 3)); }
  }

  const fileUrl = activeFile?.download_url ?? null;

  return <div className="case-preview-overlay"><section className="case-preview-modal" role="dialog" aria-modal="true" aria-labelledby="archive-preview-title"><header className="case-preview-header"><button type="button" className="icon-button case-preview-close" onClick={() => { setZoomOpen(false); onClose(); }} aria-label="إغلاق المعاينة"><X size={20} /></button><div><h2 id="archive-preview-title">معاينة الحالة وسجل العمل</h2>{caseItem && <p dir="ltr">{toEnglishDigits(caseItem.case_number)}</p>}</div></header><div className="case-preview-layout">
    <section className="case-preview-details">{loading || !caseItem ? <div className="case-detail-skeleton"><span className="skeleton-line skeleton-line-wide" /><span className="skeleton-card" /><span className="skeleton-card" /></div> : <><h3>بيانات الطلب</h3><div className="case-detail-grid"><Detail label="رقم الحالة" value={toEnglishDigits(caseItem.case_number)} ltr /><Detail label="نوع الحالة" value={typeLabels[caseItem.case_type] ?? caseItem.case_type} /><Detail label="حالة الطلب" value={statusLabels[caseItem.status] ?? caseItem.status} /><Detail label="اسم صاحب الطلب" value={caseItem.requester_name} /><Detail label="رقم الهاتف" value={toEnglishDigits(caseItem.requester_phone)} ltr /><Detail label="موضوع الطلب" value={caseItem.subject || "—"} /><Detail label="الجهة المعنية" value={caseItem.concerned_entity || "—"} /><Detail label="مختصر الطلب" value={caseItem.request_summary || caseItem.request_details || "—"} /><Detail label="تاريخ التسجيل" value={formatDate(caseItem.created_at)} ltr /></div>
      {incomingBooks.length > 0 && <><h3 className="archive-book-heading">معلومات كتاب الوارد</h3>{incomingBooks.map((book, index) => <div className="case-detail-grid archive-book-grid" key={`incoming-${index}`}><Detail label={`رقم الوارد ${toEnglishDigits(String(index + 1))}`} value={toEnglishDigits(book.number ?? "—")} ltr /><Detail label="تاريخ الوارد" value={formatDay(book.date ?? null)} ltr />{book.time && <Detail label="وقت الوارد" value={toEnglishDigits(book.time)} ltr />}</div>)}</>}
      {outgoingBooks.length > 0 && <><h3 className="archive-book-heading">معلومات الكتاب الصادر</h3>{outgoingBooks.map((book, index) => <div className="case-detail-grid archive-book-grid" key={`outgoing-${index}`}><Detail label={`رقم الكتاب الصادر ${toEnglishDigits(String(index + 1))}`} value={toEnglishDigits(book.number ?? "—")} ltr /><Detail label="تاريخ الكتاب الصادر" value={formatDay(book.date ?? null)} ltr />{book.time && <Detail label="وقت الكتاب الصادر" value={toEnglishDigits(book.time)} ltr />}</div>)}</>}
      <h3 className="archive-book-heading">مراحل العمل والملاحظات</h3>{detail?.activity.length ? <ol className="case-query-timeline">{detail.activity.map((event) => <li key={event.id} className={`case-query-event case-query-event-${getActivityTone(event)}`}><span className="case-query-timeline-dot" /><div><div className="case-query-event-heading"><b>{getActivityTitle(event)}</b><time dir="ltr">{formatDate(event.created_at)}</time></div>{(event.previous_status || event.new_status) && <p>{event.previous_status ? `${statusLabels[event.previous_status] ?? event.previous_status} ← ` : ""}{statusLabels[event.new_status ?? ""] ?? event.new_status}</p>}{event.note && <p className="case-query-event-note">{event.note}</p>}{event.actor_name && <small>بواسطة: {event.actor_name}</small>}</div></li>)}</ol> : <p className="case-query-muted">لا يوجد سجل مراحل أو ملاحظات لهذه الحالة.</p>}
      <div className="archive-preview-download"><button type="button" className="button button-primary" onClick={onDownloadAll} disabled={downloading}><Download size={15} /> تحميل جميع البيانات</button></div></>}</section>
    <section className="case-preview-files">{loading || !detail ? <div className="case-preview-skeleton"><div className="case-preview-skeleton-files"><span className="skeleton-line skeleton-line-wide" /><span className="skeleton-line" /></div><span className="skeleton-line skeleton-line-wide" /><div className="case-preview-skeleton-viewer"><span className="skeleton-line" /></div></div> : <div className="case-preview-file-list" ref={previewPaneRef} style={{ gridTemplateRows: `${attachmentsHeight}% 8px minmax(0, 1fr)` }}><div className="case-attachments-list"><h3>المرفقات</h3><div className="case-attachment-items">{detail.attachments.map((file) => <button type="button" key={file.id} className={`case-attachment-item ${activeFile?.id === file.id ? "case-attachment-selected" : ""}`} onClick={() => setActiveFile(file)}><FileText size={17} /><span className="case-attachment-copy"><b>{fileLabels[file.category] ?? "مرفق"}</b><small>{file.name}</small></span></button>)}</div></div><div className="case-preview-resizer" role="separator" aria-orientation="horizontal" aria-label="تغيير ارتفاع قائمة المرفقات" tabIndex={0} onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)} onPointerMove={resizeAttachments} onKeyDown={keyboardResize}><span /></div><div className="case-file-preview"><div className="case-file-preview-heading"><h3>{activeFile ? fileLabels[activeFile.category] ?? "معاينة المرفق" : "معاينة المرفق"}</h3><div className="case-file-preview-actions"><button type="button" className="button button-outline" onClick={() => setZoomOpen(true)} disabled={!fileUrl}><Maximize2 size={15} /> تكبير</button><a className="button button-outline" href={fileUrl ?? undefined} download={activeFile?.name} aria-disabled={!fileUrl}><Download size={15} /> تحميل</a></div></div>{activeFile ? <ArchiveFileViewer file={activeFile} /> : <div className="case-file-preview-empty">اختر مرفقاً من القائمة لمعاينته.</div>}</div></div>}</section>
    </div></section>{zoomOpen && activeFile && fileUrl && <div className="case-zoom-overlay" role="dialog" aria-modal="true" aria-label={`معاينة مكبرة: ${activeFile.name}`}><header className="case-zoom-header"><button className="icon-button" type="button" onClick={() => setZoomOpen(false)} aria-label="إغلاق التكبير"><X size={20} /></button><span>{activeFile.name}</span><a className="button button-primary" href={fileUrl} download={activeFile.name}><Download size={15} /> تحميل</a></header><div className="case-zoom-content"><ArchiveFileViewer file={activeFile} /></div></div>}</div>;
}

function ArchiveFileViewer({ file }: { file: ArchiveFile }) {
  const mime = file.mime_type.toLowerCase();
  const url = file.download_url;
  if (!url) return <div className="case-file-preview-empty">تعذر إنشاء رابط معاينة لهذا المرفق.</div>;
  if (mime.startsWith("image/")) return <div className="case-file-image-wrap"><img src={url} alt={file.name} /></div>;
  if (mime === "application/pdf" || mime.startsWith("text/")) return <iframe className="case-file-frame" src={url} title={file.name} />;
  if (mime.startsWith("video/")) return <div className="case-file-media"><video src={url} controls /></div>;
  if (mime.startsWith("audio/")) return <div className="case-file-media"><audio src={url} controls /></div>;
  return <div className="case-file-unsupported"><FileText size={34} /><b>{file.name}</b><span>قد لا يدعم المتصفح معاينة هذا النوع من الملفات.</span><div><a className="button button-primary" href={url} target="_blank" rel="noreferrer"><Eye size={15} /> فتح الملف</a><a className="button button-outline" href={url} download={file.name}><Download size={15} /> تنزيل</a></div></div>;
}
