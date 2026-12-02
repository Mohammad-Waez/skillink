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
import { Roles } from '../common/decorators/roles.decorator.js';
import { DisputesService } from './disputes.service.js';
import { DecideDisputeDto } from './dto/decide-dispute.dto.js';
import { ListDisputesDto } from './dto/list-disputes.dto.js';

@Roles('ADMIN')
@Controller('admin/disputes')
export class AdminDisputesController {
  constructor(private readonly disputes: DisputesService) {}

  @Get()
  list(@Query() q: ListDisputesDto) {
    return this.disputes.listAll(q);
  }

  @HttpCode(200)
  @Post(':id/decide')
  decide(@Param('id', ParseIntPipe) id: number, @Body() dto: DecideDisputeDto) {
    return this.disputes.decide(id, dto);
  }
}