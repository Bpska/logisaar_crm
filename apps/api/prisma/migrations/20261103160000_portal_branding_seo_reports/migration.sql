-- AlterTable
ALTER TABLE "organizations" ADD COLUMN     "primary_color" TEXT NOT NULL DEFAULT '#4F46E5',
ADD COLUMN     "invoice_footer_text" TEXT,
ADD COLUMN     "portal_welcome_message" TEXT;

-- CreateTable
CREATE TABLE "seo_reports" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "client_id" UUID NOT NULL,
    "period" TEXT NOT NULL,
    "metrics" JSONB NOT NULL DEFAULT '{}',
    "report_url" TEXT,
    "file_id" UUID,
    "published_at" TIMESTAMPTZ(6),
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "seo_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "seo_reports_organization_id_client_id_period_key" ON "seo_reports"("organization_id", "client_id", "period");

-- CreateIndex
CREATE INDEX "seo_reports_organization_id_client_id_published_at_idx" ON "seo_reports"("organization_id", "client_id", "published_at");

-- AddForeignKey
ALTER TABLE "seo_reports" ADD CONSTRAINT "seo_reports_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seo_reports" ADD CONSTRAINT "seo_reports_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seo_reports" ADD CONSTRAINT "seo_reports_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
