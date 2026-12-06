# Logisaar CRM — Master Spec (source of truth for all contributors)

## ROLE / GOAL
Production-grade, multi-user CRM and client-operations platform for Logisaar Technology (Bhubaneswar, Odisha, India) which sells: AI agents, websites & applications, custom software, SEO, digital marketing. Full client lifecycle: lead -> proposal -> onboarding -> delivery -> reporting -> billing -> retention.
One system: manage leads & clients, onboard clients, assign & track work, progress per client & project, send email and WhatsApp from inside the client record, client portal (view progress, files, invoices, approvals).

## TECH STACK (fixed)
- Frontend: React 18 + TypeScript, Vite, React Router, TanStack Query, Zustand, React Hook Form + Zod, Tailwind CSS + shadcn/ui, Recharts, dnd-kit (Kanban), TipTap, date-fns.
- Backend: NestJS (TS), REST + Swagger/OpenAPI, class-validator, Passport JWT (access + refresh), RBAC guards, BullMQ + Redis jobs, Socket.IO realtime notifications, Nodemailer (SMTP) / Resend, WhatsApp Business Cloud API (Meta), Multer + S3-compatible storage (S3/MinIO).
- DB: PostgreSQL + Prisma, migrations + seed, UUID PKs, created_at/updated_at/deleted_at (soft delete) on every table.
- Tooling: pnpm monorepo (apps/web, apps/api, packages/shared-types), ESLint, Prettier, Husky, Jest+Supertest (api), Vitest+RTL (web), Docker + docker-compose (api, web, postgres, redis, minio), GitHub Actions CI, .env.example, README.

## ARCHITECTURE RULES
- Modular monolith NestJS: one module per domain (auth, users, roles, leads, clients, contacts, deals, projects, tasks, comms, email, whatsapp, files, invoices, reports, notifications, automations, audit, settings, portal).
- controller -> service -> repository. DTOs for all input, response mappers for all output. No business logic in controllers.
- Multi-tenant ready: every business table has organization_id; every query scoped by it.
- Pagination, sorting, filtering, full-text search on every list endpoint. Consistent error format. Request logging. Rate limiting. Idempotent webhooks.
- Shared TS types via packages/shared-types (package name `@logisaar/shared-types`).

## DATABASE
Core: organizations, users, roles, permissions, role_permissions, teams.
Sales: leads (source, service_interest, status, score, owner_id, utm fields), lead_activities, contacts, companies, clients (company, industry, status, onboarding_stage, account_manager_id, health_score, contract_start/end), deals (pipeline_id, stage_id, value_inr, probability, expected_close), pipelines, pipeline_stages, proposals, proposal_items.
Delivery: services (AI Agent, Website, App, Custom Software, SEO, Digital Marketing), client_services (retainer or one-time), projects (client_id, service_id, status, start, due, budget, progress_percent), milestones, tasks (assignee, priority, status, due, estimate_hours, checklist, labels), task_comments, time_entries, project_templates, template_tasks.
Onboarding: onboarding_templates, onboarding_checklists, onboarding_items (collect brand assets, domain & hosting access, GA/GSC access, WhatsApp number, contract signed).
Communication: conversations (channel: email|whatsapp|call|note), messages (direction, status, provider_message_id, attachments), email_templates, whatsapp_templates (Meta approval status), campaigns, campaign_recipients, scheduled_messages, call_logs.
Finance: invoices, invoice_items, payments, taxes (GSTIN, HSN/SAC, CGST/SGST/IGST), recurring_invoices.
System: files, notes, tags, taggables, notifications, activity_logs, audit_logs, automations (trigger, conditions, actions), integrations (provider, encrypted credentials), custom_fields, custom_field_values, webhooks_log.
ER diagram (Mermaid) + seed with realistic demo data (5 clients, 15 leads, 8 projects, 40 tasks).

## ENVIRONMENT
- Local Postgres: user `postgres`, password `bps`. DATABASE_URL=postgresql://postgres:bps@localhost:5432/logisaar_crm?schema=public
- Repo root: /home/claude/logisaar-crm . Node 22, pnpm available. Postgres 16 is installed in this container (may need starting: `pg_ctlcluster 16 main start` or `service postgresql start`).

## CONVENTIONS (all contributors must follow)
- Prisma schema at apps/api/prisma/schema.prisma; Prisma models PascalCase singular, mapped to snake_case plural tables via @@map, fields camelCase mapped via @map to snake_case.
- Money: Decimal(14,2) INR. IDs: String @id @default(uuid()) @db.Uuid.
- API global prefix `/api/v1`. Swagger at `/api/docs`.
- Error format: `{ statusCode, error, message, details?, path, timestamp, requestId }`.
- List query params: `page`, `pageSize` (max 100), `sort` (e.g. `-createdAt`), `q` (search), plus field filters. List response: `{ data: T[], meta: { page, pageSize, total, totalPages } }`.
- Permission strings: `<resource>:<action>` e.g. `leads:read`, `leads:write`, `leads:delete`. System roles: owner, admin, manager, member, client (portal).

## EXPANSION DECISIONS (2026-11-03, from user)
- Build full expanded spec (modules 1-15 in docs/FULL_SPEC.md), in priority order, across several agent rounds.
- AI Assistant: build a pluggable `AiProvider` interface (methods: draftReply, summarizeClient, generateProposalText, generateWeeklyUpdate, scoreLead, suggestNextAction, extractTasksFromNotes) with a StubAiProvider (deterministic canned/templated output, no network) wired as default via AI_PROVIDER=stub env var. Leave room for a real Anthropic provider later (do not implement it, just the interface + stub + a commented-out shape). All AI output must be a draft requiring human approval before send (store as draft row, explicit POST .../approve or .../send to actually use it) and every AI call logged (prompt, output, model, at minimum) to an `ai_call_logs` table/module.
- Razorpay + real WhatsApp/Email: build fully wired (real SDKs/APIs), driven entirely by env vars (RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET already used pattern like WHATSAPP_*). Nothing sends/charges without keys present; missing keys = clear error, not a crash, and should not break app boot or other features.
