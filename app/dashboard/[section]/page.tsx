"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Download, FilePlus2, Filter, Paperclip, Search, Send, Trash2 } from "lucide-react";
import { toEnglishDigits } from "@/lib/number-format";
import { uploadCaseFiles } from "@/lib/supabase/case-uploads";
import { UsersManagement } from "@/components/users-management";
import { InboxPage } from "@/components/inbox-page";
import { AccountManagement } from "@/components/account-management";

const mail = [
  { code: "و/0876", title: "تأكيد استلام كتاب رسمي", from: "مكتب المدير", date: "1 كانون الأول 2026", status: "مكتمل", tone: "green" },
  { code: "ص/1245", title: "طلب تجهيز مواد لوجستية", from: "مديرية الإمداد والتجهيز", date: "1 كانون الأول 2026", status: "قيد الإجراء", tone: "amber" },
  { code: "ص/1244", title: "دعوة لحضور الاجتماع التنسيقي", from: "هيئة العمليات", date: "30 تشرين الثاني 2026", status: "بانتظار الرد", tone: "violet" },
  { code: "و/0875", title: "تحديث بيانات تشكيل", from: "مديرية الموارد البشرية", date: "30 تشرين الثاني 2026", status: "تمت الإحالة", tone: "blue" },
  { code: "و/0874", title: "مفاتحة بشأن تخصيص مركبات", from: "مديرية النقل", date: "29 تشرين الثاني 2026", status: "قيد الإجراء", tone: "amber" },
];

const sections: Record<string, { title: string; description: string }> = {
  inbox: { title: "البريد الوارد", description: "استعرض الكتب الواردة وسجّل إجراءات الإحالة والمتابعة." },
  "director-mail": { title: "بريد المدير", description: "متابعة الكتب المحالة إلى مكتب المدير وما يتطلب اعتماده." },
  "office-mail": { title: "بريد المكتب", description: "إدارة الكتب والمخاطبات الخاصة بمكتب المديرية." },
  reports: { title: "التقارير", description: "ملخصات حركة البريد والإنجاز خلال الفترات المحددة." },
  search: { title: "استعلام عن كتاب", description: "ابحث برقم الكتاب أو موضوعه أو الجهة المرتبطة به." },
};

const settingsTabs = [
  { id: "appearance", label: "المظهر" },
  { id: "users", label: "المستخدمين" },
  { id: "backup", label: "النسخ الاحتياطي" },
  { id: "account", label: "إدارة الحساب" },
];

type CaseFileDraft = { key: string; file: File };
type CaseBookDraft = { key: string; number: string; date: string; files: CaseFileDraft[] };

