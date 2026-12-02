import { CACHE_MANAGER } from '@nestjs/cache-manager';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Cache } from 'cache-manager';
import { Prisma } from '../generated/prisma/client.js';
import { HoursService } from '../hours/hours.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { ListUsersDto } from './dto/list-users.dto.js';
import { SETTING_RULES } from './setting-rules.js';

const STATS_KEY = 'admin:stats';
const STATS_TTL_MS = 30_000;

const userRow = {
  id: true,
  name: true,
  email: true,
  phone: true,
  role: true,
  isActive: true,
  hoursBalance: true,
  hoursReserved: true,
  untilPremium: true,
  companyId: true,
  createdAt: true,
} satisfies Prisma.UserSelect;

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly hours: HoursService,
    private readonly settings: SettingsService,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
  ) {}

  // ---------- المستخدمون ----------

  async listUsers(q: ListUsersDto) {
    const where: Prisma.UserWhereInput = {
      role: q.role,
      isActive: q.isActive,
      ...(q.search
        ? {
            OR: [
              { name: { contains: q.search, mode: 'insensitive' } },
              { email: { contains: q.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        select: userRow,
        orderBy: { id: 'asc' },
        skip: (q.page - 1) * q.limit,
        take: q.limit,
      }),
      this.prisma.user.count({ where }),
    ]);
    return {
      items,
      meta: {
        page: q.page,
        limit: q.limit,
        total,
        totalPages: Math.ceil(total / q.limit),
      },
    };
  }

  async disableUser(adminId: number, id: number) {
    if (id === adminId) {
      throw new BadRequestException('You cannot disable your own account');
    }
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: { role: true },
    });
    if (!user) throw new NotFoundException('User not found');
    if (user.role === 'ADMIN') {
      throw new BadRequestException('Admin accounts cannot be disabled');
    }

    await this.prisma.$transaction(async (tx) => {
      await this.hours.lockUsers(tx, [id]);

      const busy = await tx.agreement.count({
        where: {
          status: { in: ['ACTIVE', 'DELIVERED', 'DISPUTED'] },
          OR: [{ studentId: id }, { providerId: id }],
        },
      });
      if (busy > 0) {
        throw new ConflictException(
          `User has ${busy} active agreement(s) or open dispute(s). Wait until they end.`,
        );
      }

      await tx.user.update({
        where: { id },
        data: { isActive: false, refreshTokenHash: null },
      });
    });

    return this.userById(id);
  }

  async enableUser(id: number) {
    await this.prisma.user.update({ where: { id }, data: { isActive: true } });
    return this.userById(id);
  }

  private userById(id: number) {
    return this.prisma.user.findUniqueOrThrow({ where: { id }, select: userRow });
  }

  // ---------- الإعدادات ----------

  listSettings() {
    return this.prisma.setting.findMany({ orderBy: { key: 'asc' } });
  }

  async updateSetting(key: string, raw: string) {
    const rule = SETTING_RULES[key];
    if (!rule) throw new NotFoundException(`Unknown setting "${key}"`);

    const value = raw.trim();
    const n = Number(value);
    const bad =
      value === '' ||
      !Number.isFinite(n) ||
      (rule.type === 'int' && !Number.isInteger(n)) ||
      n < rule.min ||
      (rule.max !== undefined && n > rule.max);
    if (bad) {
      const range = rule.max !== undefined ? `${rule.min}-${rule.max}` : `>= ${rule.min}`;
      throw new BadRequestException(
        `"${key}" must be ${rule.type === 'int' ? 'a whole number' : 'a number'} ${range}`,
      );
    }

    return this.settings.set(key, String(n));
  }

  // ---------- الإحصائيات ----------

  async stats() {
    const cached = await this.cache.get<object>(STATS_KEY);
    if (cached) return cached;

    const [usersActive, usersDisabled, companies, agreements, payments, openDisputes] =
      await Promise.all([
        this.prisma.user.count({ where: { role: 'USER', isActive: true } }),
        this.prisma.user.count({ where: { role: 'USER', isActive: false } }),
        this.prisma.company.groupBy({ by: ['status'], _count: { _all: true } }),
        this.prisma.agreement.groupBy({ by: ['status'], _count: { _all: true } }),
        this.prisma.payment.groupBy({
          by: ['type'],
          _sum: { amount: true },
          _count: { _all: true },
        }),
        this.prisma.dispute.count({ where: { status: { not: 'RESOLVED' } } }),
      ]);

    const paymentsByType = payments.map((p) => ({
      type: p.type,
      count: p._count._all,
      total: Number(p._sum.amount ?? 0),
    }));

    const result = {
      users: { active: usersActive, disabled: usersDisabled },
      companies: Object.fromEntries(companies.map((c) => [c.status, c._count._all])),
      agreements: Object.fromEntries(agreements.map((a) => [a.status, a._count._all])),
      completedAgreements:
        agreements.find((a) => a.status === 'COMPLETED')?._count._all ?? 0,
      openDisputes,
      payments: {
        byType: paymentsByType,
        total: paymentsByType.reduce((sum, p) => sum + p.total, 0),
      },
    };

    await this.cache.set(STATS_KEY, result, STATS_TTL_MS);
    return result;
  }
}
