"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { Download, Eye, FileText, LoaderCircle, Maximize2, Paperclip, Search, Trash2, X } from "lucide-react";
import { toEnglishDigits } from "@/lib/number-format";
import { uploadCaseFiles } from "@/lib/supabase/case-uploads";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type OfficeFile = { id: string; title?: string; name: string; mime_type: string; size: number; path?: string; storage_path?: string; url?: string | null; download_url?: string | null; file?: File; key?: string };
type OfficeBook = { id?: string; number?: string; date?: string; time?: string; attachments?: OfficeFile[] };
type OfficeActivity = { id: string; event_type: string; previous_status: string | null; new_status: string | null; note: string | null; actor_name: string; created_at: string };
type OfficeCase = { id: string; case_number: string; case_type: string; status: string; requester_name: string; requester_phone: string; subject: string; request_summary: string; request_details: string; concerned_entity: string; incoming_number: string | null; incoming_date: string | null; created_at: string; request_attachments?: OfficeFile[]; attachments?: OfficeFile[]; incoming_books?: OfficeBook[]; activity?: OfficeActivity[] };
type OfficeAction = "finish" | "final_reject" | "office_confirm";

const pageSize = 20;
const statusNames: Record<string, string> = { approved: "تم تأكيد الطلب", in_progress: "قيد الإجراء" };
const activityStatusNames: Record<string, string> = { pending: "قيد الانتظار", approved: "تم تأكيد الطلب", in_progress: "قيد الإجراء", completed: "مكتمل", rejected: "مرفوض", postponed: "مؤجل" };

function activityTone(event: OfficeActivity) {
  if (event.event_type === "created") return "created";
  if (event.event_type === "data_updated") return "updated";
  if (event.new_status === "approved") return "approved";
  if (event.new_status === "in_progress") return "progress";
  if (event.new_status === "completed") return "completed";
  if (event.new_status === "rejected") return "rejected";
  if (event.new_status === "postponed") return "postponed";
  return "default";
}

function activityTitle(event: OfficeActivity) {
  if (event.event_type === "created") return "استلام الطلب";
  if (event.event_type === "data_updated") return "تعديل بيانات الطلب";
  if (event.new_status === "approved") return "تأكيد الطلب وتحويله إلى بريد المكتب";
  if (event.new_status === "in_progress") return "تأكيد مدير المكتب وبدء الإجراء";
  if (event.new_status === "completed") return "إنهاء الإجراء";
  if (event.new_status === "rejected") return "رفض الطلب";
  if (event.new_status === "postponed") return "تأجيل الطلب";
  return "تغيير حالة الطلب";
}

function formatDay(value: string | null | undefined) {
  if (!value) return "—";
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "numeric", year: "numeric", numberingSystem: "latn" }).format(date);
}

function fileDescriptor(file: OfficeFile, uploaded: Map<string, { upload_path: string; name: string; mime_type: string; size: number }>) {
  if (file.file && file.key) {
    const uploadedFile = uploaded.get(file.key);
    if (!uploadedFile) throw new Error("تعذر تجهيز أحد مرفقات الطلب.");
    return uploadedFile;
  }
  return { id: file.id, path: file.storage_path ?? file.path, name: file.name, mime_type: file.mime_type, size: file.size };
}

function sameCase(left: OfficeCase, right: OfficeCase) {
  return Object.keys(right).every((key) => (left as unknown as Record<string, unknown>)[key] === (right as unknown as Record<string, unknown>)[key]);
}

function mergeCases(current: OfficeCase[], fresh: OfficeCase[]) {
  let changed = current.length !== fresh.length;
  const result = fresh.map((item, index) => {
    const old = current.find((entry) => entry.id === item.id);
    if (!old) { changed = true; return item; }
    if (sameCase(old, item) && current[index]?.id === item.id) return old;
    changed = true;
    return item;
  });
  return changed ? result : current;
}

