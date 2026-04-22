
## Panel de gestión de onboardings para admins

Agregar una nueva sección al panel de admin (`/admin`) para visualizar y gestionar todos los onboardings realizados por los clientes.

### Funcionalidades

**Vista principal: Lista de onboardings**
- Tabla con todas las conversaciones (`conversations`) ordenadas por fecha más reciente
- Columnas: Email, Categoría (A/B/C/D/E), Fecha inicio, Última actividad, Nº mensajes, Estado (En progreso / Completado), Opportunity ID
- Filtros: por categoría, por estado (completado/en progreso), por email
- Buscador por email
- Contador total de onboardings

**Detalle de un onboarding (modal o panel lateral)**
- Email del cliente y categoría seleccionada
- Datos de la opportunity asociada (si existe en `allowed_emails`)
- Conversación completa con todos los mensajes (user/assistant) en formato chat
- Botones de acción:
  - **Reenviar al webhook**: dispara manualmente `send-brief` para reenviar la conversación a n8n (útil cuando falla el envío automático)
  - **Descargar conversación** como JSON o TXT
  - **Eliminar conversación** (con confirmación)

**Métricas rápidas (cards arriba)**
- Total de onboardings
- Onboardings completados
- En progreso
- Distribución por categoría

### Estructura técnica

**Navegación dentro de `/admin`**
Convertir el `AdminPanel` actual en un layout con tabs/secciones:
- Tab 1: "Emails autorizados" (lo que ya existe)
- Tab 2: "Onboardings" (nuevo)

**Nuevos componentes**
- `src/components/admin/OnboardingsManager.tsx` — vista principal con tabla y filtros
- `src/components/admin/OnboardingDetailDialog.tsx` — modal con detalle completo + acciones
- Modificar `src/components/admin/AdminPanel.tsx` para agregar tabs (usando `@/components/ui/tabs`)

**Detección de onboarding completado**
Como el estado "completado" no está guardado en la DB, se detectará escaneando el último mensaje del assistant en busca de los mismos patrones que usa `OnboardingWidget.tsx` (`onboarding_completado`, etc.). Para evitar consultas pesadas, se hará en el cliente sobre los mensajes ya cargados.

**Reenvío manual al webhook**
Reutilizar la edge function existente `send-brief` invocándola con `{ email, conversationId }`. No requiere cambios en backend.

**Cruce con `allowed_emails`**
Al abrir el detalle, hacer un `select` adicional a `allowed_emails` por email para mostrar `opportunity_id` y `opportunity_data`.

**Sin cambios de schema** — todas las tablas necesarias ya existen (`conversations`, `messages`, `allowed_emails`).

### Flujo del usuario admin

```text
/admin → login con email admin
       → AdminPanel
            ├── Tab "Emails autorizados"  (existente)
            └── Tab "Onboardings"         (nuevo)
                  ├── Métricas (4 cards)
                  ├── Filtros + buscador
                  ├── Tabla de onboardings
                  └── Click fila → Dialog detalle
                        ├── Info cliente + opportunity
                        ├── Chat completo
                        └── Acciones (reenviar / descargar / eliminar)
```

### Consideración de seguridad
La tabla `conversations` y `messages` ya tienen RLS abierto a `public` para SELECT, así que el admin podrá leerlas sin cambios. Para DELETE de conversaciones será necesario añadir una política RLS que permita borrar (actualmente bloqueado). Se añadirá una migración pequeña para habilitar DELETE en `conversations` y `messages` solo si se confirma que se quiere incluir el botón de eliminar.
