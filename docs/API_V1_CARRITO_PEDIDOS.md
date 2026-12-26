# API v1: carrito y pedidos (Etapa 0 de AcuStock)

Diciembre 2026. Lo usa AcuStock (Productos vendidos → «Comprar en NODO») y, más adelante, el agente de compras. Solo para **The Gamer Shop** (la misma organización habilitada que `orders:read`, `TgsAccessService`).

## Permisos y clave

| Permiso | Qué deja hacer |
|---|---|
| `cart:write` | `GET/POST/PATCH/DELETE /v1/carrito` |
| `orders:write` | `POST /v1/pedidos/cotizar` y `POST /v1/pedidos` |
| `orders:read` | (ya existía) `GET /v1/pedidos`, webhooks `pedido.*` y `factura.*` |

- Son independientes: AcuStock puede tener una key con `cart:write` para todos y otra con `orders:write` que solo use `tgs_admin`.
- La key con `cart:write` u `orders:write` **compra en nombre de una persona** (`ApiClient.actingUserId`): quien le dio esos permisos, que tiene que ser el **dueño** del comercio. Por eso los pedidos salen sin aprobación (el dueño tiene `orders.confirm`). Un administrador puede editar la key (nombre, IPs, config) pero no sumarle esos permisos.
- En cada llamada se verifica que esa persona siga activa y siga siendo dueña; si no, `403 acting_user_invalid`.
- Se crea desde NODO → Configuración → API (logueado como el dueño), tildando los permisos. El secret se ve una sola vez.

## Carrito

Es el **carrito compartido del local**, el mismo que se ve en la web (OrgCart). Lo que agrega la API aparece al instante en las PCs abiertas, a nombre del dueño. La API solo toca la parte principal de cada distribuidor (canal online, sin esquemas).

- `GET /v1/carrito` → `{ data: { distribuidores: [{ distribuidor: { clave, nombre }, lineas: [...], unidades, subtotal_al_agregar, subtotal_hoy, moneda }], actualizado } }`.
  Cada línea: `id` (= id de la oferta, `off_…`), `codigo`, `nombre`, `marca`, `sku`, `part_number`, `ean`, `cantidad`, `costo_al_agregar` y `costo_hoy` (neto unitario en USD, sin IVA), `iva_porcentaje`, `stock_hoy`, `disponible`, `referencias[]` (`id`, `referencia`, `solicitado_por`, `cantidad`, `precio_visto`, `costo_al_agregar`, `agregado`) y `sin_referencia` (unidades cargadas desde la web).
- `POST /v1/carrito/items` con `{ oferta | distribuidor + codigo, cantidad, referencia?, solicitado_por?, precio_visto? }` y header opcional `Idempotency-Key`. Suma a la línea del producto (o la crea) y guarda la referencia. Repetir la misma clave no suma: devuelve `meta.repetido: true`. `meta.ya_estaba_en_carrito` avisa si el producto ya estaba.
- `PATCH /v1/carrito/items/{id}` `{ cantidad }`: con el id de la **línea** (`off_…`) cambia el total; con el id de una **referencia** (uuid) cambia solo sus unidades (0 la saca).
- `DELETE /v1/carrito/items/{id}`: línea entera (con sus referencias) o solo una referencia.
- Si alguien baja la cantidad en la web, las referencias se reparten de la más vieja a la más nueva y las últimas quedan con menos.
- Tope: 30 cambios por minuto por key (además del límite general).

`referencia` es texto libre (hasta 120). Formato propuesto para AcuStock: `acu:vi:<id del renglón de venta>` o `acu:sol:<id de la solicitud>`. `solicitado_por`: usuario de AcuStock (hasta 80).

## Cotizar

`POST /v1/pedidos/cotizar` `{ distribuidor, opciones? }` → re-cotiza en vivo contra el portal con las líneas principales de ese distribuidor (mismo camino que «Ver precio de hoy» al aprobar un retenido). Devuelve:

- `cotizacion`: firma de productos y cantidades (`cot_…`). Hay que mandarla al confirmar.
- `renglones` (`codigo`, `nombre`, `cantidad`, `precio_unitario`, `subtotal`), `subtotal`, `total`, `moneda`, `problemas`.
- `pedidos_recientes`: pedidos del mismo distribuidor de las últimas 6 h, con los productos repetidos (para no pedir dos veces).
- `detalle_distribuidor`: la respuesta del distribuidor como la ve la web (depósitos, formas de pago, direcciones, envío). De ahí salen las `opciones`.

Ojo: en Elit y New Bytes el carrito del portal es de la cuenta y «manda NODO»: cotizar lo deja igual al de NODO (lo agregado a mano en el portal se puede borrar), como en la web.

## Confirmar

`POST /v1/pedidos` con header **`Idempotency-Key`** (obligatorio, 8 a 120 caracteres: letras, números y `: _ - .`) y body `{ distribuidor, cotizacion, opciones, notas? }`.

- Si el carrito cambió desde la cotización: `409 cart_changed` con `details.cotizacion_actual`. Hay que volver a cotizar.
- NODO guarda el pedido **antes** de mandarlo al portal, con la clave. Repetir la misma clave devuelve el resultado guardado (`200`, `meta.repetido: true`) y **no lo vuelve a mandar**, aunque haya fallado. Para reintentar hace falta una clave nueva (acción explícita de una persona).
- Respuesta: `201` (enviado o fallido), `202` si el portal sigue trabajando después de 25 s (el envío sigue solo; consultar con la misma clave o `GET /v1/pedidos/{id}`). Body: `{ data: { id, idempotency_key, distribuidor, estado, numero_pedido_distribuidor, total, error, renglones, creado, pedido }, meta: { repetido } }`. `estado`: `enviando`, `enviado`, `fallido`, `pendiente_aprobacion`, `rechazado`. `renglones` = `[{ codigo, cantidad, referencia, solicitado_por }]`. `pedido` = el pedido como en `GET /v1/pedidos/{id}` si la key tiene `orders:read`.
- Al salir el pedido, NODO saca esos productos del carrito y consume las referencias. Si falla, el carrito y las referencias quedan como estaban.
- `GET /v1/pedidos` y los webhooks `pedido.*` traen ahora `origen` (`api` | `nodo`), `idempotency_key` y, en cada renglón, `referencias: [{ referencia, solicitado_por, cantidad }]`.

