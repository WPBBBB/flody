import Link from "next/link";
import { ArrowLeft, ArrowUpLeft, ArrowUpRight, Clock3, FilePlus2, Inbox, MoreHorizontal, Send, TrendingUp } from "lucide-react";
import { CurrentArabicDate } from "@/components/current-arabic-date";

const recentMail = [
  { code: "ص/1245", title: "طلب تجهيز مواد لوجستية", from: "مديرية الإمداد والتجهيز", date: "اليوم، 10:42 ص", status: "قيد الإجراء", tone: "amber" },
  { code: "و/0876", title: "تأكيد استلام كتاب رسمي", from: "مكتب المدير", date: "اليوم، 9:18 ص", status: "مكتمل", tone: "green" },
  { code: "ص/1244", title: "دعوة لحضور الاجتماع التنسيقي", from: "هيئة العمليات", date: "أمس، 2:35 م", status: "بانتظار الرد", tone: "violet" },
  { code: "و/0875", title: "تحديث بيانات تشكيل", from: "مديرية الموارد البشرية", date: "أمس، 11:05 ص", status: "تمت الإحالة", tone: "blue" },
];

export default function DashboardPage() {
  return (
    <div className="dashboard-page">
      <section className="dashboard-welcome"><div><div className="eyebrow dashboard-eyebrow"><span className="eyebrow-dot" /> <CurrentArabicDate /></div><h1>مرحباً بك، <span>أهلاً بك</span></h1><p>إليك ملخص حركة البريد في هيئة الحشد الشعبي.</p></div><Link href="/dashboard/create" className="button button-primary"><FilePlus2 size={17} /> إنشاء كتاب جديد</Link></section>
      <section className="stats-grid" aria-label="ملخص البريد">
        <article className="stat-card"><div className="stat-card-top"><span className="stat-icon stat-icon-green"><Inbox size={19} /></span><span className="stat-change"><TrendingUp size={13} /> 12٪</span></div><div className="stat-number">248</div><div className="stat-label">إجمالي البريد الوارد <span>هذا الشهر</span></div><div className="stat-bottom"><span>مقارنة بالشهر الماضي</span><b>+ 26 كتاب</b></div></article>
        <article className="stat-card"><div className="stat-card-top"><span className="stat-icon stat-icon-blue"><Send size={19} /></span><span className="stat-change"><TrendingUp size={13} /> 8٪</span></div><div className="stat-number">186</div><div className="stat-label">إجمالي البريد الصادر <span>هذا الشهر</span></div><div className="stat-bottom"><span>مقارنة بالشهر الماضي</span><b>+ 14 كتاب</b></div></article>
        <article className="stat-card"><div className="stat-card-top"><span className="stat-icon stat-icon-amber"><Clock3 size={19} /></span><span className="stat-overdue">تحتاج متابعة</span></div><div className="stat-number">17</div><div className="stat-label">كتب قيد الإجراء <span>حالياً</span></div><div className="stat-bottom"><span>منها 4 تجاوزت المدة</span><b className="text-amber">عرض القائمة <ArrowUpLeft size={13} /></b></div></article>
        <article className="stat-card"><div className="stat-card-top"><span className="stat-icon stat-icon-violet"><FilePlus2 size={19} /></span><span className="stat-month">هذا الأسبوع</span></div><div className="stat-number">32</div><div className="stat-label">كتب أُنجزت <span>هذا الأسبوع</span></div><div className="stat-bottom"><span>معدل الإنجاز</span><b>94٪</b></div></article>
      </section>
      <div className="dashboard-columns">
        <section className="panel recent-panel"><div className="panel-heading"><div><h2>آخر المراسلات</h2><p>تابع أحدث الكتب الواردة والصادرة</p></div><Link href="/dashboard/inbox" className="panel-link">عرض كل البريد <ArrowLeft size={15} /></Link></div>
          <div className="table-scroll"><table className="mail-table"><thead><tr><th>رقم الكتاب</th><th>الموضوع</th><th>الجهة</th><th>التاريخ</th><th>الحالة</th><th /></tr></thead><tbody>{recentMail.map((mail) => <tr key={mail.code}><td className="mail-code">{mail.code}</td><td className="mail-subject">{mail.title}</td><td>{mail.from}</td><td className="mail-date">{mail.date}</td><td><span className={`status-pill status-${mail.tone}`}><i />{mail.status}</span></td><td><button className="more-button" aria-label={`خيارات ${mail.code}`}><MoreHorizontal size={17} /></button></td></tr>)}</tbody></table></div>
          <div className="panel-mobile-list">{recentMail.slice(0, 3).map((mail) => <article className="mobile-mail-card" key={mail.code}><div><span className="mail-code">{mail.code}</span><span className={`status-pill status-${mail.tone}`}><i />{mail.status}</span></div><h3>{mail.title}</h3><p>{mail.from} · {mail.date}</p></article>)}</div>
          <Link href="/dashboard/inbox" className="mobile-view-all">عرض كل المراسلات <ArrowLeft size={15} /></Link>
        </section>
        <aside className="dashboard-side-panels">
          <section className="panel workflow-panel"><div className="panel-heading"><div><h2>حركة البريد</h2><p>نظرة سريعة لهذا الأسبوع</p></div><button className="more-button" aria-label="خيارات حركة البريد"><MoreHorizontal size={18} /></button></div><div className="chart-legend"><span><i className="legend-in" /> وارد</span><span><i className="legend-out" /> صادر</span></div><div className="mini-chart"><div className="chart-grid"><i /><i /><i /><i /></div><div className="chart-bars">{[{ d: "الأحد", a: 47, b: 28 }, { d: "الاثنين", a: 67, b: 39 }, { d: "الثلاثاء", a: 52, b: 49 }, { d: "الأربعاء", a: 78, b: 56 }, { d: "الخميس", a: 42, b: 34 }].map((bar) => <div className="chart-column" key={bar.d}><div className="bar-pair"><i className="bar-in" style={{ height: `${bar.a}%` }} /><i className="bar-out" style={{ height: `${bar.b}%` }} /></div><small>{bar.d}</small></div>)}</div></div><div className="chart-summary"><span>إجمالي الكتب هذا الأسبوع</span><b>126 كتاباً <span className="chart-up"><ArrowUpRight size={13} /> 18٪</span></b></div></section>
          <section className="quick-create-card"><span className="quick-create-icon"><FilePlus2 size={19} /></span><div><h3>هل لديك كتاب جديد؟</h3><p>سجّله وابدأ متابعة إجراءاته.</p></div><Link href="/dashboard/create" aria-label="إنشاء كتاب جديد"><ArrowLeft size={17} /></Link></section>
        </aside>
      </div>
      <div className="dashboard-disclaimer"><span className="demo-indicator" /> واجهة تجريبية · البيانات المعروضة لغرض معاينة التصميم</div>
    </div>
  );
}
