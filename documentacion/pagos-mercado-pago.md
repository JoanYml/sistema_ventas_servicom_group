# Pagos con Mercado Pago

La tienda cobra con **Checkout Pro**: el cliente paga en la página segura de Mercado Pago, con tarjeta de crédito o débito o con su saldo de Mercado Pago, y vuelve a la tienda con su número de pedido.

## Cómo funciona

1. Al pulsar **Ir a pagar**, [api/pago.js](../api/pago.js) valida los datos, calcula precios y envío con la base de datos (no con lo que envía el navegador) y **reserva el stock por 30 minutos** en una sesión de pago (`checkout_sessions`). Todavía no existe un pedido.
2. Crea el cobro en Mercado Pago y lleva al cliente a pagar.
3. Cuando Mercado Pago aprueba el pago, la sesión se convierte en pedido. Hay dos vías, y basta con una:
   - **Aviso de Mercado Pago:** [api/pago-webhook.js](../api/pago-webhook.js) recibe el aviso.
   - **Regreso del cliente:** la tienda consulta el estado del pago al volver.

   En ambos casos el servidor le pregunta a Mercado Pago por el pago y solo crea el pedido si está **aprobado, en soles y por el monto exacto**. Los avisos repetidos no duplican pedidos.
4. Desde ese momento el pedido sigue el flujo normal: aparece en el panel, se contabiliza como ingreso y cuenta en el dashboard.

Si el cliente no paga, cancela o se le acaba el tiempo, el stock vuelve al catálogo. Si el pago es rechazado, ve el motivo (por ejemplo, "fondos insuficientes") y puede reintentar mientras dure la reserva. Si cierra la página, al volver a la tienda se retoma el pago pendiente.

**Medios que no se ofrecen:** efectivo, agentes y banca por internet. Esos pagos pueden tardar días, más que la reserva de 30 minutos.

**Pagos aprobados tarde:** si un pago se aprueba cuando la reserva ya venció y no alcanza el stock, el pedido se crea igual y el panel lo marca con **Revisar stock** para coordinar con el cliente o devolver el dinero desde Mercado Pago.

## Credenciales

Se crean en [Mercado Pago Developers](https://www.mercadopago.com.pe/developers/panel/app), en la aplicación **Servicom Group Tienda Web** (Checkout Pro).

- **Access Token:** es secreto. Va solo en Vercel, en la variable `MP_ACCESS_TOKEN` (o `MC_ACCESS_TOKEN`), marcada como Sensitive. Después de cambiarlo hay que **volver a desplegar**.
- **Public Key:** no se usa, porque Checkout Pro no la necesita.

### Pruebas sin dinero real

Con las **credenciales de prueba**, el comprador también debe ser de prueba. Si no, Mercado Pago muestra "Una de las partes con la que intentas hacer el pago es de prueba".

1. En Mercado Pago Developers → **Cuentas de prueba**, crea una cuenta **compradora** de Perú.
2. Abre la tienda en una ventana de incógnito y, al pagar, entra con esa cuenta.
3. Usa las tarjetas de **Tarjetas de prueba**; el nombre del titular decide si el pago sale aprobado o rechazado.

### Cobros reales

Con las **credenciales de producción** (activadas en Credenciales → Producción), los pagos son reales.

- No se puede pagar con la misma cuenta que recibe el dinero: para una prueba, usa la tarjeta o la cuenta de otra persona.
- Si Mercado Pago responde "No pudimos procesar tu pago" sin registrar ningún pago, lo bloqueó antes de cobrar. Suele pasar al pagar con la propia cuenta, con tarjetas sin compras por internet activadas o con montos muy bajos.

## Dónde revisar un pago

- **Panel → Pedidos:** cada pedido pagado muestra el medio de pago y el número de operación.
- **Supabase → `checkout_sessions`:** pagos pendientes, cancelados o vencidos, con el último estado que informó Mercado Pago (`payment.status_detail`).
- **Mercado Pago → Actividad:** el detalle del cobro, devoluciones y la comisión.
