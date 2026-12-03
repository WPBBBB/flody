import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { toEnglishDigits } from "@/lib/number-format";
import { normalizeIraqiMobileNumber } from "@/lib/phone-format";

const bucketName = "mail-case-attachments";
type StoredFile = { id: string; path: string; name: string; mime_type: string; size: number };
type AttachmentRow = { id: string; case_id: string; category: "request" | "incoming" | "outgoing"; storage_path: string; file_name: string; mime_type: string; size_bytes: number; created_at?: string };
type StoredBook = { id: string; number: string; date: string; time?: string; attachments: StoredFile[] };
type IncomingFile = { upload_path?: string; upload_key?: string; id?: string; path?: string; name?: string; mime_type?: string; size?: number };

function normalizeLegacy(item: Record<string, any>) {
  const request = Array.isArray(item.request_attachments) && item.request_attachments.length ? item.request_attachments : item.attachment_path ? [{ id: "request", path: item.attachment_path, name: item.attachment_name, mime_type: item.attachment_mime_type, size: item.attachment_size }] : [];
  const incoming = Array.isArray(item.incoming_books) && item.incoming_books.length ? item.incoming_books : [{ id: "legacy-incoming", number: item.incoming_number, date: item.incoming_date, attachments: [] }];
  const outgoing = Array.isArray(item.outgoing_books) && item.outgoing_books.length ? item.outgoing_books : [{ id: "legacy-outgoing", number: item.outgoing_number, date: item.outgoing_date, attachments: item.outgoing_attachment_path ? [{ id: "outgoing", path: item.outgoing_attachment_path, name: item.outgoing_attachment_name, mime_type: item.outgoing_attachment_mime_type, size: item.outgoing_attachment_size }] : [] }];
  return { request: request as StoredFile[], incoming: incoming as StoredBook[], outgoing: outgoing as StoredBook[] };
}

