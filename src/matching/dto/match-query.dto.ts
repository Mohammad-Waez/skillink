import { IsEnum, IsOptional } from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto.js';
import { SessionType } from '../../generated/prisma/client.js';

export class MatchQueryDto extends PaginationDto {
  @IsOptional()
  @IsEnum(SessionType)
  sessionType?: SessionType;
}