export function OfficeMailPage({ followUp = false }: { followUp?: boolean }) {
  const [cases, setCases] = useState<OfficeCase[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState(followUp ? "in_progress" : "all");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionCase, setActionCase] = useState<OfficeCase | null>(null);
  const [officeConfirmStep, setOfficeConfirmStep] = useState(false);
  const [officeNote, setOfficeNote] = useState("");
  const [officeRejectStep, setOfficeRejectStep] = useState(false);
  const [officeRejectReason, setOfficeRejectReason] = useState("");
  const [previewCase, setPreviewCase] = useState<OfficeCase | null>(null);
  const [editCase, setEditCase] = useState<OfficeCase | null>(null);
  const [editForm, setEditForm] = useState({ requester_name: "", requester_phone: "", subject: "", request_summary: "" });
  const [incomingForm, setIncomingForm] = useState({ number: "", date: "", time: "" });
  const [actionError, setActionError] = useState("");
  const [pageError, setPageError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [editBusy, setEditBusy] = useState(false);
  const totalRef = useRef(0);

  const loadCases = useCallback(async (showSkeleton = false) => {
    if (showSkeleton) setLoading(true);
    try {
      const params = new URLSearchParams({ queue: "office", page: String(page), q: query, status });
      const response = await fetch(`/api/cases?${params}`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "تعذر تحميل بريد المكتب.");
      const nextTotal = Number(result.total ?? 0);
      const pages = Math.max(1, Number(result.totalPages ?? 1));
      const previousTotal = totalRef.current;
      setCases((current) => mergeCases(current, result.cases ?? []));
      totalRef.current = nextTotal;
      setTotal(nextTotal);
      setTotalPages(pages);
      if (page > pages) setPage(pages);
      if (!showSkeleton && nextTotal > previousTotal && page < pages) setPage(pages);
      setPageError("");
    } catch (error) {
      if (showSkeleton) setPageError(error instanceof Error ? error.message : "تعذر الاتصال بالخادم.");
    } finally {
      if (showSkeleton) setLoading(false);
    }
  }, [page, query, status]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadCases(true); }, query ? 250 : 0);
    return () => window.clearTimeout(timer);
  }, [loadCases]);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    const refresh = () => { void loadCases(false); };
    const channel = supabase.channel("mail-cases-office-live")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "mail_cases" }, refresh)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "mail_cases" }, refresh)
      .subscribe();
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") refresh(); }, 15000);
    const onVisibility = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", onVisibility);
    return () => { void supabase.removeChannel(channel); window.clearInterval(timer); document.removeEventListener("visibilitychange", onVisibility); };
  }, [loadCases]);

  function toggleRow(id: string, checked: boolean) {
    setSelectedIds((current) => checked ? (current.includes(id) ? current : [...current, id]) : current.filter((item) => item !== id));
  }

  function selectedCase() {
    if (selectedIds.length !== 1) { setPageError("حدد صفاً واحداً لتنفيذ هذا الإجراء."); setMessage(""); return null; }
    const item = cases.find((entry) => entry.id === selectedIds[0]);
    if (!item) { setPageError("الحالة المحددة لم تعد ضمن القائمة."); return null; }
    setPageError(""); setMessage("");
    return item;
  }

  async function openPreview() {
    const item = selectedCase();
    if (!item) return;
    setPreviewCase({ ...item, attachments: [] }); setPreviewBusy(true);
    try {
      const response = await fetch(`/api/cases?id=${encodeURIComponent(item.id)}`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "تعذر تحميل معاينة الطلب.");
      setPreviewCase(result.case);
    } catch (error) { setPageError(error instanceof Error ? error.message : "تعذر تحميل معاينة الطلب."); setPreviewCase(null); }
    finally { setPreviewBusy(false); }
  }

  function openAction() {
    const item = selectedCase();
    if (item) { setActionError(""); setOfficeConfirmStep(false); setOfficeNote(""); setOfficeRejectStep(false); setOfficeRejectReason(""); setActionCase(item); }
  }

  async function openEdit() {
    const item = selectedCase();
    if (!item) return;
    setActionError("");
    setEditBusy(true);
    try {
      const response = await fetch(`/api/cases?id=${encodeURIComponent(item.id)}`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "تعذر تحميل بيانات التعديل.");
      setEditCase(result.case);
      setEditForm({ requester_name: result.case.requester_name ?? "", requester_phone: result.case.requester_phone ?? "", subject: result.case.subject ?? "", request_summary: result.case.request_summary ?? result.case.request_details ?? "" });
      const book = result.case.incoming_books?.[0];
      setIncomingForm({ number: book?.number ?? result.case.incoming_number ?? "", date: book?.date ?? result.case.incoming_date ?? "", time: book?.time ?? "" });
    } catch (error) { setPageError(error instanceof Error ? error.message : "تعذر تحميل بيانات التعديل."); }
    finally { setEditBusy(false); }
  }

  async function performAction(action: OfficeAction, note = "") {
    if (!actionCase) return;
    setBusy(true); setActionError("");
    try {
      const response = await fetch("/api/cases", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: actionCase.id, action, note: note.trim() }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "تعذر تحديث حالة الطلب.");
      setActionCase(null); setOfficeConfirmStep(false); setOfficeNote(""); setOfficeRejectStep(false); setOfficeRejectReason(""); setSelectedIds([]);
      setMessage(action === "finish" ? "تم إنهاء الإجراء ونقل الطلب إلى الاستعلام." : action === "final_reject" ? "تم الرفض النهائي ونقل الطلب إلى الاستعلام." : "تم تأكيد كتاب الوارد وتسجيل المرحلة.");
      await loadCases(false);
    } catch (error) { setActionError(error instanceof Error ? error.message : "تعذر الاتصال بالخادم."); }
    finally { setBusy(false); }
  }

  async function saveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editCase) return;
    setBusy(true); setActionError("");
    let uploadedPaths: string[] = [];
    try {
      const files = editCase.request_attachments ?? [];
      const incomingFiles = editCase.incoming_books?.[0]?.attachments ?? [];
      const pending = [...files, ...incomingFiles].filter((file): file is OfficeFile & { file: File; key: string } => Boolean(file.file && file.key));
      const uploaded = await uploadCaseFiles(pending.map(({ file, key }) => ({ file, key })));
      uploadedPaths = [...uploaded.values()].map((file) => file.upload_path);
      const payload = {
        id: editCase.id,
        ...editForm,
        requester_phone: toEnglishDigits(editForm.requester_phone),
        request_attachments: files.map((file) => fileDescriptor(file, uploaded)),
        incoming_number: toEnglishDigits(incomingForm.number),
        incoming_date: incomingForm.date,
        incoming_time: incomingForm.time,
        incoming_attachments: incomingFiles.map((file) => fileDescriptor(file, uploaded)),
      };
      const body = new FormData(); body.set("payload", JSON.stringify(payload));
      const response = await fetch("/api/cases", { method: "PATCH", body });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "تعذر حفظ التعديلات.");
      uploadedPaths = [];
      setEditCase(null); setSelectedIds([]); setMessage("تم حفظ تعديلات الطلب وكتاب الوارد.");
      await loadCases(false);
    } catch (error) {
      if (uploadedPaths.length) await fetch("/api/cases/upload-urls", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ paths: uploadedPaths }) }).catch(() => null);
      setActionError(error instanceof Error ? error.message : "تعذر حفظ التعديلات.");
    }
    finally { setBusy(false); }
  }

  function addFiles(files: File[]) {
    setEditCase((current) => current ? { ...current, request_attachments: [...(current.request_attachments ?? []), ...files.map((file) => ({ id: crypto.randomUUID(), key: crypto.randomUUID(), name: file.name, mime_type: file.type || "application/octet-stream", size: file.size, file }))] } : current);
  }

  function addIncomingFiles(files: File[]) {
    setEditCase((current) => {
      if (!current) return current;
      const book = current.incoming_books?.[0] ?? { id: "incoming-book", number: incomingForm.number, date: incomingForm.date, time: incomingForm.time, attachments: [] };
      const nextBook = { ...book, attachments: [...(book.attachments ?? []), ...files.map((file) => ({ id: crypto.randomUUID(), key: crypto.randomUUID(), name: file.name, mime_type: file.type || "application/octet-stream", size: file.size, file }))] };
      return { ...current, incoming_books: [nextBook, ...(current.incoming_books ?? []).slice(1)] };
    });
  }

  return <div className="section-page office-mail-page">
    <section className="panel office-mail-toolbar"><div className="office-mail-actions"><button className="button button-primary" type="button" onClick={() => void openPreview()}><Eye size={15} /> معاينة الطلب</button><button className="button button-outline" type="button" onClick={openAction}>اتخاذ إجراء</button><button className="button button-outline" type="button" onClick={() => void openEdit()}>تعديل</button></div>{followUp && <span className="office-follow-up-label">الحالات قيد الإجراء</span>}</section>
    <section className="panel office-mail-search-panel"><label className="search-field office-mail-search"><Search size={16} /><input value={query} onChange={(event) => { setQuery(toEnglishDigits(event.target.value)); setPage(1); setSelectedIds([]); }} placeholder="ابحث برقم الوارد أو اسم صاحب الطلب أو الموضوع" aria-label="بحث في بريد المكتب" /></label></section>
    {message && <p className="users-feedback users-success" role="status">{message}</p>}{pageError && <p className="users-feedback users-error" role="alert">{pageError}</p>}
    <section className="panel inbox-table-panel office-mail-table-panel"><div className="table-scroll"><table className="mail-table inbox-table office-mail-table"><thead><tr><th className="inbox-row-number">#</th><th className="inbox-select-cell"><span className="sr-only">تحديد الصف</span></th><th>رقم الوارد</th><th>اسم صاحب الطلب</th><th>الموضوع</th><th>الجهة المعنية</th><th>حالة الطلب</th></tr></thead><tbody>
      {loading ? Array.from({ length: 10 }, (_, index) => <tr key={`office-skeleton-${index}`} className="skeleton-table-row">{Array.from({ length: 7 }, (_, cell) => <td key={cell}><span className="skeleton-line" /></td>)}</tr>) : cases.map((item, index) => <tr key={item.id} className={selectedIds.includes(item.id) ? "office-mail-row-selected" : ""}><td className="inbox-row-number" dir="ltr">{toEnglishDigits(String((page - 1) * pageSize + index + 1))}</td><td className="inbox-select-cell"><input type="checkbox" aria-label={`تحديد الطلب ${item.case_number}`} checked={selectedIds.includes(item.id)} onChange={(event) => toggleRow(item.id, event.target.checked)} /></td><td className="mail-code" dir="ltr">{toEnglishDigits(item.incoming_number || "—")}</td><td>{item.requester_name}</td><td>{item.subject || "—"}</td><td>{item.concerned_entity || "—"}</td><td><span className={`status-pill status-${item.status === "approved" ? "blue" : "amber"}`}><i />{statusNames[item.status] ?? item.status}</span></td></tr>)}
    </tbody></table></div>{!loading && !cases.length && !pageError && <div className="inbox-empty">لا توجد طلبات في بريد المكتب.</div>}<div className="inbox-count">عدد الطلبات: {loading ? <span className="skeleton-line" /> : <b>{toEnglishDigits(String(total))}</b>}</div><div className="inbox-pagination"><button type="button" className="button button-outline" disabled={loading || page <= 1} onClick={() => { setSelectedIds([]); setPage((value) => Math.max(1, value - 1)); }}>السابق</button><span>صفحة {toEnglishDigits(String(page))} من {toEnglishDigits(String(totalPages))}</span><button type="button" className="button button-outline" disabled={loading || page >= totalPages} onClick={() => { setSelectedIds([]); setPage((value) => Math.min(totalPages, value + 1)); }}>التالي</button></div></section>

    {actionCase && <div className="modal-backdrop"><section className="panel case-action-modal" role="dialog" aria-modal="true" aria-labelledby="office-action-title"><header className="case-modal-heading"><div><h2 id="office-action-title">{officeRejectStep ? "تأكيد رفض الطلب" : "اتخاذ إجراء"}</h2><p dir="ltr">{toEnglishDigits(actionCase.case_number)}</p></div><button className="icon-button" type="button" disabled={busy} onClick={() => { setActionCase(null); setOfficeConfirmStep(false); setOfficeRejectStep(false); }} aria-label="إغلاق"><X size={19} /></button></header>{officeConfirmStep ? <><p className="case-action-description">تأكيد كتاب الوارد ونقل الحالة إلى قيد الإجراء.</p><label className="case-action-comment"><span>ملاحظة (اختياري)</span><textarea rows={4} maxLength={2000} value={officeNote} onChange={(event) => setOfficeNote(event.target.value)} placeholder="أضف ملاحظة لهذه المرحلة إن وجدت" disabled={busy} /></label>{actionError && <p className="users-feedback users-error">{actionError}</p>}<div className="case-action-buttons"><button className="button button-outline" type="button" disabled={busy} onClick={() => { setOfficeConfirmStep(false); setActionError(""); }}>رجوع</button><button className="button button-primary" type="button" disabled={busy} onClick={() => void performAction("office_confirm", officeNote)}>{busy && <LoaderCircle className="spin" size={15} />}{busy ? "جارٍ التسجيل..." : "تأكيد الطلب"}</button></div></> : officeRejectStep ? <><p className="case-action-description">هل تريد رفض هذا الطلب نهائياً ونقله إلى الاستعلام؟ يمكنك إضافة سبب الرفض اختيارياً.</p><label className="case-action-comment"><span>سبب الرفض (اختياري)</span><textarea rows={4} maxLength={2000} value={officeRejectReason} onChange={(event) => setOfficeRejectReason(event.target.value)} placeholder="اكتب سبب الرفض إن وجد" disabled={busy} /></label>{actionError && <p className="users-feedback users-error">{actionError}</p>}<div className="case-action-buttons"><button className="button button-outline" type="button" disabled={busy} onClick={() => { setOfficeRejectStep(false); setOfficeRejectReason(""); setActionError(""); }}>رجوع</button><button className="button button-outline case-reject-button" type="button" disabled={busy} onClick={() => void performAction("final_reject", officeRejectReason)}>{busy && <LoaderCircle className="spin" size={15} />}{busy ? "جارٍ الرفض..." : "تأكيد الرفض النهائي"}</button></div></> : <><p className="case-action-description">اختر الإجراء المطلوب لهذا الطلب.</p>{actionError && <p className="users-feedback users-error">{actionError}</p>}<div className="case-action-buttons"><button className="button button-primary" type="button" disabled={busy} onClick={() => void performAction("finish")}>{busy && <LoaderCircle className="spin" size={15} />}إنهاء الإجراء</button><button className="button button-outline case-reject-button" type="button" disabled={busy} onClick={() => { setOfficeRejectReason(""); setActionError(""); setOfficeRejectStep(true); }}>رفض نهائي</button><button className="button button-outline" type="button" disabled={busy || actionCase.status === "in_progress"} onClick={() => setOfficeConfirmStep(true)} title={actionCase.status === "in_progress" ? "تم تأكيد الطلب مسبقاً" : undefined}>تأكيد الطلب</button></div><p className="case-incoming-required-note">بعد التأكيد تصبح الحالة قيد الإجراء، ويُسجل اسم مدير المكتب وملاحظته الاختيارية.</p></>}</section></div>}

    {previewCase && <OfficePreview caseItem={previewCase} loading={previewBusy} onClose={() => setPreviewCase(null)} />}

    {editBusy && <div className="modal-backdrop"><section className="panel case-edit-modal" role="status"><div className="case-modal-loading"><span className="skeleton-line skeleton-line-wide" /><span className="skeleton-card" /></div>جارٍ تحميل بيانات الطلب...</section></div>}
    {editCase && <div className="modal-backdrop"><section className="panel case-edit-modal case-edit-multi" role="dialog" aria-modal="true" aria-labelledby="office-edit-title"><header className="case-modal-heading"><div><h2 id="office-edit-title">تعديل بيانات الطلب</h2><p dir="ltr">{toEnglishDigits(editCase.case_number)}</p></div><button className="icon-button" type="button" disabled={busy} onClick={() => setEditCase(null)} aria-label="إغلاق"><X size={19} /></button></header><form onSubmit={saveEdit}>{busy && <div className="case-modal-loading"><span className="skeleton-line skeleton-line-wide" /><span className="skeleton-card" /></div>}<h3 className="office-edit-section-heading">بيانات الطلب</h3><div className="users-form-grid"><label className="form-field"><span>اسم صاحب الطلب</span><input required value={editForm.requester_name} onChange={(event) => setEditForm((current) => ({ ...current, requester_name: event.target.value }))} /></label><label className="form-field"><span>رقم الهاتف</span><input required dir="ltr" value={editForm.requester_phone} onChange={(event) => setEditForm((current) => ({ ...current, requester_phone: toEnglishDigits(event.target.value) }))} /></label><label className="form-field"><span>الموضوع</span><input required maxLength={200} value={editForm.subject} onChange={(event) => setEditForm((current) => ({ ...current, subject: event.target.value }))} /></label><label className="form-field"><span>مختصر الطلب</span><textarea required rows={3} minLength={3} maxLength={1500} value={editForm.request_summary} onChange={(event) => setEditForm((current) => ({ ...current, request_summary: event.target.value }))} /></label></div><div className="case-edit-attachments"><div className="case-subsection-title"><h3>مرفقات الطلب</h3><label className="button button-outline case-edit-add-files"><Paperclip size={15} /> إضافة مرفقات<input type="file" multiple accept="*/*" disabled={busy} onChange={(event) => { addFiles(Array.from(event.currentTarget.files ?? [])); event.currentTarget.value = ""; }} /></label></div><ul className="case-multi-file-list">{(editCase.request_attachments ?? []).map((file) => <li key={file.key ?? file.id}><span>{file.name}</span><button type="button" disabled={busy} aria-label={`إزالة ${file.name}`} onClick={() => setEditCase((current) => current ? { ...current, request_attachments: (current.request_attachments ?? []).filter((item) => item.key ? item.key !== file.key : item.id !== file.id) } : current)}><Trash2 size={15} /></button></li>)}</ul>{!(editCase.request_attachments ?? []).length && <p className="case-edit-empty">لا توجد مرفقات للطلب.</p>}</div><OfficeIncomingBookEditor attachments={editCase.incoming_books?.[0]?.attachments ?? []} incomingForm={incomingForm} setIncomingForm={setIncomingForm} onAddFiles={addIncomingFiles} onRemoveFile={(file) => setEditCase((current) => current ? { ...current, incoming_books: (current.incoming_books ?? []).map((book, index) => index === 0 ? { ...book, attachments: (book.attachments ?? []).filter((item) => item.key ? item.key !== file.key : item.id !== file.id) } : book) } : current)} disabled={busy} />{actionError && <p className="users-feedback users-error">{actionError}</p>}<footer className="case-modal-actions"><button className="button button-outline" type="button" disabled={busy} onClick={() => setEditCase(null)}>إلغاء</button><button className="button button-primary" type="submit" disabled={busy || !(editCase.request_attachments ?? []).length || !(editCase.incoming_books?.[0]?.attachments?.length)}>{busy && <LoaderCircle className="spin" size={15} />}{busy ? "جارٍ الحفظ..." : "حفظ التعديلات"}</button></footer></form></section></div>}
  </div>;
}