### `opciones` por distribuidor

Son los mismos campos que manda la pantalla de checkout de la web (se validan con sus DTOs; un campo de más es `400`).

| Distribuidor | Para confirmar | Opcionales |
|---|---|---|
| `ELIT` | `warehouse` (número de depósito) | `shippingMethod`, `saleCondition`, `shippingAddress`, `dropPortalCodes` |
| `NEW_BYTES` | `delivery` (`pickup` \| `shipping`), `medioDePagoId` | `addressId`, `medioDeEnvioId`, `notes`, `dropShipping`, `dropShippingClientName`, `dropShippingClientEmail`, `dropPortalCodes` |
| `INVID` | `addressId`, `paymentOption` (`-1`, `67`, `69`, `107`) — también para cotizar | `deliveryOption`, `expresoId`, `notes`, `payerName`, `payerEmail`, `dropPortalCodes` |
| `AIR` | `sucursal`, `vendedor`, `pago` (`01`–`04`), `entrega` (`01`–`04`; `05` no) | `transporte`, `notes`, `dropPortalCodes` |
| `NEW_TREE` | — | `deliveryAddress`, `notes` |
| `SOLUTION_BOX` | — | `paymentCondition`, `deliveryType` |
| `GRUPO_NUCLEO` | — | `customerSale`, `customer`, `notes` |
| `DISTECNA` | — | `paymentTermId`, `deliveryAddressId`, `notes` |
| `POLYTECH` | — | `shippingService` (`delivery` \| `pickup`), `addressId`, `courierId`, `paymentMethod`, `notes` |

Masnet, Microglobal, PC Arts y las listas no se confirman por la API (`422 provider_not_orderable`): son pedidos offline.

## Límites (reglas de los distribuidores)

- Una cotización y una confirmación por distribuidor cada 20 s por comercio (`429 too_soon`, con `Retry-After`). Se frena antes de llegar al portal.
- NODO no reintenta nunca una cotización ni un envío, ni cambia de IP.
- Cotizar y confirmar son siempre una acción explícita de una persona: AcuStock no debe llamarlos en segundo plano ni en bucle.

## Buscar el producto de NODO: `GET /v1/products/match`

Con `catalog:read` (cualquier key con lectura de catálogo). Recibe lo que AcuStock sabe del producto y devuelve los `prd_…` más parecidos, mejor primero.

Parámetros (al menos uno): `nombre`, `marca`, `ean`, `part_number`, `codigos` (`DISTRIBUIDOR:código` separados por coma, ej. `ELIT:18636,NEW_BYTES:108613`), `acustock_id` (id del producto en AcuStock) y `limite` (1 a 10, 3 por defecto).

Respuesta: `{ data: [{ producto, puntaje, motivo, motivos: [{ motivo, detalle, puntaje }] }], meta }`. `producto` es igual que en `GET /v1/products/{id}`, con sus ofertas. `meta.fichaAcuStock` dice si NODO tiene vinculada la ficha de ese `acustock_id` (`null` si no se mandó).

| Señal (`motivo`) | Puntaje |
|---|---|
| `ficha_acustock`: NODO ya vinculó una ficha de ese producto de AcuStock (el cruce de la importación diaria de fichas, por código de distribuidor) | 98 |
| `codigo_distribuidor`: mismo código en ese distribuidor (contra su código, SKU o part number) | 95 |
| `ean`: mismo EAN (solo dígitos, sin ceros adelante) | 92 |
| `part_number_marca`: mismo código de fábrica (sin espacios ni separadores) y misma marca | 85 |
| `part_number`: mismo código de fábrica, marca distinta o sin marca | 60 |
| `nombre`: palabras en común (las que tienen números pesan doble; +5 si coincide la marca) | 25 a 55 |

El producto se queda con su mejor señal y suma 2 por cada señal más (tope 100). Regla práctica: 90 o más es el mismo producto; entre 60 y 89, revisar; por nombre solo (55 como máximo), siempre confirmar a mano.

## Errores nuevos

`acting_user_invalid` (403), `orders_unavailable` (403), `idempotency_key_required` (400), `cart_changed` (409), `order_in_progress` (409: otro pedido del mismo distribuidor todavía se está mandando), `provider_not_orderable` (422), `too_soon` (429).

## Implementación

- `apps/api/src/catalog-api/commerce/`: `cart-lines.ts` (puro), `v1-cart.service.ts`, `v1-checkout.service.ts`, `checkout-input.ts` (DTOs por distribuidor), `acting-context.service.ts`, `write-limits.ts`. Controladores en `catalog-api/v1/v1-commerce.controller.ts`.
- Reusa `CartService.mutateOrgCart` (candado, autor y aviso en vivo), `OrderApprovalService.hold` y `OrdersService.previewDraft` / `sendDraft` (el envío de la aprobación).
- Datos: `ApiClient.actingUserId`, `ApiCartRef`, `ProviderOrder.apiClientId` / `apiIdempotencyKey` (único por comercio) / `apiLineRefs`. Migración `20261226120000_api_v1_cart_orders`.
- Tests: `commerce.spec.ts` y `commerce.integration.spec.ts` (Postgres real con `INTEGRATION_DB`, portales simulados).