export default function SectionPage() {
  const params = useParams<{ section: string }>();
  const section = params.section;
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [requestFiles, setRequestFiles] = useState<CaseFileDraft[]>([]);
  const [incomingBooks, setIncomingBooks] = useState<CaseBookDraft[]>([{ key: "incoming-initial", number: "", date: "", files: [] }]);
  const [outgoingBooks, setOutgoingBooks] = useState<CaseBookDraft[]>([{ key: "outgoing-initial", number: "", date: "", files: [] }]);
  const [activeSettingsTab, setActiveSettingsTab] = useState("appearance");
  const sectionData = sections[section] ?? { title: "البريد", description: "إدارة ومتابعة المراسلات الرسمية." };
  const filtered = useMemo(() => mail.filter((item) => `${item.code} ${item.title} ${item.from} ${item.status}`.includes(query.trim())), [query]);

  useEffect(() => {
    if (section !== "settings") return;
    if (window.sessionStorage.getItem("flody-settings-tab") === "account") {
      window.sessionStorage.removeItem("flody-settings-tab");
      setActiveSettingsTab("account");
    }
  }, [section]);

  if (section === "create") {
    async function submitBook(event: FormEvent<HTMLFormElement>) {
      event.preventDefault();
      const formElement = event.currentTarget;
      if (!requestFiles.length) { setFormError("أرفق ملفاً واحداً على الأقل للطلب."); return; }
      if (incomingBooks.some((book) => !book.number.trim() || !book.date || !book.files.length) || outgoingBooks.some((book) => !book.number.trim() || !book.date || !book.files.length)) {
        setFormError("أكمل بيانات كل كتاب وأرفق ملفاً واحداً على الأقل لكل كتاب."); return;
      }
      setSaving(true); setFormError(""); setNotice("");
      try {
        const source = new FormData(formElement);
        const uploadedFiles = await uploadCaseFiles([...requestFiles, ...incomingBooks.flatMap((book) => book.files), ...outgoingBooks.flatMap((book) => book.files)]);
        const payload = {
          requester_name: String(source.get("requester_name") ?? ""),
          requester_phone: String(source.get("requester_phone") ?? ""),
          request_details: String(source.get("request_details") ?? ""),
          request_attachments: requestFiles.map(({ key }) => uploadedFiles.get(key)),
          incoming_books: incomingBooks.map((book) => ({ number: book.number, date: book.date, attachments: book.files.map(({ key }) => uploadedFiles.get(key)) })),
          outgoing_books: outgoingBooks.map((book) => ({ number: book.number, date: book.date, attachments: book.files.map(({ key }) => uploadedFiles.get(key)) })),
        };
        const body = new FormData();
        body.set("payload", JSON.stringify(payload));
        const response = await fetch("/api/cases", { method: "POST", body });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "تعذر تسجيل الحالة.");
        setNotice(`تم تسجيل الحالة ${result.case.case_number}`);
        formElement.reset();
        setRequestFiles([]);
        setIncomingBooks([{ key: "incoming-initial", number: "", date: "", files: [] }]);
        setOutgoingBooks([{ key: "outgoing-initial", number: "", date: "", files: [] }]);
      } catch (error) {
        setFormError(error instanceof Error ? error.message : "تعذر الاتصال بالخادم.");
      } finally { setSaving(false); }
    }

    return <div className="section-page"><div className="page-title-row"><div><h1>إنشاء حالة جديدة</h1></div><Link href="/dashboard" className="back-link"><ArrowLeft size={15} /> العودة للرئيسية</Link></div><form className="panel book-form case-form" onSubmit={submitBook}>{saving && <div className="case-saving-skeleton" role="status"><span className="skeleton-line skeleton-line-wide" /><span className="skeleton-card" /><span className="skeleton-line" />جارٍ تسجيل الحالة...</div>}
      <div className="form-section-heading"><span className="form-section-icon"><FilePlus2 size={18} /></span><div><h2>بيانات الحالة</h2></div></div>
      <div className="form-grid"><div className="form-field"><label htmlFor="requester-name">اسم صاحب الطلب <i>*</i></label><input id="requester-name" name="requester_name" required autoComplete="name" /></div><div className="form-field"><label htmlFor="requester-phone">رقم الهاتف <i>*</i></label><input id="requester-phone" name="requester_phone" type="tel" dir="ltr" inputMode="tel" required onChange={(event) => { event.currentTarget.value = toEnglishDigits(event.currentTarget.value); }} /></div><div className="form-field form-field-full"><label htmlFor="request-details">تفاصيل الطلب</label><textarea id="request-details" name="request_details" rows={3} /></div><div className="form-field form-field-full"><AttachmentPicker id="request-files" label="مرفقات الطلب" files={requestFiles} onAdd={(files) => setRequestFiles((current) => [...current, ...files.map((file) => ({ key: crypto.randomUUID(), file }))])} onRemove={(key) => setRequestFiles((current) => current.filter((file) => file.key !== key))} /></div></div>
      <CaseBooksList title="الكتاب الوارد" books={incomingBooks} onChange={setIncomingBooks} />
      <CaseBooksList title="الكتاب الصادر" books={outgoingBooks} onChange={setOutgoingBooks} />
      {notice && <p className="success-message case-result" role="status">{notice}</p>}{formError && <p className="users-feedback users-error" role="alert">{formError}</p>}
      <div className="form-actions"><button className="button button-primary" type="submit" disabled={saving}>{saving && <span className="loading-spinner" />}{saving ? "جارٍ تسجيل الحالة..." : <><Send size={16} /> حفظ</>}</button><button className="button button-outline" type="reset" disabled={saving} onClick={() => { setNotice(""); setFormError(""); }}>إلغاء</button></div>
    </form></div>;
  }

  if (section === "settings") return <div className="section-page settings-page"><div className="settings-tabs" role="tablist" aria-label="إعدادات النظام">{settingsTabs.map((tab) => <button key={tab.id} id={`settings-tab-${tab.id}`} className={`settings-tab ${activeSettingsTab === tab.id ? "settings-tab-active" : ""}`} type="button" role="tab" aria-selected={activeSettingsTab === tab.id} aria-controls="settings-tab-panel" onClick={() => setActiveSettingsTab(tab.id)}>{tab.label}</button>)}</div><div id="settings-tab-panel" className="settings-tab-panel" role="tabpanel" aria-labelledby={`settings-tab-${activeSettingsTab}`} data-active-tab={activeSettingsTab}>{activeSettingsTab === "users" && <UsersManagement />}{activeSettingsTab === "account" && <AccountManagement />}</div></div>;

  if (section === "inbox") return <InboxPage />;

  if (section === "reports") return <div className="section-page"><div className="page-title-row"><div><div className="eyebrow"><span className="eyebrow-dot" /> مؤشرات الأداء</div><h1>{sectionData.title}</h1><p>{sectionData.description}</p></div><button className="button button-outline" onClick={() => setNotice("ستتاح خيارات تصدير التقرير بعد ربط مصدر البيانات.")}><Download size={16} /> تصدير التقرير</button></div>{notice && <p className="success-message" role="status">{notice}</p>}<div className="report-stats"><div className="panel report-card"><span>البريد الوارد</span><b>248</b><small>كتاباً هذا الشهر</small><div className="report-bar"><i style={{ width: "78%" }} /></div></div><div className="panel report-card"><span>البريد الصادر</span><b>186</b><small>كتاباً هذا الشهر</small><div className="report-bar report-bar-blue"><i style={{ width: "64%" }} /></div></div><div className="panel report-card"><span>نسبة الإنجاز</span><b>94٪</b><small>من الكتب المسجلة</small><div className="report-bar report-bar-violet"><i style={{ width: "94%" }} /></div></div></div><div className="panel report-detail"><h2>حركة البريد حسب حالة الإجراء</h2><div className="report-row"><span>مكتمل</span><div className="report-bar"><i style={{ width: "78%" }} /></div><b>126</b></div><div className="report-row"><span>قيد الإجراء</span><div className="report-bar report-bar-blue"><i style={{ width: "38%" }} /></div><b>61</b></div><div className="report-row"><span>بانتظار الرد</span><div className="report-bar report-bar-violet"><i style={{ width: "24%" }} /></div><b>37</b></div></div><p className="demo-form-note">الأرقام المعروضة بيانات توضيحية للتصميم.</p></div>;

  const isSearch = section === "search";
  return <div className="section-page"><div className="page-title-row"><div><div className="eyebrow"><span className="eyebrow-dot" /> إدارة المراسلات</div><h1>{sectionData.title}</h1><p>{sectionData.description}</p></div>{!isSearch && <Link href="/dashboard/create" className="button button-primary"><FilePlus2 size={16} /> إنشاء كتاب جديد</Link>}</div><section className="panel mail-list-panel"><div className="mail-list-toolbar"><div className="list-count">{isSearch ? "اكتب في حقل البحث لعرض النتائج" : `جميع المراسلات · ${filtered.length} كتب`}</div><div className="mail-list-actions"><label className="search-field"><Search size={17} /><input aria-label="بحث في الكتب" placeholder="ابحث برقم الكتاب أو الموضوع..." value={query} onChange={(event) => setQuery(event.target.value)} /></label><button className="button button-outline filter-button" onClick={() => setNotice("تصفية البريد ستكون متاحة عند ربط بيانات النظام.")}><Filter size={16} /> تصفية</button></div></div>{notice && <p className="success-message" role="status">{notice}</p>}<div className="table-scroll"><table className="mail-table section-mail-table"><thead><tr><th>رقم الكتاب</th><th>الموضوع</th><th>الجهة</th><th>التاريخ</th><th>الحالة</th></tr></thead><tbody>{filtered.map((item) => <tr key={item.code}><td className="mail-code">{item.code}</td><td className="mail-subject">{item.title}</td><td>{item.from}</td><td className="mail-date">{item.date}</td><td><span className={`status-pill status-${item.tone}`}><i />{item.status}</span></td></tr>)}</tbody></table></div>{filtered.length === 0 && <div className="empty-state"><Search size={23} /><b>لا توجد نتائج مطابقة</b><span>جرّب البحث بكلمات أخرى أو رقم كتاب مختلف.</span></div>}<div className="list-footnote"><span className="demo-indicator" /> بيانات تجريبية لمعاينة الواجهة</div></section></div>;
}

