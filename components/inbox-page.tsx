"use client";

import { useEffect, useRef, useState } from "react";
import { Download, Eye, FileText, Filter, LoaderCircle, Maximize2, Paperclip, Plus, Search, Trash2, X } from "lucide-react";
import { toEnglishDigits } from "@/lib/number-format";
import { uploadCaseFiles } from "@/lib/supabase/case-uploads";

type CaseAttachment = { id: string; title: string; name: string; mime_type: string; size: number; url: string | null; download_url: string | null; path?: string; storage_path?: string; file?: File; key?: string };
type CaseBook = { id: string; number: string; date: string; attachments: CaseAttachment[] };
type MailCase = {
  id: string;
  case_number: string;
  case_type: string;
  status: string;
  requester_name: string;
  requester_phone: string;
  request_details: string;
  incoming_number: string;
  incoming_date: string;
  outgoing_number: string;
  outgoing_date: string;
  subject: string;
  concerned_entity: string;
  created_at: string;
  attachments: CaseAttachment[];
  request_attachments?: CaseAttachment[];
  incoming_books?: CaseBook[];
  outgoing_books?: CaseBook[];
};

const statusLabels: Record<string, string> = { pending: "قيد الانتظار", approved: "تم تأكيد الطلب", rejected: "مرفوض", in_progress: "قيد الإجراء", completed: "مكتمل" };
const caseTypeLabels: Record<string, string> = { incoming_outgoing: "وارد وصادر" };

function formatDate(value: string) {
  if (!value) return "—";
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "numeric", year: "numeric", numberingSystem: "latn" }).format(date);
}

function formatSize(value: number) {
  if (value < 1024) return `${toEnglishDigits(String(value))} B`;
  if (value < 1024 * 1024) return `${toEnglishDigits((value / 1024).toFixed(1))} KB`;
  return `${toEnglishDigits((value / (1024 * 1024)).toFixed(1))} MB`;
}

