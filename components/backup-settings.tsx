"use client";

import { ChangeEvent, useEffect, useRef, useState } from "react";
import { ArchiveRestore, CalendarClock, Check, Cloud, FileCode2, HardDriveDownload, LoaderCircle, RotateCcw, Upload } from "lucide-react";

type Backup = { id: string; backup_type: "manual" | "automatic"; size_bytes: number; created_at: string };
type Modal = "backup" | "restore" | "confirm" | null;
type Progress = { value: number; label: string } | null;

async function readJson(response: Response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? "تعذر إكمال العملية.");
  return data;
}

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} بايت`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} كيلوبايت`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} ميغابايت`;
}

export function BackupSettings() {
  const fileInput = useRef<HTMLInputElement>(null);
  const [modal, setModal] = useState<Modal>(null);
  const [automatic, setAutomatic] = useState(false);
  const [settingsLoading, setSettingsLoading] = useState(true);
  const [toggleLoading, setToggleLoading] = useState(false);
  const [backups, setBackups] = useState<Backup[]>([]);
  const [selected, setSelected] = useState<Backup | null>(null);
  const [localFile, setLocalFile] = useState<File | null>(null);
  const [pendingKind, setPendingKind] = useState<"network" | "local" | null>(null);
  const [pendingBackup, setPendingBackup] = useState<Backup | null>(null);
  const [progress, setProgress] = useState<Progress>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    fetch("/api/admin/backups/settings", { cache: "no-store" }).then(readJson).then((result) => setAutomatic(result.automaticEnabled)).catch((reason) => setError(reason instanceof Error ? reason.message : "تعذر تحميل إعداد النسخ التلقائي.")).finally(() => setSettingsLoading(false));
  }, []);

  async function loadBackups() {
    setBusy(true); setError("");
    try { const result = await readJson(await fetch("/api/admin/backups", { cache: "no-store" })); setBackups(result.backups ?? []); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "تعذر تحميل قائمة النسخ."); }
    finally { setBusy(false); }
  }

  async function toggleAutomatic(event: ChangeEvent<HTMLInputElement>) {
    const next = event.currentTarget.checked;
    setToggleLoading(true); setError("");
    try { const result = await readJson(await fetch("/api/admin/backups/settings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ automaticEnabled: next }) })); setAutomatic(result.automaticEnabled); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "تعذر تحديث إعداد النسخ التلقائي."); }
    finally { setToggleLoading(false); }
  }

  async function downloadLocalBackup() {
    setBusy(true); setError(""); setProgress({ value: 8, label: "تجهيز نسخة مشفرة من بيانات النظام ومرفقاته..." });
    try {
      const response = await fetch("/api/admin/backups/local", { cache: "no-store" });
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error ?? "تعذر إنشاء النسخة المحلية.");
      setProgress({ value: 82, label: "اكتمل تجهيز الملف، جارٍ تنزيله..." });
      const blob = await response.blob();
      const url = URL.createObjectURL(blob); const anchor = document.createElement("a"); anchor.href = url; anchor.download = `flody-backup-${new Date().toISOString().slice(0, 10)}.fldy`; anchor.click(); URL.revokeObjectURL(url);
      setProgress({ value: 100, label: "اكتمل تنزيل النسخة المشفرة." });
    } catch (reason) { setError(reason instanceof Error ? reason.message : "تعذر تنزيل النسخة المحلية."); setProgress(null); }
    finally { setBusy(false); }
  }

  async function downloadSchemaBackup() {
    setBusy(true); setError(""); setMessage(""); setProgress({ value: 10, label: "تجهيز ملف جداول وسياسات النظام..." });
    try {
      const response = await fetch("/api/admin/backups/schema", { cache: "no-store" });
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error ?? "تعذر تصدير بنية قاعدة البيانات.");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `flody-schema-${new Date().toISOString().slice(0, 10)}.sql`;
      anchor.click();
      URL.revokeObjectURL(url);
      setProgress({ value: 100, label: "تم تنزيل ملف بنية قاعدة البيانات." });
      setMessage("تم تنزيل ملف SQL للجداول والسياسات والصلاحيات.");
    } catch (reason) {
      setProgress(null);
      setError(reason instanceof Error ? reason.message : "تعذر تنزيل ملف بنية قاعدة البيانات.");
    } finally { setBusy(false); }
  }

  async function createNetworkBackup() {
    setBusy(true); setError(""); setProgress({ value: 5, label: "قراءة بيانات النظام ومرفقاته..." });
    try {
      const result = await readJson(await fetch("/api/admin/backups", { method: "POST" }));
      setProgress({ value: 100, label: "تم حفظ النسخة المشفرة في التخزين الشبكي." });
      setMessage("تم إنشاء النسخة الشبكية بنجاح.");
      await loadBackups();
      return result.backup as Backup;
    } catch (reason) { setError(reason instanceof Error ? reason.message : "تعذر إنشاء النسخة الشبكية."); setProgress(null); return null; }
    finally { setBusy(false); }
  }

  function beginRestore(kind: "network" | "local", backup?: Backup) {
    setPendingKind(kind); setPendingBackup(backup ?? null); setError(""); setModal("confirm");
  }

  async function uploadLocalAndRestore(file: File) {
    setBusy(true); setError(""); setProgress({ value: 3, label: "التحقق من ملف النسخة..." });
    try {
      const target = await readJson(await fetch("/api/admin/backups/upload-url", { method: "POST" }));
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest(); xhr.open("PUT", `${process.env.NEXT_PUBLIC_SUPABASE_URL}${target.signedUrl?.startsWith("/") ? target.signedUrl : `/storage/v1/object/upload/sign/system-backups/${target.path}?token=${target.token}`}`);
        xhr.setRequestHeader("Content-Type", "application/octet-stream");
        xhr.upload.onprogress = (event) => { if (event.lengthComputable) setProgress({ value: Math.min(65, 8 + Math.round(event.loaded / event.total * 57)), label: "جارٍ رفع الملف المشفر بأمان..." }); };
        xhr.onload = () => xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`تعذر رفع ملف النسخة (HTTP ${xhr.status}).`));
        xhr.onerror = () => reject(new Error("انقطع الاتصال أثناء رفع ملف النسخة.")); xhr.send(file);
      });
      setProgress({ value: 72, label: "تم رفع الملف، جارٍ فك التشفير والتحقق..." });
      setProgress({ value: 84, label: "جارٍ استعادة الجداول والمرفقات..." });
      await readJson(await fetch("/api/admin/backups/restore", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ storagePath: target.path }) }));
      setProgress({ value: 100, label: "اكتملت استعادة النسخة بنجاح." }); setMessage("تمت استعادة النسخة المحلية.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "تعذرت استعادة الملف المحلي."); setProgress(null); }
    finally { setBusy(false); }
  }

  async function restoreNetwork(backup: Backup) {
    setBusy(true); setError(""); setProgress({ value: 12, label: "تحميل النسخة الشبكية والتحقق من سلامتها..." });
    try {
      setProgress({ value: 58, label: "تم تحميل الملف، جارٍ فك التشفير..." });
      await readJson(await fetch("/api/admin/backups/restore", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ backupId: backup.id }) }));
      setProgress({ value: 100, label: "اكتملت استعادة النسخة بنجاح." }); setMessage("تمت استعادة النسخة الشبكية.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "تعذرت استعادة النسخة الشبكية."); setProgress(null); }
    finally { setBusy(false); }
  }

  async function confirmRestore() {
    if (!pendingKind) return;
    setModal(null);
    if (pendingKind === "network" && pendingBackup) await restoreNetwork(pendingBackup);
    if (pendingKind === "local" && localFile) await uploadLocalAndRestore(localFile);
  }

  function chooseLocalFile(file?: File) {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".fldy")) { setError("اختر ملف نسخة Flody المشفرة بامتداد .fldy."); return; }
    setLocalFile(file); beginRestore("local");
  }

  return <section className="backup-settings">
    <header className="backup-settings-heading"><div><h2>النسخ الاحتياطي</h2></div></header>
    <div className="panel backup-actions"><button className="button button-primary" type="button" onClick={() => { setError(""); setProgress(null); setModal("backup"); }}><HardDriveDownload size={16} /> نسخ احتياطي</button><button className="button button-outline" type="button" onClick={() => { setError(""); setProgress(null); setSelected(null); setModal("restore"); void loadBackups(); }}><ArchiveRestore size={16} /> استعادة النسخ الاحتياطي</button><button className="button button-outline" type="button" disabled={busy} onClick={() => void downloadSchemaBackup()}><FileCode2 size={16} /> تصدير الجداول والسياسات</button></div>
    <section className="panel backup-auto-panel"><div className="backup-auto-icon"><CalendarClock size={20} /></div><div className="backup-auto-copy"><h3>النسخ الاحتياطي التلقائي</h3><p>إنشاء نسخة كل يوم عند الساعة 00:00 بتوقيت بغداد.</p></div><label className={`backup-switch ${automatic ? "backup-switch-on" : ""}`}><input type="checkbox" checked={automatic} disabled={settingsLoading || toggleLoading} onChange={toggleAutomatic} aria-label="تشغيل النسخ الاحتياطي التلقائي" /><span /><b>{settingsLoading ? "جارٍ التحميل" : automatic ? "مفعّل" : "متوقف"}</b></label></section>
    {error && <p className="users-feedback users-error" role="alert">{error}</p>}{message && <p className="users-feedback users-success" role="status">{message}</p>}
    {progress && <div className="backup-progress panel" role="status"><div className="backup-progress-heading"><span>{progress.label}</span><b>{progress.value}%</b></div><div className="backup-progress-track"><span style={{ width: `${progress.value}%` }} /></div></div>}

    {modal && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setModal(null); }}><section className="panel backup-modal" role="dialog" aria-modal="true" aria-labelledby="backup-modal-title">
      <header className="users-modal-heading"><div><h2 id="backup-modal-title">{modal === "backup" ? "إنشاء نسخة احتياطية" : modal === "restore" ? "استعادة نسخة احتياطية" : "تأكيد استعادة النسخة"}</h2><p>{modal === "confirm" ? "ستحل بيانات النسخة المختارة محل بيانات النظام الحالية." : "اختر العملية التي تريد تنفيذها."}</p></div><button className="icon-button" type="button" aria-label="إغلاق" disabled={busy} onClick={() => setModal(null)}>×</button></header>
      {modal === "backup" && <div className="backup-choice-list"><button className="backup-choice" disabled={busy} onClick={() => void downloadLocalBackup()}><span><HardDriveDownload size={19} /></span><b>نسخ احتياطي محلي</b><small>تنزيل ملف مشفر إلى جهازك، ويشمل بيانات النظام ومرفقاته.</small></button><button className="backup-choice" disabled={busy} onClick={() => void createNetworkBackup()}><span><Cloud size={19} /></span><b>نسخ احتياطي شبكي</b><small>حفظ ملف مشفر في التخزين الخاص وتسجيله ضمن نسخ Supabase.</small></button></div>}
      {modal === "restore" && <div className="backup-restore-content"><button className="backup-choice backup-local-restore" disabled={busy} onClick={() => fileInput.current?.click()}><span><Upload size={19} /></span><b>استعادة من نسخة محلية</b>{localFile && <small>{localFile.name}</small>}</button><input ref={fileInput} className="visually-hidden" type="file" accept=".fldy,application/octet-stream" onChange={(event) => chooseLocalFile(event.currentTarget.files?.[0])} /><div className="backup-network-list-heading"><h3>النسخ الشبكية</h3><button className="button button-outline" type="button" onClick={() => void loadBackups()} disabled={busy}><RotateCcw size={14} /> تحديث</button></div>{busy && <div className="users-loading"><LoaderCircle size={15} className="spin" /> جارٍ تحميل النسخ...</div>}{!busy && !backups.length && <p className="backup-empty">لا توجد نسخ شبكية محفوظة.</p>}<div className="backup-list">{backups.map((backup) => <button className={`backup-list-item ${selected?.id === backup.id ? "backup-list-item-selected" : ""}`} key={backup.id} onClick={() => setSelected(backup)}><span className="backup-list-type">{backup.backup_type === "automatic" ? "تلقائية" : "يدوية"}</span><b>{new Intl.DateTimeFormat("en-GB", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Baghdad" }).format(new Date(backup.created_at))}</b><small>{formatSize(Number(backup.size_bytes))}</small><span className="backup-list-radio">{selected?.id === backup.id && <Check size={13} />}</span></button>)}</div><button className="button button-primary backup-restore-submit" disabled={!selected || busy} onClick={() => selected && beginRestore("network", selected)}><ArchiveRestore size={15} /> استعادة النسخة المحددة</button></div>}
      {modal === "confirm" && <div className="backup-confirm"><p><b>تنبيه:</b> ستُستبدل بيانات المستخدمين والحالات والمراسلات الحالية بما هو موجود في النسخة. لا تشمل النسخة كلمات المرور أو بيانات تسجيل الدخول لدى Supabase Auth.</p><div className="users-modal-actions"><button className="button button-primary" type="button" onClick={() => void confirmRestore()}><ArchiveRestore size={15} /> تأكيد الاستعادة</button><button className="button button-outline" type="button" onClick={() => setModal(pendingKind === "network" ? "restore" : null)}>إلغاء</button></div></div>}
      {error && <p className="users-feedback users-error" role="alert">{error}</p>}{progress && <div className="backup-progress-inline"><div><span>{progress.label}</span><b>{progress.value}%</b></div><div className="backup-progress-track"><span style={{ width: `${progress.value}%` }} /></div></div>}
    </section></div>}
  </section>;
}
