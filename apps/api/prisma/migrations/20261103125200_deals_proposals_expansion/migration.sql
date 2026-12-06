-- AlterTable
ALTER TABLE "proposals" ADD COLUMN     "accepted_by_email" TEXT,
ADD COLUMN     "accepted_by_name" TEXT,
ADD COLUMN     "accepted_invoice_id" UUID,
ADD COLUMN     "accepted_ip" TEXT,
ADD COLUMN     "accepted_project_id" UUID,
ADD COLUMN     "accepted_user_agent" TEXT,
ADD COLUMN     "cgst_total" DECIMAL(14,2) NOT NULL DEFAULT 0,
ADD COLUMN     "igst_total" DECIMAL(14,2) NOT NULL DEFAULT 0,
ADD COLUMN     "is_inter_state" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "pdf_storage_key" TEXT,
ADD COLUMN     "place_of_supply" TEXT,
ADD COLUMN     "rejection_reason" TEXT,
ADD COLUMN     "sgst_total" DECIMAL(14,2) NOT NULL DEFAULT 0,
ADD COLUMN     "share_view_count" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "proposal_items" ADD COLUMN     "hsn_sac" TEXT,
ADD COLUMN     "service_package_id" UUID,
ADD COLUMN     "unit" TEXT;

-- CreateTable
CREATE TABLE "proposal_views" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "proposal_id" UUID NOT NULL,
    "viewed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ip" TEXT,
    "user_agent" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "proposal_views_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "service_packages" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "service_id" UUID,
    "tax_rate_id" UUID,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "default_price_inr" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "default_qty" DECIMAL(10,2) NOT NULL DEFAULT 1,
    "unit" TEXT NOT NULL DEFAULT 'unit',
    "gst_rate" DECIMAL(5,2) NOT NULL DEFAULT 18,
    "hsn_sac" TEXT,
    "billing_type" "billing_type" NOT NULL DEFAULT 'one_time',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "service_packages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "proposal_views_organization_id_proposal_id_viewed_at_idx" ON "proposal_views"("organization_id", "proposal_id", "viewed_at");

-- CreateIndex
CREATE INDEX "service_packages_organization_id_service_id_idx" ON "service_packages"("organization_id", "service_id");

-- CreateIndex
CREATE INDEX "service_packages_organization_id_is_active_idx" ON "service_packages"("organization_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "service_packages_organization_id_name_key" ON "service_packages"("organization_id", "name");

-- CreateIndex
CREATE INDEX "proposal_items_organization_id_service_package_id_idx" ON "proposal_items"("organization_id", "service_package_id");

-- AddForeignKey
ALTER TABLE "proposals" ADD CONSTRAINT "proposals_accepted_project_id_fkey" FOREIGN KEY ("accepted_project_id") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proposals" ADD CONSTRAINT "proposals_accepted_invoice_id_fkey" FOREIGN KEY ("accepted_invoice_id") REFERENCES "invoices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proposal_items" ADD CONSTRAINT "proposal_items_service_package_id_fkey" FOREIGN KEY ("service_package_id") REFERENCES "service_packages"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proposal_views" ADD CONSTRAINT "proposal_views_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proposal_views" ADD CONSTRAINT "proposal_views_proposal_id_fkey" FOREIGN KEY ("proposal_id") REFERENCES "proposals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_packages" ADD CONSTRAINT "service_packages_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_packages" ADD CONSTRAINT "service_packages_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_packages" ADD CONSTRAINT "service_packages_tax_rate_id_fkey" FOREIGN KEY ("tax_rate_id") REFERENCES "taxes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

