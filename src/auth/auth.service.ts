import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService, JwtSignOptions } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { createHash, randomUUID, timingSafeEqual } from 'crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { Role, User } from '../generated/prisma/client.js';
import { LoginDto } from './dto/login.dto.js';
import { RegisterCompanyDto } from './dto/register-company.dto.js';
import { RegisterUserDto } from './dto/register-user.dto.js';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly settings: SettingsService,
  ) {}

  async registerUser(dto: RegisterUserDto) {
    const gift = await this.settings.getInt('WELCOME_GIFT_HOURS');
    const passwordHash = await bcrypt.hash(dto.password, 10);

    const user = await this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          name: dto.name,
          email: dto.email,
          phone: dto.phone,
          passwordHash,
          sessionPreference: dto.sessionPreference,
          hoursBalance: gift,
        },
      });
      if (gift > 0) {
        await tx.hourTransaction.create({
          data: {
            userId: created.id,
            type: 'GIFT',
            amount: gift,
            note: 'Welcome gift',
          },
        });
      }
      return created;
    });

    const tokens = await this.issueTokens(user.id, user.role);
    return { user: this.publicUser(user), ...tokens };
  }

  async registerCompany(dto: RegisterCompanyDto) {
    const passwordHash = await bcrypt.hash(dto.password, 10);

    const user = await this.prisma.user.create({
      data: {
        name: dto.companyName,
        email: dto.email,
        phone: dto.phone,
        passwordHash,
        role: 'COMPANY',
        ownedCompany: { create: { name: dto.companyName } },
      },
    });

    return {
      user: this.publicUser(user),
      message: 'Company registered. Waiting for admin approval.',
    };
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
      include: { ownedCompany: true },
    });

    if (!user || !(await bcrypt.compare(dto.password, user.passwordHash))) {
      throw new UnauthorizedException('Invalid email or password');
    }
    if (!user.isActive) {
      throw new ForbiddenException('Account is disabled');
    }
    if (user.role === 'COMPANY') {
      if (user.ownedCompany?.status === 'PENDING') {
        throw new ForbiddenException('Company is waiting for admin approval');
      }
      if (user.ownedCompany?.status === 'REJECTED') {
        throw new ForbiddenException('Company registration was rejected');
      }
    }

    const tokens = await this.issueTokens(user.id, user.role);
    const { ownedCompany: _ignored, ...plain } = user;
    return { user: this.publicUser(plain), ...tokens };
  }

  async refresh(userId: number, token: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true, isActive: true, refreshTokenHash: true },
    });
    if (!user || !user.isActive || !user.refreshTokenHash) {
      throw new UnauthorizedException('Session ended, please login again');
    }

    const incoming = Buffer.from(this.hashToken(token));
    const stored = Buffer.from(user.refreshTokenHash);
    const valid =
      incoming.length === stored.length && timingSafeEqual(incoming, stored);

    if (!valid) {
      // توكن قديم أو مسروق: نلغي الجلسة كاملة
      await this.prisma.user.update({
        where: { id: userId },
        data: { refreshTokenHash: null },
      });
      throw new UnauthorizedException('Invalid refresh token, please login again');
    }

    return this.issueTokens(user.id, user.role);
  }

  async logout(userId: number) {
    await this.prisma.user.update({
      where: { id: userId },
      data: { refreshTokenHash: null },
    });
    return { message: 'Logged out' };
  }

  async me(userId: number) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
    });
    return this.publicUser(user);
  }

  private async issueTokens(userId: number, role: Role) {
    const payload = { sub: userId, role };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwt.signAsync(payload, {
        secret: this.config.getOrThrow<string>('JWT_ACCESS_SECRET'),
        expiresIn: this.config.get('JWT_ACCESS_EXPIRES', '15m') as JwtSignOptions['expiresIn'],
      }),
      this.jwt.signAsync(
        { ...payload, jti: randomUUID() },
        {
          secret: this.config.getOrThrow<string>('JWT_REFRESH_SECRET'),
          expiresIn: this.config.get('JWT_REFRESH_EXPIRES', '7d') as JwtSignOptions['expiresIn'],
        },
      ),
    ]);

    await this.prisma.user.update({
      where: { id: userId },
      data: { refreshTokenHash: this.hashToken(refreshToken) },
    });

    return { accessToken, refreshToken };
  }

  private hashToken(token: string) {
    return createHash('sha256').update(token).digest('hex');
  }

  private publicUser(user: User) {
    const { passwordHash: _p, refreshTokenHash: _r, ...rest } = user;
    return { ...rest, hoursAvailable: rest.hoursBalance - rest.hoursReserved };
  }
}