import { Injectable, NotFoundException } from '@nestjs/common';
import { unlink } from 'fs/promises';
import { basename, join } from 'path';
import { isPremiumActive } from '../common/utils/premium.util.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { UpdateProfileDto } from './dto/update-profile.dto.js';
import { AVATAR_DIR } from './avatar.upload.js';
import { BadgesService } from '../ratings/badges.service.js';

@Injectable()
export class UsersService {
constructor(
    private readonly prisma: PrismaService,
    private readonly badges: BadgesService,
  ) {}
  async getMe(userId: number) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: {
        company: { select: { status: true, packageExpiresAt: true } },
        skills: {
          where: { isActive: true },
          include: { category: { select: { id: true, name: true } } },
          orderBy: { createdAt: 'asc' },
        },
      },
    });

      const { passwordHash: _p, refreshTokenHash: _r, skills, ...rest } = user;
    return {
      ...rest,
      hoursAvailable: user.hoursBalance - user.hoursReserved,
      isPremium: isPremiumActive(user),
      profileComplete: skills.some((s) => s.isPrimary),
      badges: await this.badges.forUser(userId),
      skills,
    };
  }

  async updateMe(userId: number, dto: UpdateProfileDto) {
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        name: dto.name,
        sessionPreference: dto.sessionPreference,
        location: dto.location,
      },
    });
    return this.getMe(userId);
  }

  async setAvatar(userId: number, filename: string) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { avatarUrl: true },
    });

    const avatarUrl = `/uploads/avatars/${filename}`;
    await this.prisma.user.update({ where: { id: userId }, data: { avatarUrl } });

    if (user.avatarUrl) {
      await unlink(join(AVATAR_DIR, basename(user.avatarUrl))).catch(() => undefined);
    }
    return { avatarUrl };
  }

  async getPublicProfile(id: number) {
    const user = await this.prisma.user.findFirst({
      where: { id, role: 'USER', isActive: true },
      select: {
        id: true,
        name: true,
        avatarUrl: true,
        sessionPreference: true,
        location: true,
        untilPremium: true,
        createdAt: true,
        company: { select: { status: true, packageExpiresAt: true } },
        skills: {
          where: { isActive: true },
          select: {
            id: true,
            kind: true,
            description: true,
            isPrimary: true,
            category: { select: { id: true, name: true } },
          },
        },
      },
    });
    if (!user) throw new NotFoundException('User not found');

    const rating = await this.prisma.rating.aggregate({
      where: { ratedId: id },
      _avg: { stars: true },
      _count: { _all: true },
    });

      const { untilPremium: _u, company: _c, ...rest } = user;
    return {
      ...rest,
      isVerified: isPremiumActive(user),
      badges: await this.badges.forUser(id),
      ratingAverage: rating._avg.stars ? Number(rating._avg.stars.toFixed(2)) : null,
      ratingCount: rating._count._all,
    };
  }
}