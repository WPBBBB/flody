"use client";

import { ChangeEvent, useEffect, useRef, useState } from "react";
import { Eye, ImagePlus, LoaderCircle, Trash2, UserRound, X } from "lucide-react";
import { toEnglishDigits } from "@/lib/number-format";

type Account = {
  full_name: string;
  username: string;
  role: string;
  created_at: string;
  updated_at: string;
  profile_image_url: string | null;
};

const roleLabels: Record<string, string> = { admin: "مدير النظام", office_manager: "مدير مكتب", data_entry: "مدخل بيانات", follower: "متابع" };

function formatDate(value: string) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return toEnglishDigits(`${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()}`);
}

export function AccountManagement() {
  const [account, setAccount] = useState<Account | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [pendingImage, setPendingImage] = useState<File | null>(null);
  const [pendingPreviewUrl, setPendingPreviewUrl] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!pendingImage) { setPendingPreviewUrl(null); return; }
    const url = URL.createObjectURL(pendingImage);
    setPendingPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [pendingImage]);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { cache: "no-store" }).then(async (response) => {
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "تعذر تحميل بيانات الحساب.");
      if (active) setAccount(result.user);
    }).catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : "تعذر تحميل بيانات الحساب."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function changeImage(event: ChangeEvent<HTMLInputElement>) {
    const image = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!image || !account) return;
    setError(""); setMessage("");
    if (!image.type.startsWith("image/")) { setError("اختر ملف صورة صالحاً."); return; }
    if (image.size > 2 * 1024 * 1024) { setError("يجب ألا يتجاوز حجم الصورة 2 ميغابايت."); return; }
    setPendingImage(image);
  }

  async function confirmImageChanges() {
    if (!pendingImage || !account) return;
    setError(""); setMessage(""); setSaving(true);
    try {
      const form = new FormData(); form.set("image", pendingImage);
      const response = await fetch("/api/auth/profile-image", { method: "POST", body: form });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "تعذر تغيير صورة الحساب.");
      const next = { ...account, profile_image_url: result.profile_image_url, updated_at: result.updated_at };
      setAccount(next);
      setPendingImage(null);
      setMessage("تم تحديث صورة الحساب.");
      window.dispatchEvent(new CustomEvent("flody-profile-updated", { detail: { profile_image_url: next.profile_image_url } }));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "تعذر الاتصال بالخادم.");
    } finally { setSaving(false); }
  }

  async function removeImage() {
    if (pendingImage) { setPendingImage(null); setMessage("تم إلغاء الصورة الجديدة."); setError(""); return; }
    if (!account?.profile_image_url) return;
    setError(""); setMessage(""); setSaving(true);
    try {
      const response = await fetch("/api/auth/profile-image", { method: "DELETE" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "تعذر إزالة صورة الحساب.");
      const next = { ...account, profile_image_url: null, updated_at: result.updated_at };
      setAccount(next);
      setPreviewOpen(false);
      setMessage("تمت إزالة صورة الحساب.");
      window.dispatchEvent(new CustomEvent("flody-profile-updated", { detail: { profile_image_url: null } }));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "تعذر الاتصال بالخادم.");
    } finally { setSaving(false); }
  }

  if (loading) return <section className="panel account-management"><div className="account-loading" role="status"><span className="skeleton-circle" /><span className="skeleton-line skeleton-line-wide" /><span className="skeleton-card" />جارٍ تحميل بيانات الحساب...</div></section>;
  if (!account) return <section className="panel account-management">{error || "تعذر تحميل بيانات الحساب."}</section>;

  const displayImage = pendingPreviewUrl ?? account.profile_image_url;
  return <section className="panel account-management"><header className="account-management-heading"><div><h2>إدارة الحساب</h2><p>إعداد صورة الحساب ومراجعة بياناته.</p></div></header>
    <div className="account-image-section"><div className="avatar account-large-avatar">{displayImage ? <img src={displayImage} alt={`صورة ${account.full_name}`} /> : <UserRound size={43} />}</div><div className="account-image-actions"><button className="button button-outline" type="button" onClick={() => setPreviewOpen(true)} disabled={!displayImage}><Eye size={15} /> معاينة</button><button className="button button-primary" type="button" onClick={() => inputRef.current?.click()} disabled={saving}>{saving ? <LoaderCircle className="spin" size={15} /> : <ImagePlus size={15} />}{account.profile_image_url ? "تغيير الصورة" : "إضافة صورة"}</button><input ref={inputRef} className="sr-only" type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={changeImage} />{pendingImage && <button className="button button-primary account-confirm-image" type="button" onClick={() => void confirmImageChanges()} disabled={saving}>{saving ? <LoaderCircle className="spin" size={15} /> : <ImagePlus size={15} />}{saving ? "جارٍ الحفظ..." : "تأكيد التغييرات"}</button>}{(account.profile_image_url || pendingImage) && <button className="button button-outline account-remove-image" type="button" onClick={() => void removeImage()} disabled={saving}>{saving ? <LoaderCircle className="spin" size={15} /> : pendingImage ? <X size={15} /> : <Trash2 size={15} />}{pendingImage ? "إلغاء الصورة الجديدة" : "إزالة الصورة"}</button>}<small>JPG أو PNG أو WEBP أو GIF · الحد الأقصى 2 ميغابايت</small></div></div>
    <dl className="account-details"><div><dt>اسم صاحب الحساب</dt><dd>{account.full_name}</dd></div><div><dt>نوع الصلاحية</dt><dd>{roleLabels[account.role] ?? account.role}</dd></div><div><dt>اسم المستخدم</dt><dd dir="ltr">{account.username}</dd></div><div><dt>تاريخ التسجيل في النظام</dt><dd dir="ltr">{formatDate(account.created_at)}</dd></div><div><dt>آخر تحديث على البيانات</dt><dd dir="ltr">{formatDate(account.updated_at)}</dd></div></dl>
    {error && <p className="users-feedback users-error" role="alert">{error}</p>}{message && <p className="users-feedback users-success" role="status">{message}</p>}
    {previewOpen && displayImage && <div className="account-image-preview" role="dialog" aria-modal="true" aria-label="معاينة صورة الحساب" onClick={() => setPreviewOpen(false)}><button type="button" className="icon-button" aria-label="إغلاق المعاينة" onClick={() => setPreviewOpen(false)}><X size={19} /></button><img src={displayImage} alt={`صورة ${account.full_name}`} onClick={(event) => event.stopPropagation()} /></div>}
  </section>;
}
