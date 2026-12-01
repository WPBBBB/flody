import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { toEnglishDigits } from "@/lib/number-format";

const bucketName = "mail-case-attachments";
type StoredFile = { id: string; path: string; name: string; mime_type: string; size: number };
type AttachmentRow = { id: string; case_id: string; category: "request" | "incoming" | "outgoing"; storage_path: string; file_name: string; mime_type: string; size_bytes: number; created_at?: string };
type StoredBook = { id: string; number: string; date: string; attachments: StoredFile[] };
type IncomingFile = { upload_path?: string; upload_key?: string; id?: string; path?: string; name?: string; mime_type?: string; size?: number };
type IncomingBook = { number: string; date: string; attachments: IncomingFile[] };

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
    const { data: rows, error: attachmentsError } = await admin.from("mail_case_attachments").select("id,case_id,category,storage_path,file_name,mime_type,size_bytes,created_at").eq("case_id", caseId).order("created_at").order("id");
    if (attachmentsError) return NextResponse.json({ error: `تعذر تحميل جدول المرفقات. شغّل ترحيل قاعدة البيانات أولاً: ${attachmentsError.message}` }, { status: 500 });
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
    const incomingBooks = [{ id: "incoming-book", number: item.incoming_number, date: item.incoming_date, attachments: signedIncoming }];
    const outgoingBooks = [{ id: "outgoing-book", number: item.outgoing_number, date: item.outgoing_date, attachments: signedOutgoing }];
    return NextResponse.json({ case: { ...item, subject: item.subject ?? "", concerned_entity: item.concerned_entity ?? "", request_attachments: signedRequest, incoming_books: incomingBooks, outgoing_books: outgoingBooks, attachments: signedFiles } });
  }

  const page = Math.max(1, Number.parseInt(url.searchParams.get("page") ?? "1", 10) || 1);
  const pageSize = 20;
  const status = url.searchParams.get("status") ?? "all";
  const search = toEnglishDigits((url.searchParams.get("q") ?? "").trim()).replace(/[,()%_*\\]/g, "");
  let listQuery = admin.from("mail_cases")
    .select("id,case_number,case_type,status,requester_name,requester_phone,request_details,incoming_number,incoming_date,outgoing_number,outgoing_date,created_at", { count: "exact" })
    .order("created_at", { ascending: false }).order("id", { ascending: false });
  if (["pending", "approved", "rejected", "in_progress", "completed"].includes(status)) listQuery = listQuery.eq("status", status);
  if (search) listQuery = listQuery.or(`case_number.ilike.%${search}%,requester_name.ilike.%${search}%,requester_phone.ilike.%${search}%`);
  const { data, count, error } = await listQuery.range((page - 1) * pageSize, page * pageSize - 1);
  if (error) return NextResponse.json({ error: `تعذر تحميل الحالات: ${error.message}` }, { status: 500 });
  const total = count ?? 0;
  const cases = (data ?? []).map((item) => ({ ...item, subject: item.request_details ?? "", concerned_entity: "", attachments: [] }));
  return NextResponse.json({ cases, page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) });
}

function isIsoDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00.000Z`));
}

export async function POST(request: Request) {
  const auth = await createSupabaseServerClient();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });

  const admin = createSupabaseAdminClient();
  const { data: profile, error: profileError } = await admin.from("users").select("is_active").eq("id", user.id).maybeSingle();
  if (profileError || !profile?.is_active) return NextResponse.json({ error: "الحساب غير نشط أو لا يملك ملف مستخدم." }, { status: 403 });

  const form = await request.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "تعذر قراءة بيانات الحالة." }, { status: 400 });
  const formData = form; const actorId = user.id;
  let payload: { requester_name?: string; requester_phone?: string; request_details?: string; request_attachments?: IncomingFile[]; incoming_books?: IncomingBook[]; outgoing_books?: IncomingBook[] };
  try { payload = JSON.parse(String(form.get("payload") ?? "{}")); } catch { return NextResponse.json({ error: "بيانات الحالة غير صالحة." }, { status: 400 }); }
  const requesterName = String(payload.requester_name ?? "").trim();
  const requesterPhone = toEnglishDigits(String(payload.requester_phone ?? "").trim());
  const requestDetails = String(payload.request_details ?? "").trim();
  const requestEntries = payload.request_attachments ?? [];
  const incomingEntries = payload.incoming_books ?? [];
  const outgoingEntries = payload.outgoing_books ?? [];
  const validBooks = (books: IncomingBook[]) => books.length === 1 && books.every((book) => toEnglishDigits(book.number ?? "").replace(/\D/g, "") && isIsoDate(book.date ?? "") && Array.isArray(book.attachments) && book.attachments.length > 0);
  if (!requesterName || requesterName.length > 200 || requestDetails.length > 10000 || requesterPhone.replace(/\D/g, "").length < 7 || !requestEntries.length || !validBooks(incomingEntries) || !validBooks(outgoingEntries)) return NextResponse.json({ error: "تحقق من بيانات صاحب الطلب وأرفق الملفات وأكمل بيانات كل كتاب." }, { status: 400 });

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
    const incomingBooks: StoredBook[] = [];
    for (const book of incomingEntries) incomingBooks.push({ id: crypto.randomUUID(), number: toEnglishDigits(book.number).replace(/\D/g, ""), date: book.date, attachments: await resolveFiles(book.attachments, "الكتاب الوارد") });
    const outgoingBooks: StoredBook[] = [];
    for (const book of outgoingEntries) outgoingBooks.push({ id: crypto.randomUUID(), number: toEnglishDigits(book.number).replace(/\D/g, ""), date: book.date, attachments: await resolveFiles(book.attachments, "الكتاب الصادر") });
    const firstIn = incomingBooks[0]; const firstOut = outgoingBooks[0]; const firstRequestFile = requestAttachments[0]; const firstOutgoingFile = firstOut.attachments[0];
    const row = { case_type: "incoming_outgoing", status: "pending", requester_name: requesterName, requester_phone: requesterPhone, request_details: requestDetails, incoming_number: firstIn.number, incoming_date: firstIn.date, outgoing_number: firstOut.number, outgoing_date: firstOut.date, attachment_path: firstRequestFile.path, attachment_name: firstRequestFile.name, attachment_mime_type: firstRequestFile.mime_type, attachment_size: firstRequestFile.size, outgoing_attachment_path: firstOutgoingFile.path, outgoing_attachment_name: firstOutgoingFile.name, outgoing_attachment_mime_type: firstOutgoingFile.mime_type, outgoing_attachment_size: firstOutgoingFile.size, created_by: user.id };
    const caseNumberBase = `${firstOut.date.replaceAll("-", "")}${firstIn.number}`;
    for (let attempt = 0; attempt < 1000; attempt++) {
      const caseNumber = attempt === 0 ? caseNumberBase : `${caseNumberBase}${String(attempt).padStart(3, "0")}`;
      const { data: created, error } = await admin.from("mail_cases").insert({ ...row, case_number: caseNumber }).select("id").single();
      if (!error && created) {
        const attachmentRows: Omit<AttachmentRow, "created_at">[] = [
          ...requestAttachments.map((file) => ({ id: file.id, case_id: created.id, category: "request" as const, storage_path: file.path, file_name: file.name, mime_type: file.mime_type, size_bytes: file.size, created_by: user.id })),
          ...incomingBooks.flatMap((book) => book.attachments.map((file) => ({ id: file.id, case_id: created.id, category: "incoming" as const, storage_path: file.path, file_name: file.name, mime_type: file.mime_type, size_bytes: file.size, created_by: user.id }))),
          ...outgoingBooks.flatMap((book) => book.attachments.map((file) => ({ id: file.id, case_id: created.id, category: "outgoing" as const, storage_path: file.path, file_name: file.name, mime_type: file.mime_type, size_bytes: file.size, created_by: user.id }))),
        ];
        const { error: attachmentError } = await admin.from("mail_case_attachments").insert(attachmentRows);
        if (attachmentError) {
          await admin.from("mail_cases").delete().eq("id", created.id);
          throw new Error(`تعذر تسجيل بيانات المرفقات: ${attachmentError.message}`);
        }
        return NextResponse.json({ case: { case_number: caseNumber, case_type: row.case_type, status: row.status } }, { status: 201 });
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
  const { data: profile } = await admin.from("users").select("is_active").eq("id", user.id).maybeSingle();
  if (!profile?.is_active) return NextResponse.json({ error: "الحساب غير نشط أو لا يملك ملف مستخدم." }, { status: 403 });

  if (request.headers.get("content-type")?.includes("application/json")) {
    const body = await request.json().catch(() => null) as { id?: string; action?: string } | null;
    if (!body?.id || !["confirm", "reject"].includes(body.action ?? "")) return NextResponse.json({ error: "الإجراء المطلوب غير صالح." }, { status: 400 });
    const status = body.action === "confirm" ? "approved" : "rejected";
    const { data, error } = await admin.from("mail_cases").update({ status }).eq("id", body.id).eq("status", "pending").select("id,status").maybeSingle();
    if (error) return NextResponse.json({ error: `تعذر تحديث حالة الطلب: ${error.message}` }, { status: 500 });
    if (!data) return NextResponse.json({ error: "الطلب لم يعد قيد الانتظار أو لم يتم العثور عليه." }, { status: 409 });
    return NextResponse.json({ case: data });
  }

  const form = await request.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "تعذر قراءة بيانات التعديل." }, { status: 400 });
  const formData = form; const actorId = user.id;
  let payload: { id?: string; requester_name?: string; requester_phone?: string; request_details?: string; request_attachments?: IncomingFile[]; incoming_books?: IncomingBook[]; outgoing_books?: IncomingBook[] };
  try { payload = JSON.parse(String(form.get("payload") ?? "{}")); } catch { return NextResponse.json({ error: "بيانات التعديل غير صالحة." }, { status: 400 }); }
  const id = String(payload.id ?? "");
  const requesterName = String(payload.requester_name ?? "").trim();
  const requesterPhone = toEnglishDigits(String(payload.requester_phone ?? "").trim());
  const requestDetails = String(payload.request_details ?? "").trim();
  const requestEntries = payload.request_attachments ?? [];
  const incomingEntries = payload.incoming_books ?? [];
  const outgoingEntries = payload.outgoing_books ?? [];
  const validBooks = (books: IncomingBook[]) => books.length === 1 && books.every((book) => toEnglishDigits(book.number ?? "").replace(/\D/g, "") && isIsoDate(book.date ?? "") && Array.isArray(book.attachments) && book.attachments.length > 0);
  if (!id || !requesterName || requesterName.length > 200 || requestDetails.length > 10000 || requesterPhone.replace(/\D/g, "").length < 7 || !requestEntries.length || !validBooks(incomingEntries) || !validBooks(outgoingEntries)) return NextResponse.json({ error: "تحقق من بيانات الحالة وأرفق الملفات وأكمل بيانات كل كتاب." }, { status: 400 });
  const { data: existing, error: existingError } = await admin.from("mail_cases").select("*").eq("id", id).maybeSingle();
  if (existingError || !existing) return NextResponse.json({ error: "لم يتم العثور على الحالة." }, { status: 404 });
  const { data: currentAttachmentRows, error: attachmentLoadError } = await admin.from("mail_case_attachments").select("id,case_id,category,storage_path,file_name,mime_type,size_bytes,created_at,created_by").eq("case_id", id);
  if (attachmentLoadError) return NextResponse.json({ error: `تعذر تحميل جدول المرفقات. شغّل ترحيل قاعدة البيانات أولاً: ${attachmentLoadError.message}` }, { status: 500 });
  const legacy = normalizeLegacy(existing as Record<string, any>);
  const allowed = new Map<string, StoredFile>();
  if (currentAttachmentRows?.length) (currentAttachmentRows as AttachmentRow[]).forEach((file) => allowed.set(file.id, { id: file.id, path: file.storage_path, name: file.file_name, mime_type: file.mime_type, size: file.size_bytes }));
  else [...legacy.request, ...legacy.incoming.flatMap((book) => book.attachments), ...legacy.outgoing.flatMap((book) => book.attachments)].forEach((file) => allowed.set(file.id, file));
  const uploadedPaths: string[] = [];
  async function resolveFiles(entries: IncomingFile[]): Promise<StoredFile[]> {
    const result: StoredFile[] = [];
    for (const entry of entries) {
      if (entry.id) {
        const old = allowed.get(entry.id);
        if (!old || old.path !== entry.path) throw new Error("يوجد مرفق غير تابع لهذه الحالة.");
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
    const requestAttachments = await resolveFiles(requestEntries);
    const incomingBooks: StoredBook[] = [];
    for (const book of incomingEntries) incomingBooks.push({ id: crypto.randomUUID(), number: toEnglishDigits(book.number).replace(/\D/g, ""), date: book.date, attachments: await resolveFiles(book.attachments) });
    const outgoingBooks: StoredBook[] = [];
    for (const book of outgoingEntries) outgoingBooks.push({ id: crypto.randomUUID(), number: toEnglishDigits(book.number).replace(/\D/g, ""), date: book.date, attachments: await resolveFiles(book.attachments) });
    const firstIn = incomingBooks[0]; const firstOut = outgoingBooks[0]; const firstReqFile = requestAttachments[0]; const firstOutFile = firstOut.attachments[0];
    const caseNumberBase = `${firstOut.date.replaceAll("-", "")}${firstIn.number}`;
    const changes = { case_type: "incoming_outgoing", requester_name: requesterName, requester_phone: requesterPhone, request_details: requestDetails, incoming_number: firstIn.number, incoming_date: firstIn.date, outgoing_number: firstOut.number, outgoing_date: firstOut.date, attachment_path: firstReqFile.path, attachment_name: firstReqFile.name, attachment_mime_type: firstReqFile.mime_type, attachment_size: firstReqFile.size, outgoing_attachment_path: firstOutFile.path, outgoing_attachment_name: firstOutFile.name, outgoing_attachment_mime_type: firstOutFile.mime_type, outgoing_attachment_size: firstOutFile.size };
    for (let attempt = 0; attempt < 1000; attempt++) {
      const caseNumber = attempt === 0 ? caseNumberBase : `${caseNumberBase}${String(attempt).padStart(3, "0")}`;
      const { error } = await admin.from("mail_cases").update({ ...changes, case_number: caseNumber }).eq("id", id);
      if (!error) {
        const desired = [
          ...requestAttachments.map((file) => ({ ...file, category: "request" as const })),
          ...incomingBooks.flatMap((book) => book.attachments.map((file) => ({ ...file, category: "incoming" as const }))),
          ...outgoingBooks.flatMap((book) => book.attachments.map((file) => ({ ...file, category: "outgoing" as const }))),
        ];
        const attachmentRows = desired.map((file) => ({ id: file.id, case_id: id, category: file.category, storage_path: file.path, file_name: file.name, mime_type: file.mime_type, size_bytes: file.size, created_by: user.id }));
        const { error: saveAttachmentsError } = await admin.from("mail_case_attachments").upsert(attachmentRows);
        if (saveAttachmentsError) throw new Error(`تم تحديث بيانات الحالة لكن تعذر حفظ قائمة المرفقات: ${saveAttachmentsError.message}`);
        const retainedIds = new Set(attachmentRows.map((file) => file.id));
        const retainedPaths = new Set(attachmentRows.map((file) => file.storage_path));
        const removedFiles = [...allowed.entries()].filter(([fileId, file]) => !retainedIds.has(fileId) && !retainedPaths.has(file.path));
        if (removedFiles.length) {
          const removedIds = removedFiles.map(([fileId]) => fileId).filter((fileId) => /^[0-9a-f-]{36}$/i.test(fileId));
          if (removedIds.length) await admin.from("mail_case_attachments").delete().eq("case_id", id).in("id", removedIds);
          const removedPaths = removedFiles.map(([, file]) => file.path);
          if (removedPaths.length) await admin.storage.from(bucketName).remove([...new Set(removedPaths)]);
        }
        return NextResponse.json({ case_number: caseNumber });
      }
      if (error.code !== "23505") throw new Error(`تعذر حفظ التعديل: ${error.message}`);
    }
    throw new Error("تعذر إنشاء رقم حالة فريد. أعد المحاولة.");
  } catch (error) {
    if (uploadedPaths.length) await admin.storage.from(bucketName).remove(uploadedPaths);
    const message = error instanceof Error ? error.message : "تعذر حفظ التعديل.";
    return NextResponse.json({ error: message }, { status: message.startsWith("تعذر رفع") ? 502 : message.startsWith("تعذر إنشاء رقم حالة") ? 409 : message.startsWith("تعذر حفظ") ? 500 : 400 });
  }
}
