import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { TasksService } from '../tasks/tasks.service.js';
import { AdminService } from './admin.service.js';
import { ListUsersDto } from './dto/list-users.dto.js';
import { UpdateSettingDto } from './dto/update-setting.dto.js';

@Roles('ADMIN')
@Controller('admin')
export class AdminController {
  constructor(
    private readonly admin: AdminService,
    private readonly tasks: TasksService,
  ) {}

  @Get('users')
  listUsers(@Query() q: ListUsersDto) {
    return this.admin.listUsers(q);
  }

  @HttpCode(200)
  @Post('users/:id/disable')
  disable(
    @CurrentUser('id') adminId: number,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.admin.disableUser(adminId, id);
  }

  @HttpCode(200)
  @Post('users/:id/enable')
  enable(@Param('id', ParseIntPipe) id: number) {
    return this.admin.enableUser(id);
  }

  @Get('settings')
  listSettings() {
    return this.admin.listSettings();
  }

  @Patch('settings/:key')
  updateSetting(@Param('key') key: string, @Body() dto: UpdateSettingDto) {
    return this.admin.updateSetting(key, dto.value);
  }

  @Get('stats')
  stats() {
    return this.admin.stats();
  }

  @HttpCode(200)
  @Post('tasks/run')
  runTasks() {
    return this.tasks.runAll();
  }
}