function OfficePreview({ caseItem, loading, onClose }: { caseItem: OfficeCase; loading: boolean; onClose: () => void }) {
  const [activeFile, setActiveFile] = useState<OfficeFile | null>(caseItem.attachments?.[0] ?? null);
  const [attachmentsHeight, setAttachmentsHeight] = useState(30);
  const [zoomOpen, setZoomOpen] = useState(false);
  const previewPaneRef = useRef<HTMLDivElement>(null);
  const book = caseItem.incoming_books?.[0];

  useEffect(() => {
    setActiveFile(caseItem.attachments?.[0] ?? null);
    setAttachmentsHeight(30);
    setZoomOpen(false);
  }, [caseItem.id, caseItem.attachments]);

  function resizeAttachments(event: React.PointerEvent<HTMLDivElement>) {
    if (event.buttons !== 1 || !previewPaneRef.current) return;
    const rect = previewPaneRef.current.getBoundingClientRect();
    setAttachmentsHeight(Math.min(58, Math.max(16, ((event.clientY - rect.top) / rect.height) * 100)));
  }

  function keyboardResize(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === "ArrowUp") { event.preventDefault(); setAttachmentsHeight((value) => Math.min(58, value + 3)); }
    if (event.key === "ArrowDown") { event.preventDefault(); setAttachmentsHeight((value) => Math.max(16, value - 3)); }
  }

  const number = book?.number || caseItem.incoming_number || "—";
  const date = book?.date || caseItem.incoming_date || "";
  const incomingAttachments = book?.attachments ?? [];

  return <div className="case-preview-overlay"><section className="case-preview-modal" role="dialog" aria-modal="true" aria-labelledby="office-preview-title"><header className="case-preview-header"><button type="button" className="icon-button case-preview-close" onClick={() => { setZoomOpen(false); onClose(); }} aria-label="إغلاق المعاينة"><X size={20} /></button><div><h2 id="office-preview-title">معاينة الطلب</h2><p dir="ltr">{toEnglishDigits(caseItem.case_number)}</p></div></header><div className="case-preview-layout">
    <section className="case-preview-details">{loading ? <div className="case-detail-skeleton"><span className="skeleton-line skeleton-line-wide" /><span className="skeleton-card" /><span className="skeleton-card" /></div> : <><h3>بيانات الطلب</h3><div className="case-detail-grid"><OfficeDetail label="رقم الحالة" value={toEnglishDigits(caseItem.case_number)} /><OfficeDetail label="اسم صاحب الطلب" value={caseItem.requester_name} /><OfficeDetail label="رقم الهاتف" value={toEnglishDigits(caseItem.requester_phone)} /><OfficeDetail label="موضوع الطلب" value={caseItem.subject || "—"} /><OfficeDetail label="الجهة المعنية" value={caseItem.concerned_entity || "—"} /><OfficeDetail label="مختصر الطلب" value={caseItem.request_summary || caseItem.request_details || "—"} /><OfficeDetail label="تاريخ التسجيل" value={formatDay(caseItem.created_at)} /><OfficeDetail label="حالة الطلب" value={statusNames[caseItem.status] ?? caseItem.status} /></div><div className="office-incoming-attachments office-request-attachments"><b>مرفقات الطلب</b><OfficeAttachmentLinks files={caseItem.request_attachments ?? []} empty="لا توجد مرفقات مسجلة للطلب." /></div><h3 className="office-incoming-heading">معلومات كتاب الوارد</h3><div className="case-detail-grid"><OfficeDetail label="رقم الوارد" value={toEnglishDigits(number)} /><OfficeDetail label="تاريخ الوارد" value={formatDay(date)} /><OfficeDetail label="وقت الوارد" value={book?.time ? toEnglishDigits(book.time) : "—"} /></div><div className="office-incoming-attachments"><b>مرفقات كتاب الوارد</b><OfficeAttachmentLinks files={incomingAttachments} empty="لا توجد مرفقات مسجلة لكتاب الوارد." /></div><h3 className="office-incoming-heading">مراحل العمل والملاحظات</h3><OfficeActivityTimeline activity={caseItem.activity ?? []} /></>}</section>
    <section className="case-preview-files">{loading ? <div className="case-preview-skeleton"><div className="case-preview-skeleton-files"><span className="skeleton-line skeleton-line-wide" /><span className="skeleton-line" /></div><span className="skeleton-line skeleton-line-wide" /><div className="case-preview-skeleton-viewer"><span className="skeleton-line" /></div></div> : <div className="case-preview-file-list" ref={previewPaneRef} style={{ gridTemplateRows: `${attachmentsHeight}% 8px minmax(0, 1fr)` }}><div className="case-attachments-list"><h3>المرفقات</h3><div className="case-attachment-items">{(caseItem.attachments ?? []).map((file) => <button type="button" key={file.id} className={`case-attachment-item ${activeFile?.id === file.id ? "case-attachment-selected" : ""}`} onClick={() => setActiveFile(file)}><FileText size={17} /><span className="case-attachment-copy"><b>{file.title ?? "مرفق"}</b><small>{file.name}</small></span></button>)}</div></div><div className="case-preview-resizer" role="separator" aria-orientation="horizontal" aria-label="تغيير ارتفاع قائمة المرفقات" tabIndex={0} onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)} onPointerMove={resizeAttachments} onKeyDown={keyboardResize}><span /></div><div className="case-file-preview"><div className="case-file-preview-heading"><h3>{activeFile?.title ?? "معاينة المرفق"}</h3><div className="case-file-preview-actions"><button type="button" className="button button-outline" onClick={() => setZoomOpen(true)} disabled={!activeFile?.url}><Maximize2 size={15} /> تكبير</button><a className="button button-outline" href={activeFile?.download_url ?? activeFile?.url ?? undefined} download={activeFile?.name} aria-disabled={!activeFile?.url}><Download size={15} /> تحميل</a></div></div>{activeFile ? <OfficeFileViewer file={activeFile} /> : <div className="case-file-preview-empty">اختر مرفقاً من القائمة لمعاينته.</div>}</div></div>}</section>
    </div></section>{zoomOpen && activeFile?.url && <div className="case-zoom-overlay" role="dialog" aria-modal="true" aria-label={`معاينة مكبرة: ${activeFile.name}`}><header className="case-zoom-header"><button className="icon-button" type="button" onClick={() => setZoomOpen(false)} aria-label="إغلاق التكبير"><X size={20} /></button><span>{activeFile.name}</span><a className="button button-primary" href={activeFile.download_url ?? activeFile.url} download={activeFile.name}><Download size={15} /> تحميل</a></header><div className="case-zoom-content"><OfficeFileViewer file={activeFile} /></div></div>}</div>;
}

