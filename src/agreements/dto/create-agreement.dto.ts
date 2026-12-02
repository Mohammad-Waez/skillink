import { IsInt } from 'class-validator';

export class CreateAgreementDto {
  @IsInt()
  requestId: number;
}