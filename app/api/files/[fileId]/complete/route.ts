import { HeadObjectCommand } from "@aws-sdk/client-s3";
import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getR2Bucket, getR2Client } from "@/lib/r2";

export async function POST(
  _request: Request,
  context: { params: Promise<{ fileId: string }> },
) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { fileId } = await context.params;
  const client = await db.connect();

  try {
    await client.query("BEGIN");
    const fileResult = await client.query(
      `select id, owner_id, size_bytes, object_key
       from public.files
       where id = $1 and owner_id = $2 and status = 'uploading'
       for update`,
      [fileId, user.id],
    );
    if (fileResult.rowCount !== 1) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "Upload not found" }, { status: 404 });
    }

    const file = fileResult.rows[0];
    const head = await getR2Client().send(
      new HeadObjectCommand({
        Bucket: getR2Bucket(),
        Key: file.object_key,
      }),
    );
    const uploadedSize = Number(head.ContentLength || 0);
    if (uploadedSize !== Number(file.size_bytes)) {
      await client.query("ROLLBACK");
      return NextResponse.json(
        { error: "Uploaded size does not match file metadata" },
        { status: 409 },
      );
    }

    await client.query(
      `update public.files set status = 'uploaded', updated_at = now()
       where id = $1`,
      [fileId],
    );
    await client.query(
      `update public.users set storage_used = storage_used + $1
       where id = $2`,
      [file.size_bytes, user.id],
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  return NextResponse.json({ success: true });
}
