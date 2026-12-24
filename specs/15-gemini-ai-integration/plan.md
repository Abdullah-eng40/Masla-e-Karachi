# Plan: Gemini AI Integration

## Server Helper
- `src/lib/gemini.ts` — exports `getGeminiClient()` initializing `new GoogleGenAI({ apiKey })` from `process.env.GEMINI_API_KEY`.

## API Route
- `POST /api/ai` (`src/app/api/ai/route.ts`) — parses `{ text }`, calls `ai.models.generateContent({ model: "gemini-2.5-flash", contents: text })`, returns `{ reply: response.text }`.

## Dependency & Config
- `package.json`: `"@google/genai": "^3.12.0"`
- Environment variable: `GEMINI_API_KEY` (server-only, set in `.env.local` and Vercel Environment Variables).
