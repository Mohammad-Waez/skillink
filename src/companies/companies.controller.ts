import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { CompaniesService } from './companies.service.js';
import { AddEmployeeDto } from './dto/add-employee.dto.js';

@Roles('COMPANY')
@Controller('companies/me')
export class CompaniesController {
  constructor(private readonly companies: CompaniesService) {}

  @Get()
  getMine(@CurrentUser('id') ownerId: number) {
    return this.companies.getMine(ownerId);
  }

  @HttpCode(200)
  @Post('package/pay')
  pay(@CurrentUser('id') ownerId: number) {
    return this.companies.payPackage(ownerId);
  }

  @Post('employees')
  addEmployee(@CurrentUser('id') ownerId: number, @Body() dto: AddEmployeeDto) {
    return this.companies.addEmployee(ownerId, dto.email);
  }

  @Delete('employees/:userId')
  removeEmployee(
    @CurrentUser('id') ownerId: number,
    @Param('userId', ParseIntPipe) userId: number,
  ) {
    return this.companies.removeEmployee(ownerId, userId);
  }
}