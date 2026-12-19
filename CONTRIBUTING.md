# Contributing

Thanks for looking at the project. Ideas, bug reports and pull requests are welcome.

1. Fork, then `npm install` and copy `.env.example` to `.env.local`.
2. Optional: create a free Supabase project, run `supabase/SETUP_ALL_IN_ONE.sql`, then `supabase/seed-demo.sql` for fake sample data.
3. Before a pull request run `npm run check` (typecheck, lint, unit tests, build).
4. Keep `src/messages/en.json` and `ur.json` in sync (same keys). Do not add npm packages without a reason.
5. Never commit `.env*` files, keys or real personal data.
