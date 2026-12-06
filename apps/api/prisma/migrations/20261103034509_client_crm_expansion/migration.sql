-- Client 360 expansion: Prospect status, saved filters, onboarding public links.

-- AlterEnum
ALTER TYPE "client_status" ADD VALUE IF NOT EXISTS 'prospect' BEFORE 'onboarding';

-- CreateTable
CREATE TABLE "saved_filters" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "resource" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "query" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "saved_filters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "onboarding_public_links" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "client_id" UUID NOT NULL,
    "checklist_id" UUID NOT NULL,
    "created_by_id" UUID,
    "token" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "used_at" TIMESTAMPTZ(6),
    "last_reminded_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "onboarding_public_links_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "saved_filters_organization_id_user_id_resource_name_key" ON "saved_filters"("organization_id", "user_id", "resource", "name");

-- CreateIndex
CREATE INDEX "saved_filters_organization_id_user_id_resource_idx" ON "saved_filters"("organization_id", "user_id", "resource");

-- CreateIndex
CREATE UNIQUE INDEX "onboarding_public_links_token_key" ON "onboarding_public_links"("token");

-- CreateIndex
CREATE INDEX "onboarding_public_links_organization_id_client_id_idx" ON "onboarding_public_links"("organization_id", "client_id");

-- CreateIndex
CREATE INDEX "onboarding_public_links_organization_id_expires_at_idx" ON "onboarding_public_links"("organization_id", "expires_at");

-- AddForeignKey
ALTER TABLE "saved_filters" ADD CONSTRAINT "saved_filters_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saved_filters" ADD CONSTRAINT "saved_filters_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "onboarding_public_links" ADD CONSTRAINT "onboarding_public_links_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "onboarding_public_links" ADD CONSTRAINT "onboarding_public_links_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "onboarding_public_links" ADD CONSTRAINT "onboarding_public_links_checklist_id_fkey" FOREIGN KEY ("checklist_id") REFERENCES "onboarding_checklists"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "onboarding_public_links" ADD CONSTRAINT "onboarding_public_links_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
