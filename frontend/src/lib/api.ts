import {
  Mesa,
  Categoria,
  Plato,
  Pedido,
  Insumo,
  LoteInsumo,
  KardexMovimiento,
  EstadoPedido,
  Comprobante,
  ResumenCajaDiario,
  TipoComprobante,
  MetodoPago,
} from '@/types';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

function getAuthToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem('bodega_verde_session');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.expiresAt || Date.now() > parsed.expiresAt) {
      window.localStorage.removeItem('bodega_verde_session');
      return null;
    }
    return parsed.access_token || null;
  } catch {
    return null;
  }
}

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const url = `${API_BASE_URL}${endpoint}`;
  const token = getAuthToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...((options.headers as Record<string, string>) || {}),
  };

  try {
    const response = await fetch(url, { ...options, headers });
    if (!response.ok) {
      let errorMessage = `Error HTTP ${response.status}`;
      try {
        const errorData = await response.json();
        errorMessage = errorData.message || errorMessage;
      } catch {
        // Fallback to generic message
      }
      throw new Error(errorMessage);
    }
    return response.json();
  } catch (error: any) {
    console.error(`Error en API [${endpoint}]:`, error.message);
    throw error;
  }
}

export const api = {
  // Auth
  login: (email: string, pass: string) =>
    request<{ access_token: string; usuario: { id: number; nombre: string; rol: string } }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password: pass }),
    }),

  // Mesas
  getMesas: () => request<Mesa[]>('/mesas'),
  getMesa: (id: number) => request<Mesa>(`/mesas/${id}`),
  actualizarMesa: (id: number, data: Partial<Mesa>) =>
    request<Mesa>(`/mesas/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  // Categorías y Carta
  getCategorias: () => request<Categoria[]>('/categorias'),
  getPlatos: (soloActivos: boolean = true) =>
    request<Plato[]>(`/platos?soloActivos=${soloActivos}`),
  actualizarPlato: (id: number, data: Partial<Plato>) =>
    request<Plato>(`/platos/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  verificarDisponibilidad: (id: number) =>
    request<{ platoId: number; nombre: string; disponible: boolean; insumosFaltantes: any[] }>(
      `/platos/${id}/disponibilidad`
    ),

  // Pedidos
  getPedidos: (estado?: EstadoPedido) =>
    request<Pedido[]>(estado ? `/pedidos?estado=${estado}` : '/pedidos'),
  getPedido: (id: number) => request<Pedido>(`/pedidos/${id}`),
  crearPedido: (data: {
    mesaId: number;
    total: number;
    usuarioId?: number;
    detalles: {
      platoId: number;
      cantidad: number;
      precioUnitario: number;
      notas?: string;
    }[];
  }) =>
    request<{ success: boolean; message: string; pedido: Pedido }>('/pedidos', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  actualizarEstadoPedido: (id: number, estado: EstadoPedido) =>
    request<{ success: boolean; message: string; pedido: Pedido }>(`/pedidos/${id}/estado`, {
      method: 'PATCH',
      body: JSON.stringify({ estado }),
    }),

  // Insumos y Control de Inventario
  getInsumos: () => request<Insumo[]>('/insumos'),
  getAlertasStockMinimo: () => request<Insumo[]>('/insumos/alertas/stock-minimo'),
  getAlertasPorVencer: (dias: number = 7) =>
    request<LoteInsumo[]>(`/insumos/alertas/por-vencer?dias=${dias}`),
  getKardexGlobal: () => request<KardexMovimiento[]>('/insumos/kardex/global'),
  registrarMerma: (
    insumoId: number,
    data: { cantidad: number; motivo: string; usuarioId?: number }
  ) =>
    request<any>(`/insumos/${insumoId}/merma`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  ajustarStock: (
    insumoId: number,
    data: { cantidad: number; motivo: string; usuarioId?: number }
  ) =>
    request<any>(`/insumos/${insumoId}/ajuste`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  crearInsumo: (data: {
    nombre: string;
    unidadMedida: string;
    stockActual: number;
    stockMinimo: number;
    costoPromedio: number;
  }) =>
    request<Insumo>('/insumos', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  // caja y facturacion
  getComprobantes: () => request<Comprobante[]>('/comprobantes'),
  getComprobante: (id: number) => request<Comprobante>(`/comprobantes/${id}`),
  getResumenCajaDiario: () => request<ResumenCajaDiario>('/comprobantes/resumen/diario'),
  emitirComprobante: (data: {
    pedidoId: number;
    pedidoIds?: number[];
    cajeroId?: number;
    tipo: TipoComprobante;
    clienteNombre?: string;
    clienteDocumento?: string;
    pagos: {
      metodoPago: MetodoPago;
      monto: number;
      montoRecibido?: number;
      vuelto?: number;
      referencia?: string;
    }[];
  }) =>
    request<{
      success: boolean;
      message: string;
      comprobante: Comprobante;
      pedido: Pedido;
      mesaLiberada?: Mesa;
    }>('/comprobantes', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
};
