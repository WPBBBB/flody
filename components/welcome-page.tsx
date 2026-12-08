"use client";

import Link from "next/link";
import { ArrowLeft, ArrowUpLeft, Check, FileCheck2, Inbox, Menu, Moon, Sun } from "lucide-react";
import { Brand } from "@/components/brand";
import { CurrentArabicDate } from "@/components/current-arabic-date";
import { useTheme } from "@/components/theme-provider";

export default function WelcomePage() {
  const { theme, toggleTheme } = useTheme();
  return (
    <main className="welcome-page">
      <header className="welcome-header page-container">
        <Brand />
        <div className="welcome-header-actions">
          <button className="icon-button" onClick={toggleTheme} aria-label={theme === "light" ? "تفعيل الوضع الليلي" : "تفعيل الوضع النهاري"}>
            {theme === "light" ? <Moon size={18} /> : <Sun size={18} />}
          </button>
          <Link href="/login" className="button button-dark button-small">تسجيل الدخول <ArrowLeft size={16} /></Link>
        </div>
      </header>

      <section className="hero page-container">
        <div className="hero-copy">
          <h1>منصة Flody،<br /><span>لإدارة البريد الحكومي</span></h1>
          <div className="hero-actions">
            <Link href="/login" className="button button-primary">الدخول إلى النظام <ArrowLeft size={18} /></Link>
            <Link href="/citizen" className="button button-outline">تقديم طلب <ArrowLeft size={18} /></Link>
          </div>
          <section className="welcome-attribution" aria-label="إعداد وإشراف المشروع">
            <div className="welcome-attribution-logos">
              <img src="/brand/mustansiriya-university.jpeg" alt="شعار الجامعة المستنصرية" />
              <img src="/brand/computer-science-it.jpeg" alt="شعار كلية علوم الحاسوب وتكنولوجيا المعلومات" />
            </div>
            <div className="welcome-attribution-names">
              <p><span>إعداد الطالبة:</span> غدير عقيل عبد الامير</p>
              <p><span>بإشراف:</span> د. علي فاهم</p>
            </div>
          </section>
        </div>

        <div className="hero-visual" aria-label="معاينة توضيحية لواجهة نظام البريد">
          <div className="visual-orbit orbit-one" /><div className="visual-orbit orbit-two" />
          <div className="visual-glow" />
          <div className="preview-window">
            <div className="preview-topbar"><div className="preview-dots"><i /><i /><i /></div><span>لوحة المتابعة</span><Menu size={16} /></div>
            <div className="preview-body">
              <div className="preview-greeting"><div><small><CurrentArabicDate /></small><h3>مرحباً بك في بريدك</h3></div><span className="preview-avatar">م</span></div>
              <div className="preview-stat-row">
                <div className="preview-stat"><span className="preview-stat-icon mint"><Inbox size={16} /></span><small>بريد وارد</small><b>24</b><em>+ 4 هذا الأسبوع</em></div>
                <div className="preview-stat"><span className="preview-stat-icon lilac"><FileCheck2 size={16} /></span><small>بريد صادر</small><b>18</b><em>+ 6 هذا الأسبوع</em></div>
              </div>
              <div className="preview-list-title"><b>آخر المراسلات</b><small>عرض الكل <ArrowUpLeft size={12} /></small></div>
              <div className="preview-mail"><span className="mail-dot dot-amber" /><span><b>طلب تجهيز مواد لوجستية</b><small>مديرية الإمداد · قبل 20 دقيقة</small></span><i>قيد الإجراء</i></div>
              <div className="preview-mail"><span className="mail-dot dot-green" /><span><b>تأكيد استلام كتاب رسمي</b><small>مكتب المدير · قبل ساعة</small></span><i className="done"><Check size={12} /> مكتمل</i></div>
            </div>
          </div>
          <div className="floating-chip chip-top"><span className="chip-icon"><Check size={15} /></span><span><b>تمت الإحالة بنجاح</b><small>كتاب رقم 1245</small></span></div>
          <div className="floating-chip chip-bottom"><span className="chip-icon chip-icon-blue"><Inbox size={16} /></span><span><b>كل المراسلات بمكان واحد</b><small>متابعة أسهل لفريقك</small></span></div>
        </div>
      </section>

    </main>
  );
}
