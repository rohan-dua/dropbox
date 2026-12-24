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

The initial MVP allows individual files up to 20MB and 100MB of storage per
user. The R2 bucket must be private.

## Production build

```bash
npm run build
```