export function InboxPage() {
  const [cases, setCases] = useState<MailCase[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [filterOpen, setFilterOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [previewCase, setPreviewCase] = useState<MailCase | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState("");
  const [editCase, setEditCase] = useState<MailCase | null>(null);
  const [actionCase, setActionCase] = useState<MailCase | null>(null);
  const [modalError, setModalError] = useState("");
  const [modalBusy, setModalBusy] = useState(false);
  const [editLoading, setEditLoading] = useState(false);
  const [activeAttachment, setActiveAttachment] = useState<CaseAttachment | null>(null);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [attachmentsHeight, setAttachmentsHeight] = useState(30);
  const previewPaneRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let mounted = true;
    async function loadCases() {
      setLoading(true); setError("");
      try {
        const params = new URLSearchParams({ page: String(page), q: query, status: statusFilter });
        const response = await fetch(`/api/cases?${params}`, { cache: "no-store" });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "تعذر تحميل البريد الوارد.");
        if (mounted) { setCases(result.cases ?? []); setTotal(result.total ?? 0); setTotalPages(result.totalPages ?? 1); }
      } catch (e) { if (mounted) setError(e instanceof Error ? e.message : "تعذر الاتصال بالخادم."); }
      finally { if (mounted) setLoading(false); }
    }
    const timer = window.setTimeout(() => { void loadCases(); }, query ? 250 : 0);
    return () => { mounted = false; window.clearTimeout(timer); };
  }, [page, query, statusFilter]);

  async function openPreview() {
    if (selectedIds.length !== 1) { setError("حدد صفاً واحداً لمعاينة الحالة."); setMessage(""); return; }
    const item = cases.find((entry) => entry.id === selectedIds[0]);
    if (!item) return;
    setPreviewCase({ ...item, attachments: [] });
    setPreviewError(""); setPreviewLoading(true);
    setAttachmentsHeight(30);
    setError(""); setMessage("");
    try {
      const response = await fetch(`/api/cases?id=${encodeURIComponent(item.id)}`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "تعذر تحميل تفاصيل الحالة.");
      setPreviewCase(result.case);
      setActiveAttachment(result.case.attachments[0] ?? null);
    } catch (e) { setPreviewError(e instanceof Error ? e.message : "تعذر تحميل تفاصيل الحالة."); }
    finally { setPreviewLoading(false); }
  }

  async function openSelectedDialog(kind: "edit" | "action") {
    if (selectedIds.length !== 1) { setError(`حدد صفاً واحداً قبل ${kind === "edit" ? "التعديل" : "اتخاذ الإجراء"}.`); setMessage(""); return; }
    const item = cases.find((entry) => entry.id === selectedIds[0]);
    if (!item) return;
    setModalError(""); setError(""); setMessage("");
    if (kind === "edit") {
      setEditCase(null); setEditLoading(true);
      try {
        const response = await fetch(`/api/cases?id=${encodeURIComponent(item.id)}`, { cache: "no-store" });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "تعذر تحميل بيانات التعديل.");
        setEditCase({ ...result.case, incoming_books: combineIntoSingleBook(result.case.incoming_books ?? []), outgoing_books: combineIntoSingleBook(result.case.outgoing_books ?? []) });
      } catch (e) { setError(e instanceof Error ? e.message : "تعذر تحميل بيانات التعديل."); }
      finally { setEditLoading(false); }
    } else setActionCase(item);
  }

  async function saveCaseEdit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editCase) return;
    setModalBusy(true); setModalError("");
    try {
      const form = new FormData(event.currentTarget);
      const allFiles = [...(editCase.request_attachments ?? []), ...(editCase.incoming_books ?? []).flatMap((book) => book.attachments ?? []), ...(editCase.outgoing_books ?? []).flatMap((book) => book.attachments ?? [])];
      const uploadedFiles = await uploadCaseFiles(allFiles.filter((file): file is CaseAttachment & { file: File; key: string } => Boolean(file.file && file.key)).map(({ file, key }) => ({ file, key })));
      const payload = {
        id: editCase.id,
        requester_name: String(form.get("requester_name") ?? ""),
        requester_phone: String(form.get("requester_phone") ?? ""),
        request_details: String(form.get("request_details") ?? ""),
        request_attachments: (editCase.request_attachments ?? []).map((file) => toEditDescriptor(file, uploadedFiles)),
        incoming_books: (editCase.incoming_books ?? []).map((book) => ({ number: book.number, date: book.date, attachments: (book.attachments ?? []).map((file) => toEditDescriptor(file, uploadedFiles)) })),
        outgoing_books: (editCase.outgoing_books ?? []).map((book) => ({ number: book.number, date: book.date, attachments: (book.attachments ?? []).map((file) => toEditDescriptor(file, uploadedFiles)) })),
      };
      const body = new FormData(); body.set("payload", JSON.stringify(payload));
      const response = await fetch("/api/cases", { method: "PATCH", body });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "تعذر حفظ التعديل.");
      const params = new URLSearchParams({ page: String(page), q: query, status: statusFilter });
      const refreshed = await fetch(`/api/cases?${params}`, { cache: "no-store" });
      const refreshedResult = await refreshed.json();
      if (refreshed.ok) { setCases(refreshedResult.cases ?? []); setTotal(refreshedResult.total ?? 0); setTotalPages(refreshedResult.totalPages ?? 1); }
      setEditCase(null); setSelectedIds([]); setMessage("تم حفظ تعديلات الحالة.");
    } catch (e) { setModalError(e instanceof Error ? e.message : "تعذر الاتصال بالخادم."); }
    finally { setModalBusy(false); }
  }

  async function applyCaseAction(action: "confirm" | "reject") {
    if (!actionCase) return;
    setModalBusy(true); setModalError("");
    try {
      const response = await fetch("/api/cases", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: actionCase.id, action }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "تعذر تحديث حالة الطلب.");
      const params = new URLSearchParams({ page: String(page), q: query, status: statusFilter });
      const refreshed = await fetch(`/api/cases?${params}`, { cache: "no-store" });
      const refreshedResult = await refreshed.json();
      if (refreshed.ok) { setCases(refreshedResult.cases ?? []); setTotal(refreshedResult.total ?? 0); setTotalPages(refreshedResult.totalPages ?? 1); }
      setActionCase(null); setSelectedIds([]); setMessage(action === "confirm" ? "تم تأكيد الطلب." : "تم رفض الطلب.");
    } catch (e) { setModalError(e instanceof Error ? e.message : "تعذر الاتصال بالخادم."); }
    finally { setModalBusy(false); }
  }

  function resizeAttachments(event: React.PointerEvent<HTMLDivElement>) {
    if (event.buttons !== 1 || !previewPaneRef.current) return;
    const rect = previewPaneRef.current.getBoundingClientRect();
    const percentage = ((event.clientY - rect.top) / rect.height) * 100;
    setAttachmentsHeight(Math.min(58, Math.max(16, percentage)));
  }

  function keyboardResize(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === "ArrowUp") { event.preventDefault(); setAttachmentsHeight((value) => Math.min(58, value + 3)); }
    if (event.key === "ArrowDown") { event.preventDefault(); setAttachmentsHeight((value) => Math.max(16, value - 3)); }
  }

  function closePreview() { setPreviewCase(null); setActiveAttachment(null); setZoomOpen(false); }

  return <div className="section-page inbox-page">
    <section className="panel inbox-toolbar">
      <div className="inbox-action-buttons"><button type="button" className="button button-primary" onClick={openPreview}><Eye size={15} /> معاينة</button><button type="button" className="button button-outline" onClick={() => openSelectedDialog("action")}>اتخاذ إجراء</button><button type="button" className="button button-outline" onClick={() => openSelectedDialog("edit")}>تعديل</button></div>
      <div className="inbox-search-row"><label htmlFor="inbox-search">بحث:</label><label className="search-field inbox-search"><Search size={16} /><input id="inbox-search" value={query} onChange={(event) => { setQuery(toEnglishDigits(event.target.value)); setPage(1); setSelectedIds([]); }} placeholder="رقم الحالة أو اسم صاحب الطلب" /></label><div className="inbox-filter-wrap"><button type="button" className={`button button-outline inbox-filter-button ${statusFilter !== "all" ? "inbox-filter-active" : ""}`} onClick={() => setFilterOpen((value) => !value)} aria-expanded={filterOpen}><Filter size={15} /> تصفية</button>{filterOpen && <div className="inbox-filter-menu"><label htmlFor="status-filter">حالة الطلب</label><select id="status-filter" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPage(1); setSelectedIds([]); }}><option value="all">كل الحالات</option><option value="pending">قيد الانتظار</option><option value="approved">تم تأكيد الطلب</option><option value="rejected">مرفوض</option><option value="in_progress">قيد الإجراء</option><option value="completed">مكتمل</option></select></div>}</div></div>
    </section>
    {message && <p className="users-feedback users-success" role="status">{message}</p>}{error && <p className="users-feedback users-error" role="alert">{error}</p>}
    <section className="panel inbox-table-panel"><div className="table-scroll"><table className="mail-table inbox-table"><thead><tr><th className="inbox-row-number">#</th><th className="inbox-select-cell"><span className="sr-only">تحديد الصف</span></th><th>رقم الحالة</th><th>اسم صاحب الطلب</th><th>الموضوع</th><th>الجهة المعنية</th><th>حالة الطلب</th></tr></thead><tbody>
      {loading ? Array.from({ length: 20 }, (_, index) => <tr key={`skeleton-${index}`} className="skeleton-table-row"><td><SkeletonLine /></td><td><SkeletonCircle /></td><td><SkeletonLine wide /></td><td><SkeletonLine /></td><td><SkeletonLine /></td><td><SkeletonLine /></td><td><SkeletonLine /></td></tr>) : cases.map((item, index) => <tr key={item.id}><td className="inbox-row-number" dir="ltr">{toEnglishDigits(String((page - 1) * 20 + index + 1))}</td><td className="inbox-select-cell"><input type="checkbox" aria-label={`تحديد الحالة ${item.case_number}`} checked={selectedIds.includes(item.id)} onChange={(event) => setSelectedIds((current) => event.target.checked ? [...current, item.id] : current.filter((id) => id !== item.id))} /></td><td className="mail-code" dir="ltr">{toEnglishDigits(item.case_number)}</td><td className="users-name-cell">{item.requester_name}</td><td>{item.subject || "—"}</td><td>{item.concerned_entity || "—"}</td><td><span className={`user-state ${item.status === "pending" ? "user-state-inactive" : "user-state-active"}`}><i />{statusLabels[item.status] ?? item.status}</span></td></tr>)}
    </tbody></table></div>{!loading && !cases.length && !error && <div className="inbox-empty">لا توجد طلبات مطابقة.</div>}{error && <div className="inbox-empty">{error}</div>}<div className="inbox-count">عدد الطلبات: {loading ? <SkeletonLine /> : <b>{toEnglishDigits(String(total))}</b>}</div><div className="inbox-pagination"><button type="button" className="button button-outline" disabled={loading || page <= 1} onClick={() => { setSelectedIds([]); setPage((value) => Math.max(1, value - 1)); }}>السابق</button><span>صفحة {toEnglishDigits(String(page))} من {toEnglishDigits(String(totalPages))}</span><button type="button" className="button button-outline" disabled={loading || page >= totalPages} onClick={() => { setSelectedIds([]); setPage((value) => Math.min(totalPages, value + 1)); }}>التالي</button></div></section>

    {previewCase && <div className="case-preview-overlay"><section className="case-preview-modal" role="dialog" aria-modal="true" aria-labelledby="case-preview-title"><header className="case-preview-header"><button type="button" className="icon-button case-preview-close" aria-label="إغلاق المعاينة" onClick={closePreview}><X size={20} /></button><div><h2 id="case-preview-title">معاينة الحالة</h2><p dir="ltr">{toEnglishDigits(previewCase.case_number)}</p></div></header>{previewError && <p className="users-feedback users-error">{previewError}</p>}<div className="case-preview-layout">
      <section className="case-preview-details">{previewLoading ? <div className="case-detail-skeleton"><SkeletonLine wide /><SkeletonGrid /></div> : <><h3>بيانات الطلب</h3><div className="case-detail-grid">
        <Detail label="رقم الحالة" value={toEnglishDigits(previewCase.case_number)} ltr /><Detail label="نوع الحالة" value={caseTypeLabels[previewCase.case_type] ?? previewCase.case_type} /><Detail label="حالة الطلب" value={statusLabels[previewCase.status] ?? previewCase.status} />
        <Detail label="اسم صاحب الطلب" value={previewCase.requester_name} /><Detail label="رقم الهاتف" value={toEnglishDigits(previewCase.requester_phone)} ltr />
        <Detail label="رقم الوارد" value={(previewCase.incoming_books ?? []).map((book) => toEnglishDigits(book.number)).join("، ") || toEnglishDigits(previewCase.incoming_number)} ltr /><Detail label="تاريخ الوارد" value={(previewCase.incoming_books ?? []).map((book) => formatDate(book.date)).join("، ") || formatDate(previewCase.incoming_date)} ltr />
        <Detail label="رقم الكتاب الصادر" value={(previewCase.outgoing_books ?? []).map((book) => toEnglishDigits(book.number)).join("، ") || toEnglishDigits(previewCase.outgoing_number)} ltr /><Detail label="تاريخ الكتاب الصادر" value={(previewCase.outgoing_books ?? []).map((book) => formatDate(book.date)).join("، ") || formatDate(previewCase.outgoing_date)} ltr />
        <Detail label="تفاصيل الطلب" value={previewCase.request_details || "—"} /><Detail label="الجهة المعنية" value={previewCase.concerned_entity || "—"} />
        <Detail label="تاريخ التسجيل" value={new Intl.DateTimeFormat("en-GB", { dateStyle: "short", timeStyle: "short", numberingSystem: "latn" }).format(new Date(previewCase.created_at))} ltr />
      </div></>}</section>
      <section className="case-preview-files">{previewLoading ? <PreviewSkeleton /> : <div className="case-preview-file-list" ref={previewPaneRef} style={{ gridTemplateRows: `${attachmentsHeight}% 8px minmax(0, 1fr)` }}><div className="case-attachments-list"><h3>المرفقات</h3><div className="case-attachment-items">{previewCase.attachments.map((file) => <button type="button" key={file.id} className={`case-attachment-item ${activeAttachment?.id === file.id ? "case-attachment-selected" : ""}`} onClick={() => setActiveAttachment(file)}><FileText size={17} /><span className="case-attachment-copy"><b>{file.title}</b><small>{file.name} · {formatSize(file.size)}</small></span></button>)}</div></div><div className="case-preview-resizer" role="separator" aria-orientation="horizontal" aria-label="تغيير ارتفاع قائمة المرفقات" tabIndex={0} onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)} onPointerMove={resizeAttachments} onKeyDown={keyboardResize}><span /></div><div className="case-file-preview"><div className="case-file-preview-heading"><h3>{activeAttachment?.title ?? "معاينة المرفق"}</h3><div className="case-file-preview-actions"><button type="button" className="button button-outline" onClick={() => setZoomOpen(true)} disabled={!activeAttachment?.url}><Maximize2 size={15} /> تكبير</button><a className="button button-outline" href={activeAttachment?.download_url ?? activeAttachment?.url ?? undefined} download={activeAttachment?.name} aria-disabled={!activeAttachment?.url}><Download size={15} /> تحميل</a></div></div>{activeAttachment?.url ? <FileViewer file={activeAttachment} /> : <div className="case-file-preview-empty">{activeAttachment ? "تعذر إنشاء رابط معاينة لهذا المرفق." : "اختر مرفقاً من القائمة لمعاينته."}</div>}</div></div>}</section>
    </div></section></div>}
    {zoomOpen && activeAttachment?.url && <div className="case-zoom-overlay" role="dialog" aria-modal="true" aria-label={`معاينة مكبرة: ${activeAttachment.name}`}><header className="case-zoom-header"><button type="button" className="icon-button" onClick={() => setZoomOpen(false)} aria-label="إغلاق التكبير"><X size={20} /></button><span>{activeAttachment.name}</span><a className="button button-primary" href={activeAttachment.download_url ?? activeAttachment.url} download={activeAttachment.name}><Download size={15} /> تحميل</a></header><div className="case-zoom-content"><FileViewer file={activeAttachment} /></div></div>}
    {editLoading && <div className="modal-backdrop"><section className="panel case-edit-modal" role="status"><div className="case-modal-loading"><span className="skeleton-line skeleton-line-wide" /><span className="skeleton-card" /><span className="skeleton-card" /></div>جارٍ تحميل بيانات الحالة...</section></div>}
    {editCase && <div className="modal-backdrop"><section className="panel case-edit-modal case-edit-multi" role="dialog" aria-modal="true" aria-labelledby="case-edit-title"><header className="case-modal-heading"><div><h2 id="case-edit-title">تعديل بيانات الحالة</h2><p dir="ltr">{toEnglishDigits(editCase.case_number)}</p></div><button className="icon-button" type="button" onClick={() => { if (!modalBusy) setEditCase(null); }} aria-label="إغلاق التعديل" disabled={modalBusy}><X size={19} /></button></header><form onSubmit={saveCaseEdit}>{modalBusy && <div className="case-modal-loading"><span className="skeleton-line skeleton-line-wide" /><span className="skeleton-card" /></div>}<div className="users-form-grid"><label className="form-field"><span>اسم صاحب الطلب</span><input name="requester_name" required defaultValue={editCase.requester_name} /></label><label className="form-field"><span>رقم الهاتف</span><input name="requester_phone" required dir="ltr" defaultValue={editCase.requester_phone} onChange={(event) => { event.currentTarget.value = toEnglishDigits(event.currentTarget.value); }} /></label><label className="form-field case-detail-edit-field"><span>تفاصيل الطلب</span><textarea name="request_details" rows={3} defaultValue={editCase.request_details ?? ""} /></label></div><EditAttachmentList title="مرفقات الطلب" files={editCase.request_attachments ?? []} onChange={(files) => setEditCase({ ...editCase, request_attachments: files })} /><EditBooksList title="الكتاب الوارد" books={editCase.incoming_books ?? []} onChange={(books) => setEditCase({ ...editCase, incoming_books: books })} /><EditBooksList title="الكتاب الصادر" books={editCase.outgoing_books ?? []} onChange={(books) => setEditCase({ ...editCase, outgoing_books: books })} />{modalError && <p className="users-feedback users-error">{modalError}</p>}<footer className="case-modal-actions"><button className="button button-outline" type="button" onClick={() => setEditCase(null)} disabled={modalBusy}>إلغاء</button><button className="button button-primary" type="submit" disabled={modalBusy}>{modalBusy && <LoaderCircle className="spin" size={15} />}{modalBusy ? "جارٍ الحفظ..." : "حفظ التعديلات"}</button></footer></form></section></div>}
    {actionCase && <div className="modal-backdrop"><section className="panel case-action-modal" role="dialog" aria-modal="true" aria-labelledby="case-action-title"><header className="case-modal-heading"><div><h2 id="case-action-title">اتخاذ إجراء على الطلب</h2><p dir="ltr">{toEnglishDigits(actionCase.case_number)}</p></div><button className="icon-button" type="button" onClick={() => { if (!modalBusy) setActionCase(null); }} aria-label="إغلاق الإجراءات" disabled={modalBusy}><X size={19} /></button></header>{modalBusy && <div className="case-modal-loading"><span className="skeleton-line skeleton-line-wide" /><span className="skeleton-card" /></div>}<p className="case-action-description">اختر الإجراء المطلوب للطلب.</p>{modalError && <p className="users-feedback users-error">{modalError}</p>}<div className="case-action-buttons"><button className="button button-primary" type="button" onClick={() => void applyCaseAction("confirm")} disabled={modalBusy}>{modalBusy && <LoaderCircle className="spin" size={15} />} تأكيد الطلب</button><button className="button button-outline case-reject-button" type="button" onClick={() => void applyCaseAction("reject")} disabled={modalBusy}>{modalBusy && <LoaderCircle className="spin" size={15} />} رفض الطلب</button></div></section></div>}
  </div>;
}

