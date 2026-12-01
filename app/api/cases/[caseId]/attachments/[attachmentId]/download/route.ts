import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const bucketName = "mail-case-attachments";

export async function GET(_request: Request, { params }: { params: Promise<{ caseId: string; attachmentId: string }> }) {
  const auth = await createSupabaseServerClient();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  const { caseId, attachmentId } = await params;
  const admin = createSupabaseAdminClient();
  const { data: profile } = await admin.from("users").select("is_active").eq("id", user.id).maybeSingle();
  if (!profile?.is_active) return NextResponse.json({ error: "الحساب غير نشط أو لا يملك ملف مستخدم." }, { status: 403 });

  const { data: fileRow } = await admin.from("mail_case_attachments").select("storage_path,file_name").eq("case_id", caseId).eq("id", attachmentId).maybeSingle();
  const { data: item, error } = await admin.from("mail_cases").select("attachment_path,attachment_name,outgoing_attachment_path,outgoing_attachment_name,request_attachments,incoming_books,outgoing_books").eq("id", caseId).maybeSingle();
  if (error || !item) return NextResponse.json({ error: "لم يتم العثور على الحالة." }, { status: 404 });
  const allFiles = [
    ...(Array.isArray(item.request_attachments) ? item.request_attachments as StoredDownloadFile[] : []),
    ...(Array.isArray(item.incoming_books) ? (item.incoming_books as StoredDownloadBook[]).flatMap((book) => book.attachments ?? []) : []),
    ...(Array.isArray(item.outgoing_books) ? (item.outgoing_books as StoredDownloadBook[]).flatMap((book) => book.attachments ?? []) : []),
  ];
  const selected = fileRow ? { path: fileRow.storage_path, name: fileRow.file_name } : allFiles.find((file) => file.id === attachmentId);
  const attachment = selected ? { path: selected.path, name: selected.name } : attachmentId === "request"
    ? { path: item.attachment_path, name: item.attachment_name }
    : attachmentId === "outgoing" ? { path: item.outgoing_attachment_path, name: item.outgoing_attachment_name } : null;
  if (!attachment?.path) return NextResponse.json({ error: "لم يتم العثور على المرفق." }, { status: 404 });
  const { data: signed, error: signedError } = await admin.storage.from(bucketName).createSignedUrl(attachment.path, 300, { download: attachment.name });
  if (signedError || !signed?.signedUrl) return NextResponse.json({ error: "تعذر تجهيز تحميل المرفق." }, { status: 502 });
  return NextResponse.redirect(signed.signedUrl);
}

type StoredDownloadFile = { id: string; path: string; name: string };
type StoredDownloadBook = { attachments?: StoredDownloadFile[] };
