import {
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import { Roles } from '../common/decorators/roles.decorator.js';
import { CompaniesService } from './companies.service.js';
import { ListCompaniesDto } from './dto/list-companies.dto.js';

@Roles('ADMIN')
@Controller('admin/companies')
export class AdminCompaniesController {
  constructor(private readonly companies: CompaniesService) {}

  @Get()
  list(@Query() q: ListCompaniesDto) {
    return this.companies.listAll(q);
  }

  @HttpCode(200)
  @Post(':id/approve')
  approve(@Param('id', ParseIntPipe) id: number) {
    return this.companies.approve(id);
  }

  @HttpCode(200)
  @Post(':id/reject')
  reject(@Param('id', ParseIntPipe) id: number) {
    return this.companies.reject(id);
  }
}