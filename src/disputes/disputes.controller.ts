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
import type { AuthUser } from '../common/types/auth-user.js';
import { DisputesService } from './disputes.service.js';
import { CreateDisputeDto } from './dto/create-dispute.dto.js';
import { ListDisputesDto } from './dto/list-disputes.dto.js';
import { ReplyDisputeDto } from './dto/reply-dispute.dto.js';

@Controller('disputes')
export class DisputesController {
  constructor(private readonly disputes: DisputesService) {}

  @Roles('USER')
  @Post()
  open(@CurrentUser('id') userId: number, @Body() dto: CreateDisputeDto) {
    return this.disputes.open(userId, dto);
  }

  @Roles('USER')
  @Get('mine')
  mine(@CurrentUser('id') userId: number, @Query() q: ListDisputesDto) {
    return this.disputes.listMine(userId, q);
  }

  @Roles('USER', 'ADMIN')
  @Get(':id')
  findOne(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.disputes.findOne(user, id);
  }

  @Roles('USER')
  @HttpCode(200)
  @Post(':id/reply')
  reply(
    @CurrentUser('id') userId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ReplyDisputeDto,
  ) {
    return this.disputes.reply(userId, id, dto);
  }
}