function Detail({ label, value, ltr = false }: { label: string; value: string; ltr?: boolean }) {
  return <div className="case-detail-item"><span>{label}</span><b dir={ltr ? "ltr" : undefined}>{value}</b></div>;
}

function FileViewer({ file }: { file: CaseAttachment }) {
  const mime = file.mime_type.toLowerCase();
  if (!file.url) return <div className="case-file-preview-empty">تعذر إنشاء رابط معاينة لهذا المرفق.</div>;
  if (mime.startsWith("image/")) return <div className="case-file-image-wrap"><img src={file.url} alt={file.name} /></div>;
  if (mime === "application/pdf" || mime.startsWith("text/")) return <iframe className="case-file-frame" src={file.url} title={file.name} />;
  if (mime.startsWith("video/")) return <div className="case-file-media"><video src={file.url} controls /></div>;
  if (mime.startsWith("audio/")) return <div className="case-file-media"><audio src={file.url} controls /></div>;
  return <div className="case-file-unsupported"><FileText size={34} /><b>{file.name}</b><span>قد لا يدعم المتصفح معاينة هذا النوع من الملفات.</span><div><a className="button button-primary" href={file.url} target="_blank" rel="noreferrer"><Eye size={15} /> فتح الملف</a><a className="button button-outline" href={file.download_url ?? file.url} download={file.name}><Download size={15} /> تنزيل</a></div></div>;
}

