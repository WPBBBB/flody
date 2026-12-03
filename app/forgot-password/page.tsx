"use client";

import { FormEvent, KeyboardEvent, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, KeyRound, LockKeyhole, Moon, Phone, ShieldCheck, Sun } from "lucide-react";
import { Brand } from "@/components/brand";
import { useTheme } from "@/components/theme-provider";
import { toEnglishDigits } from "@/lib/number-format";
import { normalizeIraqiMobileNumber } from "@/lib/phone-format";

type Step = "phone" | "code" | "password";

async function postJson(url: string, body: unknown) {
  const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const text = await response.text();
  let result: { error?: string; message?: string; challengeId?: string | null; resetToken?: string } = {};
  try { if (text) result = JSON.parse(text) as typeof result; }
  catch { throw new Error(`استجابة غير متوقعة من الخادم (HTTP ${response.status}).`); }
  if (!response.ok) throw new Error(result.error || "تعذر إكمال الطلب.");
  return result;
}

export default function ForgotPasswordPage() {
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const [step, setStep] = useState<Step>("phone");
  const [phone, setPhone] = useState("");
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [resetToken, setResetToken] = useState("");
  const [code, setCode] = useState(Array(6).fill(""));
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const refs = useRef<Array<HTMLInputElement | null>>([]);

  async function requestCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setNotice(""); setBusy(true);
    try {
      const formattedPhone = normalizeIraqiMobileNumber(phone);
      if (formattedPhone) setPhone(formattedPhone);
      const result = await postJson("/api/auth/password-reset/request", { phone: formattedPhone ?? toEnglishDigits(phone) });
      setChallengeId(result.challengeId ?? null);
      setCode(Array(6).fill(""));
      setNotice(result.message || "إذا كان الرقم مسجلاً، سيصلك رمز التحقق عبر واتساب.");
      setStep("code");
      window.setTimeout(() => refs.current[0]?.focus(), 50);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "تعذر إرسال رمز التحقق."); }
    finally { setBusy(false); }
  }

  async function verifyCode(value: string) {
    if (!challengeId) { setError("تعذر التحقق من الرمز. اطلب رمزاً جديداً."); return; }
    setError(""); setBusy(true);
    try {
      const result = await postJson("/api/auth/password-reset/verify", { challengeId, code: value });
      if (!result.resetToken) throw new Error("تعذر إكمال التحقق من الرمز.");
      setResetToken(result.resetToken);
      setStep("password");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "رمز التحقق غير صحيح.");
      setCode(Array(6).fill(""));
      window.setTimeout(() => refs.current[0]?.focus(), 30);
    } finally { setBusy(false); }
  }

  function handleCodeChange(index: number, raw: string) {
    const digits = toEnglishDigits(raw).replace(/\D/g, "");
    if (!digits) {
      const next = [...code]; next[index] = ""; setCode(next); setError(""); return;
    }
    const next = [...code];
    if (digits.length > 1) {
      for (let offset = 0; offset < digits.length && index + offset < 6; offset++) next[index + offset] = digits[offset];
    } else next[index] = digits[0];
    setCode(next); setError("");
    const last = Math.min(index + digits.length, 5);
    refs.current[last]?.focus();
    if (next.every(Boolean)) void verifyCode(next.join(""));
  }

  function handleCodeKeyDown(index: number, event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Backspace" && !code[index] && index > 0) refs.current[index - 1]?.focus();
    if (event.key === "ArrowLeft" && index < 5) refs.current[index + 1]?.focus();
    if (event.key === "ArrowRight" && index > 0) refs.current[index - 1]?.focus();
  }

  async function setNewPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setBusy(true);
    try {
      await postJson("/api/auth/password-reset/complete", { challengeId, resetToken, password, confirmPassword });
      router.replace("/login?password-reset=success");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "تعذر تغيير كلمة المرور."); }
    finally { setBusy(false); }
  }

  function goToPhone() { setStep("phone"); setError(""); setNotice(""); setCode(Array(6).fill("")); }

  return (
    <main className="login-page">
      <header className="login-header page-container"><Link href="/" aria-label="العودة إلى الصفحة الرئيسية"><Brand /></Link><button className="icon-button" onClick={toggleTheme} aria-label={theme === "light" ? "تفعيل الوضع الليلي" : "تفعيل الوضع النهاري"}>{theme === "light" ? <Moon size={18} /> : <Sun size={18} />}</button></header>
      <section className="login-layout page-container">
        <div className="login-card reset-card" dir="rtl">
          {step === "phone" && <>
            <div className="login-card-heading"><span className="login-card-icon"><KeyRound size={20} /></span><h2>نسيت كلمة المرور؟</h2><p>أدخل رقم الهاتف المسجل لإرسال رمز التحقق عبر واتساب.</p></div>
            <form onSubmit={requestCode} className="login-form">
              <label htmlFor="reset-phone">رقم الهاتف</label>
              <div className="input-wrap" dir="ltr"><Phone size={18} /><input id="reset-phone" type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(event) => setPhone(toEnglishDigits(event.target.value))} onBlur={() => { const formatted = normalizeIraqiMobileNumber(phone); if (formatted) setPhone(formatted); }} placeholder="078 0000 0000" autoFocus /></div>
              <small className="reset-help">أدخل الرقم العراقي الذي يبدأ بـ 075 أو 077 أو 078.</small>
              {error && <p className="form-message reset-error" role="alert">{error}</p>}
              <button className="button button-primary login-submit" type="submit" disabled={busy}>{busy && <span className="loading-spinner" />}{busy ? "جارٍ إرسال الرمز..." : <>إرسال رمز التحقق <ArrowRight size={17} /></>}</button>
            </form>
            <Link href="/login" className="back-home">العودة إلى تسجيل الدخول</Link>
          </>}

          {step === "code" && <>
            <div className="login-card-heading"><span className="login-card-icon"><ShieldCheck size={20} /></span><h2>التحقق من رقم الهاتف</h2><p>{notice}</p></div>
            <div className="otp-inputs" dir="ltr" aria-label="رمز التحقق المكوّن من 6 أرقام">
              {code.map((digit, index) => <input key={index} ref={(element) => { refs.current[index] = element; }} aria-label={`الرقم ${index + 1}`} inputMode="numeric" autoComplete={index === 0 ? "one-time-code" : "off"} maxLength={6} value={digit} disabled={busy} onChange={(event) => handleCodeChange(index, event.target.value)} onKeyDown={(event) => handleCodeKeyDown(index, event)} onPaste={(event) => { event.preventDefault(); handleCodeChange(index, event.clipboardData.getData("text")); }} />)}
            </div>
            <p className="reset-help reset-code-help">أدخل الرمز المكوّن من 6 أرقام. سيتم التحقق منه تلقائياً.</p>
            {busy && <div className="reset-progress" role="status"><span className="loading-spinner" /> جارٍ التحقق من الرمز...</div>}
            {error && <p className="form-message reset-error" role="alert">{error}</p>}
            <button type="button" className="reset-back-button" onClick={goToPhone} disabled={busy}>تغيير رقم الهاتف</button>
          </>}

          {step === "password" && <>
            <div className="login-card-heading"><span className="login-card-icon"><LockKeyhole size={20} /></span><h2>تعيين كلمة مرور جديدة</h2><p>اختر كلمة مرور جديدة لحسابك.</p></div>
            <form onSubmit={setNewPassword} className="login-form">
              <label htmlFor="new-password">كلمة المرور الجديدة</label>
              <div className="input-wrap"><LockKeyhole size={18} /><input id="new-password" type="password" autoComplete="new-password" minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="8 أحرف أو أرقام على الأقل" autoFocus /></div>
              <label htmlFor="confirm-password" className="reset-confirm-label">تأكيد كلمة المرور</label>
              <div className="input-wrap"><LockKeyhole size={18} /><input id="confirm-password" type="password" autoComplete="new-password" minLength={8} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} placeholder="أعد إدخال كلمة المرور" /></div>
              {error && <p className="form-message reset-error" role="alert">{error}</p>}
              <button className="button button-primary login-submit" type="submit" disabled={busy}>{busy && <span className="loading-spinner" />}{busy ? "جارٍ حفظ كلمة المرور..." : <>موافق <Check size={17} /></>}</button>
            </form>
          </>}
        </div>
      </section>
    </main>
  );
}
