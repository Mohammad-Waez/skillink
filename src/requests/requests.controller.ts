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
import { CreateRequestDto } from './dto/create-request.dto.js';
import { ListRequestsDto } from './dto/list-requests.dto.js';
import { MakeOfferDto } from './dto/make-offer.dto.js';
import { RequestsService } from './requests.service.js';

@Roles('USER')
@Controller('requests')
export class RequestsController {
  constructor(private readonly requests: RequestsService) {}

  @Post()
  create(@CurrentUser('id') userId: number, @Body() dto: CreateRequestDto) {
    return this.requests.create(userId, dto);
  }

  @Get('sent')
  sent(@CurrentUser('id') userId: number, @Query() q: ListRequestsDto) {
    return this.requests.listSent(userId, q);
  }

  @Get('received')
  received(@CurrentUser('id') userId: number, @Query() q: ListRequestsDto) {
    return this.requests.listReceived(userId, q);
  }

  @Get(':id')
  findOne(@CurrentUser('id') userId: number, @Param('id', ParseIntPipe) id: number) {
    return this.requests.findOne(userId, id);
  }

  // المقدم
  @HttpCode(200)
  @Post(':id/offer')
  offer(
    @CurrentUser('id') userId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: MakeOfferDto,
  ) {
    return this.requests.offer(userId, id, dto);
  }

  @HttpCode(200)
  @Post(':id/reject')
  reject(@CurrentUser('id') userId: number, @Param('id', ParseIntPipe) id: number) {
    return this.requests.rejectRequest(userId, id);
  }

  // الطالب
  @HttpCode(200)
  @Post(':id/cancel')
  cancel(@CurrentUser('id') userId: number, @Param('id', ParseIntPipe) id: number) {
    return this.requests.cancel(userId, id);
  }

  @HttpCode(200)
  @Post(':id/decline-offer')
  declineOffer(
    @CurrentUser('id') userId: number,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.requests.declineOffer(userId, id);
  }
}