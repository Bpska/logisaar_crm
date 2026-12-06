-- Module 14 remainder: per-user notification preferences, email digests, global search indexes.

-- CreateEnum
CREATE TYPE "notification_channel" AS ENUM ('in_app', 'email', 'whatsapp', 'push');

-- CreateEnum
CREATE TYPE "digest_frequency" AS ENUM ('immediate', 'daily', 'weekly', 'off');

-- AlterTable
ALTER TABLE "notifications" ADD COLUMN     "digested_at" TIMESTAMPTZ(6);

-- CreateTable
CREATE TABLE "notification_preferences" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "channel" "notification_channel" NOT NULL,
    "notification_type" TEXT NOT NULL DEFAULT 'all',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "digest_frequency" "digest_frequency" NOT NULL DEFAULT 'immediate',
    "last_digest_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "notification_preferences_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "notification_preferences_organization_id_user_id_channel_no_key" ON "notification_preferences"("organization_id", "user_id", "channel", "notification_type");

-- CreateIndex
CREATE INDEX "notification_preferences_organization_id_channel_digest_fre_idx" ON "notification_preferences"("organization_id", "channel", "digest_frequency");

-- AddForeignKey
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Global search (GET /search): trigram indexes for the entities not covered by 20261102170100_search_indexes.
-- If a future `prisma migrate dev` diff proposes DROP INDEX for any *_trgm_idx, remove those lines.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS "invoices_invoice_number_trgm_idx" ON "invoices" USING GIN ("invoice_number" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "messages_subject_trgm_idx"       ON "messages" USING GIN ("subject" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "projects_code_trgm_idx"          ON "projects" USING GIN ("code" gin_trgm_ops);
