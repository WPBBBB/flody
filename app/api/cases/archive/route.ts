import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/supabase/require-admin";
import { toEnglishDigits } from "@/lib/number-format";

const archivedStatuses = ["completed", "rejected", "postponed"] as const;
const bucketName = "mail-case-attachments";
const pageSize = 20;

async function requireEmployee() {
  const auth = await createSupabaseServerClient();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) return { response: NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 }) };
  const admin = createSupabaseAdminClient();
  const { data: profile, error } = await admin.from("users").select("is_active").eq("id", user.id).maybeSingle();
  if (error || !profile?.is_active) return { response: NextResponse.json({ error: "الحساب غير نشط أو لا يملك ملف مستخدم." }, { status: 403 }) };
  return { admin };
}

function normalizeSearch(value: string) {
  return toEnglishDigits(value.trim()).replace(/[,()%_*\\]/g, "");
}

function collectStoragePaths(value: unknown, paths: Set<string>) {
  if (Array.isArray(value)) { for (const item of value) collectStoragePaths(item, paths); return; }
  if (!value || typeof value !== "object") return;
  for (const [key, child] of Object.entries(value)) {
    if (["path", "storage_path", "attachment_path", "outgoing_attachment_path"].includes(key)
      && typeof child === "string" && child && !child.startsWith("http")) paths.add(child);
    else collectStoragePaths(child, paths);
  }
}

export async function DELETE(request: Request) {
  const gate = await requireAdmin();
  if ("response" in gate) return gate.response;
  const body = await request.json().catch(() => null) as { ids?: unknown } | null;
  if (!Array.isArray(body?.ids)) return NextResponse.json({ error: "حدد حالة واحدة على الأقل لحذفها." }, { status: 400 });
  const ids = [...new Set(body.ids.filter((id): id is string => typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id)))];
  if (!ids.length || ids.length > 100) return NextResponse.json({ error: "قائمة الحالات المحددة غير صالحة." }, { status: 400 });

  const { data: selected, error: selectError } = await gate.admin.from("mail_cases")
    .select("id,status,attachment_path,outgoing_attachment_path,request_attachments,incoming_books,outgoing_books")
    .in("id", ids).in("status", [...archivedStatuses]);
  if (selectError) return NextResponse.json({ error: `تعذر تحميل الحالات المحددة: ${selectError.message}` }, { status: 500 });
  if (!selected?.length || selected.length !== ids.length) {
    return NextResponse.json({ error: "تتضمن القائمة حالات غير موجودة أو غير مؤرشفة." }, { status: 400 });
  }

  const caseIds = selected.map((item) => item.id);
  const { data: attachments, error: attachmentError } = await gate.admin.from("mail_case_attachments")
    .select("storage_path").in("case_id", caseIds);
  if (attachmentError) return NextResponse.json({ error: `تعذر تحميل مرفقات الحالات: ${attachmentError.message}` }, { status: 500 });

  const storagePaths = new Set<string>((attachments ?? []).map((item) => item.storage_path));
  for (const item of selected) collectStoragePaths(item, storagePaths);

  const { data: deleted, error: deleteError } = await gate.admin.from("mail_cases")
    .delete().in("id", caseIds).in("status", [...archivedStatuses]).select("id");
  if (deleteError) return NextResponse.json({ error: `تعذر حذف الحالات: ${deleteError.message}` }, { status: 500 });
  if (!deleted?.length) return NextResponse.json({ error: "لم يتم حذف أي حالة." }, { status: 409 });

  let storageWarning: string | undefined;
  const paths = [...storagePaths];
  for (let offset = 0; offset < paths.length; offset += 100) {
    const { error } = await gate.admin.storage.from(bucketName).remove(paths.slice(offset, offset + 100));
    if (error) storageWarning = error.message;
  }
  return NextResponse.json({ ok: true, deleted: deleted.length, ...(storageWarning ? { storageWarning } : {}) });
}

