import type { TaxResponseDto } from './dto/tax.dto';
import type { TaxRow } from './taxes.repository';

export function toTaxDto(row: TaxRow): TaxResponseDto {
  return {
    id: row.id,
    name: row.name,
    rate: row.rate.toFixed(2),
    type: row.type,
    hsnSac: row.hsnSac,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
