# Your Scheduler

Open `/admin/` to manage hours, meeting types, connections and bookings. New installations are paused. Replace the sample introduction meeting and review the default weekdays and timezone before activating the booking page at `/book`.

## Build

Use Node 26.12.1 or later on the 26.x line and Ruby with Bundler.

```sh
git submodule update --init --recursive
npm ci
bundle install
npm run check
```

The Jekyll build produces public and editor pages in _site. The Worker serves both pages and booking APIs. Its SQLite Durable Object holds owner settings and bookings.

## Deploy and connect

Configure your hostname and Turnstile public site key in wrangler.jsonc. Use a widget valid for this hostname. Select your Cloudflare account before deploying. Use the site origin shown there when setting up your Google Web OAuth client. Its authorized callback is `/api/admin/callback/google` at that origin. For optional Zoom connections use `/api/admin/callback/zoom`.

Generate separate random SESSION_SECRET and ENCRYPTION_KEY values. Set ADMIN_EMAIL to your own sign-in address, EMAIL_FROM to your verified sender, RESEND_API_KEY, TURNSTILE_SECRET_KEY, GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET. Zoom clients require ZOOM_CLIENT_ID and ZOOM_CLIENT_SECRET. Keep credentials in the Worker secrets or in an ignored local file. A new deployment can accept a permissions-restricted JSON or dotenv secrets file with `npx wrangler deploy --secrets-file .env.production` after `npm run check`.

Sign in, connect Google Calendar, and use Verify connections before enabling bookings. iCloud and Zoom are optional. Installations retain their Worker name, booking slug, Durable Object binding, resource and encryption key across updates.
