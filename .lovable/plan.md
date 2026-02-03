
# Plan: Agregar opción "Ecommerce 2" en el Panel de Admin

## Resumen
Se creará una nueva opción de onboarding llamada "Ecommerce 2" que funcionará igual que la "Rama A" (Marca Personal), utilizando OpenAI directamente en lugar de enviar al webhook externo. Esta opción usará el prompt de Ecommerce que proporcionaste.

## Arquitectura Actual
- **Rama A (Marca Personal)**: Usa Edge Function `rama-a-chat` con OpenAI
- **Ramas B, C, D, E**: Envían datos al webhook de n8n
- **Contexto/Memoria**: Sistema stateless - el historial completo se envía en cada request

## Cambios a Implementar

### 1. Nueva Edge Function: `ecommerce-chat`
Crear `supabase/functions/ecommerce-chat/index.ts` con:
- Estructura idéntica a `rama-a-chat`
- El SYSTEM_PROMPT específico para Ecommerce (4 bloques con todas las preguntas)
- Lógica de retry con backoff exponencial (como ya existe en rama-a-chat)
- Modelo `gpt-4o-mini` para evitar rate limits
- Limpieza de metadatos JSON de las respuestas

### 2. Actualizar OnboardingWidget.tsx
Agregar nueva opción de tipo de negocio y lógica de enrutamiento:

```text
businessTypes array:
+ { id: 'ecommerce-2', letter: 'F', label: 'Ecommerce 2', description: 'Productos físicos online (IA)', icon: ShoppingBag }

Nuevas funciones:
+ isEcommerce2(categoria): Detecta si es "F) Ecommerce 2"
+ sendToEcommerce2(allMessages): Llama a la Edge Function ecommerce-chat

Modificar handleSelectBusinessType y handleSend:
- Si isRamaA() -> sendToRamaA()
- Si isEcommerce2() -> sendToEcommerce2()
- Si no -> sendToWebhook()
```

### 3. Actualizar supabase/config.toml
Agregar configuración para la nueva función:
```toml
[functions.ecommerce-chat]
verify_jwt = false
```

## Flujo de Datos

```text
Usuario selecciona "Ecommerce 2"
         |
         v
OnboardingWidget detecta categoria "F) Ecommerce 2"
         |
         v
sendToEcommerce2() invoca Edge Function ecommerce-chat
         |
         v
Edge Function:
  1. Recibe historial completo de mensajes
  2. Construye payload con SYSTEM_PROMPT de Ecommerce
  3. Llama a OpenAI (gpt-4o-mini) con retry logic
  4. Limpia metadatos JSON de la respuesta
  5. Retorna solo el texto conversacional
         |
         v
OnboardingWidget guarda respuesta en Supabase y la muestra
```

## Detalles Técnicos

### Edge Function ecommerce-chat
- **Modelo**: gpt-4o-mini (200k TPM vs 30k TPM de gpt-4o)
- **Max tokens**: 1000
- **Temperature**: 0.7
- **Retry logic**: 3 intentos con backoff exponencial
- **Regex limpieza**: Elimina bloques de metadatos que empiezan con `extracted_data`

### Manejo de Memoria
Igual que Rama A:
- Los mensajes se almacenan en tabla `messages` de Supabase
- El historial completo se envía en cada request para mantener contexto
- La categoría se guarda en la tabla `conversations`

### Secretos Necesarios
- `OPENAI_API_KEY`: Ya configurado (se reutiliza el mismo de Rama A)

## Archivos a Modificar/Crear

| Archivo | Acción |
|---------|--------|
| `supabase/functions/ecommerce-chat/index.ts` | CREAR - Nueva Edge Function |
| `src/components/OnboardingWidget.tsx` | MODIFICAR - Agregar opción y routing |
| `supabase/config.toml` | MODIFICAR - Agregar configuración de función |

## Testing
Después de implementar:
1. Acceder al onboarding y seleccionar "Ecommerce 2"
2. Verificar que la IA inicia con la primera pregunta del Bloque 1
3. Responder preguntas y confirmar que avanza secuencialmente
4. Verificar que los mensajes se guardan en Supabase
5. Verificar que las otras ramas (B, C, D, E + Ecommerce original) siguen funcionando con webhook
