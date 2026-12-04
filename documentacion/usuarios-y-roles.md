# Usuarios y roles

Las cuentas del equipo se autentican con **Supabase Auth**. Los permisos se guardan en `user_roles` y la base de datos los comprueba en cada operación (reglas RLS y funciones del servidor). Ocultar un botón no es lo que protege los datos.

| Rol | Nombre en pantalla | Apartados |
| --- | --- | --- |
| `admin` | Administrador | Dashboard, Productos, Pedidos, Atención, Empleados, Contabilidad y Usuarios. |
| `employee` | Empleado | Pedidos y Atención. |
| `accountant` | Contable | Dashboard y Contabilidad. |

- **El empleado** prepara pedidos, cambia su estado, imprime constancias y responde consultas. No puede cambiar importes, productos, inventario, empleados ni contabilidad.
- **El contable** usa todo el módulo contable y ve un dashboard con totales, sin datos personales de los clientes.
- **Al entrar,** el administrador y el contable empiezan en Dashboard, y el empleado en Pedidos. Las cuentas sin rol activo se quedan en el inicio de sesión.

## Gestionar cuentas desde el panel

En **Usuarios** (solo administradores) se puede:

- **Crear usuario:** nombre, correo, rol y contraseña inicial de 12 a 128 caracteres. El correo queda confirmado. Comparte las credenciales por un canal privado.
- **Editar acceso:** cambiar el nombre, el rol o desactivar la cuenta. La cuenta y su historial se conservan. No se puede quitar el acceso al último administrador activo ni a uno mismo.
- **Restablecer contraseña:** reemplaza la anterior, que no se puede recuperar ni ver.
- **Ver actividad:** acciones que hizo la cuenta y cambios que se hicieron sobre ella, con filtros por fecha, apartado y rol.

Los cambios de rol o acceso valen desde la siguiente operación, aunque la persona tenga la sesión abierta; el panel revisa el rol cada 15 segundos.

**Crear usuario** y **Restablecer contraseña** usan la función [api/staff-users.js](../api/staff-users.js), que necesita `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` en Vercel. Sin ellas, el resto de Usuarios funciona y el panel muestra el motivo. Los motivos más comunes son:

| Aviso | Solución |
| --- | --- |
| Falta configurar una variable | Agrégala en Vercel (Production) con el nombre exacto y vuelve a desplegar. |
| Supabase rechazó la clave | Usa la clave `service_role` del mismo proyecto. |
| URL no válida | Usa la URL base del proyecto, sin `/rest/v1` ni rutas. |
| Supabase rechazó la sesión | Cierra sesión y vuelve a entrar. |
| No se pudo comprobar el rol | Revisa que `04_roles.sql` y `06_usuarios_auditoria.sql` estén instalados en ese proyecto. |

## Asignar roles desde SQL

Sirve para el primer administrador o si no está configurada la función del servidor. La cuenta debe existir antes en **Authentication → Users**.

```sql
select public.assign_staff_role('dueno@tuempresa.com', 'admin');
select public.assign_staff_role('empleado@tuempresa.com', 'employee');
select public.assign_staff_role('contable@tuempresa.com', 'accountant');

-- Desactivar o reactivar el acceso
select public.assign_staff_role('empleado@tuempresa.com', 'employee', false);
select public.assign_staff_role('empleado@tuempresa.com', 'employee', true);

-- Ver las asignaciones
select u.email, r.role, r.active, r.updated_at
from public.user_roles r join auth.users u on u.id = r.user_id
order by u.email;
```

`assign_staff_role` solo se puede usar desde el SQL Editor: el navegador no tiene acceso a ella. Nunca uses `user_metadata` para dar permisos.

## Ficha laboral y cuenta de acceso

Una ficha de **Empleados** (`employees`) y una cuenta del panel (`auth.users`) son independientes. Se pueden vincular para referencia, sin que eso dé permisos:

```sql
update public.employees
set user_id = (select id from auth.users where lower(email) = 'empleado@tuempresa.com')
where document_number = 'DOCUMENTO';
```

## Historial de acciones

`staff_activity_log` registra, con autor y rol en ese momento:

- **Cuentas:** creación, cambios de rol, acceso y nombre, y solicitudes de cambio de contraseña.
- **Productos:** altas, cambios y eliminaciones.
- **Pedidos:** cambios de estado.
- **Atención:** respuestas (sin el texto del mensaje) y cierre o reapertura.
- **Empleados y contabilidad:** sus operaciones.
- **Sesión:** entradas y salidas del panel.

Los procesos automáticos figuran como **Sistema**. El historial solo se puede consultar: nadie puede editarlo ni borrarlo desde la aplicación. Nunca se guardan contraseñas, llaves de pedidos ni datos completos de clientes.
