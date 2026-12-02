import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Inject, Injectable } from '@nestjs/common';
import type { Cache } from 'cache-manager';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateCategoryDto } from './dto/create-category.dto.js';
import { UpdateCategoryDto } from './dto/update-category.dto.js';

const PUBLIC_KEY = 'categories:public';
const TTL_MS = 60_000;

@Injectable()
export class CategoriesService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
  ) {}

  async listPublic() {
    const cached = await this.cache.get<unknown[]>(PUBLIC_KEY);
    if (cached) return cached;

    const rows = await this.prisma.category.findMany({
      where: { isHidden: false },
      orderBy: { name: 'asc' },
    });
    await this.cache.set(PUBLIC_KEY, rows, TTL_MS);
    return rows;
  }

  listAll() {
    return this.prisma.category.findMany({ orderBy: { name: 'asc' } });
  }

  async create(dto: CreateCategoryDto) {
    const row = await this.prisma.category.create({ data: { name: dto.name } });
    await this.cache.del(PUBLIC_KEY);
    return row;
  }

  async update(id: number, dto: UpdateCategoryDto) {
    const row = await this.prisma.category.update({
      where: { id },
      data: { name: dto.name, isHidden: dto.isHidden },
    });
    await this.cache.del(PUBLIC_KEY);
    return row;
  }
}