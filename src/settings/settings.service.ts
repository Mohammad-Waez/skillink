import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Inject, Injectable, InternalServerErrorException } from '@nestjs/common';
import type { Cache } from 'cache-manager';
import { PrismaService } from '../prisma/prisma.service.js';

const TTL_MS = 60_000;

@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
  ) {}

  private cacheKey(key: string) {
    return `setting:${key}`;
  }

  async get(key: string): Promise<string> {
    const cached = await this.cache.get<string>(this.cacheKey(key));
    if (cached !== undefined && cached !== null) return cached;

    const row = await this.prisma.setting.findUnique({ where: { key } });
    if (!row) {
      throw new InternalServerErrorException(`Setting "${key}" is missing`);
    }
    await this.cache.set(this.cacheKey(key), row.value, TTL_MS);
    return row.value;
  }

  async getInt(key: string): Promise<number> {
    return parseInt(await this.get(key), 10);
  }

  async getNumber(key: string): Promise<number> {
    return Number(await this.get(key));
  }

  async set(key: string, value: string) {
    const row = await this.prisma.setting.upsert({
      where: { key },
      update: { value },
      create: { key, value },
    });
    await this.cache.del(this.cacheKey(key));
    return row;
  }
}