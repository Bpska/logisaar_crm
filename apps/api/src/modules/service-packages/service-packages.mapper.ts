import type { ServicePackageResponseDto } from './dto/service-package.dto';
import type { ServicePackageRow } from './service-packages.repository';

/** GST percent a package line uses: the linked tax row's rate, else the package's own gstRate. */
export function effectiveGstRate(row: Pick<ServicePackageRow, 'gstRate' | 'taxRate'>): string {
  return (row.taxRate ? row.taxRate.rate : row.gstRate).toFixed(2);
}

export function toServicePackageDto(row: ServicePackageRow): ServicePackageResponseDto {
  return {
    id: row.id,
    name: row.name,
    serviceId: row.serviceId,
    service: row.service ? { id: row.service.id, name: row.service.name, type: row.service.type } : null,
    description: row.description,
    defaultPriceInr: row.defaultPriceInr.toFixed(2),
    defaultQty: row.defaultQty.toFixed(2),
    unit: row.unit,
    taxRateId: row.taxRateId,
    taxRate: row.taxRate ? { id: row.taxRate.id, name: row.taxRate.name, rate: row.taxRate.rate.toFixed(2) } : null,
    effectiveGstRate: effectiveGstRate(row),
    gstRate: row.gstRate.toFixed(2),
    hsnSac: row.hsnSac,
    billingType: row.billingType,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
