import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { db } from "@/lib/db";

export async function POST(
  request: Request,
  context: { params: Promise<{ fileId: string }> },
) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { fileId } = await context.params;
  const body = await request.json();
  const emails: unknown[] = Array.isArray(body.emails)
    ? body.emails
    : typeof body.email === "string"
      ? [body.email]
      : [];

  const normalizedEmails = [
    ...new Set(
      emails
        .filter((email): email is string => typeof email === "string")
        .map((email) => email.trim().toLowerCase())
        .filter(Boolean),
    ),
  ];

  if (normalizedEmails.length === 0) {
    return NextResponse.json(
      { error: "Provide at least one email address" },
      { status: 400 },
    );
  }

  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const fileResult = await client.query(
      `select id
       from public.files
       where id = $1 and owner_id = $2 and status = 'uploaded'
       for update`,
      [fileId, user.id],
    );
    if (fileResult.rowCount !== 1) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "File not found" }, { status: 404 });
    }

    const recipientResult = await client.query(
      `select id, email
       from public.users
       where lower(email) = any($1::text[])`,
      [normalizedEmails],
    );

    const recipientsByEmail = new Map(
      recipientResult.rows.map((recipient) => [
        recipient.email.toLowerCase(),
        recipient.id,
      ]),
    );

    const missingEmails = normalizedEmails.filter(
      (email) => !recipientsByEmail.has(email),
    );
    const recipientIds = normalizedEmails
      .map((email) => recipientsByEmail.get(email))
      .filter((recipientId): recipientId is string => Boolean(recipientId));

    if (recipientIds.includes(user.id)) {
      await client.query("ROLLBACK");
      return NextResponse.json(
        { error: "You cannot share a file with yourself" },
        { status: 400 },
      );
    }

    if (recipientIds.length > 0) {
      await client.query(
        `insert into public.shared_files (file_id, user_id)
         select $1, unnest($2::uuid[])
         on conflict (file_id, user_id) do nothing`,
        [fileId, recipientIds],
      );
    }

    await client.query("COMMIT");
    return NextResponse.json({
      sharedWith: recipientIds.length,
      missingEmails,
    });
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
