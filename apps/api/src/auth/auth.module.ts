import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AdminOtpController } from './admin-otp.controller.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { AuthGuard } from './auth.guard.js';
import { SiteAccessGuard } from './site-access.guard.js';
import { GscOAuthService } from './gsc-oauth.service.js';
import { GaOAuthService } from './ga-oauth.service.js';
import { SlackOAuthService } from './slack-oauth.service.js';
import { AppleSiwaService } from './apple-siwa.service.js';

/**
 * Auth modülü:
 *  - NextAuth.js session validation (web frontend → API arası)
 *  - JWT issuer (mobile/CLI için Faz 3)
 *  - GSC OAuth multi-tenant (her site kendi GSC token'ı verir)
 *  - Apple ile Giris token takasi/iptali (hesap silme — me modulu kullanir)
 */
@Module({
  imports: [
    JwtModule.register({
      secret: process.env.NEXTAUTH_SECRET,
      signOptions: { expiresIn: '7d' },
    }),
  ],
  controllers: [AuthController, AdminOtpController],
  providers: [AuthService, AuthGuard, SiteAccessGuard, GscOAuthService, GaOAuthService, AppleSiwaService, SlackOAuthService],
  exports: [AuthService, AuthGuard, SiteAccessGuard, GscOAuthService, GaOAuthService, AppleSiwaService, SlackOAuthService],
})
export class AuthModule {}
