import { Module } from '@nestjs/common';
import { AdminModule } from '../admin/admin.module.js';
import { CvModule } from '../cv/cv.module.js';
import { McpController } from './mcp.controller.js';
import { McpGuard } from './mcp.guard.js';
import { McpService } from './mcp.service.js';

@Module({
  imports: [AdminModule, CvModule],
  controllers: [McpController],
  providers: [McpService, McpGuard],
})
export class McpModule {}
