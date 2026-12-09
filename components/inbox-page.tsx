"use client";

import { memo, useCallback, useEffect, useRef, useState } from "react";
import { Download, Eye, FileText, Filter, LoaderCircle, Maximize2, Paperclip, Plus, Search, Trash2, X } from "lucide-react";
import { toEnglishDigits } from "@/lib/number-format";
import { uploadCaseFiles } from "@/lib/supabase/case-uploads";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type CaseAttachment = { id: string; title: string; name: string; mime_type: string; size: number; url: string | null; download_url: string | null; path?: string; storage_path?: string; file?: File; key?: string };
type IncomingFileDraft = { key: string; file: File };
type CaseBook = { id: string; number: string; date: string; time?: string; attachments: CaseAttachment[] };
type MailCase = {
  id: string;
  case_number: string;
  case_type: string;
  status: string;
  requester_name: string;
  requester_phone: string;
  request_details: string;
  request_summary: string;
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

const statusLabels: Record<string, string> = { pending: "قيد الانتظار", postponed: "مؤجل", approved: "تم تأكيد الطلب", rejected: "مرفوض", in_progress: "قيد الإجراء", completed: "مكتمل" };
const caseTypeLabels: Record<string, string> = { incoming_outgoing: "وارد وصادر", citizen_request: "طلب مواطن", employee_request: "طلب موظف" };
const inboxPageSize = 20;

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

function matchesInboxFilters(item: MailCase, query: string, status: string) {
  if (!["pending", "postponed"].includes(item.status)) return false;
  if (status !== "all" && item.status !== status) return false;
  const normalizedQuery = toEnglishDigits(query.trim()).replace(/[,()%_*\\]/g, "").toLocaleLowerCase();
  if (!normalizedQuery) return true;
  return [item.case_number, item.requester_name, item.requester_phone, item.subject, item.request_summary]
    .some((value) => toEnglishDigits(String(value ?? "")).toLocaleLowerCase().includes(normalizedQuery));
}

function sortInboxCases(items: MailCase[]) {
  return [...items].sort((left, right) => left.created_at.localeCompare(right.created_at) || left.id.localeCompare(right.id));
}

function mergeInboxSnapshot(current: MailCase[], fresh: MailCase[]) {
  let changed = current.length !== fresh.length;
  const merged = fresh.map((item, index) => {
    const existing = current.find((entry) => entry.id === item.id);
    if (!existing) { changed = true; return { ...item, attachments: item.attachments ?? [] }; }
    const next = { ...item, attachments: existing.attachments ?? [] };
    const same = Object.keys(next).every((key) => (next as unknown as Record<string, unknown>)[key] === (existing as unknown as Record<string, unknown>)[key]);
    if (same && current[index]?.id === item.id) return existing;
    changed = true;
    return next;
  });
  return changed ? merged : current;
}

function getBaghdadToday() {
  const parts = new Intl.DateTimeFormat("en", { timeZone: "Asia/Baghdad", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  return `${parts.find((part) => part.type === "year")?.value}-${parts.find((part) => part.type === "month")?.value}-${parts.find((part) => part.type === "day")?.value}`;
}

function getBaghdadTime() {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Baghdad", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());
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
  const [highlightedCaseId, setHighlightedCaseId] = useState("");
  const notificationTargetRef = useRef("");
  const [confirmStep, setConfirmStep] = useState(false);
  const [rejectStep, setRejectStep] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [incomingNumber, setIncomingNumber] = useState("");
  const [incomingDate, setIncomingDate] = useState(getBaghdadToday);
  const [incomingTime, setIncomingTime] = useState(getBaghdadTime);
  const [incomingFiles, setIncomingFiles] = useState<IncomingFileDraft[]>([]);
  const [confirmNote, setConfirmNote] = useState("");
  const [modalError, setModalError] = useState("");
  const [modalBusy, setModalBusy] = useState(false);
  const [editLoading, setEditLoading] = useState(false);
  const [activeAttachment, setActiveAttachment] = useState<CaseAttachment | null>(null);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [attachmentsHeight, setAttachmentsHeight] = useState(30);
  const previewPaneRef = useRef<HTMLDivElement>(null);
  const casesRef = useRef(cases);
  const totalRef = useRef(total);
  const realtimeConnectedRef = useRef(false);
  const filtersRef = useRef({ page, query, statusFilter });
  casesRef.current = cases;
  totalRef.current = total;
  filtersRef.current = { page, query, statusFilter };

  useEffect(() => {
    let active = true;
    async function openNotificationCase(caseId: string) {
      if (!/^[0-9a-f-]{36}$/i.test(caseId) || notificationTargetRef.current === caseId) return;
      notificationTargetRef.current = caseId;
      try {
        const response = await fetch(`/api/cases?id=${encodeURIComponent(caseId)}`, { cache: "no-store" });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "تعذر فتح الحالة من الإشعار.");
        if (!active) return;
        setPage(1);
        setQuery(toEnglishDigits(result.case.case_number));
        setHighlightedCaseId(result.case.id);
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "تعذر فتح الحالة من الإشعار.");
      }
    }
    function handleNotification(event: Event) {
      const caseId = (event as CustomEvent<{ caseId?: string }>).detail?.caseId;
      if (caseId) void openNotificationCase(caseId);
    }
    window.addEventListener("flody-open-inbox-case", handleNotification);
    const initialCaseId = new URLSearchParams(window.location.search).get("caseId");
    if (initialCaseId) void openNotificationCase(initialCaseId);
    return () => { active = false; notificationTargetRef.current = ""; window.removeEventListener("flody-open-inbox-case", handleNotification); };
  }, []);

  useEffect(() => {
    if (!highlightedCaseId || loading || !cases.some((item) => item.id === highlightedCaseId)) return;
    setSelectedIds([highlightedCaseId]);
    document.querySelector<HTMLElement>(`[data-case-id="${highlightedCaseId}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    const url = new URL(window.location.href);
    url.searchParams.delete("caseId");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    const timer = window.setTimeout(() => setHighlightedCaseId(""), 1000);
    return () => window.clearTimeout(timer);
  }, [cases, highlightedCaseId, loading]);

  const toggleSelected = useCallback((id: string, checked: boolean) => {
    setSelectedIds((current) => checked ? (current.includes(id) ? current : [...current, id]) : current.filter((entry) => entry !== id));
  }, []);

  useEffect(() => {
    let mounted = true;
    async function loadCases() {
      setLoading(true); setError("");
      try {
        const params = new URLSearchParams({ page: String(page), q: query, status: statusFilter });
        const response = await fetch(`/api/cases?${params}`, { cache: "no-store" });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "تعذر تحميل البريد الوارد.");
        if (mounted) {
          const loadedCases = (result.cases ?? []) as MailCase[];
          const loadedTotal = Number(result.total ?? 0);
          casesRef.current = loadedCases;
          totalRef.current = loadedTotal;
          setCases(loadedCases); setTotal(loadedTotal); setTotalPages(result.totalPages ?? 1);
        }
      } catch (e) { if (mounted) setError(e instanceof Error ? e.message : "تعذر الاتصال بالخادم."); }
      finally { if (mounted) setLoading(false); }
    }
    const timer = window.setTimeout(() => { void loadCases(); }, query ? 250 : 0);
    return () => { mounted = false; window.clearTimeout(timer); };
  }, [page, query, statusFilter]);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    const handleChange = (payload: { eventType: string; new: object; old: object }) => {
        const current = casesRef.current;
        const { page: currentPage, query: currentQuery, statusFilter: currentStatus } = filtersRef.current;
        const incoming = payload.eventType === "DELETE" ? null : payload.new as unknown as MailCase;
        const previous = payload.eventType === "INSERT" ? null : payload.old as unknown as MailCase;
        const recordId = incoming?.id ?? previous?.id;
        if (!recordId) return;

        const currentIndex = current.findIndex((item) => item.id === recordId);
        const before = currentIndex >= 0 ? current[currentIndex] : previous;
        const beforeMatches = Boolean(before?.id && matchesInboxFilters(before, currentQuery, currentStatus));
        const afterMatches = Boolean(incoming?.id && matchesInboxFilters(incoming, currentQuery, currentStatus));
        const nextTotal = Math.max(0, totalRef.current + Number(afterMatches) - Number(beforeMatches));
        const nextTotalPages = Math.max(1, Math.ceil(nextTotal / inboxPageSize));
        let next = current;

        if (currentIndex >= 0) {
          next = [...current];
          if (afterMatches && incoming) next[currentIndex] = { ...current[currentIndex], ...incoming, attachments: current[currentIndex].attachments ?? [] };
          else next.splice(currentIndex, 1);
        } else if (incoming && afterMatches) {
          const first = current[0];
          const last = current[current.length - 1];
          const key = `${incoming.created_at}|${incoming.id}`;
          const withinVisibleRange = Boolean(first && last && key >= `${first.created_at}|${first.id}` && key <= `${last.created_at}|${last.id}`);
          const lastPageHasRoom = currentPage === nextTotalPages && current.length < inboxPageSize;
          if (withinVisibleRange || lastPageHasRoom) {
            next = sortInboxCases([...current, { ...incoming, attachments: [] }]);
            if (next.length > inboxPageSize) next = next.slice(0, inboxPageSize);
          }
        }

        if (next !== current) {
          casesRef.current = next;
          setCases(next);
        }
        totalRef.current = nextTotal;
        setTotal(nextTotal);
        setTotalPages(nextTotalPages);
        if (payload.eventType === "INSERT" && afterMatches && currentPage < nextTotalPages) setPage(nextTotalPages);
        if (!afterMatches && beforeMatches) setSelectedIds((ids) => ids.filter((id) => id !== recordId));
    };
    const channel = supabase
      .channel("mail-cases-inbox-live")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "mail_cases" }, handleChange)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "mail_cases" }, handleChange)
      .subscribe((status) => {
        realtimeConnectedRef.current = status === "SUBSCRIBED";
        window.dispatchEvent(new Event("flody-inbox-realtime-status"));
      });

    return () => {
      realtimeConnectedRef.current = false;
      void supabase.removeChannel(channel);
    };
  }, []);

  // Poll only when the Realtime connection is unavailable. Randomized backoff
  // prevents all open inboxes from querying Supabase on the same 15-second beat.
  useEffect(() => {
    let mounted = true;
    let busy = false;
    let timer: number | undefined;
    let failures = 0;
    const schedule = (delay: number) => {
      if (timer !== undefined) window.clearTimeout(timer);
      timer = window.setTimeout(() => { void syncVisiblePage(); }, delay);
    };
    const syncVisiblePage = async () => {
      if (!mounted || busy || document.visibilityState !== "visible" || realtimeConnectedRef.current) return;
      busy = true;
      let synced = false;
      try {
        const params = new URLSearchParams({ page: String(page), q: query, status: statusFilter });
        const response = await fetch(`/api/cases?${params}`, { cache: "no-store" });
        if (!response.ok) throw new Error("Inbox recovery request failed.");
        const result = await response.json();
        if (!mounted) return;
        const freshCases = (result.cases ?? []) as MailCase[];
        setCases((current) => {
          const merged = mergeInboxSnapshot(current, freshCases);
          casesRef.current = merged;
          return merged;
        });
        const nextTotal = Number(result.total ?? 0);
        const wasNewCaseAdded = nextTotal > totalRef.current;
        totalRef.current = nextTotal;
        setTotal((current) => current === nextTotal ? current : nextTotal);
        const nextTotalPages = Number(result.totalPages ?? 1);
        setTotalPages((current) => current === nextTotalPages ? current : nextTotalPages);
        if (wasNewCaseAdded && page < nextTotalPages) setPage(nextTotalPages);
        failures = 0;
        synced = true;
      } catch {
        failures += 1;
      } finally {
        busy = false;
        if (mounted && !realtimeConnectedRef.current) {
          const backoff = synced ? 60000 : Math.min(120000, 15000 * (2 ** Math.min(failures, 3)));
          schedule(backoff + Math.random() * 30000);
        }
      }
    };
    const onRealtimeStatus = () => {
      if (!realtimeConnectedRef.current) schedule(5000 + Math.random() * 15000);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible" && !realtimeConnectedRef.current) schedule(2000 + Math.random() * 8000);
    };
    window.addEventListener("flody-inbox-realtime-status", onRealtimeStatus);
    document.addEventListener("visibilitychange", onVisibilityChange);
    schedule(5000 + Math.random() * 15000);
    return () => {
      mounted = false;
      if (timer !== undefined) window.clearTimeout(timer);
      window.removeEventListener("flody-inbox-realtime-status", onRealtimeStatus);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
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
    if (kind === "action" && !["pending", "postponed"].includes(item.status)) { setError("لا يمكن اتخاذ إجراء جديد على هذه الحالة."); setMessage(""); return; }
    if (kind === "edit" && ["citizen_request", "employee_request"].includes(item.case_type)) { setError("بيانات الطلب تُعرض للمعاينة ويُتخذ الإجراء عليها من هذه الصفحة."); setMessage(""); return; }
    setModalError(""); setError(""); setMessage("");
    if (kind === "edit") {
      setEditCase(null); setEditLoading(true);
      try {
        const response = await fetch(`/api/cases?id=${encodeURIComponent(item.id)}`, { cache: "no-store" });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "تعذر تحميل بيانات التعديل.");
        setEditCase(result.case);
      } catch (e) { setError(e instanceof Error ? e.message : "تعذر تحميل بيانات التعديل."); }
      finally { setEditLoading(false); }
    } else {
      setConfirmStep(false); setRejectStep(false); setRejectReason(""); setIncomingNumber(""); setIncomingDate(getBaghdadToday()); setIncomingTime(getBaghdadTime()); setIncomingFiles([]); setConfirmNote(""); setActionCase(item);
    }
  }

  async function saveCaseEdit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editCase) return;
    setModalBusy(true); setModalError("");
    try {
      const form = new FormData(event.currentTarget);
      const allFiles = [...(editCase.request_attachments ?? [])];
      const uploadedFiles = await uploadCaseFiles(allFiles.filter((file): file is CaseAttachment & { file: File; key: string } => Boolean(file.file && file.key)).map(({ file, key }) => ({ file, key })));
      const payload = {
        id: editCase.id,
        requester_name: String(form.get("requester_name") ?? ""),
        requester_phone: String(form.get("requester_phone") ?? ""),
        subject: String(form.get("subject") ?? ""),
        request_summary: String(form.get("request_summary") ?? ""),
        request_attachments: (editCase.request_attachments ?? []).map((file) => toEditDescriptor(file, uploadedFiles)),
      };
      const body = new FormData(); body.set("payload", JSON.stringify(payload));
      const response = await fetch("/api/cases", { method: "PATCH", body });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "تعذر حفظ التعديل.");
      setEditCase(null); setSelectedIds([]); setMessage("تم حفظ تعديلات الحالة.");
    } catch (e) { setModalError(e instanceof Error ? e.message : "تعذر الاتصال بالخادم."); }
    finally { setModalBusy(false); }
  }

  async function applyCaseAction(action: "confirm" | "reject" | "postpone") {
    if (!actionCase) return;
    if (action === "confirm" && !confirmStep) { setConfirmStep(true); return; }
    const cleanIncomingNumber = toEnglishDigits(incomingNumber).replace(/\D/g, "");
    if (action === "confirm" && !cleanIncomingNumber) { setModalError("أدخل رقم الكتاب الوارد."); return; }
    if (action === "confirm" && !/^\d{4}-\d{2}-\d{2}$/.test(incomingDate)) { setModalError("أدخل تاريخاً صحيحاً للكتاب الوارد."); return; }
    if (action === "confirm" && !/^([01]\d|2[0-3]):[0-5]\d$/.test(incomingTime)) { setModalError("أدخل وقتاً صحيحاً للكتاب الوارد."); return; }
    if (action === "confirm" && !incomingFiles.length) { setModalError("أرفق ملفاً واحداً على الأقل لكتاب الوارد."); return; }
    setModalBusy(true); setModalError("");
    let uploadedPaths: string[] = [];
    try {
      let incomingAttachments: unknown[] = [];
      if (action === "confirm") {
        const uploaded = await uploadCaseFiles(incomingFiles);
        uploadedPaths = [...uploaded.values()].map((file) => file.upload_path);
        incomingAttachments = incomingFiles.map(({ key }) => {
          const file = uploaded.get(key);
          if (!file) throw new Error("تعذر تجهيز أحد مرفقات الكتاب الوارد.");
          return file;
        });
      }
      const response = await fetch("/api/cases", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: actionCase.id, action, ...(action === "confirm" ? { incoming_number: cleanIncomingNumber, incoming_date: incomingDate, incoming_time: incomingTime, incoming_attachments: incomingAttachments, note: confirmNote.trim() } : action === "reject" ? { note: rejectReason.trim() } : {}) }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "تعذر تحديث حالة الطلب.");
      uploadedPaths = [];
      setActionCase(null); setConfirmStep(false); setRejectStep(false); setRejectReason(""); setIncomingFiles([]); setConfirmNote(""); setSelectedIds([]); setMessage(action === "confirm" ? "تم تسجيل كتاب الوارد وتأكيد الطلب." : action === "reject" ? "تم رفض الطلب ونقله إلى الأرشيف." : "تم تأجيل الطلب، ويمكن اتخاذ إجراء جديد عليه لاحقاً.");
    } catch (e) {
      if (uploadedPaths.length) await fetch("/api/cases/upload-urls", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ paths: uploadedPaths }) }).catch(() => null);
      setModalError(e instanceof Error ? e.message : "تعذر الاتصال بالخادم.");
    }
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
      <div className="inbox-search-row"><label htmlFor="inbox-search">بحث:</label><label className="search-field inbox-search"><Search size={16} /><input id="inbox-search" value={query} onChange={(event) => { setQuery(toEnglishDigits(event.target.value)); setPage(1); setSelectedIds([]); }} placeholder="رقم الحالة أو اسم صاحب الطلب" /></label><div className="inbox-filter-wrap"><button type="button" className={`button button-outline inbox-filter-button ${statusFilter !== "all" ? "inbox-filter-active" : ""}`} onClick={() => setFilterOpen((value) => !value)} aria-expanded={filterOpen}><Filter size={15} /> تصفية</button>{filterOpen && <div className="inbox-filter-menu"><label htmlFor="status-filter">حالة الطلب</label><select id="status-filter" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPage(1); setSelectedIds([]); }}><option value="all">كل الحالات الواردة</option><option value="pending">قيد الانتظار</option><option value="postponed">مؤجل</option></select></div>}</div></div>
    </section>
    {message && <p className="users-feedback users-success" role="status">{message}</p>}{error && <p className="users-feedback users-error" role="alert">{error}</p>}
    <section className="panel inbox-table-panel"><div className="table-scroll"><table className="mail-table inbox-table"><thead><tr><th className="inbox-row-number">#</th><th className="inbox-select-cell"><span className="sr-only">تحديد الصف</span></th><th>رقم الحالة</th><th>اسم صاحب الطلب</th><th>الموضوع</th><th>الجهة المعنية</th><th>حالة الطلب</th></tr></thead><tbody>
      {loading ? Array.from({ length: 20 }, (_, index) => <tr key={`skeleton-${index}`} className="skeleton-table-row"><td><SkeletonLine /></td><td><SkeletonCircle /></td><td><SkeletonLine wide /></td><td><SkeletonLine /></td><td><SkeletonLine /></td><td><SkeletonLine /></td><td><SkeletonLine /></td></tr>) : cases.map((item, index) => <InboxCaseRow key={item.id} item={item} rowNumber={(page - 1) * inboxPageSize + index + 1} selected={selectedIds.includes(item.id)} highlighted={item.id === highlightedCaseId} onToggle={toggleSelected} />)}
    </tbody></table></div>{!loading && !cases.length && !error && <div className="inbox-empty">لا توجد طلبات مطابقة.</div>}{error && <div className="inbox-empty">{error}</div>}<div className="inbox-count">عدد الطلبات: {loading ? <SkeletonLine /> : <b>{toEnglishDigits(String(total))}</b>}</div><div className="inbox-pagination"><button type="button" className="button button-outline" disabled={loading || page <= 1} onClick={() => { setSelectedIds([]); setPage((value) => Math.max(1, value - 1)); }}>السابق</button><span>صفحة {toEnglishDigits(String(page))} من {toEnglishDigits(String(totalPages))}</span><button type="button" className="button button-outline" disabled={loading || page >= totalPages} onClick={() => { setSelectedIds([]); setPage((value) => Math.min(totalPages, value + 1)); }}>التالي</button></div></section>

    {previewCase && <div className="case-preview-overlay"><section className="case-preview-modal" role="dialog" aria-modal="true" aria-labelledby="case-preview-title"><header className="case-preview-header"><button type="button" className="icon-button case-preview-close" aria-label="إغلاق المعاينة" onClick={closePreview}><X size={20} /></button><div><h2 id="case-preview-title">معاينة الحالة</h2><p dir="ltr">{toEnglishDigits(previewCase.case_number)}</p></div></header>{previewError && <p className="users-feedback users-error">{previewError}</p>}<div className="case-preview-layout">
      <section className="case-preview-details">{previewLoading ? <div className="case-detail-skeleton"><SkeletonLine wide /><SkeletonGrid /></div> : <><h3>بيانات الطلب</h3><div className="case-detail-grid">
        <Detail label="رقم الحالة" value={toEnglishDigits(previewCase.case_number)} ltr /><Detail label="نوع الحالة" value={caseTypeLabels[previewCase.case_type] ?? previewCase.case_type} /><Detail label="حالة الطلب" value={statusLabels[previewCase.status] ?? previewCase.status} />
        <Detail label="اسم صاحب الطلب" value={previewCase.requester_name} /><Detail label="رقم الهاتف" value={toEnglishDigits(previewCase.requester_phone)} ltr />
        {(previewCase.incoming_number || previewCase.incoming_books?.length) && <><Detail label="رقم الوارد" value={(previewCase.incoming_books ?? []).map((book) => toEnglishDigits(book.number)).join("، ") || toEnglishDigits(previewCase.incoming_number)} ltr /><Detail label="تاريخ الوارد" value={(previewCase.incoming_books ?? []).map((book) => formatDate(book.date)).join("، ") || formatDate(previewCase.incoming_date)} ltr /><Detail label="وقت الوارد" value={(previewCase.incoming_books ?? []).map((book) => book.time || "—").join("، ")} ltr /></>}
        {previewCase.case_type === "incoming_outgoing" && <>
        <Detail label="رقم الكتاب الصادر" value={(previewCase.outgoing_books ?? []).map((book) => toEnglishDigits(book.number)).join("، ") || toEnglishDigits(previewCase.outgoing_number)} ltr /><Detail label="تاريخ الكتاب الصادر" value={(previewCase.outgoing_books ?? []).map((book) => formatDate(book.date)).join("، ") || formatDate(previewCase.outgoing_date)} ltr /></>}
        <Detail label="موضوع الطلب" value={previewCase.subject || "—"} /><Detail label="مختصر عن الطلب" value={previewCase.request_summary || previewCase.request_details || "—"} /><Detail label="الجهة المعنية" value={previewCase.concerned_entity || "—"} />
        <Detail label="تاريخ التسجيل" value={new Intl.DateTimeFormat("en-GB", { dateStyle: "short", timeStyle: "short", numberingSystem: "latn" }).format(new Date(previewCase.created_at))} ltr />
      </div></>}</section>
      <section className="case-preview-files">{previewLoading ? <PreviewSkeleton /> : <div className="case-preview-file-list" ref={previewPaneRef} style={{ gridTemplateRows: `${attachmentsHeight}% 8px minmax(0, 1fr)` }}><div className="case-attachments-list"><h3>المرفقات</h3><div className="case-attachment-items">{previewCase.attachments.map((file) => <button type="button" key={file.id} className={`case-attachment-item ${activeAttachment?.id === file.id ? "case-attachment-selected" : ""}`} onClick={() => setActiveAttachment(file)}><FileText size={17} /><span className="case-attachment-copy"><b>{file.title}</b><small>{file.name} · {formatSize(file.size)}</small></span></button>)}</div></div><div className="case-preview-resizer" role="separator" aria-orientation="horizontal" aria-label="تغيير ارتفاع قائمة المرفقات" tabIndex={0} onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)} onPointerMove={resizeAttachments} onKeyDown={keyboardResize}><span /></div><div className="case-file-preview"><div className="case-file-preview-heading"><h3>{activeAttachment?.title ?? "معاينة المرفق"}</h3><div className="case-file-preview-actions"><button type="button" className="button button-outline" onClick={() => setZoomOpen(true)} disabled={!activeAttachment?.url}><Maximize2 size={15} /> تكبير</button><a className="button button-outline" href={activeAttachment?.download_url ?? activeAttachment?.url ?? undefined} download={activeAttachment?.name} aria-disabled={!activeAttachment?.url}><Download size={15} /> تحميل</a></div></div>{activeAttachment?.url ? <FileViewer file={activeAttachment} /> : <div className="case-file-preview-empty">{activeAttachment ? "تعذر إنشاء رابط معاينة لهذا المرفق." : "اختر مرفقاً من القائمة لمعاينته."}</div>}</div></div>}</section>
    </div></section></div>}
    {zoomOpen && activeAttachment?.url && <div className="case-zoom-overlay" role="dialog" aria-modal="true" aria-label={`معاينة مكبرة: ${activeAttachment.name}`}><header className="case-zoom-header"><button type="button" className="icon-button" onClick={() => setZoomOpen(false)} aria-label="إغلاق التكبير"><X size={20} /></button><span>{activeAttachment.name}</span><a className="button button-primary" href={activeAttachment.download_url ?? activeAttachment.url} download={activeAttachment.name}><Download size={15} /> تحميل</a></header><div className="case-zoom-content"><FileViewer file={activeAttachment} /></div></div>}
    {editLoading && <div className="modal-backdrop"><section className="panel case-edit-modal" role="status"><div className="case-modal-loading"><span className="skeleton-line skeleton-line-wide" /><span className="skeleton-card" /><span className="skeleton-card" /></div>جارٍ تحميل بيانات الحالة...</section></div>}
    {editCase && <div className="modal-backdrop"><section className="panel case-edit-modal case-edit-multi" role="dialog" aria-modal="true" aria-labelledby="case-edit-title"><header className="case-modal-heading"><div><h2 id="case-edit-title">تعديل بيانات الحالة</h2><p dir="ltr">{toEnglishDigits(editCase.case_number)}</p></div><button className="icon-button" type="button" onClick={() => { if (!modalBusy) setEditCase(null); }} aria-label="إغلاق التعديل" disabled={modalBusy}><X size={19} /></button></header><form onSubmit={saveCaseEdit}>{modalBusy && <div className="case-modal-loading"><span className="skeleton-line skeleton-line-wide" /><span className="skeleton-card" /></div>}<div className="users-form-grid"><label className="form-field"><span>اسم صاحب الطلب</span><input name="requester_name" required defaultValue={editCase.requester_name} /></label><label className="form-field"><span>رقم الهاتف</span><input name="requester_phone" required dir="ltr" defaultValue={editCase.requester_phone} onChange={(event) => { event.currentTarget.value = toEnglishDigits(event.currentTarget.value); }} /></label><label className="form-field"><span>موضوع الطلب</span><input name="subject" required maxLength={200} defaultValue={editCase.subject ?? ""} /></label><label className="form-field case-detail-edit-field"><span>مختصر عن الطلب</span><textarea name="request_summary" rows={3} required minLength={3} maxLength={1500} defaultValue={editCase.request_summary ?? editCase.request_details ?? ""} /></label></div><EditAttachmentList title="مرفقات الطلب" files={editCase.request_attachments ?? []} onChange={(files) => setEditCase({ ...editCase, request_attachments: files })} />{modalError && <p className="users-feedback users-error">{modalError}</p>}<footer className="case-modal-actions"><button className="button button-outline" type="button" onClick={() => setEditCase(null)} disabled={modalBusy}>إلغاء</button><button className="button button-primary" type="submit" disabled={modalBusy}>{modalBusy && <LoaderCircle className="spin" size={15} />}{modalBusy ? "جارٍ الحفظ..." : "حفظ التعديلات"}</button></footer></form></section></div>}
    {actionCase && <div className="modal-backdrop"><section className="panel case-action-modal" role="dialog" aria-modal="true" aria-labelledby="case-action-title"><header className="case-modal-heading"><div><h2 id="case-action-title">{rejectStep ? "تأكيد رفض الطلب" : "اتخاذ إجراء على الطلب"}</h2><p dir="ltr">{toEnglishDigits(actionCase.case_number)}</p></div><button className="icon-button" type="button" onClick={() => { if (!modalBusy) { setActionCase(null); setConfirmStep(false); setRejectStep(false); } }} aria-label="إغلاق الإجراءات" disabled={modalBusy}><X size={19} /></button></header>{modalBusy && <div className="case-modal-loading"><span className="skeleton-line skeleton-line-wide" /><span className="skeleton-card" /></div>}{confirmStep ? <><section className="case-incoming-book-box"><header><h3>كتاب الوارد</h3></header><div className="users-form-grid"><label className="form-field"><span>رقم الوارد <i>*</i></span><input value={incomingNumber} required inputMode="numeric" onChange={(event) => setIncomingNumber(toEnglishDigits(event.target.value))} disabled={modalBusy} /></label><label className="form-field"><span>تاريخ الوارد <i>*</i></span><input type="date" dir="ltr" lang="en" value={incomingDate} required onChange={(event) => setIncomingDate(event.target.value)} disabled={modalBusy} /></label><label className="form-field"><span>وقت الوارد <i>*</i></span><input type="time" dir="ltr" lang="en" value={incomingTime} required onChange={(event) => setIncomingTime(event.target.value)} disabled={modalBusy} /></label><div className="case-confirm-attachments"><span>مرفقات الكتاب <i>*</i></span><label className="case-file-picker" htmlFor="incoming-book-files"><Paperclip size={17} /><span>اختر ملفاً أو أكثر</span><input id="incoming-book-files" type="file" multiple accept="*/*" disabled={modalBusy} onChange={(event) => { const chosen = Array.from(event.currentTarget.files ?? []); if (chosen.length) setIncomingFiles((current) => [...current, ...chosen.map((file) => ({ key: crypto.randomUUID(), file }))]); event.currentTarget.value = ""; }} /></label>{incomingFiles.length > 0 && <ul className="case-multi-file-list">{incomingFiles.map((entry) => <li key={entry.key}><span>{entry.file.name}</span><button type="button" aria-label={`إزالة ${entry.file.name}`} disabled={modalBusy} onClick={() => setIncomingFiles((current) => current.filter((file) => file.key !== entry.key))}><Trash2 size={15} /></button></li>)}</ul>}</div></div></section><label className="case-action-comment"><span>ملاحظة (اختياري)</span><textarea rows={3} maxLength={2000} value={confirmNote} onChange={(event) => setConfirmNote(event.target.value)} placeholder="أضف ملاحظة لهذه المرحلة إن وجدت" disabled={modalBusy} /></label>{modalError && <p className="users-feedback users-error">{modalError}</p>}<p className="case-incoming-required-note">رقم الوارد والتاريخ والوقت ومرفق واحد على الأقل مطلوبة.</p><div className="case-action-buttons"><button className="button button-outline" type="button" onClick={() => { setConfirmStep(false); setModalError(""); }} disabled={modalBusy}>رجوع</button><button className="button button-primary" type="button" onClick={() => void applyCaseAction("confirm")} disabled={modalBusy || !toEnglishDigits(incomingNumber).replace(/\D/g, "") || !/^\d{4}-\d{2}-\d{2}$/.test(incomingDate) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(incomingTime) || incomingFiles.length === 0}>{modalBusy && <LoaderCircle className="spin" size={15} />}{modalBusy ? "جارٍ حفظ كتاب الوارد..." : "تأكيد الطلب"}</button></div></> : rejectStep ? <><p className="case-action-description">هل تريد رفض هذا الطلب ونقله إلى الأرشيف؟ يمكنك إضافة سبب الرفض اختيارياً.</p><label className="case-action-comment"><span>سبب الرفض (اختياري)</span><textarea rows={4} maxLength={2000} value={rejectReason} onChange={(event) => setRejectReason(event.target.value)} placeholder="اكتب سبب الرفض إن وجد" disabled={modalBusy} /></label>{modalError && <p className="users-feedback users-error">{modalError}</p>}<div className="case-action-buttons"><button className="button button-outline" type="button" onClick={() => { setRejectStep(false); setRejectReason(""); setModalError(""); }} disabled={modalBusy}>رجوع</button><button className="button button-outline case-reject-button" type="button" onClick={() => void applyCaseAction("reject")} disabled={modalBusy}>{modalBusy && <LoaderCircle className="spin" size={15} />}{modalBusy ? "جارٍ الرفض..." : "تأكيد الرفض"}</button></div></> : <><p className="case-action-description">اختر الإجراء المطلوب للطلب.</p>{modalError && <p className="users-feedback users-error">{modalError}</p>}<div className="case-action-buttons"><button className="button button-primary" type="button" onClick={() => void applyCaseAction("confirm")} disabled={modalBusy}>تأكيد الطلب</button><button className="button button-outline" type="button" onClick={() => void applyCaseAction("postpone")} disabled={modalBusy}>تأجيل</button><button className="button button-outline case-reject-button" type="button" onClick={() => { setRejectReason(""); setModalError(""); setRejectStep(true); }} disabled={modalBusy}>رفض الطلب</button></div></>}</section></div>}
  </div>;
}

const InboxCaseRow = memo(function InboxCaseRow({ item, rowNumber, selected, highlighted, onToggle }: { item: MailCase; rowNumber: number; selected: boolean; highlighted: boolean; onToggle: (id: string, checked: boolean) => void }) {
  return <tr data-case-id={item.id} className={highlighted ? "inbox-notification-highlight" : undefined}>
    <td className="inbox-row-number" dir="ltr">{toEnglishDigits(String(rowNumber))}</td>
    <td className="inbox-select-cell"><input type="checkbox" aria-label={`تحديد الحالة ${item.case_number}`} checked={selected} onChange={(event) => onToggle(item.id, event.target.checked)} /></td>
    <td className="mail-code" dir="ltr">{toEnglishDigits(item.case_number)}</td>
    <td className="users-name-cell">{item.requester_name}</td>
    <td>{item.subject || "—"}</td>
    <td>{item.concerned_entity || "—"}</td>
    <td><span className={`user-state ${["pending", "postponed"].includes(item.status) ? "user-state-inactive" : "user-state-active"}`}><i />{statusLabels[item.status] ?? item.status}</span></td>
  </tr>;
});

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

function EditAttachmentList({ title, files, onChange }: { title: string; files: CaseAttachment[]; onChange: (files: CaseAttachment[]) => void }) {
  function add(chosen: File[]) { onChange([...files, ...chosen.map((file) => ({ id: "", key: crypto.randomUUID(), title, name: file.name, mime_type: file.type || "application/octet-stream", size: file.size, url: null, download_url: null, file }))]); }
  return <section className="case-edit-attachments"><div className="case-subsection-title"><h3>{title}</h3><label className="button button-outline case-edit-add-files"><Plus size={14} /> إضافة مرفقات<input type="file" multiple accept="*/*" onChange={(event) => { add(Array.from(event.currentTarget.files ?? [])); event.currentTarget.value = ""; }} /></label></div>{files.length ? <ul className="case-multi-file-list">{files.map((file, index) => <li key={file.key ?? file.id ?? index}><span>{file.name}</span><button type="button" aria-label={`إزالة ${file.name}`} onClick={() => onChange(files.filter((_, fileIndex) => fileIndex !== index))}><Trash2 size={15} /></button></li>)}</ul> : <p className="case-edit-empty">لا توجد مرفقات.</p>}</section>;
}
