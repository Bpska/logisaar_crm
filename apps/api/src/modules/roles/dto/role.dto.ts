import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { PERMISSIONS } from '@logisaar/shared-types';
import type { Permission } from '@logisaar/shared-types';
import { ArrayUnique, IsArray, IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';
import { ListQueryDto } from '../../../common/pagination/list-query.dto';

export class CreateRoleDto {
  @ApiProperty({ example: 'sales_exec' })
  @IsString()
  @Matches(/^[a-z][a-z0-9_]{1,48}$/, { message: 'name must be lower_snake_case' })
  name: string;

  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) description?: string;

  @ApiPropertyOptional({ enum: PERMISSIONS, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsIn(PERMISSIONS, { each: true })
  permissions?: Permission[];
}

export class UpdateRoleDto extends PartialType(CreateRoleDto) {}

/** Send either permission ids (matrix UI) or keys; when both are sent they are unioned. */
export class SetRolePermissionsDto {
  @ApiPropertyOptional({ type: [String], format: 'uuid' })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsUUID('all', { each: true })
  permissionIds?: string[];

  @ApiPropertyOptional({ enum: PERMISSIONS, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsIn(PERMISSIONS, { each: true })
  permissions?: Permission[];
}

export class RolePermissionsResponseDto {
  @ApiProperty({ format: 'uuid' }) roleId: string;
  @ApiProperty() roleName: string;
  @ApiProperty() isSystem: boolean;
  @ApiProperty({ description: 'Whether the caller may change this role\'s permissions' }) editable: boolean;
  @ApiProperty({ type: [String], format: 'uuid' }) permissionIds: string[];
  @ApiProperty({ enum: PERMISSIONS, isArray: true }) permissions: Permission[];
}

export class ListRolesQueryDto extends ListQueryDto {}

export class RoleResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty({ nullable: true, type: String }) description: string | null;
  @ApiProperty() isSystem: boolean;
  @ApiProperty({ enum: PERMISSIONS, isArray: true }) permissions: Permission[];
  @ApiProperty() userCount: number;
  @ApiProperty() createdAt: string;
  @ApiProperty() updatedAt: string;
}

export class PermissionResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() key: string;
  @ApiProperty() resource: string;
  @ApiProperty() action: string;
  @ApiProperty({ nullable: true, type: String }) description: string | null;
}
