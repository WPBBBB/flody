import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";
import type { SupabaseClient } from "@supabase/supabase-js";

export const BACKUP_BUCKET = "system-backups";
export const BACKUP_TABLES = [
  "profiles", "users", "citizen_profiles", "mail_cases", "mail_case_attachments",
  "mail_case_events", "correspondence", "correspondence_events",
] as const;

type BackupFile = { bucket: string; path: string; contentType: string; data: string };
export type BackupArchive = {
  format: "flody-full-backup";
  version: 1;
  createdAt: string;
  tables: Record<string, unknown[]>;
  files: BackupFile[];
};

function encryptionKey() {
  const secret = process.env.BACKUP_ENCRYPTION_KEY;
  if (!secret || secret.length < 32) throw new Error("اضبط BACKUP_ENCRYPTION_KEY في متغيرات بيئة الخادم (32 حرفاً على الأقل). ");
  return createHash("sha256").update(secret).digest();
}

export function encryptBackup(archive: BackupArchive) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const compressed = gzipSync(Buffer.from(JSON.stringify(archive)), { level: 6 });
  const encrypted = Buffer.concat([cipher.update(compressed), cipher.final()]);
  return Buffer.concat([Buffer.from("FLDYBKP1"), iv, cipher.getAuthTag(), encrypted]);
}

export function decryptBackup(input: Buffer): BackupArchive {
  if (input.length < 36 || input.subarray(0, 8).toString() !== "FLDYBKP1") throw new Error("صيغة ملف النسخة الاحتياطية غير صحيحة.");
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), input.subarray(8, 20));
  decipher.setAuthTag(input.subarray(20, 36));
  const clear = gunzipSync(Buffer.concat([decipher.update(input.subarray(36)), decipher.final()]), { maxOutputLength: 1024 * 1024 * 1024 });
  const value = JSON.parse(clear.toString("utf8")) as Partial<BackupArchive>;
  if (value.format !== "flody-full-backup" || value.version !== 1 || !value.tables || !Array.isArray(value.files)) throw new Error("الملف لا يحتوي على نسخة Flody صالحة.");
  for (const table of BACKUP_TABLES) if (!Array.isArray(value.tables[table])) throw new Error(`النسخة غير مكتملة: ${table}.`);
  return value as BackupArchive;
}

async function readAllRows(admin: SupabaseClient, table: string) {
  const rows: unknown[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await (admin as any).from(table).select("*").range(offset, offset + 999);
    if (error) throw new Error(`تعذر قراءة ${table}: ${error.message}`);
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) return rows;
  }
}

function referencedFiles(tables: Record<string, unknown[]>) {
  const found = new Map<string, { bucket: string; path: string }>();
  const add = (bucket: string, path: unknown) => {
    if (typeof path === "string" && path && !path.startsWith("http")) found.set(`${bucket}:${path}`, { bucket, path });
  };
  const visit = (value: unknown, bucket: string, key = ""): void => {
    if (Array.isArray(value)) { for (const child of value) visit(child, bucket, key); return; }
    if (!value || typeof value !== "object") return;
    for (const [childKey, child] of Object.entries(value)) {
      if (["storage_path", "attachment_path", "outgoing_attachment_path"].includes(childKey) || childKey.endsWith("_path")) add(childKey === "profile_image_path" ? "profile-avatars" : bucket, child);
      else if (childKey === "path" && (key.includes("attachment") || key.includes("book"))) add(bucket, child);
      visit(child, bucket, childKey);
    }
  };
  for (const row of tables.mail_case_attachments ?? []) visit(row, "mail-case-attachments");
  for (const row of tables.mail_cases ?? []) visit(row, "mail-case-attachments");
  for (const row of tables.users ?? []) visit(row, "profile-avatars");
  return [...found.values()];
}

export async function buildBackupArchive(admin: SupabaseClient): Promise<BackupArchive> {
  const tables: Record<string, unknown[]> = {};
  for (const table of BACKUP_TABLES) tables[table] = await readAllRows(admin, table);
  const refs = referencedFiles(tables);
  const files: BackupFile[] = [];
  for (const ref of refs) {
    const { data, error } = await admin.storage.from(ref.bucket).download(ref.path);
    if (error || !data) throw new Error(`تعذر تضمين المرفق ${ref.path} في النسخة: ${error?.message ?? "الملف غير موجود"}`);
    files.push({ bucket: ref.bucket, path: ref.path, contentType: data.type || "application/octet-stream", data: Buffer.from(await data.arrayBuffer()).toString("base64") });
  }
  return { format: "flody-full-backup", version: 1, createdAt: new Date().toISOString(), tables, files };
}

function rewritePaths(value: unknown, paths: Map<string, string>): unknown {
  if (typeof value === "string") return paths.get(value) ?? value;
  if (Array.isArray(value)) return value.map((entry) => rewritePaths(entry, paths));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, rewritePaths(entry, paths)]));
  return value;
}

export async function restoreArchive(admin: SupabaseClient, archive: BackupArchive, restoreId: string) {
  const uploaded: { bucket: string; path: string }[] = [];
  const remapped = new Map<string, string>();
  try {
    for (let index = 0; index < archive.files.length; index++) {
      const file = archive.files[index];
      if (!file || !["mail-case-attachments", "profile-avatars"].includes(file.bucket) || typeof file.path !== "string" || typeof file.data !== "string") throw new Error("النسخة تحتوي على مرفق غير صالح.");
      const cleanName = file.path.split("/").pop()?.replace(/[^\p{L}\p{N}._-]/gu, "_") || "file";
      const path = `restored/${restoreId}/${index}-${cleanName}`;
      const { error } = await admin.storage.from(file.bucket).upload(path, Buffer.from(file.data, "base64"), { contentType: file.contentType || "application/octet-stream", upsert: false });
      if (error) throw new Error(`تعذرت استعادة أحد المرفقات: ${error.message}`);
      uploaded.push({ bucket: file.bucket, path });
      remapped.set(file.path, path);
    }
    const tables = rewritePaths(archive.tables, remapped) as Record<string, unknown[]>;
    const { error } = await (admin as any).rpc("restore_flody_backup", { p_tables: tables });
    if (error) throw new Error(`تعذر استعادة بيانات الجداول: ${error.message}`);
    return { files: uploaded.length, tables: Object.keys(tables).length };
  } catch (error) {
    for (const bucket of ["mail-case-attachments", "profile-avatars"]) {
      const paths = uploaded.filter((item) => item.bucket === bucket).map((item) => item.path);
      if (paths.length) await admin.storage.from(bucket).remove(paths);
    }
    throw error;
  }
}
