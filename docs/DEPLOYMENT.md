# Deployment

Back to the [README](../README.md).

## Deployment (Vercel)

- Add the env variables from `.env.example` in the Vercel project settings.
- `vercel.json` schedules a daily job for `/api/cron/overdue`. Set `CRON_SECRET` so only Vercel can call it.
  The job flags overdue complaints, sends alert e-mails (needs `RESEND_API_KEY` and `EMAIL_FROM`), deletes unused
  after-photos and purges old rate-limit rows. It also ends helper claims whose time ran out.
- Before launch: set `NEXT_PUBLIC_SITE_URL`, otherwise `/sitemap.xml` is empty (no absolute links can be written).
- Before launch: e-mail alerts. Verify your sending domain in Resend, then set `EMAIL_FROM` (an address on that
  domain), `RESEND_API_KEY` and `OVERDUE_ALERT_EMAIL`. Without `EMAIL_FROM` the cron runs but sends no e-mail.
- Visitor IP (rate limits): nothing to set on Vercel. On another host set `TRUSTED_IP_HEADER` (Cloudflare:
  `cf-connecting-ip`; nginx: `x-real-ip`, only if nginx overwrites it). If the IP cannot be found in production, the
  server logs one warning (no IP or header value in it) and all visitors share one rate-limit bucket.
- Security headers (CSP, X-Frame-Options, etc.) are set in `next.config.ts`. If you add a new external
  script, image or API host, add it to the CSP there.
