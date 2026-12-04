import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/supabase/require-admin";

export const runtime = "nodejs";

export async function GET() {
  const gate = await requireAdmin();
  if ("response" in gate) return gate.response;

  try {
    const migrationsDirectory = path.join(process.cwd(), "supabase", "migrations");
    const files = (await readdir(migrationsDirectory))
      .filter((file) => /^\d+_.+\.sql$/i.test(file))
      .sort((left, right) => left.localeCompare(right, "en"));

    if (!files.length) {
      return NextResponse.json({ error: "لا توجد ملفات ترحيل لتصديرها." }, { status: 404 });
    }

    const sections = await Promise.all(files.map(async (file) => {
      const sql = await readFile(path.join(migrationsDirectory, file), "utf8");
      return `\n-- ============================================================================\n-- Migration: ${file}\n-- ============================================================================\n${sql.trim()}\n`;
    }));
    const exportedAt = new Date().toISOString();
    const sql = [
      "-- Flody database schema and access policies",
      `-- Exported from the application's versioned migrations at ${exportedAt}`,
      "-- Includes application tables, indexes, functions, grants, and RLS policies defined by these migrations.",
      "-- Does not include row data, Supabase Auth users, Storage file objects, API keys, or dashboard settings.",
      "-- Apply only to a new/empty Supabase project, in migration order.",
      ...sections,
      "",
    ].join("\n");

    return new Response(sql, {
      headers: {
        "Content-Type": "application/sql; charset=utf-8",
        "Content-Disposition": `attachment; filename="flody-schema-${exportedAt.slice(0, 10)}.sql"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error("Could not export Flody schema migrations:", error);
    return NextResponse.json({ error: "تعذر تصدير بنية قاعدة البيانات." }, { status: 500 });
  }
}
