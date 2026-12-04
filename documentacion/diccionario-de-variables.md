# Diccionario de variables

Referencia de todas las variables y datos del sistema. Los importes están en soles (PEN) y las fechas se interpretan en la zona horaria `America/Lima`.

1. [Variables de entorno del servidor](#1-variables-de-entorno-del-servidor)
2. [Configuración del sitio](#2-configuración-del-sitio)
3. [Constantes del sistema](#3-constantes-del-sistema)
4. [Datos guardados en el navegador](#4-datos-guardados-en-el-navegador)
5. [Tablas de la base de datos](#5-tablas-de-la-base-de-datos)
6. [Estructura de los campos JSON de pedidos](#6-estructura-de-los-campos-json-de-pedidos)

---

## 1. Variables de entorno del servidor

Se configuran en Vercel (Settings → Environment Variables) o en `.env.local` para desarrollo. Nunca se envían al navegador.

| Variable | Tipo | Obligatoria | Usada en | Descripción |
| --- | --- | --- | --- | --- |
| `SUPABASE_URL` | URL | Sí | `api/staff-users.js`, `api/_pagos.js` | URL base del proyecto de Supabase (`https://xxxx.supabase.co`), sin rutas ni parámetros. |
| `SUPABASE_SERVICE_ROLE_KEY` | Texto secreto | Sí | `api/staff-users.js`, `api/_pagos.js` | Clave privada `service_role`. Permite crear cuentas del equipo y operar los pagos. Marcar como Sensitive. |
| `MP_ACCESS_TOKEN` | Texto secreto | Sí, para cobrar | `api/_pagos.js` | Access Token de la aplicación de Mercado Pago (de prueba o de producción). Si no existe, se lee `MC_ACCESS_TOKEN`. |
| `MC_ACCESS_TOKEN` | Texto secreto | No | `api/_pagos.js` | Nombre alternativo de `MP_ACCESS_TOKEN`; es el que está configurado hoy en producción. |
| `SITE_URL` | URL | No | `api/_pagos.js` | Dirección pública de la tienda para volver desde Mercado Pago y recibir avisos. Si falta, se usa el dominio de la solicitud. |
| `PORT` | Número | No | `scripts/servidor-dev.js` | Puerto del servidor local. Por defecto `5173`; también se puede usar `--port`. |

## 2. Configuración del sitio

### `compartido/js/supabase-config.js`

| Variable | Tipo | Descripción |
| --- | --- | --- |
| `SUPABASE_URL` | Texto | URL del proyecto de Supabase que usa el navegador. |
| `SUPABASE_KEY` | Texto | Clave pública (`publishable`/`anon`). Solo permite lo que autorizan las reglas de seguridad (RLS) de la base. |

### `compartido/js/empresa.js` → objeto `EMPRESA`

Se muestran en el pie de página, la compra, la constancia y la página legal. Un valor entre corchetes, como `"[RUC]"`, significa "pendiente de completar"; la función `empresaPendiente(valor)` lo detecta.

| Campo | Descripción | Ejemplo |
| --- | --- | --- |
| `nombreComercial` | Nombre visible de la tienda. | `Servicom Group` |
| `razonSocial` | Razón social registrada en SUNAT. | `SERVICOM GROUP S.A.C.` |
| `ruc` | RUC de 11 dígitos. | `20123456789` |
| `domicilioFiscal` | Dirección fiscal. | `Av. Pardo 123, Chimbote` |
| `telefono` | Teléfono de atención. | `043 123456` |
| `whatsapp` | Número con código de país, solo dígitos. | `51987654321` |
| `correo` | Correo de atención. | `ventas@servicom.pe` |
| `horario` | Horario de atención. | `Lun a sáb, 9:00 a 19:00` |
| `libroReclamaciones` | Enlace del Libro de Reclamaciones de Indecopi. | `https://…` |
| `plazoEntrega` | Plazo de entrega a domicilio. | `1 a 3 días hábiles` |
| `registroBancoDatos` | Código de inscripción del banco de datos personales (Ley 29733). | `RNPDP-…` |
| `diasCambio` | Días para pedir un cambio. | `7` |
| `mesesGarantia` | Meses de garantía mínima. | `12` |
| `actualizacionLegal` | Fecha de la última actualización de los textos legales. | `04/12/2026` |

## 3. Constantes del sistema

| Constante | Valor | Archivo | Descripción |
| --- | --- | --- | --- |
| `SUPABASE_BUCKET` | `product-images` | `compartido/js/datos.js` | Bucket de Supabase Storage para las imágenes de productos. |
| `DEFAULT_FREE_SHIPPING` | `150` | `compartido/js/datos.js` | Monto de envío gratis si la base aún no tiene `store_settings`. |
| `ICON_WIDTH` × `ICON_HEIGHT` | 600 × 400 | `admin/catalogo/imagenes.js` | Tamaño de la imagen del catálogo. |
| `DETAIL_WIDTH` × `DETAIL_HEIGHT` | 800 × 1200 | `admin/catalogo/imagenes.js` | Tamaño de las imágenes de detalle. |
| `LOW_STOCK_LIMIT` | `10` | `admin/panel/panel.js` | Unidades desde las que un producto cuenta como stock bajo. |
| `DASH_PRESETS` | Hoy, 7 y 30 días, este mes, mes anterior, 90 días, este año, personalizado | `admin/panel/reporte.js` | Rangos rápidos del dashboard. |
| `DASH_HORIZONS` | 7, 15, 30, 60, 90 | `admin/panel/reporte.js` | Plazos del pronóstico de ventas, en días. |
| `DASHBOARD_TIMEZONE` | `America/Lima` | `admin/panel/metricas.js` | Zona horaria del dashboard. |
| `ORDER_STATUSES` | Confirmado, Despachando, Enviando, Entregado | `admin/pedidos/consultas.js` | Estados de seguimiento de un pedido, en orden. |
| `STAFF_ROLES` | `admin`, `employee`, `accountant` | `admin/acceso.js` | Roles del equipo y su nombre en pantalla. |
| `STAFF_SECTIONS` | Apartados por rol | `admin/acceso.js` | Qué apartados del panel ve cada rol. |
| `USERS_PAGE_SIZE` / `USERS_LOG_PAGE_SIZE` | 25 / 30 | `admin/usuarios/usuarios.js` | Cuentas y eventos por página en Usuarios. |
| `PAY_MINUTES` | `30` | `api/_pagos.js` | Minutos que tiene el cliente para pagar en Mercado Pago. |
| `GRACE_MS` | 15 minutos | `api/_pagos.js` | Margen extra antes de liberar el stock de un pago sin terminar. |
| `PAY_METHODS` / `PAY_REJECTIONS` | — | `tienda/compra/checkout.js` | Nombres de los medios de pago y explicación de cada motivo de rechazo. |

## 4. Datos guardados en el navegador

Se guardan en el dispositivo del visitante, no en la base de datos.

| Clave | Almacenamiento | Contenido |
| --- | --- | --- |
| `servicom_cart` | localStorage | Carrito: lista de `{id, qty, lastPrice, lastStock}`. Precio y stock vistos sirven para avisar si cambian. |
| `servicom_cart_notices` | sessionStorage | Avisos de cambios de precio o stock en el carrito durante la visita. |
| `servicom_favorites` | localStorage | Lista de ids de productos favoritos. |
| `servicom_recent` | localStorage | Ids de los últimos 8 productos vistos. |
| `servicom_catalog_view` | localStorage | Vista del catálogo: `grid` (cuadrícula) o `list` (lista). |
| `servicom_theme` | localStorage | Tema elegido: `light` o `dark`. |
| `servicom_my_orders` | localStorage | Pedidos de este navegador: `{id, token}` (máximo 100). El token permite ver el pedido sin iniciar sesión. |
| `servicom_pago_pendiente` | localStorage | Pago en curso: `{sesion, token, total, at}`. Se borra al aprobarse, cancelarse o vencer. |
| `servicom_support_token` | localStorage | Llave de la conversación del chat con el equipo. |
| `servicom_dashboard_range` | localStorage (panel) | Último rango de fechas elegido en el dashboard. |
| `servicom_dashboard_forecast` | localStorage (panel) | Filtros del pronóstico: plazo, categoría, producto y métrica. |

## 5. Tablas de la base de datos

Esquema `public` de Supabase. Entre paréntesis, el script que crea la tabla. Abreviaturas: **PK** = clave primaria, **FK** = referencia a otra tabla.

### Catálogo y tienda

#### `products` — productos (01)

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `id` | bigint, PK | Identificador del producto. |
| `name` | text | Nombre visible. |
| `category` | text | Categoría (Laptops, Monitores, Periféricos…). |
| `price` | numeric(10,2) | Precio de venta en soles. ≥ 0. |
| `stock` | integer | Unidades disponibles. ≥ 0. Se descuenta al reservar un pago. |
| `active` | boolean | `true` si se muestra en la tienda. |
| `icon` | text | Emoji que se usa si no hay imagen. |
| `description` | text | Descripción y características técnicas (una por línea, `Marca: …`). |
| `icon_image` | text | URL de la imagen del catálogo (600 × 400). |
| `image` | text | URL de la imagen principal. |
| `detail_images` | text[] | URLs de las imágenes de detalle (800 × 1200). |
| `created_at` | timestamptz | Fecha de creación. |

#### `orders` — pedidos pagados (01)

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `id` | text, PK | Número de pedido: `SG-AAAAMMDD-N` (tienda) o `DEMO-VENTA-NNNN` (demostración). |
| `access_token` | uuid | Llave secreta para que el cliente consulte su pedido. |
| `created_at` | timestamptz | Fecha del pedido (la de aprobación del pago). |
| `customer` | jsonb | Datos del cliente, entrega, comprobante y pago. Ver [sección 6](#6-estructura-de-los-campos-json-de-pedidos). |
| `items` | jsonb | Productos comprados. Ver sección 6. |
| `total` | numeric(10,2) | Total pagado, incluido el envío. |
| `status` | text | `Confirmado`, `Despachando`, `Enviando` o `Entregado`. |

#### `checkout_sessions` — pagos en curso (09)

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `id` | uuid, PK | Sesión de pago; es la `external_reference` que se envía a Mercado Pago. |
| `token` | uuid | Llave que guarda el navegador del cliente para consultar o cancelar el pago. |
| `created_at` / `updated_at` | timestamptz | Creación y última actualización. |
| `expires_at` | timestamptz | Hasta cuándo puede pagar (30 minutos). |
| `status` | text | `pendiente`, `aprobado`, `cancelado` o `expirado`. |
| `customer` / `items` | jsonb | Datos ya validados del pedido que se creará. |
| `total` | numeric(10,2) | Monto que debe cobrar Mercado Pago. > 0. |
| `client` | text | Huella anónima de la IP, para limitar a 3 pagos abiertos por visitante. |
| `preference_id` | text | Id de la preferencia creada en Mercado Pago. |
| `checkout_url` | text | Enlace de pago de Mercado Pago. |
| `payment` | jsonb | Último estado informado por Mercado Pago (`id`, `status`, `status_detail`, `amount`, `method`…). |
| `order_id` | text, FK → `orders` | Pedido creado al aprobarse el pago. |

#### `delivery_options` — envío y recojo (07)

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `id` | bigint, PK | Identificador. |
| `kind` | text | `envio` (a domicilio, por distrito) o `recojo` (en sucursal). |
| `name` | text | Distrito o nombre de la sucursal. |
| `price` | numeric(10,2) | Tarifa de envío (0 a 1000). El recojo es gratis. |
| `detail` | text | Dirección y horario de la sucursal, o una nota. |
| `active` | boolean | Si se ofrece en la compra. |
| `sort` | integer | Orden en la lista. |

#### `store_settings` — ajustes de la tienda (07)

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `id` | boolean, PK | Siempre `true` (una sola fila). |
| `free_shipping_threshold` | numeric(10,2) | Subtotal desde el que el envío es gratis. Por defecto 150. |
| `updated_at` | timestamptz | Último cambio. |

### Atención al cliente (02)

#### `support_conversations`

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `id` | uuid, PK | Conversación. |
| `access_token` | uuid | Llave del navegador del cliente (`servicom_support_token`). |
| `customer_name` | text | Nombre que dio el cliente (1 a 80 caracteres). |
| `status` | text | `open` o `closed`. |
| `last_sender` | text | Quién escribió último: `customer` o `admin`. |
| `last_message` | text | Vista previa del último mensaje. |
| `created_at` / `updated_at` | timestamptz | Apertura y última actividad. |

#### `support_messages`

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `id` | bigint, PK | Mensaje. |
| `conversation_id` | uuid, FK | Conversación a la que pertenece. |
| `sender` | text | `customer` o `admin`. |
| `body` | text | Texto (1 a 1000 caracteres). |
| `created_at` | timestamptz | Fecha de envío. |

### Equipo y permisos (04 y 06)

#### `user_roles`

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `user_id` | uuid, PK, FK → `auth.users` | Cuenta de Supabase Auth. |
| `role` | text | `admin` (Administrador), `employee` (Empleado) o `accountant` (Contable). |
| `active` | boolean | Si la cuenta puede entrar al panel. |
| `updated_at` | timestamptz | Último cambio. |

#### `staff_profiles`

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `user_id` | uuid, PK | Cuenta del equipo. |
| `full_name` | text | Nombre que se muestra en el panel (hasta 120 caracteres). |
| `version` | integer | Control de cambios simultáneos. |
| `updated_at` | timestamptz | Último cambio. |

#### `staff_role_history`

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `id` | bigint, PK | Registro. |
| `user_id` | uuid | Cuenta afectada. |
| `before_data` / `after_data` | jsonb | Rol y acceso antes y después del cambio. |
| `actor_id` | uuid | Quién hizo el cambio. |
| `created_at` | timestamptz | Fecha. |

#### `staff_activity_log` — historial de acciones

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `id` | bigint, PK | Evento. |
| `actor_id` | uuid | Cuenta que hizo la acción; vacío si fue el sistema. |
| `actor_email` / `actor_name` / `actor_role` | text | Identidad y rol del autor en ese momento. |
| `module` | text | Apartado: `productos`, `pedidos`, `atencion`, `empleados`, `contabilidad`, `usuarios`, `sesion` o `system`. |
| `action` | text | Qué se hizo (crear, actualizar, cambiar estado, iniciar sesión…). |
| `entity_type` / `target_id` | text | Tipo e identificador del registro afectado. |
| `details` | jsonb | Detalle permitido del cambio (sin contraseñas ni datos completos de clientes). |
| `created_at` | timestamptz | Fecha. |

#### `staff_auth_operations` — creación de cuentas y cambios de contraseña

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `request_id` | uuid, PK | Solicitud; evita repetir una operación. |
| `actor_id` | uuid | Administrador que la pidió. |
| `action` | text | `create` o `reset_password`. |
| `email` / `full_name` / `role` | text | Datos de la cuenta. |
| `target_id` | uuid | Cuenta creada o modificada. |
| `status` | text | `pending`, `done` o `failed`. |
| `created_at` / `finished_at` | timestamptz | Inicio y fin. Nunca se guarda la contraseña. |

#### `admins`

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `user_id` | uuid, PK | Tabla heredada del primer esquema. `04_roles.sql` copia sus filas a `user_roles` y la mantiene sincronizada por compatibilidad. |

### Sucursales y empleados (03)

#### `branches`

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `id` | uuid, PK | Sucursal. |
| `code` | text | Código único (`CHIMBOTE`, `NUEVO_CHIMBOTE`). |
| `name` | text | Nombre visible. |
| `address` / `phone` | text | Dirección y teléfono. |
| `active` | boolean | Si está en uso. |

#### `employees`

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `id` | uuid, PK | Ficha. |
| `employee_code` | text | Código automático `EMP-NNNN`. |
| `full_name` | text | Nombre y apellidos (2 a 120 caracteres). |
| `document_number` | text | DNI u otro documento (6 a 20 letras, números o guiones). Único. |
| `job_title` | text | Cargo. |
| `branch_id` | uuid, FK → `branches` | Sucursal donde trabaja. |
| `email` / `phone` | text | Contacto. |
| `hire_date` | date | Fecha de ingreso. Por defecto, hoy. |
| `status` | text | `active` (activo), `leave` (de licencia) o `inactive` (inactivo). |
| `base_salary` | numeric | Remuneración base (informativa). |
| `notes` | text | Notas (hasta 1000 caracteres). |
| `user_id` | uuid | Cuenta de acceso vinculada (opcional; no da permisos). |
| `version` | integer | Control de cambios simultáneos. |
| `created_at` / `updated_at` | timestamptz | Creación y último cambio. |

#### `employee_history`

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `id` | bigint, PK | Registro. |
| `employee_id` | uuid, FK | Ficha afectada. |
| `action` | text | Alta, edición, cambio de situación o traslado. |
| `before_data` / `after_data` | jsonb | Ficha antes y después. |
| `actor_id` | uuid | Quién hizo el cambio. |
| `created_at` | timestamptz | Fecha. |

### Contabilidad (03 y 05)

#### `finance_accounts` — plan de cuentas

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `code` | text, PK | Código de 4 a 8 dígitos (`1000` Caja, `1100` Bancos, `1400` Inventario, `4000` Ventas, `5000` Costo de ventas…). |
| `name` | text | Nombre de la cuenta. |
| `kind` | text | `asset` (activo), `liability` (pasivo), `equity` (patrimonio), `income` (ingreso) o `expense` (gasto). |
| `is_cash` | boolean | `true` para caja y bancos. |
| `active` | boolean | Si se puede usar. |

#### `finance_journals` — asientos

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `id` | uuid, PK | Asiento. |
| `entry_no` | bigint | Número correlativo. |
| `request_key` | uuid | Clave de la operación; evita registrar dos veces lo mismo. |
| `request_payload` | jsonb | Datos originales de la solicitud. |
| `branch_id` | uuid | Sucursal; vacío = Ingreso general (ventas web y movimientos generales). |
| `entry_date` | date | Fecha contable. |
| `description` | text | Concepto (2 a 240 caracteres). |
| `reference` | text | Comprobante o referencia (`DEMO-COMPRA-0001`, número de factura…). |
| `source` | text | Origen: `order` (venta automática), `purchase` (compra) o `manual`. |
| `order_id` | text | Pedido de origen, si es una venta. |
| `reverse_of` / `reversed_by` | uuid | Enlaces entre un asiento y su reversión. |
| `created_by` | uuid | Autor; vacío si fue automático. |
| `created_at` | timestamptz | Fecha de registro. |

#### `finance_lines` — líneas de cada asiento

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `id` | bigint, PK | Línea. |
| `journal_id` | uuid, FK | Asiento. |
| `account_code` | text, FK | Cuenta. |
| `debit` / `credit` | numeric(14,2) | Debe o Haber: uno de los dos es mayor que 0 y el otro es 0. |

#### `finance_order_sales` — control de ventas contabilizadas

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `order_id` | text, PK | Pedido. |
| `order_date` | date | Fecha del pedido en Perú. |
| `amount` | numeric | Total del pedido. |
| `historical` | boolean | `true` si se importó al instalar el módulo. |
| `approved` | boolean | Si el ingreso está autorizado. |
| `journal_id` | uuid | Asiento generado. |
| `status` | text | `posted` (contabilizada), `pending` (por reintentar, por ejemplo con el mes cerrado) o `zero` (sin importe). |
| `error_message` | text | Motivo si quedó pendiente. |
| `created_at` / `posted_at` | timestamptz | Registro y contabilización. |

#### `finance_sales_settings`

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `id` | boolean, PK | Siempre `true`. |
| `enabled` | boolean | Si las ventas generan su ingreso automáticamente. |
| `cash_account` | text | Cuenta que recibe el dinero de las ventas (por defecto `1000` Caja). |
| `updated_at` | timestamptz | Último cambio. |

#### `finance_documents` — cuentas por cobrar y por pagar

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `id` | uuid, PK | Documento. |
| `request_payload` | jsonb | Datos originales. |
| `branch_id` | uuid | Sucursal o Ingreso general. |
| `direction` | text | `receivable` (por cobrar a un cliente) o `payable` (por pagar a un proveedor). |
| `counterparty` | text | Cliente o proveedor. |
| `reference` | text | Número de comprobante. |
| `issue_date` / `due_date` | date | Emisión y vencimiento (vencimiento ≥ emisión). |
| `amount` | numeric | Importe total. > 0. |
| `account_code` | text | Cuenta del ingreso, gasto o activo. |
| `journal_id` | uuid | Asiento de origen. |
| `status` | text | `active` o `voided` (anulado). |
| `created_at` | timestamptz | Registro. |

#### `finance_payments` — cobros y pagos de documentos

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `id` | uuid, PK | Abono. |
| `request_payload` | jsonb | Datos originales. |
| `document_id` | uuid, FK | Documento que se cobra o paga. |
| `amount` | numeric | Importe del abono. > 0 y no mayor al saldo. |
| `payment_date` | date | Fecha. |
| `cash_account` | text | Caja o banco usado. |
| `journal_id` | uuid | Asiento del abono. |
| `created_at` | timestamptz | Registro. |

#### `finance_period_locks` y `finance_general_period_locks` — cierres mensuales

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `branch_id` | uuid | Sucursal cerrada (solo en `finance_period_locks`). |
| `month` | date | Primer día del mes cerrado. |
| `closed_by` | uuid | Quién lo cerró. |
| `closed_at` | timestamptz | Cuándo. |

`finance_general_period_locks` guarda los cierres de Ingreso general.

#### `finance_audit` — registro de operaciones contables

| Campo | Tipo | Descripción |
| --- | --- | --- |
| `id` | bigint, PK | Registro. |
| `action` | text | Operación (asiento, reversión, cierre, reapertura…). |
| `entity_id` | uuid | Registro afectado. |
| `details` | jsonb | Detalle. |
| `actor_id` | uuid | Autor. |
| `created_at` | timestamptz | Fecha. |

## 6. Estructura de los campos JSON de pedidos

### `orders.customer`

| Campo | Descripción |
| --- | --- |
| `name`, `dni`, `phone`, `email` | Datos de contacto del cliente. DNI de 8 dígitos y celular de 9. |
| `address` | Dirección de entrega, o sucursal y horario si es recojo. |
| `district` | Distrito del envío (vacío si es recojo). |
| `reference` | Referencia para el repartidor. |
| `delivery` | `{method: "envio" \| "recojo", option_id, option, detail, cost}`. `cost` es lo cobrado por el envío. |
| `receipt` | `{type: "boleta" \| "factura", ruc, business_name}`. |
| `subtotal` | Suma de los productos, sin envío. |
| `accepted_terms_at` | Cuándo aceptó los términos y la política de privacidad. |
| `payment` | `{provider: "mercadopago", id, method, type, approved_at, stock_alert}`. `stock_alert = true` si el pago llegó después de vencer la reserva y faltaba stock. |
| `demo_batch` | Solo en pedidos de demostración. |

### `orders.items`

Lista de productos: `{id, name, price, qty}`. `price` es el precio de venta en el momento de la compra.
