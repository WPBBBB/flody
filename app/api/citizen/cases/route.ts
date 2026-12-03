import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { getActiveCitizen } from "@/lib/citizen-access";

const bucketName = "mail-case-attachments";
type AttachmentInput = { upload_path?: string; name?: string; mime_type?: string; size?: number };

export async function GET(request: Request) {
  const citizen = await getActiveCitizen();
  if (!citizen) return NextResponse.json({ error: "سجل الدخول إلى بوابة المواطن للمتابعة." }, { status: 401 });
  const url = new URL(request.url);
  const page = Math.max(1, Number.parseInt(url.searchParams.get("page") ?? "1", 10) || 1);
  const pageSize = 20;
  const localPhone = citizen.profile.phone.startsWith("+964") ? `0${citizen.profile.phone.slice(4)}` : citizen.profile.phone;
  const internationalDigits = citizen.profile.phone.replace(/\D/g, "");
  const { data, count, error } = await citizen.admin.from("mail_cases")
    .select("id,case_number,status,requester_name,subject,request_summary,request_details,concerned_entity,created_at", { count: "exact" })
    .or(`created_by.eq.${citizen.userId},requester_phone.eq.${citizen.profile.phone},requester_phone.eq.${localPhone},requester_phone.eq.${internationalDigits}`)
    .order("created_at", { ascending: false }).range((page - 1) * pageSize, page * pageSize - 1);
  if (error) return NextResponse.json({ error: "تعذر تحميل طلباتك حالياً." }, { status: 500 });
  const total = count ?? 0;
  const cases = (data ?? []).map((item) => ({ ...item, subject: item.subject || String(item.request_details ?? "").slice(0, 200), request_summary: item.request_summary || item.request_details || "" }));
  return NextResponse.json({ cases, page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) });
}

export async function POST(request: Request) {
  const citizen = await getActiveCitizen();
  if (!citizen) return NextResponse.json({ error: "انتهت جلسة الدخول. سجل الدخول مجدداً." }, { status: 401 });
  const body = await request.json().catch(() => null) as { subject?: string; request_summary?: string; concerned_entity?: string; attachments?: AttachmentInput[] } | null;
  const subject = String(body?.subject ?? "").trim();
  const summary = String(body?.request_summary ?? "").trim();
  const concernedEntity = String(body?.concerned_entity ?? "").trim();
  const attachments = body?.attachments;
  if (subject.length < 2 || subject.length > 200 || summary.length < 3 || summary.length > 1500 || concernedEntity.length < 2 || concernedEntity.length > 200 || !Array.isArray(attachments)) return NextResponse.json({ error: "أدخل موضوع الطلب والجهة المعنية ومختصراً صحيحاً عن الطلب." }, { status: 400 });
  const ownedPath = new RegExp(`^${citizen.userId}/[0-9a-f-]{36}$`, "i");
  if (attachments.some((file) => !file || typeof file.upload_path !== "string" || !ownedPath.test(file.upload_path) || typeof file.name !== "string" || !file.name.trim() || typeof file.size !== "number" || !Number.isFinite(file.size) || file.size <= 0)) {
    return NextResponse.json({ error: "تحقق من ملفات المرفقات." }, { status: 400 });
  }

  const cleanAttachments = attachments.map((file) => ({
    id: crypto.randomUUID(),
    path: file.upload_path!,
    name: file.name!.trim().slice(0, 255),
    mime_type: typeof file.mime_type === "string" && file.mime_type ? file.mime_type.slice(0, 150) : "application/octet-stream",
    size: file.size!,
  }));
  const firstAttachment = cleanAttachments[0];
  const datePart = new Date().toISOString().slice(0, 10).replaceAll("-", "");
  const caseNumber = `${datePart}${randomBytes(4).toString("hex").toUpperCase()}`;
  const { data: created, error: createError } = await citizen.admin.from("mail_cases").insert({
    case_number: caseNumber,
    case_type: "citizen_request",
    status: "pending",
    requester_name: citizen.profile.full_name,
    requester_phone: citizen.profile.phone,
    subject,
    request_summary: summary,
    request_details: summary,
    concerned_entity: concernedEntity,
    incoming_number: null,
    incoming_date: null,
    outgoing_number: null,
    outgoing_date: null,
    attachment_path: firstAttachment?.path ?? null,
    attachment_name: firstAttachment?.name ?? null,
    attachment_mime_type: firstAttachment?.mime_type ?? null,
    attachment_size: firstAttachment?.size ?? null,
    outgoing_attachment_path: null,
    outgoing_attachment_name: null,
    outgoing_attachment_mime_type: null,
    outgoing_attachment_size: null,
    request_attachments: cleanAttachments.map((file) => ({ id: file.id, path: file.path, name: file.name, mime_type: file.mime_type, size: file.size })),
    incoming_books: [],
    outgoing_books: [],
    created_by: citizen.userId,
  }).select("id,case_number").single();
  if (createError || !created) {
    if (cleanAttachments.length) await citizen.admin.storage.from(bucketName).remove(cleanAttachments.map((file) => file.path));
    console.error("Citizen case create failed:", createError?.message);
    return NextResponse.json({ error: "تعذر حفظ الطلب. تأكد من تطبيق تحديث قاعدة البيانات." }, { status: 500 });
  }

  if (cleanAttachments.length) {
    const { error: attachmentError } = await citizen.admin.from("mail_case_attachments").insert(cleanAttachments.map((file) => ({
      id: file.id,
      case_id: created.id,
      category: "request",
      storage_path: file.path,
      file_name: file.name,
      mime_type: file.mime_type,
      size_bytes: file.size,
      created_by: citizen.userId,
    })));
    if (attachmentError) {
      await citizen.admin.from("mail_cases").delete().eq("id", created.id);
      await citizen.admin.storage.from(bucketName).remove(cleanAttachments.map((file) => file.path));
      console.error("Citizen case attachments failed:", attachmentError.message);
      return NextResponse.json({ error: "تعذر حفظ مرفقات الطلب." }, { status: 500 });
    }
  }
  const { error: activityError } = await citizen.admin.from("mail_case_events").insert({
    case_id: created.id,
    event_type: "created",
    new_status: "pending",
    note: "تم استلام الطلب وإرساله للمراجعة.",
    actor_id: citizen.userId,
    actor_name: citizen.profile.full_name,
  });
  if (activityError) {
    await citizen.admin.from("mail_cases").delete().eq("id", created.id);
    if (cleanAttachments.length) await citizen.admin.storage.from(bucketName).remove(cleanAttachments.map((file) => file.path));
    console.error("Citizen case activity failed:", activityError.message);
    return NextResponse.json({ error: "تعذر حفظ سجل الطلب. تأكد من تطبيق تحديث قاعدة البيانات." }, { status: 500 });
  }
  return NextResponse.json({ ok: true, id: created.id, case_number: created.case_number }, { status: 201 });
}
