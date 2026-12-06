import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { ProjectsModule } from '../projects/projects.module';
import { UsersModule } from '../users/users.module';
import { TasksController } from './tasks.controller';
import { TaskCommentsRepository, TaskDependenciesRepository, TasksRepository } from './tasks.repository';
import { TasksService } from './tasks.service';

@Module({
  imports: [ProjectsModule, UsersModule, NotificationsModule],
  controllers: [TasksController],
  providers: [TasksService, TasksRepository, TaskCommentsRepository, TaskDependenciesRepository],
  exports: [TasksRepository, TasksService],
})
export class TasksModule {}
