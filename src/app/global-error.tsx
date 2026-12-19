"use client";

import { useEffect } from "react";

/**
 * Last-resort error screen. It replaces the whole root layout, so it must write its own
 * <html> and <body>. globals.css may not load here, so the dark colours are inline.
 * It cannot know the locale, so the text is shown in both languages.
 */
const css = `
  html, body { margin: 0; background: #0C1010; color: #FFFFFF; }
  body { font-family: system-ui, -apple-system, "Segoe UI", Roboto, "Noto Naskh Arabic", "Noto Nastaliq Urdu", sans-serif; }
  main { box-sizing: border-box; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 16px; min-height: 100vh; max-width: 36rem; margin: 0 auto; padding: 24px 16px; text-align: center; }
  h1 { margin: 0; font-size: 24px; font-weight: 600; line-height: 1.5; }
  p { margin: 0; font-size: 14px; line-height: 1.8; color: #A8A8A2; }
  button { min-height: 44px; padding: 0 24px; border: 1px solid transparent; border-radius: 6px; background: #C3FF01; color: #0C1010; font: inherit; font-size: 15px; font-weight: 600; cursor: pointer; }
  button:hover { background: #D4FF4D; }
  button:focus-visible { outline: 3px solid #C3FF01; outline-offset: 3px; }
`;

// A full reload is the retry here: this screen shows only when the root layout itself failed, so re-rendering
// the same broken tree (reset) would most likely fail again, while a reload starts clean.
export default function GlobalError({ error }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    // One short line only: no message, no stack. The digest is a random id that matches the server log.
    console.error("[global-error] root error, digest:", error.digest ?? "none");
  }, [error]);

  return (
    <html lang="en">
      <body>
        <style dangerouslySetInnerHTML={{ __html: css }} />
        <main role="alert">
          <h1>Something went wrong / کچھ غلط ہو گیا</h1>
          <p>Please try again. / براہِ کرم دوبارہ کوشش کریں۔</p>
          <button type="button" onClick={() => window.location.reload()}>
            Try again / دوبارہ کوشش کریں
          </button>
        </main>
      </body>
    </html>
  );
}
