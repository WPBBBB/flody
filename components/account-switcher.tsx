"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, LoaderCircle, LockKeyhole, UserRound, X } from "lucide-react";
import { DeviceAccount, readDeviceAccounts } from "@/lib/account-switcher";
import { toEnglishDigits } from "@/lib/number-format";

const roleLabels: Record<string, string> = { admin: "مدير النظام", office_manager: "مدير مكتب", data_entry: "مدخل بيانات", follower: "متابع" };

export function AccountSwitcher({ currentAccount, onClose }: { currentAccount: DeviceAccount; onClose: () => void }) {
  const router = useRouter();
  const [accounts, setAccounts] = useState<DeviceAccount[]>([]);
  const [selected, setSelected] = useState<DeviceAccount | null>(null);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const saved = readDeviceAccounts();
    setAccounts([currentAccount, ...saved.filter((account) => account.id !== currentAccount.id)]);
  }, [currentAccount]);

  async function switchToAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || !password) { setError("أدخل كلمة مرور الحساب للمتابعة."); return; }
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/auth/sign-in", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: toEnglishDigits(selected.username), password }),
      });
      const text = await response.text();
      let result: { error?: string } = {};
      if (text.trim()) {
        try { result = JSON.parse(text) as { error?: string }; }
        catch { throw new Error(`استجابة غير متوقعة من الخادم (HTTP ${response.status}).`); }
      } else throw new Error(`لم يُرجع الخادم استجابة (HTTP ${response.status}).`);
      if (!response.ok) throw new Error(result.error ?? "تعذر تبديل الحساب.");
      window.location.assign("/dashboard");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "تعذر الاتصال بالخادم.");
    } finally { setBusy(false); }
  }

  function addAccount() {
    window.location.assign("/login?addAccount=1");
  }

  return <div className="account-switcher-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <section className="panel account-switcher-modal" role="dialog" aria-modal="true" aria-labelledby="account-switcher-title">
      <header className="account-switcher-header"><div><h2 id="account-switcher-title">تبديل الحساب</h2><p>الحسابات المحفوظة على هذا المتصفح</p></div><button type="button" className="icon-button" onClick={onClose} aria-label="إغلاق" disabled={busy}><X size={19} /></button></header>
      <div className="account-switcher-list">{accounts.map((account) => <button key={account.id} type="button" className={`account-switcher-item ${selected?.id === account.id ? "account-switcher-item-selected" : ""}`} onClick={() => { setError(""); setPassword(""); setSelected(account.id === currentAccount.id ? null : account); }} disabled={busy} aria-current={account.id === currentAccount.id ? "true" : undefined}><span className="avatar account-switcher-avatar">{account.full_name.trim().slice(0, 1) || <UserRound size={16} />}</span><span className="account-switcher-copy"><b>{account.full_name}</b><small dir="ltr">{account.username} · {roleLabels[account.role] ?? account.role}</small></span><span className="account-switcher-state">{account.id === currentAccount.id ? "الحساب الحالي" : "اختيار"}</span></button>)}</div>
      {selected && <form className="account-switcher-auth" onSubmit={switchToAccount}><p>أدخل كلمة مرور <b>{selected.full_name}</b> لتأكيد التبديل.</p><label htmlFor="switch-account-password">كلمة المرور</label><div className="input-wrap"><LockKeyhole size={16} /><input id="switch-account-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required autoFocus /></div>{error && <p className="users-feedback users-error" role="alert">{error}</p>}<button className="button button-primary" type="submit" disabled={busy}>{busy ? <LoaderCircle className="spin" size={15} /> : <ArrowLeft size={15} />}{busy ? "جارٍ التحقق..." : "تبديل الحساب"}</button></form>}
      {!selected && error && <p className="users-feedback users-error" role="alert">{error}</p>}
      <div className="account-switcher-footer"><p>تُحفظ أسماء الحسابات على هذا المتصفح فقط. لا تُحفظ كلمات المرور، ويُطلب التحقق منها قبل التبديل.</p><button type="button" className="button button-outline account-add-button" onClick={addAccount} disabled={busy}><UserRound size={15} /> إضافة حساب آخر</button></div>
    </section>
  </div>;
}
