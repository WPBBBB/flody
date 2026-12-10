"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, FilePlus2, Filter, Paperclip, Search, Send, Trash2 } from "lucide-react";
import { toEnglishDigits } from "@/lib/number-format";
import { uploadCaseFiles } from "@/lib/supabase/case-uploads";
import { CaseReceipt, type CaseReceiptData } from "@/components/case-receipt";
import { UsersManagement } from "@/components/users-management";
import { InboxPage } from "@/components/inbox-page";
import { CaseQueryPage } from "@/components/case-query-page";
import { OfficeMailPage } from "@/components/office-mail-page";
import { AccountManagement } from "@/components/account-management";
import { ReportsPage } from "@/components/reports-page";
import { BackupSettings } from "@/components/backup-settings";
import { AppearanceSettings } from "@/components/appearance-settings";
import { WhatsAppSettings } from "@/components/whatsapp-settings";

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
  "follow-up": { title: "بريد المتابعة", description: "متابعة الحالات التي تم تأكيدها وبدأ العمل عليها." },
  reports: { title: "التقارير", description: "ملخصات حركة البريد والإنجاز خلال الفترات المحددة." },
  search: { title: "استعلام عن الحالات", description: "استعرض الحالات المكتملة والمرفوضة والمؤجلة وتفاصيل مراحل العمل." },
};

const settingsTabs = [
  { id: "appearance", label: "المظهر" },
  { id: "users", label: "المستخدمين" },
  { id: "backup", label: "النسخ الاحتياطي" },
  { id: "account", label: "إدارة الحساب" },
];

type CaseFileDraft = { key: string; file: File };

