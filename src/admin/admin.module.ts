import { Module } from '@nestjs/common';
import { TasksModule } from '../tasks/tasks.module.js';
import { AdminController } from './admin.controller.js';
import { AdminService } from './admin.service.js';

@Module({
  imports: [TasksModule],
  controllers: [AdminController],
  providers: [AdminService],
})
export class AdminModule {}