import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { ListQueryDto, ToArray, ToBoolean } from '../../../common/pagination/list-query.dto';

export const USER_STATUSES = ['invited', 'active', 'suspended', 'deactivated'] as const;
export type UserStatusValue = (typeof USER_STATUSES)[number];

const PASSWORD_RULE = /^(?=.*[A-Za-z])(?=.*\d).{8,}$/;

export class CreateUserDto {
  @ApiProperty()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail()
  @MaxLength(254)
  email: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name: string;

  @ApiProperty({ description: 'Min 8 chars, at least one letter and one digit' })
  @IsString()
  @Matches(PASSWORD_RULE, { message: 'password must be at least 8 characters with a letter and a digit' })
  @MaxLength(200)
  password: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  roleId: string;

  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(32) phone?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(120) designation?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Required for client-portal users' })
  @IsOptional()
  @IsUUID()
  clientId?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isPortalUser?: boolean;
}

export class UpdateUserDto extends PartialType(CreateUserDto) {
  @ApiPropertyOptional({ enum: USER_STATUSES })
  @IsOptional()
  @IsIn(USER_STATUSES)
  status?: UserStatusValue;
}

export class ListUsersQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() roleId?: string;

  @ApiPropertyOptional({ enum: USER_STATUSES, isArray: true })
  @IsOptional()
  @ToArray()
  @IsIn(USER_STATUSES, { each: true })
  status?: UserStatusValue[];

  @ApiPropertyOptional() @IsOptional() @ToBoolean() @IsBoolean() isPortalUser?: boolean;
}

export class UserResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) organizationId: string;
  @ApiProperty() email: string;
  @ApiProperty() name: string;
  @ApiProperty() firstName: string;
  @ApiProperty() lastName: string;
  @ApiProperty({ nullable: true, type: String }) phone: string | null;
  @ApiProperty({ nullable: true, type: String }) designation: string | null;
  @ApiProperty({ nullable: true, type: String }) avatarUrl: string | null;
  @ApiProperty({ format: 'uuid' }) roleId: string;
  @ApiProperty({ description: 'Role name' }) role: string;
  @ApiProperty({ nullable: true, type: String }) clientId: string | null;
  @ApiProperty() isPortalUser: boolean;
  @ApiProperty({ enum: USER_STATUSES }) status: UserStatusValue;
  @ApiProperty() isActive: boolean;
  @ApiProperty() timezone: string;
  @ApiProperty({ nullable: true, type: String }) lastLoginAt: string | null;
  @ApiProperty() createdAt: string;
  @ApiProperty() updatedAt: string;
}
