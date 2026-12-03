"use client";

import { createSupabaseBrowserClient } from "@/lib/supabase/client";

const bucketName = "mail-case-attachments";

export type PendingCaseFile = { key: string; file: File };
export type UploadedCaseFile = { upload_path: string; name: string; mime_type: string; size: number };

export async function uploadCaseFiles(entries: PendingCaseFile[], uploadEndpoint = "/api/cases/upload-urls"): Promise<Map<string, UploadedCaseFile>> {
  const uploaded = new Map<string, UploadedCaseFile>();
  if (!entries.length) return uploaded;
  const linksResponse = await fetch(uploadEndpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ keys: entries.map((entry) => entry.key) }),
  });
  const linksResult = await linksResponse.json();
  if (!linksResponse.ok) throw new Error(linksResult.error ?? "تعذر تجهيز رفع المرفقات.");

  const byKey = new Map<string, { key: string; path: string; token: string }>((linksResult.uploads ?? []).map((item: { key: string; path: string; token: string }) => [item.key, item]));
  const supabase = createSupabaseBrowserClient();
  try {
    for (let start = 0; start < entries.length; start += 3) {
      const batch = entries.slice(start, start + 3);
      const outcomes = await Promise.allSettled(batch.map(async (entry) => {
        const link = byKey.get(entry.key);
        if (!link) throw new Error("تعذر العثور على رابط رفع أحد الملفات.");
        const { error } = await supabase.storage.from(bucketName).uploadToSignedUrl(link.path, link.token, entry.file, {
          contentType: entry.file.type || "application/octet-stream",
          upsert: false,
        });
        if (error) throw new Error(`تعذر رفع ${entry.file.name}: ${error.message}`);
        uploaded.set(entry.key, { upload_path: link.path, name: entry.file.name, mime_type: entry.file.type || "application/octet-stream", size: entry.file.size });
      }));
      const failure = outcomes.find((outcome) => outcome.status === "rejected");
      if (failure?.status === "rejected") throw failure.reason;
    }
    return uploaded;
  } catch (error) {
    const paths = [...uploaded.values()].map((item) => item.upload_path);
    if (paths.length) await fetch(uploadEndpoint, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ paths }) }).catch(() => null);
    throw error;
  }
}
