import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowRight, Check, Clock3, FileText } from "lucide-react";
import { getActiveCitizen } from "@/lib/citizen-access";
import { normalizeIraqiMobileNumber } from "@/lib/phone-format";
import { toEnglishDigits } from "@/lib/number-format";

export const dynamic = "force-dynamic";

const progressByStatus: Record<string, { label: string; percent: number; detail: string }> = {
  pending: { label: "قيد المراجعة", percent: 15, detail: "تم استلام الطلب وهو بانتظار مراجعته." },
  postponed: { label: "مؤجل", percent: 15, detail: "تم تأجيل الطلب، وسيتم تحديث حالته عند اتخاذ إجراء جديد." },
  approved: { label: "تم تأكيد الطلب", percent: 35, detail: "تم تأكيد الطلب، ويجري استكمال إجراءاته." },
  in_progress: { label: "قيد الإجراء", percent: 70, detail: "الطلب قيد التنفيذ حالياً." },
  completed: { label: "مكتمل", percent: 100, detail: "اكتملت إجراءات الطلب." },
  rejected: { label: "مرفوض", percent: 0, detail: "تم رفض الطلب." },
};

export default async function CitizenTrackPage({ params }: { params: Promise<{ caseId: string }> }) {
  const { caseId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(caseId)) notFound();
  const citizen = await getActiveCitizen();
  if (!citizen) redirect(`/citizen?next=${encodeURIComponent(`/citizen/track/${caseId}`)}`);

  const { data: item, error } = await citizen.admin.from("mail_cases")
    .select("id,case_number,case_type,status,requester_name,requester_phone,subject,request_summary,request_details,concerned_entity,created_at")
    .eq("id", caseId).maybeSingle();
  if (error || !item) notFound();
  const citizenPhone = normalizeIraqiMobileNumber(citizen.profile.phone);
  const ownerPhone = normalizeIraqiMobileNumber(item.requester_phone);
  if (!citizenPhone || !ownerPhone || citizenPhone !== ownerPhone) notFound();

  const progress = progressByStatus[item.status] ?? progressByStatus.pending;
  const subject = item.subject || String(item.request_details ?? "").slice(0, 200);
  const summary = item.request_summary || item.request_details || "";
  return <main className="citizen-track-page"><div className="citizen-track-heading"><Link href="/citizen/dashboard/requests" className="button button-outline"><ArrowRight size={16} /> طلباتي</Link><div><span>بوابة المواطن</span><h1>متابعة الطلب</h1></div></div>
    <section className="panel citizen-track-card"><header><span><FileText size={20} /></span><div><small>رقم الحالة</small><b dir="ltr">{toEnglishDigits(item.case_number)}</b></div><strong className={`citizen-status-pill ${progress.percent === 100 ? "completed" : item.status === "rejected" ? "rejected" : "pending"}`}><i />{progress.label}</strong></header>
      <div className="citizen-track-progress-label"><span>نسبة الإنجاز</span><b>{toEnglishDigits(String(progress.percent))}%</b></div><div className="citizen-track-progress"><i className={item.status} style={{ width: `${progress.percent}%` }} /></div><p className="citizen-track-detail"><Clock3 size={16} />{progress.detail}</p>
      <dl className="citizen-track-fields"><div><dt>موضوع الطلب</dt><dd>{subject || "—"}</dd></div><div><dt>الجهة المعنية</dt><dd>{item.concerned_entity || "—"}</dd></div><div><dt>مختصر عن الطلب</dt><dd>{summary || "—"}</dd></div><div><dt>صاحب الطلب</dt><dd>{item.requester_name}</dd></div><div><dt>تاريخ التقديم</dt><dd dir="ltr">{new Intl.DateTimeFormat("en-GB", { dateStyle: "short", numberingSystem: "latn" }).format(new Date(item.created_at))}</dd></div></dl>
      {item.status === "completed" && <p className="citizen-track-complete"><Check size={17} /> اكتملت إجراءات طلبك.</p>}
    </section>
  </main>;
}
