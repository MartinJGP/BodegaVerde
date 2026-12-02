# La Bodega Verde — Sistema de Comandas, Cocina y Facturación

Sistema web en tiempo real para la operación integral de restaurante y cafetería (**Salón – Cocina – Caja**), desarrollado con arquitectura desacoplada: **Next.js 14 + Tailwind CSS + Socket.io Client** en el frontend y **NestJS + Prisma ORM + Socket.io** sobre **PostgreSQL (Supabase)** en el backend.

---

## Arquitectura del Repositorio

```text
BodegaVerde/
├── frontend/                 # Cliente Web SPA (Next.js 14 App Router + Tailwind CSS)
│   ├── public/               # Íconos del sistema (favicon.ico, icon.png)
│   ├── src/
│   │   ├── app/              # Layout global, estilos de impresión y página principal
│   │   ├── components/       # Cabecera, Login por roles, notificaciones y vistas
│   │   │   └── views/        # MeseroView (POS 3 zonas), CocinaView (KDS), CheckoutView (Caja)
│   │   ├── lib/              # Cliente REST, WebSockets (Socket.io) y alertas Web Audio
│   │   └── types/            # Contratos TypeScript
│   ├── Dockerfile
│   └── vercel.json
│
├── prisma/                   # Backend API (NestJS 12 + Prisma ORM + Socket.io Gateway)
│   ├── prisma/               # schema.prisma, migraciones y seed inicial
│   ├── src/                  # Módulos: auth, usuarios, mesas, categorias, platos, pedidos, comprobantes
│   └── Dockerfile
│
├── docker-compose.yml        # Orquestación Docker (frontend + backend)
├── iniciar-proyecto.bat      # Script de inicio rápido en Windows
└── README.md
```

---

## Módulos Principales

### 1. Terminal de Mesero (POS Responsivo para Tablet / Móvil / Desktop)
- **Diseño POS de 3 zonas:** Barra lateral fija de mesas con estado en tiempo real (*Libre*, *En cola*, *Cocinando*, *¡Listo!*, *Ocupada*, *En pago*), carta central filtrable sin scroll horizontal y panel de ticket unificado (con drawer deslizable en tablets verticales y celulares).
- **Toma de comandas:** Selección rápida con controles inline (`- / +`), notas personalizadas para cocina y envío instantáneo por WebSockets.
- **Alertas y pre-cuenta:** Aviso visual y sonoro cuando cocina marca un pedido como listo, confirmación de entrega en mesa, liberación excepcional de mesa y generación/impresión limpia de pre-cuenta con Base Imponible e I.G.V. (18%).

### 2. Pantalla de Cocina (KDS en Tiempo Real)
- **Cola FIFO en vivo:** Comandas ordenadas cronológicamente con reloj de espera, filtros por estado (*Todas*, *Pendientes*, *Preparando*, *Listas*) y formato adaptable a pantallas cuadradas, tablets y monitores.
- **Control de disponibilidad de carta:** Alterna ítems entre *Disponible* y *Agotado*, bloqueando al instante su selección en los terminales de mesero vía WebSockets.

### 3. Terminal de Caja (Checkout, Facturación y Arqueo)
- **Cobro consolidado por mesa:** Visualiza mesas en espera de cobro (`EN_PAGO`), detalle previo de consumo (`Ver Cuenta`) y unifica múltiples comandas de una misma mesa en un único comprobante.
- **Emisión de comprobantes:** Boletas (`B001`) y Facturas (`F001`) con correlativo automático, datos del cliente (DNI/RUC), número de mesa e impresión limpia.
- **Cobro multi-método y liberación automática:** Efectivo con cálculo de vuelto y montos rápidos, Tarjeta POS, Yape y Plin; al confirmar el pago, la mesa pasa automáticamente a *Disponible*.
- **Arqueo de Caja diario:** Resumen recaudado por medio de pago, ranking de ítems vendidos y libro diario con reimpresión de tickets.

### 4. Acceso, Usabilidad y Diseño
- **Control de acceso por roles:** Autenticación JWT con sesión de 24 horas para `ADMIN`, `MESERO`, `COCINERO` y `CAJERO`.
- **Tema adaptable:** Modo claro botánico y modo gris oscuro suave persistido en `localStorage`.

---

## Ejecución Local

### Inicio rápido en Windows
Ejecuta `iniciar-proyecto.bat` para levantar el backend (`http://localhost:3001`) y el frontend (`http://localhost:3000`).

### Inicio manual

#### Backend (NestJS + Prisma)
```bash
cd prisma
npm install
# Configura .env basado en .env.example (DATABASE_URL, JWT_SECRET, PORT)
npx prisma generate
npm run start:dev
```

#### Frontend (Next.js 14)
```bash
cd frontend
npm install
# Configura .env.local (NEXT_PUBLIC_API_URL y NEXT_PUBLIC_WS_URL)
npm run dev
```

### Ejecución con Docker Compose
```bash
docker compose up --build
```

---

## Despliegue en la Nube
- **Frontend (Vercel):** Configurar **Root Directory** en `frontend` y definir `NEXT_PUBLIC_API_URL` y `NEXT_PUBLIC_WS_URL`.
- **Backend (Docker PaaS — Render / Back4app / Railway):** Configurar **Root Directory** en `prisma` usando `prisma/Dockerfile` (Node 22 Alpine), exponiendo el puerto configurado (`PORT`) y definiendo `DATABASE_URL` y `JWT_SECRET`.
- **Base de Datos:** PostgreSQL 16 en **Supabase**.
