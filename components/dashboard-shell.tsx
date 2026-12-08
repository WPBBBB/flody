"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Archive, BarChart3, Bell, ChevronDown, ChevronRight, ClipboardList, FilePlus2, FileText, LayoutDashboard,
  LogOut, Menu, Moon, Search, Settings2, Sun, X,
} from "lucide-react";
import { Brand } from "@/components/brand";
import { useTheme } from "@/components/theme-provider";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { DeviceAccount, rememberDeviceAccount } from "@/lib/account-switcher";
import { AccountSwitcher } from "@/components/account-switcher";

const links = [
  { label: "الرئيسية", href: "/dashboard", icon: LayoutDashboard },
  { label: "إنشاء حالة", href: "/dashboard/create", icon: FilePlus2 },
  { label: "البريد الوارد", href: "/dashboard/inbox", icon: Archive },
  { label: "بريد المكتب", href: "/dashboard/office-mail", icon: FileText },
  { label: "بريد المتابعة", href: "/dashboard/follow-up", icon: ClipboardList },
  { label: "التقارير", href: "/dashboard/reports", icon: BarChart3 },
  { label: "استعلام", href: "/dashboard/search", icon: Search },
  { label: "الإعدادات", href: "/dashboard/settings", icon: Settings2 },
];

const titleByPath: Record<string, string> = Object.fromEntries(links.map((item) => [item.href, item.label]));
titleByPath["/dashboard/follow-up"] = "بريد المتابعة";
const roleLabels: Record<string, string> = { admin: "مدير النظام", office_manager: "مدير مكتب", data_entry: "مدخل بيانات", follower: "متابع" };

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userName, setUserName] = useState("مستخدم النظام");
  const [userRole, setUserRole] = useState("data_entry");
  const [profileImageUrl, setProfileImageUrl] = useState<string | null>(null);
  const [logoutError, setLogoutError] = useState("");
  const [accountCardOpen, setAccountCardOpen] = useState(false);
  const [accountSwitcherOpen, setAccountSwitcherOpen] = useState(false);
  const [currentAccount, setCurrentAccount] = useState<DeviceAccount | null>(null);
  const [ready, setReady] = useState(false);
  const accountCardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { cache: "no-store" }).then(async (response) => {
      const result = await response.json();
      if (!response.ok) throw new Error("unauthenticated");
      if (active) {
        const account: DeviceAccount = { id: result.user.id, full_name: result.user.full_name || "مستخدم النظام", username: result.user.username, role: result.user.role || "data_entry" };
        setUserName(account.full_name);
        setUserRole(account.role);
        setProfileImageUrl(result.user.profile_image_url || null);
        if (account.id && account.username) { rememberDeviceAccount(account); setCurrentAccount(account); }
      }
    }).then(() => { if (active) setReady(true); }).catch(() => { router.replace("/login"); });
    return () => { active = false; };
  }, [router]);

  useEffect(() => setMobileOpen(false), [pathname]);

  useEffect(() => {
    function closeOutside(event: PointerEvent) {
      if (accountCardRef.current && !accountCardRef.current.contains(event.target as Node)) setAccountCardOpen(false);
    }
    function closeOnEscape(event: KeyboardEvent) { if (event.key === "Escape") setAccountCardOpen(false); }
    function syncProfile(event: Event) {
      const detail = (event as CustomEvent<{ profile_image_url?: string | null; full_name?: string }>).detail;
      if (detail?.profile_image_url !== undefined) setProfileImageUrl(detail.profile_image_url);
      if (detail?.full_name) setUserName(detail.full_name);
    }
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    window.addEventListener("flody-profile-updated", syncProfile);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
      window.removeEventListener("flody-profile-updated", syncProfile);
    };
  }, []);

  const handleLogout = async () => {
    setLogoutError("");
    try {
      const { error } = await createSupabaseBrowserClient().auth.signOut();
      if (error) {
        const response = await fetch("/api/auth/sign-out", { method: "POST" });
        if (!response.ok) throw new Error("تعذر تسجيل الخروج. حاول مجدداً.");
      }
      window.location.assign("/");
    } catch (error) {
      setLogoutError(error instanceof Error ? error.message : "تعذر تسجيل الخروج. حاول مجدداً.");
    }
  };
  function manageAccount() {
    setAccountCardOpen(false);
    if (pathname === "/dashboard/settings") return;
    window.sessionStorage.setItem("flody-settings-tab", "account");
    router.push("/dashboard/settings");
  }
  function openAccountSwitcher() {
    setAccountCardOpen(false);
    setAccountSwitcherOpen(true);
  }
  const currentTitle = titleByPath[pathname] ?? "البريد";

  if (!ready) return <div className="app-skeleton-screen" aria-label="جارٍ تحميل مساحة العمل"><aside className="app-skeleton-sidebar"><span className="skeleton-line skeleton-line-wide" />{Array.from({ length: 7 }, (_, index) => <span className="skeleton-line skeleton-line-wide" key={index} />)}<span className="skeleton-line" /></aside><main className="app-skeleton-main"><header><span className="skeleton-line" /><span className="skeleton-circle" /></header><div className="app-skeleton-stats">{Array.from({ length: 4 }, (_, index) => <span className="skeleton-card" key={index} />)}</div><span className="skeleton-card app-skeleton-panel" /><span className="skeleton-card app-skeleton-panel" /></main></div>;

  return (
    <div className={`app-shell ${collapsed ? "sidebar-collapsed" : ""}`}>
      {mobileOpen && <button className="mobile-scrim" aria-label="إغلاق القائمة" onClick={() => setMobileOpen(false)} />}
      <aside className={`sidebar ${mobileOpen ? "sidebar-mobile-open" : ""}`}>
        <div className="sidebar-brand-row"><Link href="/dashboard" className="sidebar-brand"><Brand compact /><span className="sidebar-brand-name">Flody</span></Link><button className="mobile-close icon-button" onClick={() => setMobileOpen(false)} aria-label="إغلاق القائمة"><X size={19} /></button></div>
        <nav className="sidebar-nav" aria-label="القائمة الرئيسية">
          {links.map(({ label, href, icon: Icon }) => {
            const active = href === "/dashboard" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
            return <Link href={href} key={href} className={`nav-item ${active ? "nav-item-active" : ""}`} title={collapsed ? label : undefined}><Icon size={18} strokeWidth={active ? 2.1 : 1.8} /><span>{label}</span>{active && !collapsed && <i className="nav-active-dot" />}</Link>;
          })}
        </nav>
        <div className="sidebar-bottom"><button onClick={handleLogout} className="nav-item logout-item" title={collapsed ? "تسجيل الخروج" : undefined}><LogOut size={18} /><span>تسجيل الخروج</span></button></div>
      </aside>
      <div className="app-content">
        {logoutError && <p className="form-message" role="alert">{logoutError}</p>}
        <header className="app-topbar">
          <div className="topbar-start"><button className="icon-button menu-toggle" aria-label={mobileOpen ? "إغلاق القائمة" : "طي القائمة"} onClick={() => { if (window.matchMedia("(max-width: 700px)").matches) setMobileOpen((value) => !value); else setCollapsed((value) => !value); }}><Menu size={20} /></button><span className="topbar-divider" /><div className="breadcrumb"><Link href="/dashboard">مساحة العمل</Link><ChevronRight size={14} /><b>{currentTitle}</b></div></div>
          <div className="topbar-end"><button className="icon-button" aria-label="التنبيهات"><Bell size={18} /><i className="notification-dot" /></button><button className="icon-button" onClick={toggleTheme} aria-label={theme === "light" ? "تفعيل الوضع الليلي" : "تفعيل الوضع النهاري"}>{theme === "light" ? <Moon size={18} /> : <Sun size={18} />}</button><span className="topbar-divider topbar-profile-divider" /><div className="account-card-anchor" ref={accountCardRef}><button className="topbar-user" type="button" aria-haspopup="dialog" aria-expanded={accountCardOpen} onClick={() => setAccountCardOpen((open) => !open)}><span className="avatar avatar-top">{profileImageUrl ? <img src={profileImageUrl} alt="" /> : userName.slice(0, 1) || "م"}</span><span className="topbar-user-name">{userName}</span><ChevronDown size={15} /></button>{accountCardOpen && <section className="account-popover" role="dialog" aria-label="الحساب"><div className="account-popover-profile"><span className="avatar account-popover-avatar">{profileImageUrl ? <img src={profileImageUrl} alt="" /> : userName.slice(0, 1) || "م"}</span><div className="account-popover-name"><b>{userName}</b></div></div><small className="account-popover-role">{roleLabels[userRole] ?? userRole}</small><button type="button" className="button button-primary account-manage-button" onClick={manageAccount}>إدارة الحساب</button><button type="button" className="button account-switch-button" onClick={openAccountSwitcher}>تبديل الحساب</button></section>}</div></div>
        </header>
        <main className="app-main">{children}</main>
      </div>
      {accountSwitcherOpen && currentAccount && <AccountSwitcher currentAccount={currentAccount} onClose={() => setAccountSwitcherOpen(false)} />}
    </div>
  );
}
