import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthenticatedUser } from "@/lib/auth";

export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ownedResult = await db.query(
    `select id, name, mime_type, size_bytes, status, created_at, updated_at
     from public.files
     where owner_id = $1 and status = 'uploaded'
     order by created_at desc`,
    [user.id],
  );

  const sharedResult = await db.query(
    `select f.id, f.name, f.mime_type, f.size_bytes, f.created_at,
            f.updated_at, f.owner_id
     from public.files f
     join public.shared_files s on s.file_id = f.id
     where s.user_id = $1 and f.status = 'uploaded'
     order by f.updated_at desc`,
    [user.id],
  );

  const storageResult = await db.query(
    `select u.storage_used,
            coalesce((
              select sum(pending.size_bytes)
              from public.files pending
              where pending.owner_id = u.id
                and pending.status = 'uploading'
            ), 0) as pending_bytes
     from public.users u
     where u.id = $1`,
    [user.id],
  );

  const storageUsed = storageResult.rowCount
    ? Number(storageResult.rows[0].storage_used) +
      Number(storageResult.rows[0].pending_bytes)
    : 0;
  const storageLimit = 100 * 1024 * 1024;

  return NextResponse.json({
    files: ownedResult.rows,
    ownedFiles: ownedResult.rows,
    sharedFiles: sharedResult.rows,
    storageUsed,
    storageRemaining: Math.max(storageLimit - storageUsed, 0),
    storageLimit,
  });
}
