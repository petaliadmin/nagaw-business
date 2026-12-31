import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { CustomersService } from './customers.service.js';
import { DevicesService } from './devices.service.js';
import { HandsetsService } from './handsets.service.js';
import { LotsService } from './lots.service.js';
import { MeasurementsController } from './measurements.controller.js';
import { MeasurementsService } from './measurements.service.js';
import { MealsService } from './meals.service.js';
import { OrderPhotosService } from './order-photos.service.js';
import { PharmacyController } from './pharmacy.controller.js';
import { PrescriptionsService } from './prescriptions.service.js';
import { PublicOrdersController } from './public-orders.controller.js';
import { OrdersController } from './orders.controller.js';
import { OrdersService } from './orders.service.js';
import { RepairsService } from './repairs.service.js';
import { RestaurantController } from './restaurant.controller.js';
import { RestaurantService } from './restaurant.service.js';
import { SalonController } from './salon.controller.js';
import { SalonService } from './salon.service.js';
import { SalesController } from './sales.controller.js';
import { SalesService } from './sales.service.js';
import { SchoolController } from './school.controller.js';
import { SchoolService } from './school.service.js';
import { StockMovesService } from './stock-moves.service.js';
import { SyncController } from './sync.controller.js';
import { SyncService } from './sync.service.js';
import {
  PublicTelephonyController,
  TelephonyController,
} from './telephony.controller.js';
import { WorksitesController } from './worksites.controller.js';
import { WorksitesService } from './worksites.service.js';

@Module({
  imports: [CatalogModule],
  controllers: [
    SalesController,
    SyncController,
    OrdersController,
    MeasurementsController,
    PublicOrdersController,
    SalonController,
    WorksitesController,
    TelephonyController,
    PublicTelephonyController,
    RestaurantController,
    SchoolController,
    PharmacyController,
  ],
  providers: [
    SalesService,
    CustomersService,
    DevicesService,
    SyncService,
    OrdersService,
    MeasurementsService,
    OrderPhotosService,
    SalonService,
    StockMovesService,
    WorksitesService,
    HandsetsService,
    RepairsService,
    MealsService,
    RestaurantService,
    SchoolService,
    LotsService,
    PrescriptionsService,
  ],
  // The administration cancels sales and archives customers (ADR-074).
  exports: [SalesService, CustomersService],
})
export class SalesModule {}
