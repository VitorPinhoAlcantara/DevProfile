import { Module } from '@nestjs/common';
import { CvApplicationsController } from './cv-applications.controller.js';
import { CvApplicationsService } from './cv-applications.service.js';
import { CvController } from './cv.controller.js';
import { CvService } from './cv.service.js';
import { LinksModule } from '../links/links.module.js';

@Module({
  imports: [LinksModule],
  controllers: [CvController, CvApplicationsController],
  providers: [CvService, CvApplicationsService],
  exports: [CvApplicationsService],
})
export class CvModule {}
