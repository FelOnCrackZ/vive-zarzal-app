# Handoff del proyecto

Documento de continuidad para el equipo que retoma el desarrollo de **Vive Zarzal**, un foro comunitario de comida.

## Qué está implementado

### Producto

* Registro e inicio de sesión con JWT en cookie `httpOnly`.
* Contraseñas cifradas con bcrypt.
* Asignación automática del rol `member`.
* Feed general y feed por categoría.
* Publicaciones de tipo plato (`dish`) y receta (`recipe`).
* Imagen opcional con Multer.
* Edición y eliminación de publicaciones por parte de su autor.
* Me gusta con alternancia y restricción de unicidad.
* Calificación de 1 a 5 con actualización de la calificación existente.
* Comentarios con edición y eliminación por parte de su autor.
* Perfil público con publicaciones y roles.
* Edición de datos del perfil propio.
* Validación con Joi y manejo centralizado de errores.
* Reporte de publicaciones y comentarios por parte de usuarios autenticados, con motivo de una lista cerrada, detalles opcionales, estado inicial `pending` y bloqueo de reportes duplicados o sobre contenido propio.
* Documentos propios con soporte opcional (PDF, JPG o PNG, máx. 5 MB): carga, reemplazo, descarga solo por el dueño y borrado del archivo al eliminar el documento.

### Base de datos

* 21 tablas de dominio más `SequelizeMeta`.
* Migraciones reproducibles en `src/db/migrations/`.
* Modelos y asociaciones en `src/db/models/`.
* Seeders idempotentes en `src/db/seeders/`.
* Catálogos iniciales de categorías, roles, permisos, documentos, ubicaciones y etiquetas.
* Restricciones de unicidad e índices para las relaciones principales.
* Restricción `CHECK` en `reports` para exigir publicación o comentario.

### Calidad

* `npm test`: pruebas funcionales y de esquema.
* `npm run lint`: ESLint sobre `src` y `tests`.
* Pruebas de permisos `403`, recursos `404`, duplicados y archivos inválidos.

## Qué está preparado pero todavía no tiene interfaz

Estas tablas y modelos existen para que el siguiente equipo construya las funcionalidades:

| Funcionalidad | Base disponible | Trabajo pendiente |
| --- | --- | --- |
| Roles y permisos | `roles`, `permissions`, `role_permissions`, `user_roles`, middlewares `requireRole` y `requirePermission` (ver `docs/PERMISSIONS.md`) | Asignación de roles desde el panel de administración (el panel de categorías y etiquetas ya usa los permisos `categories:manage` y `tags:manage`). |
| Documentos | `document_types`, `user_documents` (incluye `support_path`), CRUD propio y soportes en `/profile/documents` | Verificación por administrador (`documents:verify`).
| Ubicaciones | `countries`, `departments`, `cities`, `user_addresses` | Selectores dependientes y gestión de direcciones. |
| Etiquetas | `tags`, `publication_tags` | Sin trabajo pendiente: las páginas y filtros en `/tags/:slug` ya están implementados. |
| Favoritos | `favorites` | Botón guardar/quitar y listado de favoritos. |
| Notificaciones | `notifications` | Centro de notificaciones y creación al recibir interacciones. |
| Moderación | `reports` | Cola de revisión para moderadores: listar pendientes, aprobar o descartar (la creación de reportes ya está implementada). |

* Panel de administración para gestionar categorías (solo `admin`) y etiquetas (`admin` y `moderator`): crear, editar y eliminar, con generación automática del `slug`, validación de duplicados y bloqueo al eliminar una categoría que tiene publicaciones.

## Arquitectura

```text
Navegador
  │
  ▼
Express 5 + EJS
  │
  ├── middlewares/auth.js       Carga el usuario, sus roles y permisos desde el JWT
  ├── router/*                  Rutas HTTP
  ├── controllers/*             Lógica de aplicación
  ├── schemas/index.js          Validación con Joi
  ├── db/models/*               Modelos Sequelize
  └── db/migrations + seeders   Esquema y catálogos
  │
  ▼
PostgreSQL
```

## Puntos de entrada