function OfficeDetail({ label, value }: { label: string; value: string }) {
  return <div className="case-detail-item"><span>{label}</span><b>{value}</b></div>;
}

function OfficeActivityTimeline({ activity }: { activity: OfficeActivity[] }) {
  if (!activity.length) return <p className="case-query-muted">لا يوجد سجل مراحل أو ملاحظات لهذه الحالة.</p>;
  return <ol className="case-query-timeline">{activity.map((event) => <li key={event.id} className={`case-query-event case-query-event-${activityTone(event)}`}><span className="case-query-timeline-dot" /><div><div className="case-query-event-heading"><b>{activityTitle(event)}</b><time dir="ltr">{new Intl.DateTimeFormat("en-GB", { dateStyle: "short", timeStyle: "short", numberingSystem: "latn" }).format(new Date(event.created_at))}</time></div>{(event.previous_status || event.new_status) && <p>{event.previous_status ? `${activityStatusNames[event.previous_status] ?? event.previous_status} ← ` : ""}{activityStatusNames[event.new_status ?? ""] ?? event.new_status}</p>}{event.note && <p className="case-query-event-note">{event.note}</p>}{event.actor_name && <small>بواسطة: {event.actor_name}</small>}</div></li>)}</ol>;
}

function OfficeAttachmentLinks({ files, empty }: { files: OfficeFile[]; empty: string }) {
  return files.length ? <ul className="case-multi-file-list">{files.map((file) => <li key={file.id}><span>{file.name}</span><a href={file.download_url ?? file.url ?? undefined} download={file.name} aria-label={`تحميل ${file.name}`}><Download size={14} /></a></li>)}</ul> : <p className="case-edit-empty">{empty}</p>;
}

