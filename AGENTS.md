# nextjs-template

Template repo for Rutger505-Org Next.js sites (rutgerpronk.com, relay, dijker-website, karaoke-type are created from it). Each has its own AGENTS.md with its own map and only its differences. This file = where and how to change things; README = setup, required config, bad-migration recovery.

## Commands

```bash
bun install --frozen-lockfile
bun run --silent lint          # eslint, 0 warnings allowed (CI)
bun run --silent typecheck     # tsc (CI)
bunx eslint src/app/page.tsx   # one file
bun db:generate -- --name "<name>"   # migration from schema.ts into drizzle/
bun db:migrate                 # apply to DATABASE_URL
cp .env.example .env && docker compose up -d db && bun db:migrate && bun dev   # local site
```

- No tests and no format script. Prettier config exists (organize-imports, tailwindcss plugins).
- `bun run build` skips type errors (`ignoreBuildErrors` in `next.config.ts`): only `typecheck` catches them.

## Map

Bun, Next.js App Router (`output: "standalone"`), tRPC + React Query, Drizzle on PostgreSQL, Better Auth, Tailwind v4, shadcn/ui (new-york).

- `src/env.ts`: t3 env + zod (`server`, `client`). Empty string = undefined; `SKIP_ENV_VALIDATION=1` bypasses it (Docker build).
- `src/server/db/schema.ts`: Better Auth tables (`user`, `session`, `account`, `verification`) + demo `post`; `db/index.ts` `db` over `postgres` (postgres.js). Migrations `drizzle/`, config `drizzle.config.ts`.
- `src/server/api/trpc.ts`: `createTRPCContext` ({`db`, `session`, `headers`}), `publicProcedure`, `protectedProcedure`; `timingMiddleware` adds an artificial 100-500 ms delay in dev.
- `src/server/api/root.ts`: `appRouter`, `createCaller`; routers in `api/routers/` (demo `post.ts`).
- `src/trpc/server.ts`: `api` + `HydrateClient` for server components. `src/trpc/react.tsx`: client `api`, `TRPCReactProvider`, `RouterInputs`/`RouterOutputs`. `src/trpc/query-client.ts`: 30 s staleTime, query/mutation errors → `reportClientError` (procedure path + error code, never the input).
- `src/server/auth.ts`: `auth` (email+password, magic link with `disableSignUp`), mail over nodemailer with `secure: true` (port 465). `src/client/auth.ts`: `signIn`, `signUp`, `signOut`, `useSession`.
- `src/server/discord.ts` `sendDiscordMessage`: webhook on `DISCORD_WEBHOOK_URL`, server-only. Internal tRPC errors are logged and sent from `api/trpc/[trpc]`. `src/server/report-client-error.ts` `reportClientError`: public server action for browser errors, accepts only known procedure paths and error codes; keep it free of free text.
- `src/app/`: `layout.tsx`, `page.tsx` (demo), `sign-in/`, `sign-up/`, `_components/`; API routes `api/auth/[...all]`, `api/trpc/[trpc]`.
- `src/components/ui/`: shadcn components; theme tokens in `src/app/globals.css` (no `tailwind.config`).
- `Dockerfile`: builder + production stage; the latter pins its own `drizzle-kit`/`drizzle-orm`/`postgres` for the migration.
- `deploy/main.tf`: namespace, ConfigMap + Secret (hash annotations force a restart), migrate init container, Deployment (readiness probe on `src/app/api/health`: env + database), PVC, Service, Ingress, cert, noindex middleware on previews. Inputs `deploy/variables.tf`.
- `.github/workflows/`: `ci.yaml` (checks + deploy), `code-quality.yaml` (lint, typecheck).

## Data flow

