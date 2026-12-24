import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getR2Bucket, getR2Client } from "@/lib/r2";

export async function GET(
  _request: Request,
  context: { params: Promise<{ fileId: string }> },
) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { fileId } = await context.params;
  const result = await db.query(
    `select f.object_key
     from public.files f
     left join public.shared_files s
       on s.file_id = f.id and s.user_id = $2
     where f.id = $1
       and f.status = 'uploaded'
       and (f.owner_id = $2 or s.user_id = $2)
     limit 1`,
    [fileId, user.id],
  );
  if (result.rowCount !== 1) {
    return NextResponse.json({ error: "File not found" }, { status: 404 });
  }

  const command = new GetObjectCommand({
    Bucket: getR2Bucket(),
    Key: result.rows[0].object_key,
  });
  const downloadUrl = await getSignedUrl(getR2Client(), command, {
    expiresIn: 300,
  });

  return NextResponse.json({ downloadUrl });
}
