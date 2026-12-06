import { jsonObject } from '../../common/mapping/serialize';
import type { OrganizationResponseDto } from './dto/organization.dto';
import type { OrganizationRow } from './settings.repository';

export function toOrganizationDto(row: OrganizationRow): OrganizationResponseDto {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    legalName: row.legalName,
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
    phone: row.phone,
    email: row.email,
    website: row.website,
    logoUrl: row.logoUrl,
    primaryColor: row.primaryColor,
    invoiceFooterText: row.invoiceFooterText,
    portalWelcomeMessage: row.portalWelcomeMessage,
    currency: row.currency,
    timezone: row.timezone,
    invoicePrefix: row.invoicePrefix,
    settings: jsonObject(row.settings),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