export default function SectionPage() {
  const params = useParams<{ section: string }>();
  const section = params.section;
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [caseReceipt, setCaseReceipt] = useState<CaseReceiptData | null>(null);
  const [requestFiles, setRequestFiles] = useState<CaseFileDraft[]>([]);
  const [activeSettingsTab, setActiveSettingsTab] = useState("appearance");
  const [isSystemAdmin, setIsSystemAdmin] = useState(false);
  const sectionData = sections[section] ?? { title: "البريد", description: "إدارة ومتابعة المراسلات الرسمية." };
  const filtered = useMemo(() => mail.filter((item) => `${item.code} ${item.title} ${item.from} ${item.status}`.includes(query.trim())), [query]);

  useEffect(() => {
    if (section !== "settings") return;
    fetch("/api/auth/me", { cache: "no-store" }).then((response) => response.json()).then((result) => setIsSystemAdmin(result.user?.role === "admin")).catch(() => setIsSystemAdmin(false));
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
      setSaving(true); setFormError(""); setNotice("");
      try {
        const source = new FormData(formElement);
        const uploadedFiles = await uploadCaseFiles(requestFiles);
        const payload = {
          requester_name: String(source.get("requester_name") ?? ""),
          requester_phone: String(source.get("requester_phone") ?? ""),
          subject: String(source.get("subject") ?? ""),
          request_summary: String(source.get("request_summary") ?? ""),
          request_attachments: requestFiles.map(({ key }) => uploadedFiles.get(key)),
        };
        const body = new FormData();
        body.set("payload", JSON.stringify(payload));
        const response = await fetch("/api/cases", { method: "POST", body });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "تعذر تسجيل الحالة.");
        setCaseReceipt({ id: result.case.id, caseNumber: result.case.case_number, requesterName: result.case.requester_name, subject: result.case.subject, summary: result.case.request_summary });
        formElement.reset();
        setRequestFiles([]);
      } catch (error) {
        setFormError(error instanceof Error ? error.message : "تعذر الاتصال بالخادم.");
      } finally { setSaving(false); }
    }

    return <div className="section-page">{caseReceipt ? <section className="panel case-submit-success"><CaseReceipt data={caseReceipt} onContinue={() => setCaseReceipt(null)} /></section> : <><div className="page-title-row"><div><h1>إنشاء حالة جديدة</h1></div><Link href="/dashboard" className="back-link"><ArrowLeft size={15} /> العودة للرئيسية</Link></div><form className="panel book-form case-form" onSubmit={submitBook}>{saving && <div className="case-saving-skeleton" role="status"><span className="skeleton-line skeleton-line-wide" /><span className="skeleton-card" /><span className="skeleton-line" />جارٍ تسجيل الحالة...</div>}
      <div className="form-section-heading"><span className="form-section-icon"><FilePlus2 size={18} /></span><div><h2>بيانات الحالة</h2></div></div>
      <div className="form-grid"><div className="form-field"><label htmlFor="requester-name">اسم صاحب الطلب <i>*</i></label><input id="requester-name" name="requester_name" required autoComplete="name" /></div><div className="form-field"><label htmlFor="requester-phone">رقم الهاتف <i>*</i></label><input id="requester-phone" name="requester_phone" type="tel" dir="ltr" inputMode="tel" required onChange={(event) => { event.currentTarget.value = toEnglishDigits(event.currentTarget.value); }} /></div><div className="form-field form-field-full"><label htmlFor="request-subject">موضوع الطلب <i>*</i></label><input id="request-subject" name="subject" required maxLength={200} /></div><div className="form-field form-field-full"><label htmlFor="request-summary">مختصر عن الطلب <i>*</i></label><textarea id="request-summary" name="request_summary" rows={3} required minLength={3} maxLength={1500} placeholder="اكتب ملخصاً واضحاً عن الطلب" /></div><div className="form-field form-field-full"><AttachmentPicker id="request-files" label="مرفقات الطلب" files={requestFiles} onAdd={(files) => setRequestFiles((current) => [...current, ...files.map((file) => ({ key: crypto.randomUUID(), file }))])} onRemove={(key) => setRequestFiles((current) => current.filter((file) => file.key !== key))} /></div></div>
      {notice && <p className="success-message case-result" role="status">{notice}</p>}{formError && <p className="users-feedback users-error" role="alert">{formError}</p>}
      <div className="form-actions"><button className="button button-primary" type="submit" disabled={saving}>{saving && <span className="loading-spinner" />}{saving ? "جارٍ تسجيل الحالة..." : <><Send size={16} /> حفظ</>}</button><button className="button button-outline" type="reset" disabled={saving} onClick={() => { setNotice(""); setFormError(""); }}>إلغاء</button></div>
    </form></>}</div>;
  }

  if (section === "settings") { const visibleSettingsTabs = isSystemAdmin ? [...settingsTabs, { id: "whatsapp", label: "إعدادات الواتساب" }] : settingsTabs; return <div className="section-page settings-page"><div className="settings-tabs" role="tablist" aria-label="إعدادات النظام">{visibleSettingsTabs.map((tab) => <button key={tab.id} id={`settings-tab-${tab.id}`} className={`settings-tab ${activeSettingsTab === tab.id ? "settings-tab-active" : ""}`} type="button" role="tab" aria-selected={activeSettingsTab === tab.id} aria-controls="settings-tab-panel" onClick={() => setActiveSettingsTab(tab.id)}>{tab.label}</button>)}</div><div id="settings-tab-panel" className="settings-tab-panel" role="tabpanel" aria-labelledby={`settings-tab-${activeSettingsTab}`} data-active-tab={activeSettingsTab}>{activeSettingsTab === "appearance" && <AppearanceSettings />}{activeSettingsTab === "users" && <UsersManagement />}{activeSettingsTab === "backup" && <BackupSettings />}{activeSettingsTab === "account" && <AccountManagement />}{activeSettingsTab === "whatsapp" && isSystemAdmin && <WhatsAppSettings />}</div></div>; }

  if (section === "inbox") return <InboxPage />;
  if (section === "search") return <CaseQueryPage />;
  if (section === "office-mail") return <OfficeMailPage />;
  if (section === "follow-up") return <OfficeMailPage followUp />;

  if (section === "reports") return <ReportsPage />;

  return <div className="section-page"><div className="page-title-row"><div><div className="eyebrow"><span className="eyebrow-dot" /> إدارة المراسلات</div><h1>{sectionData.title}</h1><p>{sectionData.description}</p></div><Link href="/dashboard/create" className="button button-primary"><FilePlus2 size={16} /> إنشاء كتاب جديد</Link></div><section className="panel mail-list-panel"><div className="mail-list-toolbar"><div className="list-count">{`جميع المراسلات · ${filtered.length} كتب`}</div><div className="mail-list-actions"><label className="search-field"><Search size={17} /><input aria-label="بحث في الكتب" placeholder="ابحث برقم الكتاب أو الموضوع..." value={query} onChange={(event) => setQuery(event.target.value)} /></label><button className="button button-outline filter-button" onClick={() => setNotice("تصفية البريد ستكون متاحة عند ربط بيانات النظام.")}><Filter size={16} /> تصفية</button></div></div>{notice && <p className="success-message" role="status">{notice}</p>}<div className="table-scroll"><table className="mail-table section-mail-table"><thead><tr><th>رقم الكتاب</th><th>الموضوع</th><th>الجهة</th><th>التاريخ</th><th>الحالة</th></tr></thead><tbody>{filtered.map((item) => <tr key={item.code}><td className="mail-code">{item.code}</td><td className="mail-subject">{item.title}</td><td>{item.from}</td><td className="mail-date">{item.date}</td><td><span className={`status-pill status-${item.tone}`}><i />{item.status}</span></td></tr>)}</tbody></table></div>{filtered.length === 0 && <div className="empty-state"><Search size={23} /><b>لا توجد نتائج مطابقة</b><span>جرّب البحث بكلمات أخرى أو رقم كتاب مختلف.</span></div>}<div className="list-footnote"><span className="demo-indicator" /> بيانات تجريبية لمعاينة الواجهة</div></section></div>;
}

function AttachmentPicker({ id, label, files, onAdd, onRemove }: { id: string; label: string; files: CaseFileDraft[]; onAdd: (files: File[]) => void; onRemove: (key: string) => void }) {
  return <div className="case-multi-attachment"><label htmlFor={id}>{label} <i>*</i></label><label className="case-file-picker" htmlFor={id}><Paperclip size={17} /><span>اختر ملفاً أو أكثر</span><input id={id} type="file" multiple accept="*/*" onChange={(event) => { const chosen = Array.from(event.currentTarget.files ?? []); if (chosen.length) onAdd(chosen); event.currentTarget.value = ""; }} /></label><small className="case-file-note">تُعرض الملفات في قائمة ويمكن إزالة أي ملف قبل الحفظ.</small>{files.length > 0 && <ul className="case-multi-file-list">{files.map((entry) => <li key={entry.key}><span>{entry.file.name}</span><button type="button" aria-label={`إزالة ${entry.file.name}`} onClick={() => onRemove(entry.key)}><Trash2 size={15} /></button></li>)}</ul>}</div>;
}
