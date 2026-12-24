# DropKnox

A minimal Dropbox-style file application using Next.js, Supabase Auth/Postgres,
and Cloudflare R2.

## Development

```bash
npm install
npm run dev
```

Copy `.env.example` to `.env.local` and configure the Supabase, PostgreSQL, and
R2 values. `npm run db:migrate` loads `.env.local` automatically.
Add the local and Netlify callback URLs to Supabase Auth redirect configuration:

```text
http://localhost:3000/auth/callback
https://YOUR-SITE.netlify.app/auth/callback
```

Run the database migration:

```bash
npm run db:migrate
```

The migration command loads `.env.local`, applies each file once, and records
it in `public.schema_migrations`. Re-running the command does not reapply
existing migrations. Never edit an applied SQL file; add the next numbered
migration instead.

The initial MVP allows individual files up to 20MB and 100MB of storage per
user. The R2 bucket must be private.

The application also stops new registrations after 100 users. The limit is
enforced by the `handle_new_auth_user` database trigger, not only by the UI.

## Production build

```bash
npm run build
```