| Archivo | Uso |
| --- | --- |
| `src/app.js` | Configuración de Express, middlewares, rutas y arranque. |
| `src/router/index.js` | Punto de unión de todos los routers. |
| `src/db/models/index.js` | Exportación de modelos y asociaciones. |
| `src/db/migrations/` | Historial del esquema. |
| `src/middlewares/auth.js` | Usuario actual, roles, permisos y autorización por rol/permiso. |
| `src/controllers/` | Casos de uso existentes. |
| `src/views/` | Vistas EJS. |
| `docs/DATABASE.md` | Catálogo detallado del esquema. |

## Cómo ejecutar

```sh
npm install
npm run env-var
# Editar .env con credenciales reales
docker compose up -d
npm run migrations:run
npm run seeds:run
npm run dev
```

Verificación:

```sh
npm test
npm run lint
```

## Backlog priorizado sugerido

### Prioridad alta

1. ~~Middleware de autorización por rol/permiso y pruebas de acceso.~~ (hecho, ver `docs/PERMISSIONS.md`)
2. Panel de administración para roles, categorías, etiquetas y reportes.
3. Cola de revisión de reportes: listar pendientes, aprobar o descartar.
4. ~~Etiquetas en publicaciones~~ (hecho: selector al crear y editar, y visualización en el feed y el detalle). Hecho también: filtros por etiqueta en `/tags/:slug`.
5. Favoritos con listado en el perfil.

### Prioridad media

6. Verificación de documentos por un administrador (la gestión propia y los soportes ya están implementados).
7. Direcciones y selectores de país/departamento/ciudad.
8. ~~Notificaciones al recibir likes, comentarios y calificaciones.~~ (la creación automática ya está implementada; ver `src/utils/notificationService.js`)
9. Búsqueda y paginación del feed.
10. Recuperación de contraseña y verificación de correo.

### Prioridad baja

11. Panel de métricas y auditoría.
12. Integración con almacenamiento de imágenes externo.
13. Notificaciones por correo o push.
14. Pruebas end-to-end de navegador.

## Decisiones y restricciones

* Se conserva la base técnica original: Node.js, Express, EJS, Sequelize y PostgreSQL.
* No se agregó una capa de servicios para CRUD simple.
* La autenticación usa JWT en cookie `httpOnly`, no sesiones de servidor.
* Las imágenes se guardan en `src/public/uploads/` y no se versionan.
* Los seeders no deben usarse en producción sin revisar los catálogos.
* No hay CSRF, paginación, búsqueda ni recuperación de contraseña todavía.
* La alerta de `npm audit` en producción proviene de `uuid` dentro de Sequelize 6; corregirla implica una actualización mayor del ORM.
* Índices únicos parciales en `reports` para impedir que un usuario reporte dos veces el mismo contenido.
* Los soportes de documentos viven en `storage/supports/`, fuera de `src/public/` y sin versionar. El nombre lo genera el servidor, solo el dueño los descarga y la autorización corre antes de Multer. El filtro valida el tipo MIME declarado, no los bytes del archivo.
* Las notificaciones se crean desde `src/utils/notificationService.js` (`notifyInteraction` y `safeNotify`), llamadas desde `interactionController.js`. Un fallo al notificar se registra en consola y no rompe la acción principal.
* Solo se notifica al autor de la publicación; las acciones sobre contenido propio no generan notificación.
* Me gusta: una sola notificación por (autor, usuario, publicación). Quitar el me gusta no la borra y volver a darlo no la duplica.
* Calificación: solo la primera calificación notifica; cambiar la nota no genera otra.
* `notifications.actor_id` guarda quién hizo la acción (migración `20261129000001`, `SET NULL` si el usuario se elimina).

## Checklist para el equipo entrante

- [X] Leer `README.md`, `docs/DATABASE.md` y este documento.
- [X] Crear `.env` y levantar PostgreSQL.
- [X] Ejecutar migraciones y seeders.
- [X] Ejecutar `npm test` y `npm run lint`.
- [X] Revisar el backlog priorizado.
- [X] Definir la primera funcionalidad y crear una rama desde `refactor/food-community-forum`.
- [X] Agregar pruebas para cada funcionalidad nueva.
- [X] Actualizar `docs/DATABASE.md` si cambia el esquema.
