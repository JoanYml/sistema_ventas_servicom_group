# Empleados y contabilidad

## Empleados

Solo el administrador ve este apartado. Cada ficha (`employees`) pertenece a una sucursal, **Chimbote** o **Nuevo Chimbote**, y tiene:

| Dato | Detalle |
| --- | --- |
| Nombre completo | 2 a 120 caracteres. |
| Documento | DNI u otro, de 6 a 20 letras, números o guiones. No se puede repetir. |
| Cargo | Por ejemplo, asesor de ventas o cajero. |
| Sucursal | Donde trabaja. |
| Opcionales | Correo, teléfono, fecha de ingreso (por defecto, hoy), situación (activo, de licencia o inactivo), remuneración base y notas. |

Se crean y editan en **Empleados → Nuevo empleado**. Desde ahí también se trasladan de sucursal, se consulta su historial y se exporta el listado en CSV (sin remuneraciones). Para dar de baja a alguien, usa la situación **Inactivo** y su historial se conserva. La remuneración es informativa: no genera planillas.

También se pueden cargar por SQL:

```sql
insert into public.employees (full_name, document_number, job_title, branch_id)
select 'NOMBRE Y APELLIDOS', 'DOCUMENTO', 'CARGO', id
from public.branches where code = 'NUEVO_CHIMBOTE';  -- o 'CHIMBOTE'
```

## Contabilidad

Pueden usarla el administrador y el contable. Es contabilidad de gestión en soles, de partida doble: cada asiento cuadra el Debe con el Haber.

### Ventas: ingreso automático

Cada pedido pagado genera su asiento automáticamente en **Ingreso general**, que es el ámbito de las ventas web y no corresponde a ninguna sucursal:

- Debe `1000 Caja` / Haber `4000 Venta de productos`, por el total del pedido.
- El administrador puede cambiar la cuenta que recibe el dinero en **Cuenta de destino**. El cambio aplica a las ventas nuevas.
- Cambiar el estado de seguimiento del pedido no genera otro asiento, y un mismo pedido nunca se contabiliza dos veces.
- Si el mes está cerrado, el ingreso queda **Pendiente**. Al reabrir el mes, **Reintentar pendientes** lo completa.

### Compras

En **Registrar compra** se indica ámbito, fecha, proveedor, comprobante, importe y cuenta:

- **Pagada:** sale de caja o banco en el momento.
- **A crédito:** queda como cuenta por pagar con fecha de vencimiento. Después se paga, en una o varias partes, desde **Por cobrar / pagar**.
- **La cuenta elegida importa:** una compra de mercadería a `1400 Inventario al costo` es un **activo**, no un gasto; se vuelve gasto cuando se vende, con un asiento a `5000 Costo de ventas`. Las compras a cuentas de gasto (`5100` a `5900`) sí suman de inmediato en **Costos y gastos**.

### Pestañas

- **Resumen:** ingresos, costos y gastos, resultado y saldo de caja y bancos del rango elegido.
- **Ingreso general:** las ventas contabilizadas, con búsqueda y CSV.
- **Compras:** compras registradas y su historial.
- **Libro diario:** todos los asientos, su detalle y exportación. Aquí se registran asientos manuales, como la apertura, los costos, los tributos o los ajustes.
- **Por cobrar / pagar:** documentos con saldo, vencimientos y abonos parciales.
- **Reportes:** balance de comprobación, estado de resultados y situación patrimonial, para imprimir o exportar.
- **Cuentas:** plan de cuentas. Se pueden agregar cuentas nuevas.
- **Períodos:** cierre mensual por sucursal y de Ingreso general. Un mes cerrado no admite asientos nuevos hasta reabrirlo con un motivo.

### Correcciones

Los asientos guardados no se editan ni se borran. Para corregir uno, abre su detalle y usa **Registrar reversión**: se guarda el asiento contrario y ambos quedan en los reportes. Las ventas automáticas se corrigen con un asiento de ajuste.

### Alcance

No emite boletas ni facturas ante SUNAT, no concilia bancos automáticamente y no calcula impuestos ni planillas. El inventario que ve el dashboard está valorado a precio de venta; la contabilidad solo usa los costos que registres.
