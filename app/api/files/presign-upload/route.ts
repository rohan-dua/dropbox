import { randomUUID } from "node:crypto";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getR2Bucket, getR2Client } from "@/lib/r2";

const MAX_USER_STORAGE = 100 * 1024 * 1024;
const MAX_FILE_SIZE = 20 * 1024 * 1024;

export async function POST(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const size = Number(body.size);
  const mimeType =
    typeof body.mimeType === "string" ? body.mimeType : "application/octet-stream";

  if (!name || !Number.isSafeInteger(size) || size <= 0) {
    return NextResponse.json({ error: "Invalid file metadata" }, { status: 400 });
  }
  if (size > MAX_FILE_SIZE) {
    return NextResponse.json(
      { error: "Individual file size limit is 20MB" },
      { status: 413 },
    );
  }

  const fileId = randomUUID();
  const objectKey = `users/${user.id}/files/${fileId}/object`;
  const client = await db.connect();

  try {
    await client.query("BEGIN");
    const userResult = await client.query(
      `insert into public.users (id, email)
       values ($1, $2)
       on conflict (id) do update set email = excluded.email
       returning storage_used`,
      [user.id, user.email],
    );
    const pendingResult = await client.query(
      `select coalesce(sum(size_bytes), 0) as pending
       from public.files
       where owner_id = $1 and status = 'uploading'`,
      [user.id],
    );
    const storageUsed =
      Number(userResult.rows[0].storage_used) +
      Number(pendingResult.rows[0].pending);

    if (storageUsed + size > MAX_USER_STORAGE) {
      await client.query("ROLLBACK");
      return NextResponse.json(
        { error: "100MB per-user storage limit exceeded" },
        { status: 413 },
      );
    }

    await client.query(
      `insert into public.files
       (id, owner_id, name, mime_type, size_bytes, object_key, status)
       values ($1, $2, $3, $4, $5, $6, 'uploading')`,
      [fileId, user.id, name, mimeType, size, objectKey],
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  const command = new PutObjectCommand({
    Bucket: getR2Bucket(),
    Key: objectKey,
    ContentType: mimeType,
  });
  const uploadUrl = await getSignedUrl(getR2Client(), command, {
    expiresIn: 300,
  });

  return NextResponse.json({ fileId, uploadUrl, objectKey });
}
