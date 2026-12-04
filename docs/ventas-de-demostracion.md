# Ventas de demostración para la exposición

El archivo [supabase/ventas_demo.sql](../supabase/ventas_demo.sql) añade **120 pedidos ficticios** usando los nombres y precios de los productos activos de tu catálogo: 90 pedidos dentro de los últimos 90 días y otros 30 en el período anterior. Incluye diferentes importes, cantidades, combinaciones de productos y los cuatro estados de entrega.

## Cargarlos en Supabase

1. Ten instalados los módulos del proyecto, incluido `ventas_contabilidad.sql`.
2. Abre `supabase/ventas_demo.sql` en GitHub y copia **todo** su contenido.
3. En el mismo proyecto de Supabase que utiliza la tienda, entra a **SQL Editor → New query**, pega el archivo completo y pulsa **Run**.
4. En el resultado verás cuántos pedidos demo hay, sus fechas, el importe y cuántos ingresos se contabilizaron o quedaron pendientes.
5. En Administración → Dashboard, pulsa **Actualizar** y prueba los períodos de **7, 30 y 90 días**. También puedes consultarlos en Pedidos buscando `DEMO-VENTA`.

Los clientes son ficticios y los pedidos llevan identificadores `DEMO-VENTA-0001` a `DEMO-VENTA-0120`. No se crea personal ni cuentas de acceso. No se modifican productos, stock ni pedidos existentes: la carga representa ventas históricas de ejemplo, no compras nuevas del carrito.

La carga usa la integración normal de pedidos: sus importes también se incluyen como **Ingreso general en Contabilidad**. Si un mes está cerrado o la cuenta de destino no está disponible, el ingreso queda pendiente con su incidencia. Revísalo en Contabilidad → Ventas; el script no reabre períodos ni cambia tu configuración.

Puedes ejecutar el archivo otra vez: los pedidos existentes conservan sus fechas, estados e importes y no se duplican sus asientos. Las fechas se calculan en la primera carga según **America/Lima**; repetirlo semanas después no desplaza el historial. Los pedidos con registro contable tienen la misma protección contra eliminación que los demás. El lote es opcional y no forma parte del despliegue automático.

## Un año completo de ventas y compras

[supabase/compras_ventas_demo.sql](../supabase/compras_ventas_demo.sql) completa la demostración para que todas las vistas del dashboard tengan datos:

- **Ventas** `DEMO-VENTA-0121` en adelante, del 4/12/2025 al 4/12/2026, con temporadas de Perú (campaña escolar, gratificaciones, Cyber, Navidad), más ventas los sábados y crecimiento durante el año. Rellena los días que el primer lote dejó vacíos, con envío por distrito o recojo en sucursal.
- **Compras** `DEMO-COMPRA-0001` en adelante: reposición quincenal a tres proveedores ficticios por cerca del 70 % de lo vendido de sus categorías, pagada desde Bancos a Inventario al costo. Aparecen en Contabilidad y en "Compras" del dashboard.
- **Contabilidad completa**: capital inicial de S/ 80,000 en Bancos, costo de ventas mensual (68 % de lo vendido, de Inventario a Costo de ventas), alquiler, luz/agua/internet y sueldos por sucursal pagados desde Bancos, y depósitos mensuales de Caja a Bancos. Así "Costos y gastos" y el resultado del período tienen valores realistas.

Ejecútalo después de `ventas_demo.sql`. Se puede repetir sin duplicar nada. No cambia el stock ni usa productos de menos de S/ 10.

