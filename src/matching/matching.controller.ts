import { Controller, Get, Query } from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { MatchQueryDto } from './dto/match-query.dto.js';
import { SearchQueryDto } from './dto/search-query.dto.js';
import { MatchingService } from './matching.service.js';

@Roles('USER')
@Controller('matching')
export class MatchingController {
  constructor(private readonly matching: MatchingService) {}

  @Get('suggestions')
  suggestions(@CurrentUser('id') userId: number, @Query() q: MatchQueryDto) {
    return this.matching.suggestions(userId, q);
  }

  @Get('search')
  search(@CurrentUser('id') userId: number, @Query() q: SearchQueryDto) {
    return this.matching.search(userId, q);
  }
}