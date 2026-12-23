# Instagram Activity CRM

## Setup (Node 20+)
1. Create a Supabase project. Run `supabase/migrations/001_init.sql` in the SQL editor (or `supabase db push`).
2. Authentication: add your admin user, then turn off new sign-ups.
3. `cp .env.example .env`, fill in the URL and anon key (never the service_role key).
4. `npm install && npm run dev`

For separate environments use `.env.development` and `.env.production` (both git-ignored).

## Importing
In Instagram's Accounts Center, request a download of your information in **JSON** format. Upload the ZIP or one file.
CSV header: `activity_type,username,url,description,occurred_at,minutes`
Types: like, comment, video, save, follow, unfollow, profile_visit, usage. Use ISO dates.

## GitHub
    git init && git add . && git commit -m "Initial CRM"
    git branch -M main
    git remote add origin https://github.com/YOU/REPO.git
    git push -u origin main
    # later updates
    git add . && git commit -m "Describe change" && git push

## Hostinger
1. With production values in `.env`, run `npm run build`.
2. Upload the contents of `dist/` (including hidden `.htaccess`) to `public_html/`.
3. Enable SSL. In Supabase Auth URL settings, set the Site URL to your domain.
4. To update, rebuild and upload again.
