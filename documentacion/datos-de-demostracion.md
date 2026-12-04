# Datos de demostración

Dos scripts opcionales en `supabase/demo/` llenan el sistema con un año de actividad ficticia, para presentar el dashboard y la contabilidad. Todo lo que crean lleva el prefijo **DEMO**, así que se puede reconocer y quitar después.

| Orden | Archivo | Qué carga |
| --- | --- | --- |
| 1 | [01_ventas_demo.sql](../supabase/demo/01_ventas_demo.sql) | 120 pedidos `DEMO-VENTA-0001…0120` repartidos en los 180 días anteriores a su primera carga. |
| 2 | [02_compras_ventas_demo.sql](../supabase/demo/02_compras_ventas_demo.sql) | Un año completo, del 4/12/2025 al 4/12/2026, con ventas, compras y movimientos contables. |

## Qué contiene el año de demostración

- **Ventas** (`DEMO-VENTA-0121` en adelante):
  - temporadas de Perú (campaña escolar con más laptops, julio, Cyber de noviembre y Navidad);
  - más pedidos los sábados y crecimiento a lo largo del año;
  - envío por distrito o recojo en sucursal;
  - estados de seguimiento según la antigüedad del pedido.
- **Compras** (`DEMO-COMPRA-NNNN`): reposición quincenal a tres proveedores ficticios por cerca del 70 % de lo vendido de sus categorías. Se pagan desde Bancos y van a Inventario al costo.
- **Contabilidad:**
  - capital inicial de S/ 80,000 (`DEMO-CAPITAL`);
  - costo de ventas mensual del 68 % de lo vendido (`DEMO-COSTO-AAAA-MM`);
  - alquiler, servicios y sueldos por sucursal (`DEMO-GASTO-…`);
  - depósitos mensuales de Caja a Bancos (`DEMO-DEPOSITO-AAAA-MM`).

Los clientes son ficticios (`Cliente de demostración NN`, correos `@example.invalid`). No se modifica el stock ni se usan productos de menos de S/ 10.

## Cómo cargarlos

1. Ten instalados los nueve scripts de `supabase/` (ver [Instalación](instalacion.md)).
2. En **Supabase → SQL Editor**, ejecuta completo `01_ventas_demo.sql` y después `02_compras_ventas_demo.sql`.
3. En el panel, pulsa **Actualizar** en el Dashboard y en Contabilidad.

Los dos se pueden ejecutar otra vez sin duplicar nada. Las ventas se contabilizan solas como cualquier pedido, así que **los ingresos de demostración se suman a los reales** en Contabilidad y en el dashboard. Si el sistema ya cobra de verdad, tenlo en cuenta o quita los datos DEMO antes de usar los reportes.
