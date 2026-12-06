-- Full-text / fuzzy search support (pg_trgm).
-- Prisma has no native tsvector/trigram support, so these GIN indexes are
-- managed here in raw SQL. Use ILIKE '%term%' or similarity()/`%` operators
-- (via $queryRaw) and Postgres will use these indexes.
-- If a future `prisma migrate dev` diff proposes DROP INDEX for any *_trgm_idx,
-- remove those lines from the generated migration before applying.

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- leads
CREATE INDEX IF NOT EXISTS "leads_name_trgm_idx"         ON "leads"     USING GIN ("name" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "leads_email_trgm_idx"        ON "leads"     USING GIN ("email" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "leads_company_name_trgm_idx" ON "leads"     USING GIN ("company_name" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "leads_phone_trgm_idx"        ON "leads"     USING GIN ("phone" gin_trgm_ops);

-- clients
CREATE INDEX IF NOT EXISTS "clients_name_trgm_idx"       ON "clients"   USING GIN ("name" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "clients_email_trgm_idx"      ON "clients"   USING GIN ("email" gin_trgm_ops);

-- contacts
CREATE INDEX IF NOT EXISTS "contacts_full_name_trgm_idx" ON "contacts"  USING GIN ((("first_name" || ' ' || coalesce("last_name", ''))) gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "contacts_email_trgm_idx"     ON "contacts"  USING GIN ("email" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "contacts_phone_trgm_idx"     ON "contacts"  USING GIN ("phone" gin_trgm_ops);

-- companies
CREATE INDEX IF NOT EXISTS "companies_name_trgm_idx"     ON "companies" USING GIN ("name" gin_trgm_ops);

-- projects
CREATE INDEX IF NOT EXISTS "projects_name_trgm_idx"      ON "projects"  USING GIN ("name" gin_trgm_ops);

-- tasks
CREATE INDEX IF NOT EXISTS "tasks_title_trgm_idx"        ON "tasks"     USING GIN ("title" gin_trgm_ops);
