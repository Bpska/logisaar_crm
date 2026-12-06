import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type {
  AuthTokens,
  AuthUser,
  BackupCodesResponse,
  LoginResponse,
  Permission,
  SessionDto,
  SystemRole,
  TwoFactorChallenge,
  TwoFactorSetupResponse,
  TwoFactorStatus,
} from '@logisaar/shared-types';
import { PERMISSIONS, SYSTEM_ROLES } from '@logisaar/shared-types';
import { Transform } from 'class-transformer';
import { IsEmail, IsJWT, IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

export class LoginDto {
  @ApiProperty({ example: 'admin@logisaar.in' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail()
  @MaxLength(254)
  email: string;

  @ApiProperty({ example: 'Admin@123' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  password: string;

  @ApiPropertyOptional({ description: 'Only needed when the email exists in several organizations', example: 'logisaar' })
  @IsOptional()
  @IsString()
  @Matches(/^[a-z0-9-]{1,64}$/)
  organizationSlug?: string;
}

export class RefreshTokenDto {
  @ApiProperty()
  @IsJWT()
  refreshToken: string;
}

export class AuthUserDto implements AuthUser {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() email: string;
  @ApiProperty() firstName: string;
  @ApiProperty() lastName: string;
  @ApiProperty() name: string;
  @ApiProperty({ format: 'uuid' }) organizationId: string;
  @ApiProperty() organizationSlug: string;
  @ApiProperty({ enum: SYSTEM_ROLES }) role: SystemRole;
  @ApiProperty({ format: 'uuid' }) roleId: string;
  @ApiProperty() isPortalUser: boolean;
  @ApiProperty({ format: 'uuid', nullable: true, type: String }) clientId: string | null;
  @ApiProperty({ nullable: true, type: String }) avatarUrl: string | null;
  @ApiProperty({ enum: PERMISSIONS, isArray: true }) permissions: Permission[];
}

export class AuthTokensDto implements AuthTokens {
  @ApiProperty() accessToken: string;
  @ApiProperty() refreshToken: string;
  @ApiProperty({ description: 'Access token lifetime in seconds' }) expiresIn: number;
}

export class LoginResponseDto extends AuthTokensDto implements LoginResponse {
  @ApiProperty({ type: AuthUserDto }) user: AuthUserDto;
}

// ----- 2FA, password reset, sessions -------------------------------------------

const CODE_RULE = /^[A-Za-z0-9 -]{6,14}$/;
const PASSWORD_RULE = /^(?=.*[A-Za-z])(?=.*\d).{8,}$/;

export class TwoFactorChallengeDto implements TwoFactorChallenge {
  @ApiProperty({ enum: [true] }) requires2fa: true;
  @ApiProperty({ description: 'Valid 5 minutes; exchange at POST /auth/2fa/verify' }) tempToken: string;
}

export class TwoFactorCodeDto {
  @ApiProperty({ example: '123456', description: '6-digit TOTP or a backup code' })
  @IsString()
  @Matches(CODE_RULE, { message: 'code must be a 6-digit code or a backup code' })
  code: string;
}

export class VerifyTwoFactorDto extends TwoFactorCodeDto {
  @ApiProperty()
  @IsJWT()
  tempToken: string;
}

export class TwoFactorSetupResponseDto implements TwoFactorSetupResponse {
  @ApiProperty() secret: string;
  @ApiProperty() otpauthUrl: string;
  @ApiProperty({ description: 'PNG data URL' }) qrCodeDataUrl: string;
}

export class TwoFactorStatusDto implements TwoFactorStatus {
  @ApiProperty() enabled: boolean;
  @ApiProperty({ nullable: true, type: String }) enabledAt: string | null;
  @ApiProperty() backupCodesRemaining: number;
}

export class BackupCodesResponseDto implements BackupCodesResponse {
  @ApiProperty({ type: [String], description: 'Shown once' }) backupCodes: string[];
}

export class ForgotPasswordDto {
  @ApiProperty({ example: 'admin@logisaar.in' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail()
  @MaxLength(254)
  email: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Matches(/^[a-z0-9-]{1,64}$/)
  organizationSlug?: string;
}

export class ResetPasswordDto {
  @ApiProperty()
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{20,200}$/, { message: 'token is invalid' })
  token: string;

  @ApiProperty({ description: 'Min 8 chars, at least one letter and one digit' })
  @IsString()
  @Matches(PASSWORD_RULE, { message: 'newPassword must be at least 8 characters with a letter and a digit' })
  @MaxLength(200)
  newPassword: string;
}

export class MessageResponseDto {
  @ApiProperty() message: string;
}

export class SessionResponseDto implements SessionDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ nullable: true, type: String }) userAgent: string | null;
  @ApiProperty({ nullable: true, type: String }) deviceLabel: string | null;
  @ApiProperty({ nullable: true, type: String }) ip: string | null;
  @ApiProperty() lastSeenAt: string;
  @ApiProperty() createdAt: string;
  @ApiProperty() expiresAt: string;
  @ApiProperty() current: boolean;
}
