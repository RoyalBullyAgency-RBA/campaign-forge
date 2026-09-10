# Anchor Campaign Generator

A Lovable + Supabase application that turns customer **Avatars** and **Products** into a full library of AI-generated marketing assets (ad copy, email sequences, social posts, landing-page sections, image variations, and more) on demand.

The app uses a durable job queue, schema-validated AI outputs, and Leonardo AI for image generation, all coordinated through Supabase Edge Functions and Lovable AI Gateway.

## Tech stack

- **Frontend**: React 18 + Vite + TypeScript + Tailwind CSS + shadcn/ui
- **Backend**: Lovable Cloud (managed Supabase) — Postgres, Auth, Storage, Edge Functions
- **AI**: Lovable AI Gateway (Gemini 3 Flash for text, Gemini 3.1 Flash Preview for image gen) + Leonardo AI for high-quality images
- **State / data**: TanStack Query, Supabase realtime
- **Testing**: Vitest + Testing Library

## Prerequisites

- Node.js 20+ and npm 10+ (or Bun 1.x)
- A Lovable Cloud project (Supabase) — already attached if you're working in the Lovable editor

## Local setup

```bash
# 1. Install deps
npm ci

# 2. Configure env vars
cp .env.example .env
# fill in your Supabase project ref + publishable (anon) key

# 3. Start the dev server
npm run dev
```

The app runs at <http://localhost:8080>.

## Scripts

| Script             | Purpose                                              |
| ------------------ | ---------------------------------------------------- |
| `npm run dev`      | Vite dev server with HMR                             |
| `npm run build`    | Production build                                     |
| `npm run build:dev`| Development-mode build (sourcemaps, no minification) |
| `npm run preview`  | Preview the production build locally                 |
| `npm run lint`     | ESLint over the codebase                             |
| `npm run test`     | Run Vitest once                                      |
| `npm run test:watch` | Vitest in watch mode                               |

## Environment variables

Only **publishable** values belong in `.env`. Everything sensitive
(service role keys, Leonardo / OpenAI / Resend keys, etc.) lives in
**Lovable Cloud → Secrets** and is read by Edge Functions via
`Deno.env.get(...)`.

| Var                              | Where it's used    | Notes                                  |
| -------------------------------- | ------------------ | -------------------------------------- |
| `VITE_SUPABASE_PROJECT_ID`       | frontend           | Supabase project ref                   |
| `VITE_SUPABASE_URL`              | frontend           | `https://<ref>.supabase.co`            |
| `VITE_SUPABASE_PUBLISHABLE_KEY`  | frontend           | Anon / publishable key — safe in code  |

Edge-function secrets (managed in Lovable Cloud, never committed):

- `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_URL`, `SUPABASE_JWKS`
- `LOVABLE_API_KEY` — Lovable AI Gateway
- `LEONARDO_API_KEY` — Leonardo image generation
- `OPENAI_API_KEY` — optional

## Backend & database

The Postgres schema, RLS policies, RPCs, and triggers all live in
[`supabase/migrations`](./supabase/migrations) and are the source of truth.
Edge Functions live in [`supabase/functions`](./supabase/functions).
Internal-only functions (queue worker, generators, ZIP builder,
notifications) require a shared `INTERNAL_FUNCTION_SECRET` and reject any
request bearing only the public anon key. See
[`supabase/functions/_shared/internalAuth.ts`](./supabase/functions/_shared/internalAuth.ts).

Generated TypeScript types live at `src/integrations/supabase/types.ts`
and are auto-regenerated — **do not edit by hand**.

## Authentication

Email + password only. New accounts must verify their email before
signing in. Roles (`user`, `admin`) live on `public.profiles`; admin
checks always go through the `public.is_admin(user_id)` security-definer
function — never trust client-side state for authorization.

## Testing

```bash
npm run test
```

Unit tests live alongside the code they cover or under `src/test/`.
Add tests for any non-trivial helper, hook, or component you touch.

## Project structure

```
src/
  components/        # UI components (shadcn/ui based)
  contexts/          # React contexts (Auth, ...)
  hooks/             # Reusable hooks
  integrations/
    supabase/        # Auto-generated client + types (do not edit)
  lib/               # Schemas, utilities, prompt helpers
  pages/             # Route components (user/ + admin/)
  test/              # Vitest setup + cross-cutting tests
supabase/
  functions/         # Deno edge functions
  migrations/        # SQL migrations (source of truth)
```

## Deployment

Deployment is handled by Lovable — click **Publish** in the editor.
Edge functions deploy automatically when their files change.

## License

Proprietary. All rights reserved.
