import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { createEmailProvider, EmailProvider } from '../email/email-provider';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { PasswordResetService } from './password-reset.service';
import { PrincipalService } from './principal.service';
import { SessionsService } from './sessions.service';
import { JwtRefreshStrategy } from './strategies/jwt-refresh.strategy';
import { JwtStrategy } from './strategies/jwt.strategy';
import { TwoFactorService } from './two-factor.service';

@Module({
  imports: [PassportModule, JwtModule.register({ signOptions: { algorithm: 'HS256' } })],
  controllers: [AuthController],
  providers: [
    AuthService,
    PrincipalService,
    SessionsService,
    TwoFactorService,
    PasswordResetService,
    JwtStrategy,
    JwtRefreshStrategy,
    // Transactional mail only (reset links). Not EmailModule: that would create an import cycle via Notifications.
    { provide: EmailProvider, inject: [ConfigService], useFactory: createEmailProvider },
  ],
  exports: [PrincipalService, JwtModule],
})
export class AuthModule {}
