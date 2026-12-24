# Tasks: Gemini AI Integration

- [x] Install `@google/genai` dependency in `package.json`.
- [x] Create server-only Gemini client helper (`src/lib/gemini.ts`).
- [x] Implement `POST /api/ai` Route Handler using `gemini-2.5-flash` (`src/app/api/ai/route.ts`).
- [x] Keep `GEMINI_API_KEY` strictly server-side (never exposed via `NEXT_PUBLIC_`).
