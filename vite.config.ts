import { defineConfig } from "vitest/config";
import { loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import tailwindcss from "@tailwindcss/vite";

const DEFAULT_MODEL = "gemini-3.5-flash";
const MAX_PROMPT_CHARS = 8000;

function geminiDevProxyPlugin(mode: string): Plugin {
  const env = loadEnv(mode, process.cwd(), "");

  return {
    name: "theorycoach-gemini-dev-proxy",
    configureServer(server) {
      server.middlewares.use("/api/gemini", async (req, res, next) => {
        if (!req.url || (req.url !== "/" && req.url !== "" && !req.url.startsWith("?"))) {
          return next();
        }

        const reqOrigin = req.headers.origin;
        const allowedLocalOrigin =
          reqOrigin && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(reqOrigin)
            ? reqOrigin
            : env.CORS_ORIGIN || process.env.CORS_ORIGIN || "";
        if (allowedLocalOrigin && allowedLocalOrigin !== "*") {
          res.setHeader("Access-Control-Allow-Origin", allowedLocalOrigin);
        }
        res.setHeader("Vary", "Origin");
        res.setHeader("Access-Control-Allow-Methods", "POST,OPTIONS");
        res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");

        if (req.method === "OPTIONS") {
          res.statusCode = 204;
          res.end();
          return;
        }

        if (req.method !== "POST") {
          res.statusCode = 405;
          res.setHeader("Allow", "POST");
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ error: "Method Not Allowed" }));
          return;
        }

        const apiKey = process.env.GEMINI_API_KEY || env.GEMINI_API_KEY;
        if (!apiKey) {
          res.statusCode = 500;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ error: "GEMINI_API_KEY is not configured on the server" }));
          return;
        }

        try {
          const chunks: Buffer[] = [];
          for await (const chunk of req) {
            chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
          }
          const rawBody = Buffer.concat(chunks).toString("utf8");
          let prompt: string | undefined;
          try {
            const parsed = JSON.parse(rawBody) as { prompt?: unknown } | string;
            prompt = typeof parsed === "string" ? parsed : (parsed?.prompt as string | undefined);
          } catch {
            prompt = rawBody;
          }

          if (!prompt || typeof prompt !== "string" || !prompt.trim()) {
            res.statusCode = 400;
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({ error: "Missing prompt", code: "MISSING_PROMPT" }));
            return;
          }

          if (prompt.trim().length > MAX_PROMPT_CHARS) {
            res.statusCode = 400;
            res.setHeader("Content-Type", "application/json");
            res.end(
              JSON.stringify({
                error: `Prompt exceeds the ${MAX_PROMPT_CHARS}-character limit.`,
                code: "PROMPT_TOO_LONG",
              })
            );
            return;
          }

          const model = process.env.GEMINI_MODEL || env.GEMINI_MODEL || DEFAULT_MODEL;
          const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

          const upstream = await fetch(endpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: { temperature: 0.65 },
            }),
          });

          if (!upstream.ok) {
            const message = await upstream.text();
            let detail = message || "Gemini request failed.";
            try {
              const parsed = JSON.parse(message) as {
                error?: { message?: string; status?: string };
              };
              if (parsed.error?.message) {
                detail = parsed.error.message;
              }
            } catch {
              // keep raw text
            }
            res.statusCode = upstream.status;
            res.setHeader("Content-Type", "application/json");
            res.end(
              JSON.stringify({
                error: detail,
                model,
                hint:
                  upstream.status === 404
                    ? `Model not found — check GEMINI_MODEL or use ${DEFAULT_MODEL}.`
                    : upstream.status === 429
                      ? "Quota or rate limit exceeded"
                      : undefined,
              })
            );
            return;
          }

          const data = (await upstream.json()) as {
            candidates?: Array<{
              content?: { parts?: Array<{ text?: string }> };
            }>;
          };
          const text =
            data?.candidates?.[0]?.content?.parts
              ?.map((part) => part.text ?? "")
              .join(" ")
              .trim() ?? "";

          res.statusCode = 200;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ text }));
        } catch (err) {
          res.statusCode = 500;
          res.setHeader("Content-Type", "application/json");
          res.end(
            JSON.stringify({
              error: err instanceof Error ? err.message : "Unexpected proxy error",
            })
          );
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), geminiDevProxyPlugin(mode)],
  test: {
    environment: "node",
  },
}));