export async function GET(request: Request) {
  const access = await requireEmployee();
  if ("response" in access) return access.response;
  const { admin } = access;
  const url = new URL(request.url);
  const id = url.searchParams.get("id");
  const download = url.searchParams.get("download") === "1";

  if (id) {
    const { data: item, error } = await admin.from("mail_cases").select("*").eq("id", id).in("status", [...archivedStatuses]).maybeSingle();
    if (error) return NextResponse.json({ error: `تعذر تحميل بيانات الحالة: ${error.message}` }, { status: 500 });
    if (!item) return NextResponse.json({ error: "لم يتم العثور على حالة مكتملة أو مرفوضة أو مؤجلة." }, { status: 404 });

    const [{ data: rows, error: filesError }, { data: events, error: eventsError }] = await Promise.all([
      admin.from("mail_case_attachments").select("id,category,storage_path,file_name,mime_type,size_bytes,created_at").eq("case_id", id).order("created_at").order("id"),
      admin.from("mail_case_events").select("id,event_type,previous_status,new_status,note,actor_id,actor_name,created_at").eq("case_id", id).order("created_at").order("id"),
    ]);
    if (filesError) return NextResponse.json({ error: `تعذر تحميل المرفقات: ${filesError.message}` }, { status: 500 });
    if (eventsError) return NextResponse.json({ error: `تعذر تحميل سجل مراحل العمل. شغّل ترحيل قاعدة البيانات أولاً: ${eventsError.message}` }, { status: 500 });

    const storedFiles = rows ?? [];
    const { data: signedFiles } = storedFiles.length
      ? await admin.storage.from(bucketName).createSignedUrls(storedFiles.map((file) => file.storage_path), 3600)
      : { data: [] };
    const attachments = storedFiles.map((file, index) => ({
      id: file.id,
      category: file.category,
      name: file.file_name,
      mime_type: file.mime_type,
      size_bytes: file.size_bytes,
      created_at: file.created_at,
      download_url: signedFiles?.[index]?.signedUrl ?? null,
    }));
    const activity = events?.length ? events : [{
      id: "history-not-available",
      event_type: "created",
      previous_status: null,
      new_status: null,
      note: "سُجل الطلب قبل تفعيل سجل مراحل العمل؛ الحالة الحالية ظاهرة ضمن البيانات.",
      actor_id: null,
      actor_name: "",
      created_at: item.created_at,
    }];
    const caseData = {
      ...item,
      subject: item.subject || String(item.request_details ?? "").slice(0, 200),
      request_summary: item.request_summary || item.request_details || "",
      concerned_entity: item.concerned_entity ?? "",
    };
    const result = { case: caseData, attachments, activity };

    if (download) {
      return new Response(JSON.stringify({ exported_at: new Date().toISOString(), ...result }, null, 2), {
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="case_${toEnglishDigits(item.case_number).replace(/[^a-zA-Z0-9_-]/g, "_")}_data.json"`,
          "Cache-Control": "private, no-store",
        },
      });
    }
    return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });
  }

  const page = Math.max(1, Number.parseInt(url.searchParams.get("page") ?? "1", 10) || 1);
  const status = url.searchParams.get("status") ?? "all";
  const query = normalizeSearch(url.searchParams.get("q") ?? "");
  const searchField = url.searchParams.get("field") ?? "all";
  const selectedStatuses = status === "all" || !archivedStatuses.includes(status as typeof archivedStatuses[number])
    ? [...archivedStatuses]
    : [status as typeof archivedStatuses[number]];
  let listQuery = admin.from("mail_cases")
    .select("id,case_number,case_type,status,requester_name,requester_phone,subject,request_summary,request_details,concerned_entity,created_at", { count: "exact" })
    .in("status", selectedStatuses)
    .order("created_at", { ascending: false }).order("id", { ascending: false });
  if (query) {
    const pattern = `%${query}%`;
    switch (searchField) {
      case "case_number": listQuery = listQuery.ilike("case_number", pattern); break;
      case "phone": listQuery = listQuery.ilike("requester_phone", pattern); break;
      case "name": listQuery = listQuery.ilike("requester_name", pattern); break;
      case "incoming_number": listQuery = listQuery.ilike("incoming_number", pattern); break;
      case "office_outgoing_number": listQuery = listQuery.ilike("outgoing_number", pattern); break;
      case "government_book_number": listQuery = listQuery.or(`outgoing_books->0->>number.ilike.${pattern},outgoing_number.ilike.${pattern}`); break;
      case "concerned_entity": listQuery = listQuery.ilike("concerned_entity", pattern); break;
      default:
        listQuery = listQuery.or(`case_number.ilike.${pattern},requester_phone.ilike.${pattern},requester_name.ilike.${pattern},incoming_number.ilike.${pattern},outgoing_number.ilike.${pattern},outgoing_books->0->>number.ilike.${pattern},concerned_entity.ilike.${pattern},subject.ilike.${pattern},request_summary.ilike.${pattern}`);
    }
  }
  const { data, count, error } = await listQuery.range((page - 1) * pageSize, page * pageSize - 1);
  if (error) return NextResponse.json({ error: `تعذر تحميل الاستعلام: ${error.message}` }, { status: 500 });
  const total = count ?? 0;
  const cases = (data ?? []).map((item) => ({ ...item, subject: item.subject || String(item.request_details ?? "").slice(0, 200), request_summary: item.request_summary || item.request_details || "", concerned_entity: item.concerned_entity ?? "" }));
  return NextResponse.json({ cases, page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) }, { headers: { "Cache-Control": "private, no-store" } });
}
