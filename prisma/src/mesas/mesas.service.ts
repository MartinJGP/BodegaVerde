import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { EstadoMesa, EstadoPedido } from '@prisma/client';

@Injectable()
export class MesasService {
  constructor(private readonly prisma: PrismaService) {}

  findAll() {
    return this.prisma.mesa.findMany({ orderBy: { numero: 'asc' } });
  }

  async findOne(id: number) {
    const mesa = await this.prisma.mesa.findUnique({
      where: { id },
      include: {
        pedidos: {
          where: { estado: { notIn: ['ENTREGADO', 'CANCELADO', 'PAGADO'] } },
          include: { detalles: { include: { plato: true } } }
        }
      }
    });
    if (!mesa) throw new NotFoundException(`Mesa #${id} no encontrada`);
    return mesa;
  }

  create(data: any) {
    return this.prisma.mesa.create({ data });
  }

  async update(id: number, data: any) {
    if (data?.estado === EstadoMesa.DISPONIBLE) {
      return this.prisma.$transaction(async (tx) => {
        const abiertos = await tx.pedido.findMany({
          where: {
            mesaId: id,
            estado: { notIn: [EstadoPedido.PAGADO, EstadoPedido.CANCELADO] },
          },
          select: { id: true },
        });

        if (abiertos.length > 0) {
          await tx.pedido.updateMany({
            where: { id: { in: abiertos.map((p) => p.id) } },
            data: { estado: EstadoPedido.CANCELADO, fechaCierre: new Date() },
          });
        }

        const mesaActualizada = await tx.mesa.update({ where: { id }, data });
        return { mesaActualizada, cancelledPedidoIds: abiertos.map((p) => p.id) };
      });
    }

    const mesaActualizada = await this.prisma.mesa.update({ where: { id }, data });
    return { mesaActualizada, cancelledPedidoIds: [] as number[] };
  }
}