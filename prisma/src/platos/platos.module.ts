import { Module } from '@nestjs/common';
import { PlatosController } from './platos.controller.js';
import { PlatosService } from './platos.service.js';
import { PedidosModule } from '../pedidos/pedidos.module.js';

@Module({
  imports: [PedidosModule],
  controllers: [PlatosController],
  providers: [PlatosService],
})
export class PlatosModule {}