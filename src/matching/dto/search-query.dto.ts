import { Type } from 'class-transformer';
import { IsInt } from 'class-validator';
import { MatchQueryDto } from './match-query.dto.js';

export class SearchQueryDto extends MatchQueryDto {
  @Type(() => Number)
  @IsInt()
  categoryId: number;
}