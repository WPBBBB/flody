"use client";

import { ChangeEvent, PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from "react";
import { Eye, ImagePlus, LoaderCircle, Trash2, UserRound, X, ZoomIn } from "lucide-react";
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
const cropFilters: Record<string, string> = { normal: "", vivid: "contrast(1.12) saturate(1.2)", warm: "sepia(.18)", mono: "grayscale(1)", cool: "hue-rotate(12deg) saturate(1.08)" };
type CropSource = { url: string; width: number; height: number };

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
  const [cropSource, setCropSource] = useState<CropSource | null>(null);
  const [cropZoom, setCropZoom] = useState(1);
  const [cropPan, setCropPan] = useState({ x: 0, y: 0 });
  const [cropBrightness, setCropBrightness] = useState(100);
  const [cropContrast, setCropContrast] = useState(100);
  const [cropSaturation, setCropSaturation] = useState(100);
  const [cropPreset, setCropPreset] = useState("normal");
  const inputRef = useRef<HTMLInputElement>(null);
  const cropFrameRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);

  useEffect(() => {
    if (!pendingImage) { setPendingPreviewUrl(null); return; }
    const url = URL.createObjectURL(pendingImage);
    setPendingPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [pendingImage]);

  useEffect(() => () => { if (cropSource?.url) URL.revokeObjectURL(cropSource.url); }, [cropSource]);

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
    if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(image.type)) { setError("اختر صورة بصيغة JPG أو PNG أو WEBP أو GIF."); return; }
    if (image.size > 2 * 1024 * 1024) { setError("يجب ألا يتجاوز حجم الصورة 2 ميغابايت."); return; }
    const url = URL.createObjectURL(image);
    const preview = new Image();
    preview.onload = () => {
      setCropZoom(1); setCropPan({ x: 0, y: 0 }); setCropBrightness(100); setCropContrast(100); setCropSaturation(100); setCropPreset("normal");
      setCropSource({ url, width: preview.naturalWidth, height: preview.naturalHeight });
    };
    preview.onerror = () => { URL.revokeObjectURL(url); setError("تعذر فتح الصورة المحددة."); };
    preview.src = url;
  }

  function cropFilter() {
    return `brightness(${cropBrightness}%) contrast(${cropContrast}%) saturate(${cropSaturation}%) ${cropFilters[cropPreset] ?? ""}`.trim();
  }

  function moveCrop(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    const frame = cropFrameRef.current;
    if (!drag || !frame) return;
    const rect = frame.getBoundingClientRect();
    const width = cropSource ? cropSource.width * Math.max(rect.width / cropSource.width, rect.height / cropSource.height) * cropZoom : rect.width;
    const height = cropSource ? cropSource.height * Math.max(rect.width / cropSource.width, rect.height / cropSource.height) * cropZoom : rect.height;
    const maxX = Math.max(0, (width - rect.width) / 2);
    const maxY = Math.max(0, (height - rect.height) / 2);
    setCropPan({ x: Math.max(-maxX, Math.min(maxX, drag.panX + event.clientX - drag.x)), y: Math.max(-maxY, Math.min(maxY, drag.panY + event.clientY - drag.y)) });
  }

  function changeCropZoom(nextZoom: number) {
    setCropZoom(nextZoom);
    const frame = cropFrameRef.current?.getBoundingClientRect();
    if (!cropSource || !frame) return;
    const fit = Math.max(frame.width / cropSource.width, frame.height / cropSource.height);
    const maxX = Math.max(0, (cropSource.width * fit * nextZoom - frame.width) / 2);
    const maxY = Math.max(0, (cropSource.height * fit * nextZoom - frame.height) / 2);
    setCropPan((pan) => ({ x: Math.max(-maxX, Math.min(maxX, pan.x)), y: Math.max(-maxY, Math.min(maxY, pan.y)) }));
  }

  async function acceptCrop() {
    if (!cropSource || !cropFrameRef.current) return;
    const image = new Image();
    image.src = cropSource.url;
    try { await image.decode(); } catch { setError("تعذر تجهيز الصورة للقص."); return; }
    const frame = cropFrameRef.current.getBoundingClientRect();
    const fit = Math.max(frame.width / cropSource.width, frame.height / cropSource.height);
    const width = cropSource.width * fit * cropZoom;
    const height = cropSource.height * fit * cropZoom;
    const canvas = document.createElement("canvas");
    canvas.width = 1024; canvas.height = 1024;
    const context = canvas.getContext("2d");
    if (!context) { setError("تعذر تجهيز الصورة للقص."); return; }
    context.filter = cropFilter();
    const ratioX = canvas.width / frame.width;
    const ratioY = canvas.height / frame.height;
    context.drawImage(image, (frame.width / 2 + cropPan.x - width / 2) * ratioX, (frame.height / 2 + cropPan.y - height / 2) * ratioY, width * ratioX, height * ratioY);
    let blob: Blob | null = null;
    for (const quality of [0.92, 0.82, 0.72, 0.62, 0.52]) {
      blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
      if (blob && blob.size <= 2 * 1024 * 1024) break;
    }
    if (!blob) { setError("تعذر إنشاء الصورة بعد القص."); return; }
    if (blob.size > 2 * 1024 * 1024) { setError("تعذر ضغط الصورة إلى الحد المسموح (2 ميغابايت)."); return; }
    setPendingImage(new File([blob], "profile-image.jpg", { type: "image/jpeg", lastModified: Date.now() }));
    setCropSource(null);
    setError(""); setMessage("");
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
  return <section className="panel account-management"><header className="account-management-heading"><div><h2>إدارة الحساب</h2></div></header>
    <div className="account-image-section"><div className="avatar account-large-avatar">{displayImage ? <img src={displayImage} alt={`صورة ${account.full_name}`} /> : <UserRound size={43} />}</div><div className="account-image-actions"><button className="button button-outline" type="button" onClick={() => setPreviewOpen(true)} disabled={!displayImage}><Eye size={15} /> معاينة</button><button className="button button-primary" type="button" onClick={() => inputRef.current?.click()} disabled={saving}>{saving ? <LoaderCircle className="spin" size={15} /> : <ImagePlus size={15} />}{account.profile_image_url ? "تغيير الصورة" : "إضافة صورة"}</button><input ref={inputRef} hidden type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={changeImage} />{pendingImage && <button className="button button-primary account-confirm-image" type="button" onClick={() => void confirmImageChanges()} disabled={saving}>{saving ? <LoaderCircle className="spin" size={15} /> : <ImagePlus size={15} />}{saving ? "جارٍ الحفظ..." : "تأكيد التغييرات"}</button>}{(account.profile_image_url || pendingImage) && <button className="button button-outline account-remove-image" type="button" onClick={() => void removeImage()} disabled={saving}>{saving ? <LoaderCircle className="spin" size={15} /> : pendingImage ? <X size={15} /> : <Trash2 size={15} />}{pendingImage ? "إلغاء الصورة الجديدة" : "إزالة الصورة"}</button>}<small>JPG أو PNG أو WEBP أو GIF · الحد الأقصى 2 ميغابايت</small></div></div>
    <dl className="account-details"><div><dt>اسم صاحب الحساب</dt><dd>{account.full_name}</dd></div><div><dt>نوع الصلاحية</dt><dd>{roleLabels[account.role] ?? account.role}</dd></div><div><dt>اسم المستخدم</dt><dd dir="ltr">{account.username}</dd></div><div><dt>تاريخ التسجيل في النظام</dt><dd dir="ltr">{formatDate(account.created_at)}</dd></div><div><dt>آخر تحديث على البيانات</dt><dd dir="ltr">{formatDate(account.updated_at)}</dd></div></dl>
    {error && <p className="users-feedback users-error" role="alert">{error}</p>}{message && <p className="users-feedback users-success" role="status">{message}</p>}
    {previewOpen && displayImage && <div className="account-image-preview" role="dialog" aria-modal="true" aria-label="معاينة صورة الحساب" onClick={() => setPreviewOpen(false)}><button type="button" className="icon-button" aria-label="إغلاق المعاينة" onClick={() => setPreviewOpen(false)}><X size={19} /></button><img src={displayImage} alt={`صورة ${account.full_name}`} onClick={(event) => event.stopPropagation()} /></div>}
    {cropSource && <div className="profile-crop-overlay" role="dialog" aria-modal="true" aria-labelledby="profile-crop-title"><section className="panel profile-crop-modal"><header><div><h3 id="profile-crop-title">قص صورة الحساب</h3><p>اسحب الصورة لاختيار الجزء المطلوب، ثم اضبطها قبل الاعتماد.</p></div><button className="icon-button" type="button" aria-label="إغلاق القص" onClick={() => setCropSource(null)}><X size={19} /></button></header><div className="profile-crop-workspace"><div ref={cropFrameRef} className="profile-crop-frame" onPointerDown={(event) => { dragRef.current = { x: event.clientX, y: event.clientY, panX: cropPan.x, panY: cropPan.y }; event.currentTarget.setPointerCapture(event.pointerId); }} onPointerMove={moveCrop} onPointerUp={() => { dragRef.current = null; }} onPointerCancel={() => { dragRef.current = null; }}><img src={cropSource.url} alt="قص صورة الحساب" draggable={false} style={{ transform: `translate(calc(-50% + ${cropPan.x}px), calc(-50% + ${cropPan.y}px)) scale(${cropZoom})`, filter: cropFilter() }} /></div><div className="profile-crop-controls"><label className="profile-crop-slider"><span><ZoomIn size={14} /> تكبير</span><input type="range" min="1" max="3" step="0.01" value={cropZoom} onChange={(event) => changeCropZoom(Number(event.target.value))} /></label><label className="profile-crop-slider"><span>السطوع <b>{toEnglishDigits(String(cropBrightness))}%</b></span><input type="range" min="60" max="150" value={cropBrightness} onChange={(event) => setCropBrightness(Number(event.target.value))} /></label><label className="profile-crop-slider"><span>التباين <b>{toEnglishDigits(String(cropContrast))}%</b></span><input type="range" min="60" max="150" value={cropContrast} onChange={(event) => setCropContrast(Number(event.target.value))} /></label><label className="profile-crop-slider"><span>التشبع <b>{toEnglishDigits(String(cropSaturation))}%</b></span><input type="range" min="0" max="160" value={cropSaturation} onChange={(event) => setCropSaturation(Number(event.target.value))} /></label><div className="profile-crop-presets" aria-label="فلاتر الصورة">{[["normal", "أصلية"], ["vivid", "حيوية"], ["warm", "دافئة"], ["mono", "أبيض وأسود"], ["cool", "باردة"]].map(([key, label]) => <button key={key} type="button" className={`button ${cropPreset === key ? "button-primary" : "button-outline"}`} onClick={() => setCropPreset(key)}>{label}</button>)}</div></div></div><footer><button type="button" className="button button-outline" onClick={() => setCropSource(null)}>إلغاء</button><button type="button" className="button button-primary" onClick={() => void acceptCrop()}><ImagePlus size={15} /> اعتماد القص</button></footer></section></div>}
  </section>;
}