- Server component: `api.x.y()` / `.prefetch()` (`trpc/server.ts`) → `createCaller`, no HTTP → procedure → `ctx.db`. `<HydrateClient>` around client components hands them the prefetched data (the demo page doesn't use it).
- Client component: `api.x.y.useQuery/useMutation` → `/api/trpc` → `createTRPCContext` → same procedure; mutation `onSuccess` → `utils.x.invalidate()`.
- Auth: `src/client/auth.ts` → `/api/auth/*` → Better Auth → session cookie → `auth.api.getSession` in the tRPC context.
- Config: repo var/secret `DEPLOYMENT_X` → deploy workflow → ConfigMap/Secret → container env `X` → `env.X`.

## Recipes

- **Page**: `src/app/<route>/page.tsx` (server component), interactive parts in `_components/` with `"use client"`. Login required: `auth.api.getSession({ headers: await headers() })` → `redirect("/sign-in")`.
- **API procedure**: zod input + `publicProcedure`/`protectedProcedure` in `src/server/api/routers/<x>.ts`; new router also in `root.ts`. Types reach the client automatically.
- **Table/column**: `src/server/db/schema.ts` → `bun db:generate -- --name "<name>"` → read the SQL → `bun db:migrate` → commit `drizzle/` including `meta/`. The deploy migrates before the new pod starts.
- **Env var**: `src/env.ts` (`server`; `client` keys also need an entry in the runtime env) → `.env.example` → README "Using template" → set `DEPLOYMENT_<NAME>` var/secret **before** merging. `NEXT_PUBLIC_*`: see Pitfalls.
- **UI component**: `bunx shadcn@latest add <name>` → `src/components/ui/`. Colours/radius: tokens in `globals.css`.
- **Auth behaviour/mail**: `src/server/auth.ts`; a plugin also needs its client plugin in `src/client/auth.ts`, and possibly new schema columns.
- **Dependency bump**: `bun update <pkg>`, commit `bun.lock`; Drizzle bumps: check the pins in `Dockerfile` too. Next/ESLint/Tailwind majors: click through the running site.
- **Deploy resources** (limits, volume, ingress): `deploy/main.tf`; new input also in `deploy/variables.tf`. Workflow logic lives in kubernetes-infrastructure and hits all sites.
- **Fix that derived sites need too**: port by hand, one PR per repo.
- **New site**: `gh repo create Rutger505-Org/<name> --template Rutger505-Org/nextjs-template --public`, set vars/secrets, then branch + PR. Replace this AGENTS.md with a map of the new site.

## Rules

- Branch + PR, never push to main. Conventional-commit PR titles (`feat:`, `fix(deploy):`, …), squash merge.
- Verify locally (dev server, rendered pages) before pushing; the PR preview is not a test env.
- ESLint: inline `type` imports; Drizzle `update`/`delete` need `.where()`.
- Files or symbols moved/renamed, or a recipe changed: update Map/Recipes here in the same PR.

## Deploy

- `ci.yaml` → reusable `Rutger505-Org/kubernetes-infrastructure/.github/workflows/deployments.yaml@main` (Docker build/push, OpenTofu in `deploy/`, Tailscale into K3s). No local tofu/kubectl/docker needed.
- **PR** opened/synced → preview at `https://pr-<N>.<BASE_DOMAIN>` (stable across pushes); closing destroys it.
- **Push to main** → production at `<BASE_DOMAIN>`, only after lint and typecheck pass (previews don't wait for them), image tagged with the commit sha. No path filters: every merge (also docs-only) redeploys prod. `workflow_dispatch` redeploys prod (e.g. after changing a var/secret).
- `DEPLOYMENT_` vars/secrets reach the container with the prefix stripped; a secret wins over a variable, also an org secret over a repo variable. Org-level ones are only inherited by **public** repos.
- Namespaces `<APPLICATION_NAME>-production` / `<APPLICATION_NAME>-pr-<N>`; production database on the PostgreSQL cluster in Kubernetes (`DEPLOYMENT_CLUSTER_DATABASE_URL` in the environment `production`), previews their own empty one (`deploy/database.tf`).

## Pitfalls

- Deploy times out on the Deployment (`/api/health` never ready): usually a missing env var failing zod validation in `src/env.ts`; check pod logs. The previous pod keeps serving.
- `NEXT_PUBLIC_*` vars are inlined at build time; `DEPLOYMENT_` vars only exist at runtime, so they can't set them (set them in the Dockerfile builder stage).
- Auth POST fails with "Invalid origin" behind the ingress (TLS ends there): needs `BETTER_AUTH_URL=https://<hostname>`, set in `deploy/main.tf`.
- Prod detection in `deploy/`: `terraform.workspace == "production"` (workspaces `production` / `pr-<N>`), not `certificate_issuer` (all envs use letsencrypt-production).
- Fresh preview briefly serves Traefik's default cert; retry before debugging TLS.
- OpenTofu lock stuck: delete the Lease (`deploy/README.md`).
- "Failed to find Server Action" in prod: prod still runs an older build; check the merge's deploy run.
- `next/font/google` fetches fonts at build time and can fail on CI runners; rutgerpronk.com and dijker-website switched to `next/font/local`.
- Features on external data (APIs, feeds, lyrics): inspect the raw response first.
