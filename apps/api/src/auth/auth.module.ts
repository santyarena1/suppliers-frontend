import { AccountSetupService } from "./account-setup.service";
import { Module } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { JwtModule } from "@nestjs/jwt";
import { PassportModule } from "@nestjs/passport";
import { TenantsModule } from "../tenants/tenants.module";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { TurnstileGuard } from "./turnstile.guard";
import { GoogleTokenVerifier } from "./google-token.verifier";
import { JwtStrategy } from "./jwt.strategy";
import { UnverifiedCleanupService } from "./unverified-cleanup.service";

@Module({
  imports: [
    PassportModule,
    TenantsModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>("JWT_SECRET"),
        signOptions: { expiresIn: config.get<string>("JWT_EXPIRES_IN") ?? "12h" },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, AccountSetupService, JwtStrategy, GoogleTokenVerifier, TurnstileGuard, UnverifiedCleanupService],
  exports: [JwtModule, AuthService],
})
export class AuthModule {}
