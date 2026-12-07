# Hosting

- Website: GitHub Pages from this repository, built by `.github/workflows/pages.yml`.
- Domain: `peralummoottilkudumbayogam.org`, managed at GoDaddy.
- Photos: GitHub Pages from `jobyywilson/peralummoottil-resource` at `image.peralummoottilkudumbayogam.org`.
- Family API: Supabase Edge Function `family-api` in the existing Vriksham project (`hzqpjqvopcevhucgazlh`). Source: `supabase/functions/family-api/index.ts`.

The API preserves the browser response format and uses the existing anonymous database role and RLS policies. It supports only reads, restricts browser origins, and keeps JWT verification enabled. No database schema or policy changes were made.

Pushes to `main` build and deploy the website. Deploy Edge Function changes separately to the same Supabase project with JWT verification enabled.

`/admin/` now links authorized editors to GitHub for content editing and image uploads. The former Netlify Identity/Git Gateway editor is no longer used. Existing legacy Netlify function sources remain for rollback but are not used by the migrated frontend.

GitHub Pages does not support Netlify rewrite rules. The build generates index documents for known routes and a custom 404 bootstrap document for dynamic Angular routes. Direct requests to an unlisted dynamic route can initially return HTTP 404 while still rendering the app.

Verification: production build succeeded locally and on GitHub; live API checks covered tree data, member details, office bearers, relationship/photo responses, invalid identifiers, missing credentials, blocked origins and CORS preflight. Direct deployment checks returned HTTP 200 for the website and a photo before DNS cutover.