function SkeletonLine({ wide = false }: { wide?: boolean }) {
  return <span className={`skeleton-line ${wide ? "skeleton-line-wide" : ""}`} aria-hidden="true" />;
}

function SkeletonCircle() { return <span className="skeleton-circle" aria-hidden="true" />; }

function SkeletonGrid() {
  return <div className="skeleton-detail-grid">{Array.from({ length: 10 }, (_, index) => <span key={index} className="skeleton-card" />)}</div>;
}

function PreviewSkeleton() {
  return <div className="case-preview-skeleton"><div className="case-preview-skeleton-files"><SkeletonLine wide /><SkeletonLine /><SkeletonLine wide /></div><span className="skeleton-line skeleton-line-wide" /><div className="case-preview-skeleton-viewer"><SkeletonLine /></div></div>;
}

function toEditDescriptor(file: CaseAttachment, uploaded: Map<string, { upload_path: string; name: string; mime_type: string; size: number }>) {
  return file.file && file.key ? uploaded.get(file.key) : { id: file.id, path: file.storage_path ?? file.path, name: file.name, mime_type: file.mime_type, size: file.size };
}

function combineIntoSingleBook(books: CaseBook[]): CaseBook[] {
  if (!books.length) return [];
  return [{ ...books[0], attachments: books.flatMap((book) => book.attachments ?? []) }];
}

