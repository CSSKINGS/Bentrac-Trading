# Deploying Bentrac Trading Enterprise on Vercel

This folder is the complete website and admin area, set up to build on Vercel.
It was built with Vercel's settings and the pages were opened from that build before packaging.
It has not been deployed to a real Vercel account.

## Steps

1. Unzip this folder.
2. Put it on Vercel, either way:
   - **GitHub:** create a new repository, upload the contents of this folder, then in Vercel choose
     **Add New > Project** and import the repository.
   - **Command line:** install Node.js 22, run `npm i -g vercel`, open this folder in a terminal and run `vercel`.
3. Leave the build settings as Vercel shows them. `vercel.json` already sets them:
   Framework "Other", build command `npm run build`, no output directory. Node.js version 22.x.
4. In **Settings > Environment Variables**, add the values from `.env.example`
   (the first four are filled in for you), for Production, Preview and Development.
5. Deploy. After changing any environment variable, redeploy.
6. To use `bentractrading.co.za`, add it under **Settings > Domains** and follow Vercel's DNS instructions.

## What works

With only the four filled-in values, the Vercel site reads the same database as the Lovable website:

- Home, products, categories, product pages, search, About Us gallery, areas, legal pages, sitemap.
- Admin sign-in and the admin screens for products, categories, suppliers, imports and the gallery.

These need the two private values, which are left empty:

- **Quotation and contact forms** need `SUPABASE_SERVICE_ROLE_KEY`. Without it a visitor sees an error when sending.
- **Pictures uploaded through the admin area** (category and gallery uploads) need the same key to be shown.
- **Enquiry emails to the Zoho inbox** need `LOVABLE_API_KEY`, because Lovable's email service sends them,
  and the automatic retry of failed emails runs only on Lovable hosting.

`SUPABASE_SERVICE_ROLE_KEY` cannot be obtained for a Lovable Cloud database. To have working forms on Vercel:

1. Create your own Supabase project.
2. Run the files in `drizzle/migrations/` in number order in its SQL editor.
3. Copy the products, categories, pictures and staff accounts across.
4. Put that project's URL, publishable key and service role key into the Vercel environment variables.

Emails would still need a replacement sender (for example Zoho SMTP or another email service) in
`src/lib/email-templates/send-email.ts`.

## Also note

- The logo, landing video and all product photographs are included under `public/__l5e/`, so they load from Vercel itself. Keep that folder name: the database refers to it.
- For password-reset emails, add the Vercel address to the allowed redirect addresses of the sign-in settings.
- Commands: `bun install` (or `npm install`), `npm run dev`, `npm run build`, `npm test`.