export async function GET(request: Request) {
  const auth = await createSupabaseServerClient();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });

  const admin = createSupabaseAdminClient();
  const { data: profile } = await admin.from("users").select("is_active").eq("id", user.id).maybeSingle();
  if (!profile?.is_active) return NextResponse.json({ error: "الحساب غير نشط أو لا يملك ملف مستخدم." }, { status: 403 });

  const url = new URL(request.url);
  const caseId = url.searchParams.get("id");
  if (caseId) {
    const { data: item, error } = await admin.from("mail_cases").select("*").eq("id", caseId).maybeSingle();
    if (error) return NextResponse.json({ error: `تعذر تحميل الحالة: ${error.message}` }, { status: 500 });
    if (!item) return NextResponse.json({ error: "لم يتم العثور على الحالة." }, { status: 404 });
    const [{ data: rows, error: attachmentsError }, { data: events, error: eventsError }] = await Promise.all([
      admin.from("mail_case_attachments").select("id,case_id,category,storage_path,file_name,mime_type,size_bytes,created_at").eq("case_id", caseId).order("created_at").order("id"),
      admin.from("mail_case_events").select("id,event_type,previous_status,new_status,note,actor_id,actor_name,created_at").eq("case_id", caseId).order("created_at").order("id"),
    ]);
    if (attachmentsError) return NextResponse.json({ error: `تعذر تحميل جدول المرفقات. شغّل ترحيل قاعدة البيانات أولاً: ${attachmentsError.message}` }, { status: 500 });
    if (eventsError) return NextResponse.json({ error: `تعذر تحميل سجل مراحل العمل: ${eventsError.message}` }, { status: 500 });
    const attachmentRows = (rows ?? []) as AttachmentRow[];
    let specs = attachmentRows.map((file) => ({ id: file.id, path: file.storage_path, name: file.file_name, mime_type: file.mime_type, size: file.size_bytes, category: file.category }));
    if (!specs.length) {
      const legacy = normalizeLegacy(item as Record<string, any>);
      specs = [
        ...legacy.request.map((file) => ({ ...file, category: "request" as const })),
        ...legacy.incoming.flatMap((book) => book.attachments.map((file) => ({ ...file, category: "incoming" as const }))),
        ...legacy.outgoing.flatMap((book) => book.attachments.map((file) => ({ ...file, category: "outgoing" as const }))),
      ];
    }
    const titleFor = (category: string) => category === "request" ? "مرفق الطلب" : category === "incoming" ? "مرفق الكتاب الوارد" : "مرفق الكتاب الصادر";
    const { data: signedItems, error: signedError } = specs.length ? await admin.storage.from(bucketName).createSignedUrls(specs.map((file) => file.path), 3600) : { data: [], error: null };
    const signedById = new Map(specs.map((file, index) => [file.id, signedError || signedItems?.[index]?.error ? null : signedItems?.[index]?.signedUrl ?? null]));
    const withSigned = (file: typeof specs[number]) => ({ id: file.id, path: file.path, storage_path: file.path, name: file.name, mime_type: file.mime_type, size: file.size, title: titleFor(file.category), url: signedById.get(file.id) ?? null, download_url: `/api/cases/${item.id}/attachments/${file.id}/download` });
    const signedFiles = specs.map(withSigned);
    const signedRequest = signedFiles.filter((file) => specs.find((spec) => spec.id === file.id)?.category === "request");
    const signedIncoming = signedFiles.filter((file) => specs.find((spec) => spec.id === file.id)?.category === "incoming");
    const signedOutgoing = signedFiles.filter((file) => specs.find((spec) => spec.id === file.id)?.category === "outgoing");
    const storedIncomingBooks = Array.isArray(item.incoming_books) ? item.incoming_books as StoredBook[] : [];
    const hasIncomingBook = Boolean(item.incoming_number || item.incoming_date || signedIncoming.length || storedIncomingBooks.length);
    const incomingBooks = hasIncomingBook ? [{ id: "incoming-book", number: item.incoming_number, date: item.incoming_date, time: storedIncomingBooks[0]?.time ?? "", attachments: signedIncoming }] : [];
    const outgoingBooks = item.case_type === "incoming_outgoing" ? [{ id: "outgoing-book", number: item.outgoing_number, date: item.outgoing_date, attachments: signedOutgoing }] : [];
    const activity = events?.length ? events : [{ id: "history-not-available", event_type: "created", previous_status: null, new_status: null, note: "سُجل الطلب قبل تفعيل سجل مراحل العمل؛ الحالة الحالية ظاهرة ضمن البيانات.", actor_id: null, actor_name: "", created_at: item.created_at }];
    return NextResponse.json({ case: { ...item, subject: item.subject || String(item.request_details ?? "").slice(0, 200), request_summary: item.request_summary || item.request_details || "", concerned_entity: item.concerned_entity ?? "", request_attachments: signedRequest, incoming_books: incomingBooks, outgoing_books: outgoingBooks, attachments: signedFiles, activity } }, { headers: { "Cache-Control": "private, no-store" } });
  }

  const page = Math.max(1, Number.parseInt(url.searchParams.get("page") ?? "1", 10) || 1);
  const pageSize = 20;
  const status = url.searchParams.get("status") ?? "all";
  const officeQueue = url.searchParams.get("queue") === "office";
  const search = toEnglishDigits((url.searchParams.get("q") ?? "").trim()).replace(/[,()%_*\\]/g, "");
  let listQuery = admin.from("mail_cases")
    .select("id,case_number,case_type,status,requester_name,requester_phone,subject,request_summary,request_details,concerned_entity,incoming_number,incoming_date,outgoing_number,outgoing_date,created_at", { count: "exact" })
    .order("created_at", { ascending: true }).order("id", { ascending: true });
  const visibleStatuses = officeQueue ? ["approved", "in_progress"] : ["pending", "postponed"];
  if (visibleStatuses.includes(status)) listQuery = listQuery.eq("status", status);
  else listQuery = listQuery.in("status", visibleStatuses);
  if (search) listQuery = listQuery.or(`case_number.ilike.%${search}%,incoming_number.ilike.%${search}%,requester_name.ilike.%${search}%,requester_phone.ilike.%${search}%,subject.ilike.%${search}%,request_summary.ilike.%${search}%`);
  const { data, count, error } = await listQuery.range((page - 1) * pageSize, page * pageSize - 1);
  if (error) return NextResponse.json({ error: `تعذر تحميل الحالات: ${error.message}` }, { status: 500 });
  const total = count ?? 0;
  const cases = (data ?? []).map((item) => ({ ...item, subject: item.subject || String(item.request_details ?? "").slice(0, 200), request_summary: item.request_summary || item.request_details || "", concerned_entity: item.concerned_entity ?? "", attachments: [] }));
  return NextResponse.json({ cases, page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) });
}

function isIsoDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00.000Z`));
}

async function confirmWithIncomingBook(admin: ReturnType<typeof createSupabaseAdminClient>, userId: string, actorName: string, body: { id: string; incoming_number?: string; incoming_date?: string; incoming_time?: string; incoming_attachments?: IncomingFile[]; note?: string }) {
  const incomingNumber = toEnglishDigits(String(body.incoming_number ?? "")).replace(/\D/g, "");
  const incomingDate = String(body.incoming_date ?? "");
  const incomingTime = String(body.incoming_time ?? "");
  const incomingEntries = body.incoming_attachments ?? [];
  if (!incomingNumber || incomingNumber.length > 50 || !isIsoDate(incomingDate) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(incomingTime) || !Array.isArray(incomingEntries) || !incomingEntries.length) {
    return NextResponse.json({ error: "أدخل رقم وتاريخ ووقت الوارد وأرفق ملفاً واحداً على الأقل." }, { status: 400 });
  }

  const { data: existing, error: loadError } = await admin.from("mail_cases").select("*").eq("id", body.id).maybeSingle();
  if (loadError) return NextResponse.json({ error: `تعذر تحميل الحالة: ${loadError.message}` }, { status: 500 });
  if (!existing) return NextResponse.json({ error: "لم يتم العثور على الحالة." }, { status: 404 });
  if (!["pending", "postponed"].includes(existing.status)) return NextResponse.json({ error: "لا يمكن تأكيد هذه الحالة الآن." }, { status: 409 });

  const uploadedPaths: string[] = [];
  const newFiles: StoredFile[] = [];
  for (const entry of incomingEntries) {
    if (!entry.upload_path || !entry.upload_path.startsWith(`${userId}/`) || !/^[0-9a-f-]{36}\/[0-9a-f-]{36}$/i.test(entry.upload_path) || !entry.name || !entry.size || entry.size <= 0) {
      return NextResponse.json({ error: "بيانات أحد مرفقات كتاب الوارد غير صالحة." }, { status: 400 });
    }
    uploadedPaths.push(entry.upload_path);
    newFiles.push({ id: crypto.randomUUID(), path: entry.upload_path, name: entry.name.slice(0, 255), mime_type: entry.mime_type || "application/octet-stream", size: entry.size });
  }

  const { data: currentRows, error: filesLoadError } = await admin.from("mail_case_attachments").select("id,case_id,category,storage_path,file_name,mime_type,size_bytes,created_at").eq("case_id", body.id).eq("category", "incoming").order("created_at").order("id");
  if (filesLoadError) return NextResponse.json({ error: `تعذر تحميل مرفقات الوارد الحالية: ${filesLoadError.message}` }, { status: 500 });
  const previousBooks = Array.isArray(existing.incoming_books) ? existing.incoming_books as StoredBook[] : [];
  const currentIncomingFiles: StoredFile[] = (currentRows as AttachmentRow[] ?? []).map((file) => ({ id: file.id, path: file.storage_path, name: file.file_name, mime_type: file.mime_type, size: file.size_bytes }));
  if (!currentIncomingFiles.length) {
    const legacyIncoming = normalizeLegacy(existing as Record<string, any>).incoming;
    currentIncomingFiles.push(...legacyIncoming.flatMap((book) => book.attachments));
  }
  const bookAttachments = [...currentIncomingFiles, ...newFiles];
  const incomingBook: StoredBook = { id: previousBooks[0]?.id ?? crypto.randomUUID(), number: incomingNumber, date: incomingDate, time: incomingTime, attachments: bookAttachments };
  const newRows = newFiles.map((file) => ({ id: file.id, case_id: body.id, category: "incoming" as const, storage_path: file.path, file_name: file.name, mime_type: file.mime_type, size_bytes: file.size, created_by: userId }));
  let rowsInserted = false;
  let caseUpdated = false;
  try {
    const { error: insertError } = await admin.from("mail_case_attachments").insert(newRows);
    if (insertError) throw new Error(`تعذر تسجيل مرفقات كتاب الوارد: ${insertError.message}`);
    rowsInserted = true;

    const { data: updated, error: updateError } = await admin.from("mail_cases").update({ status: "approved", incoming_number: incomingNumber, incoming_date: incomingDate, incoming_books: [incomingBook] }).eq("id", body.id).in("status", ["pending", "postponed"]).select("id,status,incoming_number,incoming_date").maybeSingle();
    if (updateError) throw new Error(`تعذر تأكيد الطلب: ${updateError.message}`);
    if (!updated) throw new Error("الطلب لم يعد قيد الانتظار أو لم يتم العثور عليه.");
    caseUpdated = true;

    const optionalNote = String(body.note ?? "").trim();
    const actionNote = `تم تسجيل كتاب الوارد رقم ${incomingNumber} بتاريخ ${incomingDate} الساعة ${incomingTime}.${optionalNote ? `\nملاحظة: ${optionalNote}` : ""}`;
    const { error: activityError } = await admin.from("mail_case_events").insert({ case_id: body.id, event_type: "status_changed", previous_status: existing.status, new_status: "approved", note: actionNote, actor_id: userId, actor_name: actorName });
    if (activityError) throw new Error(`تم تأكيد الطلب لكن تعذر تسجيل مرحلة العمل: ${activityError.message}`);
    return NextResponse.json({ case: { ...updated, incoming_books: [incomingBook] } });
  } catch (error) {
    if (caseUpdated) await admin.from("mail_cases").update({ status: existing.status, incoming_number: existing.incoming_number, incoming_date: existing.incoming_date, incoming_books: existing.incoming_books }).eq("id", body.id);
    if (rowsInserted) await admin.from("mail_case_attachments").delete().eq("case_id", body.id).in("id", newFiles.map((file) => file.id));
    if (uploadedPaths.length) await admin.storage.from(bucketName).remove(uploadedPaths);
    const message = error instanceof Error ? error.message : "تعذر تأكيد الطلب.";
    return NextResponse.json({ error: message }, { status: message.includes("لم يعد") ? 409 : 500 });
  }
}

export async function POST(request: Request) {
  const auth = await createSupabaseServerClient();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });

  const admin = createSupabaseAdminClient();
  const { data: profile, error: profileError } = await admin.from("users").select("is_active,full_name").eq("id", user.id).maybeSingle();
  if (profileError || !profile?.is_active) return NextResponse.json({ error: "الحساب غير نشط أو لا يملك ملف مستخدم." }, { status: 403 });

  const form = await request.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "تعذر قراءة بيانات الحالة." }, { status: 400 });
  const formData = form; const actorId = user.id;
  let payload: { requester_name?: string; requester_phone?: string; subject?: string; request_summary?: string; request_attachments?: IncomingFile[] };
  try { payload = JSON.parse(String(form.get("payload") ?? "{}")); } catch { return NextResponse.json({ error: "بيانات الحالة غير صالحة." }, { status: 400 }); }
  const requesterName = String(payload.requester_name ?? "").trim();
  const requesterPhone = normalizeIraqiMobileNumber(String(payload.requester_phone ?? "")) ?? "";
  const subject = String(payload.subject ?? "").trim();
  const requestSummary = String(payload.request_summary ?? "").trim();
  const requestEntries = payload.request_attachments ?? [];
  if (!requesterName || requesterName.length > 200 || !requesterPhone || subject.length < 2 || subject.length > 200 || requestSummary.length < 3 || requestSummary.length > 1500 || !requestEntries.length) return NextResponse.json({ error: "أدخل رقم هاتف عراقياً صحيحاً، وتحقق من موضوع الطلب ومختصره وأرفق ملفاً واحداً على الأقل." }, { status: 400 });

  const uploadedPaths: string[] = [];
  async function resolveFiles(entries: IncomingFile[], label: string): Promise<StoredFile[]> {
    const result: StoredFile[] = [];
    for (const entry of entries) {
      if (entry.upload_path) {
        if (!entry.upload_path.startsWith(`${actorId}/`) || !/^[0-9a-f-]{36}\/[0-9a-f-]{36}$/i.test(entry.upload_path) || !entry.name || !entry.size || entry.size <= 0) throw new Error(`بيانات ملف ${label} غير صالحة.`);
        uploadedPaths.push(entry.upload_path);
        result.push({ id: crypto.randomUUID(), path: entry.upload_path, name: entry.name.slice(0, 255), mime_type: entry.mime_type || "application/octet-stream", size: entry.size });
        continue;
      }
      const file = entry.upload_key ? formData.get(entry.upload_key) : null;
      if (!(file instanceof File) || !file.size) throw new Error(`تعذر العثور على ملف ${label}.`);
      const path = `${actorId}/${crypto.randomUUID()}`;
      const { error } = await admin.storage.from(bucketName).upload(path, await file.arrayBuffer(), { contentType: file.type || "application/octet-stream", upsert: false });
      if (error) throw new Error(`تعذر رفع ${label}: ${error.message}`);
      uploadedPaths.push(path);
      result.push({ id: crypto.randomUUID(), path, name: file.name.slice(0, 255), mime_type: file.type || "application/octet-stream", size: file.size });
    }
    return result;
  }
  try {
    const requestAttachments = await resolveFiles(requestEntries, "مرفق الطلب");
    const firstRequestFile = requestAttachments[0];
    const dateParts = new Intl.DateTimeFormat("en", { timeZone: "Asia/Baghdad", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
    const caseDate = `${dateParts.find((part) => part.type === "year")?.value}${dateParts.find((part) => part.type === "month")?.value}${dateParts.find((part) => part.type === "day")?.value}`;
    const row = { case_type: "employee_request", status: "pending", requester_name: requesterName, requester_phone: requesterPhone, subject, request_summary: requestSummary, request_details: requestSummary, incoming_number: null, incoming_date: null, outgoing_number: null, outgoing_date: null, attachment_path: firstRequestFile.path, attachment_name: firstRequestFile.name, attachment_mime_type: firstRequestFile.mime_type, attachment_size: firstRequestFile.size, outgoing_attachment_path: null, outgoing_attachment_name: null, outgoing_attachment_mime_type: null, outgoing_attachment_size: null, request_attachments: requestAttachments, incoming_books: [], outgoing_books: [], created_by: user.id };
    for (let attempt = 0; attempt < 1000; attempt++) {
      const caseNumber = `${caseDate}${crypto.randomUUID().replaceAll("-", "").slice(0, 8).toUpperCase()}`;
      const { data: created, error } = await admin.from("mail_cases").insert({ ...row, case_number: caseNumber }).select("id").single();
      if (!error && created) {
        const attachmentRows: Omit<AttachmentRow, "created_at">[] = [
          ...requestAttachments.map((file) => ({ id: file.id, case_id: created.id, category: "request" as const, storage_path: file.path, file_name: file.name, mime_type: file.mime_type, size_bytes: file.size, created_by: user.id })),
        ];
        const { error: attachmentError } = await admin.from("mail_case_attachments").insert(attachmentRows);
        if (attachmentError) {
          await admin.from("mail_cases").delete().eq("id", created.id);
          throw new Error(`تعذر تسجيل بيانات المرفقات: ${attachmentError.message}`);
        }
        const { error: activityError } = await admin.from("mail_case_events").insert({ case_id: created.id, event_type: "created", new_status: "pending", note: "تم تسجيل الحالة وإرسالها للمراجعة.", actor_id: user.id, actor_name: profile.full_name });
        if (activityError) {
          await admin.from("mail_cases").delete().eq("id", created.id);
          throw new Error(`تعذر تسجيل مرحلة الحالة: ${activityError.message}`);
        }
        return NextResponse.json({ case: { id: created.id, case_number: caseNumber, case_type: row.case_type, status: row.status, requester_name: requesterName, subject, request_summary: requestSummary } }, { status: 201 });
      }
      if (error.code !== "23505") throw new Error(`تعذر تسجيل الحالة: ${error.message}`);
    }
    throw new Error("تعذر إنشاء رقم حالة فريد. أعد المحاولة.");
  } catch (error) {
    if (uploadedPaths.length) await admin.storage.from(bucketName).remove(uploadedPaths);
    const message = error instanceof Error ? error.message : "تعذر تسجيل الحالة.";
    return NextResponse.json({ error: message }, { status: message.startsWith("تعذر إنشاء رقم حالة") ? 409 : message.startsWith("تعذر رفع") ? 502 : 400 });
  }
}

export async function PATCH(request: Request) {
  const auth = await createSupabaseServerClient();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  const admin = createSupabaseAdminClient();
  const { data: profile } = await admin.from("users").select("is_active,full_name").eq("id", user.id).maybeSingle();
  if (!profile?.is_active) return NextResponse.json({ error: "الحساب غير نشط أو لا يملك ملف مستخدم." }, { status: 403 });

  if (request.headers.get("content-type")?.includes("application/json")) {
    const body = await request.json().catch(() => null) as { id?: string; action?: string; note?: string } | null;
    if (!body?.id || !["confirm", "reject", "postpone", "finish", "final_reject", "office_confirm"].includes(body.action ?? "")) return NextResponse.json({ error: "الإجراء المطلوب غير صالح." }, { status: 400 });
    const note = String(body.note ?? "").trim();
    if (note.length > 2000) return NextResponse.json({ error: "يجب ألا تتجاوز الملاحظة 2000 حرف." }, { status: 400 });
    if (body.action === "confirm") return confirmWithIncomingBook(admin, user.id, profile.full_name, body as { id: string; incoming_number?: string; incoming_date?: string; incoming_time?: string; incoming_attachments?: IncomingFile[]; note?: string });
    if (body.action === "finish" || body.action === "final_reject" || body.action === "office_confirm") {
      const nextStatus = body.action === "finish" ? "completed" : body.action === "final_reject" ? "rejected" : "in_progress";
      const { data: existing, error: existingError } = await admin.from("mail_cases").select("status").eq("id", body.id).maybeSingle();
      if (existingError) return NextResponse.json({ error: `تعذر تحميل الحالة: ${existingError.message}` }, { status: 500 });
      if (!existing) return NextResponse.json({ error: "لم يتم العثور على الحالة." }, { status: 404 });
      const allowedPreviousStatuses = body.action === "office_confirm" ? ["approved"] : ["approved", "in_progress"];
      if (!allowedPreviousStatuses.includes(existing.status)) return NextResponse.json({ error: "لا يمكن تنفيذ هذا الإجراء على الحالة الحالية." }, { status: 409 });
      const { data, error } = await admin.from("mail_cases").update({ status: nextStatus }).eq("id", body.id).in("status", allowedPreviousStatuses).select("id,status").maybeSingle();
      if (error) return NextResponse.json({ error: `تعذر تحديث حالة الطلب: ${error.message}` }, { status: 500 });
      if (!data) return NextResponse.json({ error: "تم تحديث الحالة من مستخدم آخر. أعد تحميل القائمة." }, { status: 409 });
      const actionNote = body.action === "finish" ? "تم إنهاء الإجراء وإكمال الطلب من بريد المكتب." : body.action === "final_reject" ? "تم الرفض النهائي للطلب من بريد المكتب." : "تم تأكيد كتاب الوارد من مدير المكتب.";
      const eventNote = `${actionNote}${note ? `\nملاحظة: ${note}` : ""}`;
      const { error: activityError } = await admin.from("mail_case_events").insert({ case_id: body.id, event_type: "status_changed", previous_status: existing.status, new_status: nextStatus, note: eventNote, actor_id: user.id, actor_name: profile.full_name });
      if (activityError) {
        await admin.from("mail_cases").update({ status: existing.status }).eq("id", body.id).eq("status", nextStatus);
        return NextResponse.json({ error: `تعذر تسجيل الإجراء في سجل الحالة: ${activityError.message}` }, { status: 500 });
      }
      return NextResponse.json({ case: data });
    }
    const status = body.action === "confirm" ? "approved" : body.action === "reject" ? "rejected" : "postponed";
    const { data: existing, error: existingError } = await admin.from("mail_cases").select("status").eq("id", body.id).maybeSingle();
    if (existingError) return NextResponse.json({ error: `تعذر تحميل الحالة: ${existingError.message}` }, { status: 500 });
    if (!existing) return NextResponse.json({ error: "لم يتم العثور على الحالة." }, { status: 404 });
    const { data, error } = await admin.from("mail_cases").update({ status }).eq("id", body.id).in("status", ["pending", "postponed"]).select("id,status").maybeSingle();
    if (error) return NextResponse.json({ error: `تعذر تحديث حالة الطلب: ${error.message}` }, { status: 500 });
    if (!data) return NextResponse.json({ error: "الطلب لم يعد قيد الانتظار أو لم يتم العثور عليه." }, { status: 409 });
    const { error: activityError } = await admin.from("mail_case_events").insert({ case_id: body.id, event_type: "status_changed", previous_status: existing.status, new_status: status, note: note || null, actor_id: user.id, actor_name: profile.full_name });
    if (activityError) return NextResponse.json({ error: `تم تحديث الحالة لكن تعذر حفظ سجل الإجراء: ${activityError.message}` }, { status: 500 });
    return NextResponse.json({ case: data });
  }

  const form = await request.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "تعذر قراءة بيانات التعديل." }, { status: 400 });
  const formData = form; const actorId = user.id;
  let payload: { id?: string; requester_name?: string; requester_phone?: string; subject?: string; request_summary?: string; request_attachments?: IncomingFile[]; incoming_number?: string; incoming_date?: string; incoming_time?: string; incoming_attachments?: IncomingFile[] };
  try { payload = JSON.parse(String(form.get("payload") ?? "{}")); } catch { return NextResponse.json({ error: "بيانات التعديل غير صالحة." }, { status: 400 }); }
  const id = String(payload.id ?? "");
  const requesterName = String(payload.requester_name ?? "").trim();
  const requesterPhone = normalizeIraqiMobileNumber(String(payload.requester_phone ?? "")) ?? "";
  const subject = String(payload.subject ?? "").trim();
  const requestSummary = String(payload.request_summary ?? "").trim();
  const requestEntries = payload.request_attachments ?? [];
  const updateIncomingBook = Array.isArray(payload.incoming_attachments);
  const incomingNumber = toEnglishDigits(String(payload.incoming_number ?? "")).replace(/\D/g, "");
  const incomingDate = String(payload.incoming_date ?? "");
  const incomingTime = String(payload.incoming_time ?? "");
  if (!id || !requesterName || requesterName.length > 200 || !requesterPhone || subject.length < 2 || subject.length > 200 || requestSummary.length < 3 || requestSummary.length > 1500 || !requestEntries.length) return NextResponse.json({ error: "أدخل رقم هاتف عراقياً صحيحاً، وتحقق من موضوع الطلب ومختصره ومرفقاته." }, { status: 400 });
  if (updateIncomingBook && (!incomingNumber || incomingNumber.length > 50 || !isIsoDate(incomingDate) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(incomingTime) || !payload.incoming_attachments?.length)) return NextResponse.json({ error: "أدخل رقم وتاريخ ووقت الوارد وأبقِ مرفقاً واحداً على الأقل." }, { status: 400 });
  const { data: existing, error: existingError } = await admin.from("mail_cases").select("*").eq("id", id).maybeSingle();
  if (existingError || !existing) return NextResponse.json({ error: "لم يتم العثور على الحالة." }, { status: 404 });
  const editableRequestType = ["citizen_request", "employee_request"].includes(existing.case_type) && ["approved", "in_progress"].includes(existing.status);
  if (existing.case_type !== "incoming_outgoing" && !editableRequestType) return NextResponse.json({ error: "لا يمكن تعديل بيانات هذا الطلب من بريد المكتب." }, { status: 409 });
  if (updateIncomingBook && !["approved", "in_progress"].includes(existing.status)) return NextResponse.json({ error: "لا يمكن تعديل بيانات كتاب الوارد قبل تأكيد الطلب." }, { status: 409 });
  if (existing.status === "rejected") return NextResponse.json({ error: "الحالة مرفوضة ومؤرشفة، ولا يمكن تعديلها." }, { status: 409 });
  const { data: currentAttachmentRows, error: attachmentLoadError } = await admin.from("mail_case_attachments").select("id,case_id,category,storage_path,file_name,mime_type,size_bytes,created_at,created_by").eq("case_id", id);
  if (attachmentLoadError) return NextResponse.json({ error: `تعذر تحميل جدول المرفقات. شغّل ترحيل قاعدة البيانات أولاً: ${attachmentLoadError.message}` }, { status: 500 });
  const legacy = normalizeLegacy(existing as Record<string, any>);
  const attachmentRows = (currentAttachmentRows ?? []) as AttachmentRow[];
  const allowed = new Map<string, StoredFile>();
  const allowedCategories = new Map<string, "request" | "incoming" | "outgoing">();
  if (attachmentRows.length) attachmentRows.forEach((file) => { allowed.set(file.id, { id: file.id, path: file.storage_path, name: file.file_name, mime_type: file.mime_type, size: file.size_bytes }); allowedCategories.set(file.id, file.category); });
  else {
    legacy.request.forEach((file) => { allowed.set(file.id, file); allowedCategories.set(file.id, "request"); });
    legacy.incoming.flatMap((book) => book.attachments).forEach((file) => { allowed.set(file.id, file); allowedCategories.set(file.id, "incoming"); });
    legacy.outgoing.flatMap((book) => book.attachments).forEach((file) => { allowed.set(file.id, file); allowedCategories.set(file.id, "outgoing"); });
  }
  let existingBookFiles = attachmentRows.length
    ? attachmentRows.filter((file) => file.category !== "request").map((file) => ({ file: { id: file.id, path: file.storage_path, name: file.file_name, mime_type: file.mime_type, size: file.size_bytes }, category: file.category as "incoming" | "outgoing" }))
    : [
        ...legacy.incoming.flatMap((book) => book.attachments.map((file) => ({ file, category: "incoming" as const }))),
        ...legacy.outgoing.flatMap((book) => book.attachments.map((file) => ({ file, category: "outgoing" as const }))),
      ];
  const uploadedPaths: string[] = [];
  async function resolveFiles(entries: IncomingFile[], expectedCategory: "request" | "incoming"): Promise<StoredFile[]> {
    const result: StoredFile[] = [];
    for (const entry of entries) {
      if (entry.id) {
        const old = allowed.get(entry.id);
        if (!old || old.path !== entry.path || allowedCategories.get(entry.id) !== expectedCategory) throw new Error("يوجد مرفق غير تابع لهذا القسم من الحالة.");
        result.push({ ...old, id: /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(old.id) ? old.id : crypto.randomUUID() }); continue;
      }
      if (entry.upload_path) {
        if (!entry.upload_path.startsWith(`${actorId}/`) || !/^[0-9a-f-]{36}\/[0-9a-f-]{36}$/i.test(entry.upload_path) || !entry.name || !entry.size || entry.size <= 0) throw new Error("بيانات أحد الملفات المرفوعة غير صالحة.");
        uploadedPaths.push(entry.upload_path);
        result.push({ id: crypto.randomUUID(), path: entry.upload_path, name: entry.name.slice(0, 255), mime_type: entry.mime_type || "application/octet-stream", size: entry.size });
        continue;
      }
      const file = entry.upload_key ? formData.get(entry.upload_key) : null;
      if (!(file instanceof File) || !file.size) throw new Error("تعذر العثور على أحد الملفات المرفوعة.");
      const path = `${actorId}/${crypto.randomUUID()}`;
      const { error } = await admin.storage.from(bucketName).upload(path, await file.arrayBuffer(), { contentType: file.type || "application/octet-stream", upsert: false });
      if (error) throw new Error(`تعذر رفع المرفق: ${error.message}`);
      uploadedPaths.push(path); result.push({ id: crypto.randomUUID(), path, name: file.name.slice(0, 255), mime_type: file.type || "application/octet-stream", size: file.size });
    }
    return result;
  }
  try {
    const requestAttachments = await resolveFiles(requestEntries, "request");
    let incomingAttachments: StoredFile[] | null = null;
    let incomingBook: StoredBook | null = null;
    if (updateIncomingBook) {
      incomingAttachments = await resolveFiles(payload.incoming_attachments ?? [], "incoming");
      const previousBooks = Array.isArray(existing.incoming_books) ? existing.incoming_books as StoredBook[] : [];
      incomingBook = { ...(previousBooks[0] ?? {}), id: previousBooks[0]?.id ?? crypto.randomUUID(), number: incomingNumber, date: incomingDate, time: incomingTime, attachments: incomingAttachments };
      existingBookFiles = [
        ...existingBookFiles.filter(({ category }) => category === "outgoing"),
        ...incomingAttachments.map((file) => ({ file, category: "incoming" as const })),
      ];
    }
    const firstRequestFile = requestAttachments[0];
    const caseUpdate: Record<string, unknown> = { requester_name: requesterName, requester_phone: requesterPhone, subject, request_summary: requestSummary, request_details: requestSummary, attachment_path: firstRequestFile.path, attachment_name: firstRequestFile.name, attachment_mime_type: firstRequestFile.mime_type, attachment_size: firstRequestFile.size };
    if (incomingBook) Object.assign(caseUpdate, { incoming_number: incomingNumber, incoming_date: incomingDate, incoming_books: [incomingBook] });
    const { error: updateError } = await admin.from("mail_cases").update(caseUpdate).eq("id", id);
    if (updateError) throw new Error(`تعذر حفظ التعديل: ${updateError.message}`);

    const desired = [
      ...requestAttachments.map((file) => ({ ...file, category: "request" as const })),
      ...existingBookFiles.map(({ file, category }) => ({ ...file, category })),
    ];
    const updatedAttachments = desired.map((file) => ({ id: /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(file.id) ? file.id : crypto.randomUUID(), case_id: id, category: file.category, storage_path: file.path, file_name: file.name, mime_type: file.mime_type, size_bytes: file.size, created_by: user.id }));
    const { error: saveAttachmentsError } = await admin.from("mail_case_attachments").upsert(updatedAttachments);
    if (saveAttachmentsError) throw new Error(`تم تحديث بيانات الحالة لكن تعذر حفظ قائمة المرفقات: ${saveAttachmentsError.message}`);
    const retainedIds = new Set(updatedAttachments.map((file) => file.id));
    const retainedPaths = new Set(updatedAttachments.map((file) => file.storage_path));
    const removedFiles = [...allowed.entries()].filter(([fileId, file]) => !retainedIds.has(fileId) && !retainedPaths.has(file.path));
    if (removedFiles.length) {
      const removedIds = removedFiles.map(([fileId]) => fileId).filter((fileId) => /^[0-9a-f-]{36}$/i.test(fileId));
      if (removedIds.length) await admin.from("mail_case_attachments").delete().eq("case_id", id).in("id", removedIds);
      const removedPaths = removedFiles.map(([, file]) => file.path);
      if (removedPaths.length) await admin.storage.from(bucketName).remove([...new Set(removedPaths)]);
    }
    const activityNote = incomingBook ? "تم تعديل بيانات الطلب وكتاب الوارد ومرفقاته." : "تم تعديل بيانات الطلب الأساسية أو مرفقاته.";
    const { error: activityError } = await admin.from("mail_case_events").insert({ case_id: id, event_type: "data_updated", note: activityNote, actor_id: user.id, actor_name: profile.full_name });
    if (activityError) throw new Error(`تم حفظ التعديلات لكن تعذر تسجيلها في سجل الحالة: ${activityError.message}`);
    return NextResponse.json({ case_number: existing.case_number });
  } catch (error) {
    if (uploadedPaths.length) await admin.storage.from(bucketName).remove(uploadedPaths);
    const message = error instanceof Error ? error.message : "تعذر حفظ التعديل.";
    return NextResponse.json({ error: message }, { status: message.startsWith("تعذر رفع") ? 502 : message.startsWith("تعذر إنشاء رقم حالة") ? 409 : message.startsWith("تعذر حفظ") ? 500 : 400 });
  }
}
