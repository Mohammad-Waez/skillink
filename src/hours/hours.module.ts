import { Global, Module } from '@nestjs/common';
import { HoursController } from './hours.controller.js';
import { HoursService } from './hours.service.js';

@Global()
@Module({
  controllers: [HoursController],
  providers: [HoursService],
  exports: [HoursService],
})
export class HoursModule {}