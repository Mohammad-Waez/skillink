import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { AgreementsService } from './agreements.service.js';
import { CreateAgreementDto } from './dto/create-agreement.dto.js';
import { ListAgreementsDto } from './dto/list-agreements.dto.js';

@Roles('USER')
@Controller('agreements')
export class AgreementsController {
  constructor(private readonly agreements: AgreementsService) {}

  // قبول العرض
  @Post()
  accept(@CurrentUser('id') userId: number, @Body() dto: CreateAgreementDto) {
    return this.agreements.accept(userId, dto.requestId);
  }

  @Get()
  list(@CurrentUser('id') userId: number, @Query() q: ListAgreementsDto) {
    return this.agreements.list(userId, q);
  }

  @Get(':id')
  findOne(@CurrentUser('id') userId: number, @Param('id', ParseIntPipe) id: number) {
    return this.agreements.findOne(userId, id);
  }

  @HttpCode(200)
  @Post(':id/deliver')
  deliver(@CurrentUser('id') userId: number, @Param('id', ParseIntPipe) id: number) {
    return this.agreements.deliver(userId, id);
  }

  @HttpCode(200)
  @Post(':id/confirm')
  confirm(@CurrentUser('id') userId: number, @Param('id', ParseIntPipe) id: number) {
    return this.agreements.confirm(userId, id);
  }

  @HttpCode(200)
  @Post(':id/cancel')
  cancel(@CurrentUser('id') userId: number, @Param('id', ParseIntPipe) id: number) {
    return this.agreements.cancel(userId, id);
  }
}