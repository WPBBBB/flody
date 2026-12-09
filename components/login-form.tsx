"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Eye, EyeOff, LockKeyhole, Moon, Sun, UserRound } from "lucide-react";
import { Brand } from "@/components/brand";
import { useTheme } from "@/components/theme-provider";
import { toEnglishDigits } from "@/lib/number-format";
import { useRouter } from "next/navigation";

export default function LoginForm() {
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [rememberSession, setRememberSession] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const currentUrl = new URL(window.location.href);
    if (currentUrl.searchParams.get("password-reset") === "success") {
      setMessage("تم تغيير كلمة المرور. سجل الدخول باستخدام كلمة المرور الجديدة.");
      window.history.replaceState(null, "", "/login");
    }
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    if (!identifier.trim() || !password) {
      setMessage("أدخل اسم المستخدم أو رقم الهاتف وكلمة المرور للمتابعة.");
      return;
    }
    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/sign-in", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ identifier: toEnglishDigits(identifier.trim()), password, remember_session: rememberSession }) });
      const responseText = await response.text();
      let result: { error?: string } = {};
      if (responseText.trim()) {
        try { result = JSON.parse(responseText) as { error?: string }; }
        catch { throw new Error(`استجابة غير متوقعة من الخادم (HTTP ${response.status}). تحقق من سجلات Vercel.`); }
      } else {
        throw new Error(`لم يُرجع الخادم استجابة (HTTP ${response.status}). تحقق من سجلات Vercel.`);
      }
      if (!response.ok) throw new Error(result.error ?? "تعذر تسجيل الدخول.");
      router.push("/dashboard");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "تعذر الاتصال بالخادم.");
    } finally { setSubmitting(false); }
  }

  return (
    <main className="login-page">
      <header className="login-header page-container"><Link href="/" aria-label="العودة إلى الصفحة الرئيسية"><Brand /></Link><button className="icon-button" onClick={toggleTheme} aria-label={theme === "light" ? "تفعيل الوضع الليلي" : "تفعيل الوضع النهاري"}>{theme === "light" ? <Moon size={18} /> : <Sun size={18} />}</button></header>
      <section className="login-layout page-container">
        <div className="login-card">
          <div className="login-card-heading"><span className="login-card-icon"><UserRound size={20} /></span><h2>تسجيل الدخول</h2></div>
          <form onSubmit={handleSubmit} className="login-form">
            <label htmlFor="identifier">اسم المستخدم أو رقم الهاتف</label>
            <div className="input-wrap"><UserRound size={18} /><input id="identifier" value={identifier} onChange={(e) => setIdentifier(toEnglishDigits(e.target.value))} placeholder="أدخل اسم المستخدم أو رقم الهاتف" autoComplete="username" /></div>
            <div className="password-label"><label htmlFor="password">كلمة المرور</label><Link href="/forgot-password" className="forgot-link">نسيت كلمة المرور؟</Link></div>
            <div className="input-wrap"><LockKeyhole size={18} /><input id="password" type={showPassword ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="أدخل كلمة المرور" autoComplete="current-password" /><button type="button" className="field-action" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div>
            <label className="remember-session-option"><input type="checkbox" checked={rememberSession} onChange={(event) => setRememberSession(event.target.checked)} /> <span>تذكّرني على هذا الجهاز</span></label>
            {message && <p className="form-message" role="status">{message}</p>}
            <button type="submit" className="button button-primary login-submit" disabled={submitting}>{submitting && <span className="loading-spinner" />} {submitting ? "جارٍ تسجيل الدخول..." : <>تسجيل الدخول <ArrowRight size={17} /></>}</button>
            {submitting && <div className="login-loading-skeleton" role="status"><span className="skeleton-line skeleton-line-wide" /><span>جارٍ التحقق من بيانات الدخول...</span></div>}
          </form>
          <Link href="/" className="back-home">العودة إلى الصفحة الرئيسية</Link>
        </div>
      </section>
    </main>
  );
}
