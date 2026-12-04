# Instalación y despliegue

## 1. Base de datos (Supabase)

En **Supabase → SQL Editor**, ejecuta completos los archivos de `supabase/` en orden numérico. Todos se pueden volver a ejecutar sin perder datos.

| Orden | Archivo | Qué instala |
| --- | --- | --- |
| 1 | [01_schema.sql](../supabase/01_schema.sql) | Productos, pedidos, imágenes y catálogo inicial. |
| 2 | [02_soporte.sql](../supabase/02_soporte.sql) | Conversaciones del chat y bandeja de atención. |
| 3 | [03_gestion_empresarial.sql](../supabase/03_gestion_empresarial.sql) | Sucursales, empleados y contabilidad base. |
| 4 | [04_roles.sql](../supabase/04_roles.sql) | Roles del equipo y permisos por apartado. |
| 5 | [05_ventas_contabilidad.sql](../supabase/05_ventas_contabilidad.sql) | Ingreso automático de cada venta y compras. |
| 6 | [06_usuarios_auditoria.sql](../supabase/06_usuarios_auditoria.sql) | Gestión de cuentas del equipo e historial de acciones. |
| 7 | [07_envios_checkout.sql](../supabase/07_envios_checkout.sql) | Tarifas por distrito, recojo en sucursal, boleta o factura y búsqueda de pedidos por número y DNI. |
| 8 | [08_dashboard.sql](../supabase/08_dashboard.sql) | Reporte del dashboard por rango de fechas. Solo lee datos. |
| 9 | [09_pagos.sql](../supabase/09_pagos.sql) | Pagos con Mercado Pago y reserva de stock. Desde aquí los pedidos solo se crean con un pago aprobado. |

Si vuelves a ejecutar un archivo, ejecuta también los que le siguen, en el mismo orden. Publicar en GitHub o en Vercel no ejecuta estos scripts.

### Primer administrador

1. En **Authentication → Users**, crea la cuenta del dueño.
2. En el SQL Editor, dale el rol de administrador:

   ```sql
   select public.assign_staff_role('dueno@tuempresa.com', 'admin');
   ```

3. En la configuración de Auth, **desactiva el registro público**. El resto de cuentas se crean desde el panel (ver [Usuarios y roles](usuarios-y-roles.md)).

## 2. Configuración del sitio

- **Conexión con Supabase:** en [compartido/js/supabase-config.js](../compartido/js/supabase-config.js) van la URL del proyecto y la clave pública (`publishable` o `anon`). Nunca pongas ahí la clave `service_role`.
- **Datos de la empresa:** en [compartido/js/empresa.js](../compartido/js/empresa.js), reemplaza todo lo que está entre corchetes: razón social, RUC, domicilio fiscal, contacto, horario, plazos de cambio y garantía, y el enlace del Libro de Reclamaciones (lo entrega Indecopi en [Tu Libro de Reclamaciones](https://consumidor.indecopi.gob.pe/tulibro)). Mientras falte alguno, la página legal lo marca en amarillo. Los textos legales son un borrador general: revísalos con un abogado.
- **Envíos y recojo:** las tarifas por distrito, las sucursales para recoger y el monto de envío gratis se editan en el panel, en **Pedidos → Envíos y recojo**.

## 3. Vercel

El proyecto se publica tal cual, sin paso de compilación. Las funciones de `api/` necesitan estas variables en **Settings → Environment Variables**, entorno **Production**. Después de agregarlas o cambiarlas, vuelve a desplegar.

| Variable | Para qué |
| --- | --- |
| `SUPABASE_URL` | URL base del proyecto de Supabase, sin rutas. |
| `SUPABASE_SERVICE_ROLE_KEY` | Clave privada `service_role`. Márcala como Sensitive. |
| `MP_ACCESS_TOKEN` | Access Token de Mercado Pago. Márcala como Sensitive. También se acepta `MC_ACCESS_TOKEN`. |
| `SITE_URL` | Opcional: dirección pública si usas un dominio propio, por ejemplo `https://servicomgroup.pe`. |

El detalle de cada variable está en el [diccionario de variables](diccionario-de-variables.md#1-variables-de-entorno-del-servidor). Las claves privadas solo existen en el servidor: nunca llegan al navegador.

Las imágenes de productos se guardan en el bucket `product-images` de Supabase Storage, que crea `01_schema.sql`. Medidas recomendadas: 600 × 400 px para el catálogo y 800 × 1200 px para el detalle.

## 4. Desarrollo local

Requiere Node.js 22 o superior. No hay dependencias que instalar.

```bash
npm run dev
```

- Tienda: http://localhost:5173/tienda/
- Panel: http://localhost:5173/admin/

Para otro puerto usa `npm run dev -- --port 3000`. La página se recarga sola al guardar cambios.

Para probar las funciones de `api/` en local, guarda las variables de la sección anterior en un archivo `.env.local` (Git lo ignora) y ejecuta:

```bash
node --env-file=.env.local scripts/servidor-dev.js
```

Mercado Pago no puede avisar a `localhost`: en local, el pago se confirma cuando el cliente vuelve a la tienda.
