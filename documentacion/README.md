# Documentación · Servicom Group

Sistema web de venta de productos tecnológicos y gestión administrativa para Servicom Group (Chimbote y Nuevo Chimbote, Perú).

- **Tienda** (`/tienda/`): catálogo, carrito, pago con Mercado Pago, seguimiento de pedidos y chat de atención.
- **Panel** (`/admin/`): dashboard, productos, pedidos, atención, empleados, contabilidad y usuarios del equipo.

Está hecho con HTML, CSS y JavaScript sin frameworks. Supabase aporta la base de datos PostgreSQL, el inicio de sesión y el almacenamiento de imágenes. Vercel publica la página y ejecuta las funciones de servidor de la carpeta `api/`.

## Guías

| Documento | Contenido |
| --- | --- |
| [Instalación y despliegue](instalacion.md) | Base de datos, primer administrador, datos de la empresa, Vercel y desarrollo local. |
| [Diccionario de variables](diccionario-de-variables.md) | Variables de entorno, configuración, datos guardados en el navegador y todas las tablas con sus campos. |
| [Pagos con Mercado Pago](pagos-mercado-pago.md) | Cómo funciona el cobro, credenciales de prueba y de producción, y qué hacer ante un rechazo. |
| [Usuarios y roles](usuarios-y-roles.md) | Permisos del equipo, gestión de cuentas e historial de acciones. |
| [Empleados y contabilidad](empleados-y-contabilidad.md) | Fichas del personal, ingresos automáticos, compras, reportes y cierres. |
| [Datos de demostración](datos-de-demostracion.md) | Carga opcional de un año de ventas, compras y movimientos contables de ejemplo. |

## Funciones

- **Catálogo:** búsqueda, categorías, filtros, favoritos, productos vistos y detalle con imágenes y características.
- **Carrito:** avisa si cambia un precio o se agota un producto.
- **Compra:** envío por distrito o recojo en sucursal, y boleta o factura.
- **Pago con Mercado Pago:** el pedido se crea solo cuando el pago se aprueba y el stock queda reservado mientras el cliente paga.
- **Seguimiento de pedidos** desde el mismo navegador o con número de pedido y DNI.
- **Chat** con respuestas automáticas y derivación a un encargado.
- **Dashboard** por rango de fechas: ventas, compras, productos más vendidos, pronóstico de ventas y reposición sugerida.
- **Contabilidad** con ingresos automáticos por venta, compras, documentos por cobrar o pagar, reportes y cierres mensuales.
- **Equipo:** roles, cuentas del equipo e historial de acciones.
- **Diseño:** se adapta al celular y tiene modo claro y oscuro.

La constancia de pedido no reemplaza a la boleta o factura: el sistema todavía no emite comprobantes electrónicos ante SUNAT.

## Organización del proyecto

| Carpeta | Contenido |
| --- | --- |
| `tienda/` | Páginas y scripts del cliente: catálogo, carrito, compra, pedidos, favoritos, recientes y chat. |
| `admin/` | Panel administrativo, organizado por apartado. |
| `compartido/` | Estilos de marca, configuración, datos de la empresa, acceso a Supabase e imágenes comunes. |
| `api/` | Funciones de servidor en Vercel: cuentas del equipo (`staff-users.js`) y pagos (`pago.js`, `pago-webhook.js`, `_pagos.js`). |
| `supabase/` | Scripts SQL de instalación, numerados en el orden en que se ejecutan. `supabase/demo/` contiene los datos de demostración. |
| `scripts/` | Servidor de desarrollo local. |
| `documentacion/` | Esta documentación. |
