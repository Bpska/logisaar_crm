import type { Company } from '@prisma/client';
import type { CompanyResponseDto } from './dto/company.dto';

export function toCompanyDto(row: Company): CompanyResponseDto {
  return {
    id: row.id,
    organizationId: row.organizationId,
    name: row.name,
    legalName: row.legalName,
    industry: row.industry,
    website: row.website,
    email: row.email,
    phone: row.phone,
    size: row.size,
    gstin: row.gstin,
    pan: row.pan,
    stateCode: row.stateCode,
    placeOfSupply: row.placeOfSupply,
    addressLine1: row.addressLine1,
    addressLine2: row.addressLine2,
    city: row.city,
    state: row.state,
    country: row.country,
    pincode: row.pincode,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
