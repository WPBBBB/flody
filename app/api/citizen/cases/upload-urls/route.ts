import { NextResponse } from "next/server";
import { getActiveCitizen } from "@/lib/citizen-access";

const bucketName = "mail-case-attachments";

export async function POST(request: Request) {
  const citizen = await getActiveCitizen();
  if (!citizen) return NextResponse.json({ error: "انتهت جلسة الدخول. سجل الدخول مجدداً." }, { status: 401 });
  const body = await request.json().catch(() => null) as { keys?: string[] } | null;
  const keys = body?.keys;
  if (!Array.isArray(keys) || keys.some((key) => typeof key !== "string" || !/^[0-9a-f-]{36}$/i.test(key)) || new Set(keys).size !== keys.length) {
    return NextResponse.json({ error: "قائمة المرفقات غير صالحة." }, { status: 400 });
  }
  const results = await Promise.all(keys.map(async (key) => {
    const path = `${citizen.userId}/${crypto.randomUUID()}`;
    const { data, error } = await citizen.admin.storage.from(bucketName).createSignedUploadUrl(path, { upsert: false });
    return error || !data ? { key, error: error?.message ?? "تعذر تجهيز رابط الرفع." } : { key, path, token: data.token };
  }));
  const failure = results.find((result) => "error" in result);
  if (failure && "error" in failure) return NextResponse.json({ error: "تعذر تجهيز رفع المرفقات." }, { status: 502 });
  return NextResponse.json({ uploads: results });
}

export async function DELETE(request: Request) {
  const citizen = await getActiveCitizen();
  if (!citizen) return NextResponse.json({ error: "انتهت جلسة الدخول." }, { status: 401 });
  const body = await request.json().catch(() => null) as { paths?: string[] } | null;
  const paths = body?.paths;
  const ownedPath = new RegExp(`^${citizen.userId}/[0-9a-f-]{36}$`, "i");
  if (!Array.isArray(paths) || paths.some((path) => typeof path !== "string" || !ownedPath.test(path))) return NextResponse.json({ error: "مسارات المرفقات غير صالحة." }, { status: 400 });
  if (paths.length) {
    const { error } = await citizen.admin.storage.from(bucketName).remove(paths);
    if (error) return NextResponse.json({ error: "تعذر تنظيف المرفقات المؤقتة." }, { status: 502 });
  }
  return NextResponse.json({ removed: paths.length });
}
