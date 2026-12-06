import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiExtraModels, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags, ApiUnauthorizedResponse, getSchemaPath } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { AuthTokens, AuthUser, LoginResponse, LoginResult } from '@logisaar/shared-types';
import type { Request } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import type { RequestUser } from '../../common/types/request-user';
import type { ClientInfo, RefreshPrincipal } from './auth.constants';
import { AuthService } from './auth.service';
import {
  AuthTokensDto,
  AuthUserDto,
  BackupCodesResponseDto,
  ForgotPasswordDto,
  LoginDto,
  LoginResponseDto,
  MessageResponseDto,
  RefreshTokenDto,
  ResetPasswordDto,
  SessionResponseDto,
  TwoFactorChallengeDto,
  TwoFactorCodeDto,
  TwoFactorSetupResponseDto,
  TwoFactorStatusDto,
  VerifyTwoFactorDto,
} from './dto/auth.dto';
import { PasswordResetService } from './password-reset.service';
import { SessionsService } from './sessions.service';
import { TwoFactorService } from './two-factor.service';

/** Stricter rate limit for every /auth/* route (per client IP). */
const AUTH_THROTTLE = {
  default: {
    limit: () => Number(process.env.AUTH_THROTTLE_LIMIT ?? 20),
    ttl: () => Number(process.env.THROTTLE_TTL_MS ?? 60_000),
  },
};

function clientInfo(req: Request): ClientInfo {
  const ua = req.headers['user-agent'];
  return { ip: req.ip ?? null, userAgent: typeof ua === 'string' ? ua : null };
}

@ApiTags('auth')
@Throttle(AUTH_THROTTLE)
@ApiExtraModels(LoginResponseDto, TwoFactorChallengeDto)
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionsService,
    private readonly twoFactor: TwoFactorService,
    private readonly passwords: PasswordResetService,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({
    description: 'Tokens, or `{ requires2fa: true, tempToken }` when 2FA is enabled',
    schema: { oneOf: [{ $ref: getSchemaPath(LoginResponseDto) }, { $ref: getSchemaPath(TwoFactorChallengeDto) }] },
  })
  @ApiUnauthorizedResponse({ description: 'Invalid email or password' })
  login(@Body() dto: LoginDto, @Req() req: Request): Promise<LoginResult> {
    return this.auth.login(dto, clientInfo(req));
  }

  @Public()
  @Post('2fa/verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Second login step: tempToken + TOTP or backup code' })
  @ApiOkResponse({ type: LoginResponseDto })
  verify2fa(@Body() dto: VerifyTwoFactorDto, @Req() req: Request): Promise<LoginResponse> {
    return this.auth.verifyTwoFactor(dto, clientInfo(req));
  }

  @Public()
  @UseGuards(AuthGuard('jwt-refresh'))
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: AuthTokensDto, description: 'Rotated token pair; the old refresh token is now invalid' })
  refresh(@Body() _dto: RefreshTokenDto, @CurrentUser() principal: unknown): Promise<AuthTokens> {
    return this.auth.refresh(principal as RefreshPrincipal);
  }

  @Public()
  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Emails a one-time reset link (generic response; no account enumeration)' })
  @ApiOkResponse({ type: MessageResponseDto })
  forgot(@Body() dto: ForgotPasswordDto, @Req() req: Request): Promise<{ message: string }> {
    return this.passwords.forgot(dto, req.ip);
  }

  @Public()
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: MessageResponseDto })
  reset(@Body() dto: ResetPasswordDto): Promise<{ message: string }> {
    return this.passwords.reset(dto);
  }

  @ApiBearerAuth()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  logout(@CurrentUser() user: RequestUser): Promise<void> {
    return this.auth.logout(user);
  }

  @ApiBearerAuth()
  @Get('me')
  @ApiOkResponse({ type: AuthUserDto })
  me(@CurrentUser() user: RequestUser): AuthUser {
    return this.auth.me(user);
  }

  // ----- 2FA management ------------------------------------------------------

  @ApiBearerAuth()
  @Get('2fa')
  @ApiOkResponse({ type: TwoFactorStatusDto })
  twoFactorStatus(@CurrentUser() user: RequestUser) {
    return this.twoFactor.status(user);
  }

  @ApiBearerAuth()
  @Post('2fa/setup')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: TwoFactorSetupResponseDto })
  setup2fa(@CurrentUser() user: RequestUser) {
    return this.twoFactor.setup(user);
  }

  @ApiBearerAuth()
  @Post('2fa/enable')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: BackupCodesResponseDto })
  enable2fa(@CurrentUser() user: RequestUser, @Body() dto: TwoFactorCodeDto) {
    return this.twoFactor.enable(user, dto.code);
  }

  @ApiBearerAuth()
  @Post('2fa/disable')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  disable2fa(@CurrentUser() user: RequestUser, @Body() dto: TwoFactorCodeDto): Promise<void> {
    return this.twoFactor.disable(user, dto.code);
  }

  @ApiBearerAuth()
  @Post('2fa/backup-codes')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: BackupCodesResponseDto })
  regenerateBackupCodes(@CurrentUser() user: RequestUser, @Body() dto: TwoFactorCodeDto) {
    return this.twoFactor.regenerateBackupCodes(user, dto.code);
  }

  // ----- Sessions --------------------------------------------------------------

  @ApiBearerAuth()
  @Get('sessions')
  @ApiOkResponse({ type: SessionResponseDto, isArray: true })
  listSessions(@CurrentUser() user: RequestUser) {
    return this.sessions.list(user);
  }

  @ApiBearerAuth()
  @Delete('sessions/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  revokeSession(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.sessions.revoke(user, id);
  }

  @ApiBearerAuth()
  @Post('sessions/logout-all')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Revoke every session of the caller, including the current one' })
  logoutAll(@CurrentUser() user: RequestUser) {
    return this.sessions.logoutAll(user);
  }
}
