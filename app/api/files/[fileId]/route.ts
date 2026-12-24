import { DeleteObjectCommand } from "@aws-sdk/client-s3";
import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getR2Bucket, getR2Client } from "@/lib/r2";

export async function DELETE(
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
    const result = await client.query(
      `select id, owner_id, size_bytes, object_key
       from public.files
       where id = $1 and owner_id = $2 and status = 'uploaded'
       for update`,
      [fileId, user.id],
    );
    if (result.rowCount !== 1) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "File not found" }, { status: 404 });
    }
    const file = result.rows[0];

    await getR2Client().send(
      new DeleteObjectCommand({
        Bucket: getR2Bucket(),
        Key: file.object_key,
      }),
    );
    await client.query(
      `update public.files set status = 'deleted', updated_at = now()
       where id = $1`,
      [fileId],
    );
    await client.query(
      `update public.users
       set storage_used = greatest(storage_used - $1, 0)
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
