import { Controller, Get, Post, Patch, Body, Param, Query } from '@nestjs/common';
import { PlatosService } from './platos.service.js';
import { PedidosGateway } from '../pedidos/pedidos.gateway.js';

@Controller('platos')
export class PlatosController {
  constructor(
    private readonly platosService: PlatosService,
    private readonly pedidosGateway: PedidosGateway,
  ) {}

  @Get()
  findAll(@Query('soloActivos') soloActivos?: string) {
    return this.platosService.findAll(soloActivos === 'true');
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.platosService.findOne(+id);
  }

  @Get(':id/disponibilidad')
  verificarDisponibilidad(@Param('id') id: string) {
    return this.platosService.verificarDisponibilidad(+id);
  }

  @Post()
  create(@Body() data: any) {
    return this.platosService.create(data);
  }

  @Patch(':id')
  async update(@Param('id') id: string, @Body() data: any) {
    const platoActualizado = await this.platosService.update(+id, data);
    this.pedidosGateway.notificarCartaActualizada(platoActualizado);
    return platoActualizado;
  }

  @Post(':id/receta')
  configurarReceta(
    @Param('id') id: string,
    @Body('ingredientes') ingredientes: { insumoId: number; cantidadRequerida: number }[]
  ) {
    return this.platosService.configurarReceta(+id, ingredientes);
  }
}