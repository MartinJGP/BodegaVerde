import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { PedidosGateway } from '../pedidos/pedidos.gateway.js';
import { TipoComprobante, EstadoComprobante, MetodoPago, EstadoPedido, EstadoMesa } from '@prisma/client';

export interface CreatePagoInput {
  metodoPago: MetodoPago;
  monto: number;
  montoRecibido?: number;
  vuelto?: number;
  referencia?: string;
}

export interface CreateComprobanteInput {
  pedidoId: number;
  pedidoIds?: number[];
  cajeroId?: number;
  tipo: TipoComprobante;
  clienteNombre?: string;
  clienteDocumento?: string;
  pagos: CreatePagoInput[];
}

@Injectable()
export class ComprobantesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pedidosGateway: PedidosGateway,
  ) {}

  async findAll() {
    return this.prisma.comprobante.findMany({
      include: {
        pedido: {
          include: {
            mesa: true,
            detalles: { include: { plato: true } },
          },
        },
        cajero: { select: { id: true, nombre: true, email: true, rol: true } },
        pagos: true,
      },
      orderBy: { fechaEmision: 'desc' },
    });
  }

  async findOne(id: number) {
    const comp = await this.prisma.comprobante.findUnique({
      where: { id },
      include: {
        pedido: {
          include: {
            mesa: true,
            detalles: { include: { plato: true } },
          },
        },
        cajero: { select: { id: true, nombre: true, email: true, rol: true } },
        pagos: true,
      },
    });

    if (!comp) {
      throw new NotFoundException(`Comprobante #${id} no encontrado`);
    }

    return comp;
  }

  // arqueo diario de caja
  async getResumenDiario() {
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);

    const comprobantesHoy = await this.prisma.comprobante.findMany({
      where: {
        fechaEmision: { gte: hoy },
        estado: EstadoComprobante.EMITIDO,
      },
      include: {
        pagos: true,
        pedido: {
          include: {
            detalles: {
              include: {
                plato: { include: { categoria: true } },
              },
            },
          },
        },
      },
    });

    let totalRecaudado = 0;
    let totalBoletas = 0;
    let totalFacturas = 0;
    const desgloseMetodos: Record<string, number> = {
      EFECTIVO: 0,
      TARJETA: 0,
      YAPE: 0,
      PLIN: 0,
    };
    const itemsMap = new Map<
      number,
      { platoId: number; nombre: string; categoria: string; cantidad: number; recaudado: number }
    >();

    for (const c of comprobantesHoy) {
      const monto = Number(c.total);
      totalRecaudado += monto;
      if (c.tipo === TipoComprobante.BOLETA) totalBoletas++;
      if (c.tipo === TipoComprobante.FACTURA) totalFacturas++;

      for (const p of c.pagos) {
        const pMonto = Number(p.monto);
        desgloseMetodos[p.metodoPago] = (desgloseMetodos[p.metodoPago] || 0) + pMonto;
      }

      for (const det of c.pedido?.detalles || []) {
        const key = det.platoId;
        const prev = itemsMap.get(key) || {
          platoId: key,
          nombre: det.plato?.nombre || `Ítem #${key}`,
          categoria: det.plato?.categoria?.nombre || 'Carta',
          cantidad: 0,
          recaudado: 0,
        };
        prev.cantidad += det.cantidad;
        prev.recaudado = Number((prev.recaudado + det.cantidad * Number(det.precioUnitario)).toFixed(2));
        itemsMap.set(key, prev);
      }
    }

    const itemsVendidos = Array.from(itemsMap.values()).sort((a, b) => b.cantidad - a.cantidad);

    return {
      fecha: new Date().toISOString().split('T')[0],
      totalComprobantes: comprobantesHoy.length,
      totalBoletas,
      totalFacturas,
      totalRecaudado: Number(totalRecaudado.toFixed(2)),
      desgloseMetodos,
      itemsVendidos,
    };
  }

  // emision fiscal, pago y liberacion de mesa
  async emitirComprobante(dto: CreateComprobanteInput) {
    return this.prisma.$transaction(async (tx) => {
      const pedido = await tx.pedido.findUnique({
        where: { id: dto.pedidoId },
        include: { mesa: true, comprobante: true },
      });

      if (!pedido) {
        throw new NotFoundException(`Pedido #${dto.pedidoId} no encontrado`);
      }

      if (pedido.comprobante) {
        throw new BadRequestException(
          `El pedido #${dto.pedidoId} ya tiene un comprobante emitido (${pedido.comprobante.serie}-${pedido.comprobante.numeroCorrelativo})`
        );
      }

      if (pedido.estado === EstadoPedido.PAGADO) {
        throw new BadRequestException(`El pedido #${dto.pedidoId} ya se encuentra pagado`);
      }

      // consolidar multiples comandas de la misma mesa en un solo comprobante si aplica
      const idsSolicitados = Array.from(
        new Set([...(dto.pedidoIds || []), pedido.id].filter(Boolean))
      );
      const pedidosExtra = idsSolicitados.length > 1
        ? await tx.pedido.findMany({
            where: {
              id: { in: idsSolicitados.filter((id) => id !== pedido.id) },
              mesaId: pedido.mesaId,
              estado: { notIn: [EstadoPedido.PAGADO, EstadoPedido.CANCELADO] },
            },
            include: { comprobante: true },
          })
        : [];

      const extraIds = pedidosExtra.filter((p) => !p.comprobante).map((p) => p.id);
      let total = Number(pedido.total);
      const pedidosExtraCerrados: any[] = [];

      if (extraIds.length > 0) {
        total = Number(
          (
            total +
            pedidosExtra
              .filter((p) => !p.comprobante)
              .reduce((acc, p) => acc + Number(p.total), 0)
          ).toFixed(2)
        );

        await tx.pedidoDetalle.updateMany({
          where: { pedidoId: { in: extraIds } },
          data: { pedidoId: pedido.id },
        });

        await tx.pedido.update({
          where: { id: pedido.id },
          data: { total },
        });

        for (const extraId of extraIds) {
          const extraCerrado = await tx.pedido.update({
            where: { id: extraId },
            data: { estado: EstadoPedido.PAGADO, fechaCierre: new Date() },
            include: { mesa: true },
          });
          pedidosExtraCerrados.push(extraCerrado);
        }
      }

      let cajeroId = dto.cajeroId;
      if (cajeroId) {
        const existe = await tx.usuario.findUnique({ where: { id: cajeroId } });
        if (!existe) cajeroId = undefined;
      }
      if (!cajeroId) {
        const cajeroUser = await tx.usuario.findFirst({ where: { rol: 'CAJERO' } });
        const adminUser = await tx.usuario.findFirst({ where: { rol: 'ADMIN' } });
        cajeroId = cajeroUser?.id || adminUser?.id || 1;
      }

      // calculo de base e igv 18%
      const subtotal = Number((total / 1.18).toFixed(2));
      const igv = Number((total - subtotal).toFixed(2));

      // correlativo por serie
      const serie = dto.tipo === TipoComprobante.FACTURA ? 'F001' : 'B001';
      const ultimo = await tx.comprobante.findFirst({
        where: { tipo: dto.tipo, serie },
        orderBy: { numeroCorrelativo: 'desc' },
      });
      const numeroCorrelativo = ultimo ? ultimo.numeroCorrelativo + 1 : 1;

      const comprobante = await tx.comprobante.create({
        data: {
          pedidoId: pedido.id,
          cajeroId,
          tipo: dto.tipo,
          serie,
          numeroCorrelativo,
          clienteNombre: dto.clienteNombre?.trim() || (dto.tipo === TipoComprobante.BOLETA ? 'Clientes Varios' : 'Cliente Empresa'),
          clienteDocumento: dto.clienteDocumento?.trim() || null,
          subtotal,
          igv,
          total,
          estado: EstadoComprobante.EMITIDO,
          pagos: {
            create: dto.pagos.map((p) => ({
              metodoPago: p.metodoPago,
              monto: p.monto,
              montoRecibido: p.montoRecibido || null,
              vuelto: p.vuelto || null,
              referencia: p.referencia || null,
            })),
          },
        },
        include: {
          pagos: true,
          cajero: { select: { id: true, nombre: true, email: true } },
          pedido: {
            include: {
              mesa: true,
              detalles: { include: { plato: true } },
            },
          },
        },
      });

      const pedidoActualizado = await tx.pedido.update({
        where: { id: pedido.id },
        data: {
          estado: EstadoPedido.PAGADO,
          fechaCierre: new Date(),
        },
        include: { mesa: true },
      });

      // liberar mesa si no hay otras comandas abiertas
      const otrosPedidosAbiertos = await tx.pedido.count({
        where: {
          mesaId: pedido.mesaId,
          estado: { notIn: [EstadoPedido.PAGADO, EstadoPedido.CANCELADO] },
          id: { not: pedido.id },
        },
      });

      let mesaLiberada = null;
      if (otrosPedidosAbiertos === 0) {
        mesaLiberada = await tx.mesa.update({
          where: { id: pedido.mesaId },
          data: { estado: EstadoMesa.DISPONIBLE },
        });
      }

      this.pedidosGateway.notificarActualizacionEstado(pedidoActualizado);
      for (const extra of pedidosExtraCerrados) {
        this.pedidosGateway.notificarActualizacionEstado(extra);
      }
      if (mesaLiberada) {
        this.pedidosGateway.notificarMesaActualizada(mesaLiberada);
      }

      return {
        success: true,
        message: `${dto.tipo === TipoComprobante.FACTURA ? 'Factura' : 'Boleta'} ${serie}-${String(numeroCorrelativo).padStart(6, '0')} emitida exitosamente`,
        comprobante,
        pedido: pedidoActualizado,
        mesaLiberada,
      };
    });
  }
}
