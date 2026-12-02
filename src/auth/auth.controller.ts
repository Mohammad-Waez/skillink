import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Public } from '../common/decorators/public.decorator.js';
import { JwtRefreshGuard } from '../common/guards/jwt-refresh.guard.js';
import type { AuthUser } from '../common/types/auth-user.js';
import { AuthService } from './auth.service.js';
import { LoginDto } from './dto/login.dto.js';
import { RefreshDto } from './dto/refresh.dto.js';
import { RegisterCompanyDto } from './dto/register-company.dto.js';
import { RegisterUserDto } from './dto/register-user.dto.js';

const STRICT = { default: { limit: 5, ttl: 60_000 } };

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Throttle(STRICT)
  @Post('register')
  register(@Body() dto: RegisterUserDto) {
    return this.auth.registerUser(dto);
  }

  @Public()
  @Throttle(STRICT)
  @Post('register-company')
  registerCompany(@Body() dto: RegisterCompanyDto) {
    return this.auth.registerCompany(dto);
  }

  @Public()
  @Throttle(STRICT)
  @HttpCode(200)
  @Post('login')
  login(@Body() dto: LoginDto) {
    return this.auth.login(dto);
  }

  @Public()
  @UseGuards(JwtRefreshGuard)
  @HttpCode(200)
  @Post('refresh')
  refresh(@Body() _dto: RefreshDto, @CurrentUser() user: AuthUser) {
    return this.auth.refresh(user.id, user.refreshToken!);
  }

  @HttpCode(200)
  @Post('logout')
  logout(@CurrentUser('id') userId: number) {
    return this.auth.logout(userId);
  }

  @Get('me')
  me(@CurrentUser('id') userId: number) {
    return this.auth.me(userId);
  }
}