function AttachmentPicker({ id, label, files, onAdd, onRemove }: { id: string; label: string; files: CaseFileDraft[]; onAdd: (files: File[]) => void; onRemove: (key: string) => void }) {
  return <div className="case-multi-attachment"><label htmlFor={id}>{label} <i>*</i></label><label className="case-file-picker" htmlFor={id}><Paperclip size={17} /><span>اختر ملفاً أو أكثر</span><input id={id} type="file" multiple accept="*/*" onChange={(event) => { const chosen = Array.from(event.currentTarget.files ?? []); if (chosen.length) onAdd(chosen); event.currentTarget.value = ""; }} /></label><small className="case-file-note">تُعرض الملفات في قائمة ويمكن إزالة أي ملف قبل الحفظ.</small>{files.length > 0 && <ul className="case-multi-file-list">{files.map((entry) => <li key={entry.key}><span>{entry.file.name}</span><button type="button" aria-label={`إزالة ${entry.file.name}`} onClick={() => onRemove(entry.key)}><Trash2 size={15} /></button></li>)}</ul>}</div>;
}

function CaseBooksList({ title, books, onChange }: { title: string; books: CaseBookDraft[]; onChange: (books: CaseBookDraft[]) => void }) {
  const rowTitle = title === "الكتاب الوارد" ? "الكتاب الوارد" : "الكتاب الصادر";
  function patchBook(key: string, patch: Partial<CaseBookDraft>) { onChange(books.map((book) => book.key === key ? { ...book, ...patch } : book)); }
  const book = books[0];
  return <section className="case-books-section"><div className="case-subsection-title"><h2>{title}</h2></div>{book && <div className="case-books-list"><article className="case-book-row" key={book.key}><header><b>{rowTitle}</b></header><div className="form-grid"><div className="form-field"><label htmlFor={`${book.key}-number`}>رقم الكتاب <i>*</i></label><input id={`${book.key}-number`} required inputMode="numeric" value={book.number} onChange={(event) => patchBook(book.key, { number: toEnglishDigits(event.target.value) })} /></div><div className="form-field"><label htmlFor={`${book.key}-date`}>التاريخ <i>*</i></label><input id={`${book.key}-date`} type="date" lang="en" dir="ltr" required value={book.date} onChange={(event) => patchBook(book.key, { date: event.target.value })} /></div><div className="form-field form-field-full"><AttachmentPicker id={`${book.key}-attachments`} label="مرفقات الكتاب" files={book.files} onAdd={(files) => patchBook(book.key, { files: [...book.files, ...files.map((file) => ({ key: crypto.randomUUID(), file }))] })} onRemove={(fileKey) => patchBook(book.key, { files: book.files.filter((file) => file.key !== fileKey) })} /></div></div></article></div>}</section>;
}