function EditAttachmentList({ title, files, onChange }: { title: string; files: CaseAttachment[]; onChange: (files: CaseAttachment[]) => void }) {
  function add(chosen: File[]) { onChange([...files, ...chosen.map((file) => ({ id: "", key: crypto.randomUUID(), title, name: file.name, mime_type: file.type || "application/octet-stream", size: file.size, url: null, download_url: null, file }))]); }
  return <section className="case-edit-attachments"><div className="case-subsection-title"><h3>{title}</h3><label className="button button-outline case-edit-add-files"><Plus size={14} /> إضافة مرفقات<input type="file" multiple accept="*/*" onChange={(event) => { add(Array.from(event.currentTarget.files ?? [])); event.currentTarget.value = ""; }} /></label></div>{files.length ? <ul className="case-multi-file-list">{files.map((file, index) => <li key={file.key ?? file.id ?? index}><span>{file.name}</span><button type="button" aria-label={`إزالة ${file.name}`} onClick={() => onChange(files.filter((_, fileIndex) => fileIndex !== index))}><Trash2 size={15} /></button></li>)}</ul> : <p className="case-edit-empty">لا توجد مرفقات.</p>}</section>;
}

function EditBooksList({ title, books, onChange }: { title: string; books: CaseBook[]; onChange: (books: CaseBook[]) => void }) {
  const bookLabel = title === "الكتاب الوارد" ? "الكتاب الوارد" : "الكتاب الصادر";
  const book = books[0];
  function update(patch: Partial<CaseBook>) { if (book) onChange([{ ...book, ...patch }]); }
  function addFiles(chosen: File[]) { if (book) update({ attachments: [...book.attachments, ...chosen.map((file) => ({ id: "", key: crypto.randomUUID(), title, name: file.name, mime_type: file.type || "application/octet-stream", size: file.size, url: null, download_url: null, file }))] }); }
  return <section className="case-edit-books"><div className="case-subsection-title"><h3>{title}</h3></div>{book && <article className="case-book-row"><header><b>{bookLabel}</b></header><div className="users-form-grid"><label className="form-field"><span>رقم الكتاب</span><input required inputMode="numeric" value={book.number} onChange={(event) => update({ number: toEnglishDigits(event.target.value) })} /></label><label className="form-field"><span>التاريخ</span><input required type="date" dir="ltr" value={book.date?.slice(0, 10) ?? ""} onChange={(event) => update({ date: event.target.value })} /></label></div><section className="case-edit-attachments"><div className="case-subsection-title"><h3>مرفقات الكتاب</h3><label className="button button-outline case-edit-add-files"><Plus size={14} /> إضافة مرفقات<input type="file" multiple accept="*/*" onChange={(event) => { addFiles(Array.from(event.currentTarget.files ?? [])); event.currentTarget.value = ""; }} /></label></div>{book.attachments.length ? <ul className="case-multi-file-list">{book.attachments.map((file, index) => <li key={file.key ?? file.id ?? index}><span>{file.name}</span><button type="button" aria-label={`إزالة ${file.name}`} onClick={() => update({ attachments: book.attachments.filter((_, i) => i !== index) })}><Trash2 size={15} /></button></li>)}</ul> : <p className="case-edit-empty">لا توجد مرفقات.</p>}</section></article>}</section>;
}