function OfficeFileViewer({ file }: { file: OfficeFile }) {
  const mime = file.mime_type.toLowerCase();
  if (!file.url) return <div className="case-file-preview-empty">تعذر إنشاء رابط معاينة لهذا المرفق.</div>;
  if (mime.startsWith("image/")) return <div className="case-file-image-wrap"><img src={file.url} alt={file.name} /></div>;
  if (mime === "application/pdf" || mime.startsWith("text/")) return <iframe className="case-file-frame" src={file.url} title={file.name} />;
  if (mime.startsWith("video/")) return <div className="case-file-media"><video src={file.url} controls /></div>;
  if (mime.startsWith("audio/")) return <div className="case-file-media"><audio src={file.url} controls /></div>;
  return <div className="case-file-unsupported"><FileText size={34} /><b>{file.name}</b><span>قد لا يدعم المتصفح معاينة هذا النوع من الملفات.</span><div><a className="button button-primary" href={file.url} target="_blank" rel="noreferrer"><Eye size={15} /> فتح الملف</a><a className="button button-outline" href={file.download_url ?? file.url} download={file.name}><Download size={15} /> تنزيل</a></div></div>;
}

function OfficeIncomingBookEditor({ incomingForm, attachments, setIncomingForm, onAddFiles, onRemoveFile, disabled }: { incomingForm: { number: string; date: string; time: string }; attachments: OfficeFile[]; setIncomingForm: React.Dispatch<React.SetStateAction<{ number: string; date: string; time: string }>>; onAddFiles: (files: File[]) => void; onRemoveFile: (file: OfficeFile) => void; disabled: boolean }) {
  return <section className="case-edit-books office-edit-incoming-book"><div className="case-subsection-title"><h3>معلومات كتاب الوارد</h3></div><div className="users-form-grid"><label className="form-field"><span>رقم الوارد <i>*</i></span><input required value={incomingForm.number} inputMode="numeric" disabled={disabled} onChange={(event) => setIncomingForm((current) => ({ ...current, number: toEnglishDigits(event.target.value) }))} /></label><label className="form-field"><span>تاريخ الوارد <i>*</i></span><input required type="date" dir="ltr" lang="en" value={incomingForm.date} disabled={disabled} onChange={(event) => setIncomingForm((current) => ({ ...current, date: event.target.value }))} /></label><label className="form-field"><span>وقت الوارد <i>*</i></span><input required type="time" dir="ltr" lang="en" value={incomingForm.time} disabled={disabled} onChange={(event) => setIncomingForm((current) => ({ ...current, time: event.target.value }))} /></label></div><div className="case-edit-attachments office-incoming-edit-attachments"><div className="case-subsection-title"><h3>مرفقات الكتاب الوارد <i>*</i></h3><label className="button button-outline case-edit-add-files"><Paperclip size={15} /> إضافة مرفقات<input type="file" multiple accept="*/*" disabled={disabled} onChange={(event) => { onAddFiles(Array.from(event.currentTarget.files ?? [])); event.currentTarget.value = ""; }} /></label></div><ul className="case-multi-file-list">{attachments.map((file) => <li key={file.key ?? file.id}><span>{file.name}</span><button type="button" disabled={disabled} aria-label={`إزالة ${file.name}`} onClick={() => onRemoveFile(file)}><Trash2 size={15} /></button></li>)}</ul>{!attachments.length && <p className="case-edit-empty">أضف مرفقاً واحداً على الأقل لكتاب الوارد.</p>}</div></section>;
}
