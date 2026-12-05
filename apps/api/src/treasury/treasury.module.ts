import { Module } from '@nestjs/common';
import { DocumentsModule } from '../documents/documents.module.js';
import { ExpensesService } from './expenses.service.js';
import { StatsService } from './stats.service.js';
import { TreasuryController } from './treasury.controller.js';
import { TreasuryService } from './treasury.service.js';

@Module({
  // The report of a month carries the identity of the shop (ADR-082).
  imports: [DocumentsModule],
  controllers: [TreasuryController],
  providers: [TreasuryService, ExpensesService, StatsService],
})
export class TreasuryModule {}
