import type { CustomFieldResponseDto } from './dto/custom-field.dto';
import type { CustomFieldRow } from './custom-fields.repository';
import type { FieldDefinition } from './lib/validate-value';

export function fieldOptions(row: Pick<CustomFieldRow, 'options'>): { value: string; label: string }[] {
  return Array.isArray(row.options)
    ? row.options
        .filter((o): o is { value: string; label: string } => !!o && typeof o === 'object' && typeof (o as { value?: unknown }).value === 'string')
        .map((o) => ({ value: o.value, label: typeof o.label === 'string' ? o.label : o.value }))
    : [];
}

export function toCustomFieldDto(row: CustomFieldRow): CustomFieldResponseDto {
  return {
    id: row.id,
    entityType: row.entityType,
    key: row.key,
    label: row.label,
    fieldType: row.fieldType,
    options: fieldOptions(row),
    isRequired: row.isRequired,
    position: row.position,
    helpText: row.helpText,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toFieldDefinition(row: CustomFieldRow): FieldDefinition {
  return { key: row.key, label: row.label, fieldType: row.fieldType, options: fieldOptions(row), isRequired: row.isRequired };
}
