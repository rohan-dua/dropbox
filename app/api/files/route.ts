import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthenticatedUser } from "@/lib/auth";

export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const result = await db.query(
    `select id, name, mime_type, size_bytes, status, created_at, updated_at
     from public.files
     where owner_id = $1 and status = 'uploaded'
     order by created_at desc`,
    [user.id],
  );

  return NextResponse.json({ files: result.rows });
}
