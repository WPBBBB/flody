"use client";

import { ChangeEvent, DragEvent, FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { Download, FileJson2, LoaderCircle, Pencil, Plus, Search, Trash2, Upload, X } from "lucide-react";
import { toEnglishDigits } from "@/lib/number-format";

type UserRecord = { id: string; full_name: string; username: string; phone: string; role: string; is_active: boolean; created_at: string };
type UserForm = { full_name: string; username: string; phone: string; role: string; is_active: boolean; password: string; password_confirmation: string };
const emptyForm: UserForm = { full_name: "", username: "", phone: "", role: "data_entry", is_active: true, password: "", password_confirmation: "" };
const roleNames: Record<string, string> = { admin: "مدير النظام", office_manager: "مدير مكتب", data_entry: "مدخل بيانات", follower: "متابع" };

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "numeric", year: "numeric", numberingSystem: "latn" }).format(new Date(value));
}

export function UsersManagement() {
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [selected, setSelected] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [modal, setModal] = useState<"add" | "edit" | "import" | null>(null);
  const [editing, setEditing] = useState<UserRecord | null>(null);
  const [form, setForm] = useState<UserForm>(emptyForm);
  const fileRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const loadUsers = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const params = new URLSearchParams({ page: String(page), q: debouncedQuery });
      const response = await fetch(`/api/admin/users?${params}`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "تعذر تحميل المستخدمين.");
      setUsers(result.users ?? []); setTotal(result.total ?? 0); setTotalPages(result.totalPages ?? 1);
    } catch (e) { setError(e instanceof Error ? e.message : "تعذر الاتصال بالخادم."); }
    finally { setLoading(false); }
  }, [page, debouncedQuery]);

  useEffect(() => { const timer = window.setTimeout(() => { setPage(1); setDebouncedQuery(query); }, 250); return () => window.clearTimeout(timer); }, [query]);
  useEffect(() => { void loadUsers(); }, [loadUsers]);
  const allVisibleSelected = users.length > 0 && users.every((user) => selected.includes(user.id));

  function openAdd() { setEditing(null); setForm(emptyForm); setMessage(""); setError(""); setModal("add"); }
  function openEdit(user: UserRecord) { setEditing(user); setForm({ ...emptyForm, full_name: user.full_name, username: user.username, phone: user.phone, role: user.role, is_active: user.is_active }); setMessage(""); setError(""); setModal("edit"); }
  function editSelected() { if (selected.length !== 1) { setError("حدد مستخدماً واحداً فقط للتعديل."); return; } const user = users.find((item) => item.id === selected[0]); if (user) openEdit(user); }
  function closeModal() { if (!busy) setModal(null); }

  async function submitUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setMessage("");
    try {
      const payload = { ...form, full_name: form.full_name.trim(), username: toEnglishDigits(form.username.trim()), phone: toEnglishDigits(form.phone.trim()), ...(editing ? { id: editing.id } : {}) };
      const response = await fetch("/api/admin/users", { method: editing ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "تعذرت العملية.");
      setMessage(editing ? "تم تحديث بيانات المستخدم." : "تمت إضافة المستخدم.");
      await loadUsers(); setSelected([]); setModal(null);
    } catch (e) { setError(e instanceof Error ? e.message : "تعذر الاتصال بالخادم."); }
    finally { setBusy(false); }
  }

  async function deleteSelected() {
    if (!selected.length) { setError("حدد مستخدماً واحداً على الأقل للحذف."); return; }
    if (!window.confirm(`هل تريد حذف ${selected.length} مستخدم؟`)) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/admin/users", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: selected }) });
      const result = await response.json(); if (!response.ok) throw new Error(result.error ?? "تعذر حذف المستخدمين.");
      setMessage(`تم حذف ${result.deleted} مستخدم.`); setSelected([]); await loadUsers();
    } catch (e) { setError(e instanceof Error ? e.message : "تعذر الاتصال بالخادم."); }
    finally { setBusy(false); }
  }

  async function exportUsers() {
    setExporting(true); setError("");
    try {
      const response = await fetch("/api/admin/users/export", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "تعذر تصدير بيانات المستخدمين.");
      const blob = new Blob([JSON.stringify(result.users ?? [], null, 2)], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob); const anchor = document.createElement("a"); anchor.href = url; anchor.download = "flody-users.json"; anchor.click(); URL.revokeObjectURL(url);
      setMessage("تم تصدير بيانات المستخدمين إلى ملف JSON.");
    } catch (e) { setError(e instanceof Error ? e.message : "تعذر الاتصال بالخادم."); }
    finally { setExporting(false); }
  }

  async function importFile(file?: File) {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".json")) { setError("اختر ملف JSON فقط."); return; }
    setBusy(true); setError(""); setMessage("");
    try {
      const contents = JSON.parse(await file.text());
      const records = Array.isArray(contents) ? contents : contents.users;
      if (!Array.isArray(records) || !records.length) throw new Error("الملف لا يحتوي على قائمة مستخدمين.");
      const response = await fetch("/api/admin/users/import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ users: records }) });
      const result = await response.json(); if (!response.ok) throw new Error(result.error ?? "تعذر استيراد الملف.");
      const details = result.errors?.length ? ` تعذر استيراد ${result.errors.length} سجل.` : "";
      setMessage(`أضيف ${result.created} وتم تحديث ${result.updated ?? 0} مستخدم.${details}`); await loadUsers(); setSelected([]); setModal(null);
    } catch (e) { setError(e instanceof Error ? e.message : "تعذرت قراءة الملف."); }
    finally { setBusy(false); if (fileRef.current) fileRef.current.value = ""; }
  }

  function onFileChange(event: ChangeEvent<HTMLInputElement>) { void importFile(event.target.files?.[0]); }
  function onDrop(event: DragEvent<HTMLDivElement>) { event.preventDefault(); setDragging(false); void importFile(event.dataTransfer.files[0]); }

  return <section className="users-management">
    <div className="users-toolbar panel"><div className="users-actions">
      <button className="button button-primary" type="button" onClick={openAdd}><Plus size={15} /> إضافة</button>
      <button className="button button-outline" type="button" onClick={editSelected}><Pencil size={15} /> تعديل</button>
      <button className="button button-outline users-delete-button" type="button" onClick={() => void deleteSelected()} disabled={busy}><Trash2 size={15} /> حذف</button>
      <button className="button button-outline" type="button" onClick={() => void exportUsers()} disabled={exporting}>{exporting && <LoaderCircle className="spin" size={15} />}<Download size={15} /> تصدير</button>
      <button className="button button-outline" type="button" onClick={() => { setError(""); setMessage(""); setModal("import"); }}><Upload size={15} /> استيراد بيانات</button>
    </div><div className="users-search-row"><label htmlFor="users-search">كلمة البحث:</label><label className="search-field users-search"><Search size={16} /><input id="users-search" value={query} onChange={(event) => { setQuery(toEnglishDigits(event.target.value)); setSelected([]); }} placeholder="ابحث بالاسم أو اسم المستخدم أو الصلاحية" /></label></div></div>
    {message && <p className="users-feedback users-success" role="status">{message}</p>}{error && <p className="users-feedback users-error" role="alert">{error}</p>}
    <div className="panel users-table-panel"><div className="table-scroll"><table className="mail-table section-mail-table users-table"><thead><tr><th><input aria-label="تحديد جميع المستخدمين الظاهرين" type="checkbox" checked={allVisibleSelected} onChange={(event) => setSelected(event.target.checked ? [...new Set([...selected, ...users.map((user) => user.id)])] : selected.filter((id) => !users.some((user) => user.id === id)))} /></th><th>الاسم الكامل</th><th>الصلاحية</th><th>حالة المستخدم</th><th>تاريخ الإضافة</th></tr></thead><tbody>
      {loading || busy || exporting ? Array.from({ length: 20 }, (_, index) => <tr key={`user-skeleton-${index}`} className="skeleton-table-row"><td><span className="skeleton-circle" /></td><td><span className="skeleton-line" /></td><td><span className="skeleton-line" /></td><td><span className="skeleton-line" /></td><td><span className="skeleton-line" /></td></tr>) : users.map((user) => <tr key={user.id} onDoubleClick={() => openEdit(user)}><td><input aria-label={`تحديد ${user.full_name}`} type="checkbox" checked={selected.includes(user.id)} onChange={(event) => setSelected((current) => event.target.checked ? [...current, user.id] : current.filter((id) => id !== user.id))} /></td><td className="users-name-cell">{user.full_name}<small>{user.username}</small></td><td>{roleNames[user.role] ?? user.role}</td><td><span className={`user-state ${user.is_active ? "user-state-active" : "user-state-inactive"}`}><i />{user.is_active ? "نشط" : "غير نشط"}</span></td><td dir="ltr">{formatDate(user.created_at)}</td></tr>)}
    </tbody></table></div>{!loading && !busy && !exporting && !users.length && <div className="users-empty">{error ? "" : "لا توجد بيانات مستخدمين مطابقة."}</div>}<div className="users-count">عدد المستخدمين: {loading || busy || exporting ? <span className="skeleton-line" /> : <b>{toEnglishDigits(String(total))}</b>}</div><div className="inbox-pagination"><button type="button" className="button button-outline" disabled={loading || busy || exporting || page <= 1} onClick={() => { setSelected([]); setPage((value) => Math.max(1, value - 1)); }}>السابق</button><span>صفحة {toEnglishDigits(String(page))} من {toEnglishDigits(String(totalPages))}</span><button type="button" className="button button-outline" disabled={loading || busy || exporting || page >= totalPages} onClick={() => { setSelected([]); setPage((value) => Math.min(totalPages, value + 1)); }}>التالي</button></div></div>

    {modal && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) closeModal(); }}><section className="users-modal panel" role="dialog" aria-modal="true" aria-labelledby="users-modal-title">
      <div className="users-modal-heading"><div><h2 id="users-modal-title">{modal === "add" ? "إضافة مستخدم" : modal === "edit" ? "تعديل بيانات المستخدم" : "استيراد بيانات المستخدمين"}</h2><p>{modal === "import" ? "اختر ملف JSON أو اسحبه إلى المساحة أدناه." : "أدخل بيانات المستخدم المطلوبة."}</p></div><button className="icon-button" onClick={closeModal} aria-label="إغلاق" disabled={busy}><X size={18} /></button></div>
      {busy && <div className="users-modal-loading" role="status"><span className="skeleton-line skeleton-line-wide" /><span className="skeleton-card" /></div>}
      {modal === "import" ? <div className={`import-dropzone ${dragging ? "import-dropzone-active" : ""}`} onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={onDrop}><FileJson2 size={30} /><b>اسحب ملف JSON وأفلته هنا</b><span>أو اختر ملفاً من جهازك</span><button className="button button-outline" type="button" onClick={() => fileRef.current?.click()} disabled={busy}>اختيار ملف</button><input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={onFileChange} /><small>يمكن استيراد الملف المُصدّر لتحديث السجلات الموجودة. أضف كلمة مرور لكل مستخدم جديد؛ لا تتضمن ملفات التصدير كلمات المرور.</small>{busy && <div className="users-loading"><LoaderCircle className="spin" size={19} /> جارٍ استيراد البيانات من الخادم...</div>}{error && <p className="users-feedback users-error">{error}</p>}</div> : <form className="users-form" onSubmit={submitUser}><div className="users-form-grid">
        <label className="form-field"><span>الاسم الكامل</span><input required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} /></label>
        <label className="form-field"><span>اسم المستخدم</span><input required value={form.username} onChange={(e) => setForm({ ...form, username: toEnglishDigits(e.target.value) })} /></label>
        <label className="form-field"><span>رقم الهاتف</span><input required dir="ltr" inputMode="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: toEnglishDigits(e.target.value) })} /></label>
        <label className="form-field"><span>الصلاحية</span><select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}><option value="admin">مدير النظام</option><option value="office_manager">مدير مكتب</option><option value="data_entry">مدخل بيانات</option><option value="follower">متابع</option></select></label>
        <label className="form-field"><span>كلمة المرور{editing && " (اختياري)"}</span><input required={!editing} minLength={6} type="password" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></label>
        <label className="form-field"><span>تأكيد كلمة المرور</span><input required={!editing || !!form.password} minLength={6} type="password" autoComplete="new-password" value={form.password_confirmation} onChange={(e) => setForm({ ...form, password_confirmation: e.target.value })} /></label>
      </div><label className="users-active-toggle"><input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} /> حالة المستخدم نشط</label>{error && <p className="users-feedback users-error">{error}</p>}<div className="users-modal-actions"><button className="button button-outline" type="button" onClick={closeModal} disabled={busy}>إلغاء</button><button className="button button-primary" type="submit" disabled={busy}>{busy && <LoaderCircle className="spin" size={15} />}{busy ? "جارٍ الحفظ..." : editing ? "حفظ التعديلات" : "إضافة المستخدم"}</button></div></form>}
    </section></div>}
  </section>;
}
