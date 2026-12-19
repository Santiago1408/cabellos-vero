# Backend: desarrollo local

La API se inicia con Java 21, Spring Boot 4.1.1 y PostgreSQL 18.6. Ya incluye migraciones, sesiones persistidas, el comando privado del administrador, autenticación, gestión de empleados, catálogos de cabello, proveedores, compras, ventas, inventario y reportes calculados. La interfaz principal aún utiliza datos de demostración; `/sistema` inicia la integración con datos reales.

## Requisitos locales

- Docker Engine o Docker Desktop con Compose.
- Para compilar o ejecutar fuera de Docker: **JDK 21** (incluye `javac`). El repositorio incluye `mvnw`, así que no hace falta instalar Maven por separado. Tener solo el entorno de ejecución de Java no basta para compilar.

## Iniciar con Docker

Desde `backend/`:

Si tu usuario no tiene acceso al daemon de Docker, antepón `sudo` a los comandos `docker compose` siguientes. No hace falta añadir el usuario al grupo `docker` para trabajar en local.

```bash
cp -n .env.local.example .env.local
```

Si acabas de crear `.env.local`, cambia `DB_PASSWORD` por una contraseña local propia. El archivo está ignorado por Git. Después:

```bash
docker compose --env-file .env.local -f compose.local.yaml up --build -d
docker compose --env-file .env.local -f compose.local.yaml ps
```

La API estará en `http://localhost:8080/actuator/health`. PostgreSQL escucha solo en `127.0.0.1:5432`, por lo que no queda expuesto en la red. Para detener los contenedores sin borrar datos:

```bash
docker compose --env-file .env.local -f compose.local.yaml down
```

El volumen `cabello_postgres_local` conserva la base entre reinicios. Las migraciones Flyway crean las categorías y longitudes actuales, con cero operaciones y cero stock, y preparan las tablas de sesiones, cuentas e historial.

## Base local de pruebas aislada

La configuración `compose.test.yaml` levanta otra base y otra API, separadas de las de desarrollo. Usa PostgreSQL en `127.0.0.1:5433`, la API en `127.0.0.1:8081`, un volumen propio y una cookie de sesión diferente. Ninguno de los comandos siguientes debe incluir `down -v`: eso borraría la base de pruebas.

Desde `backend/`, prepara una sola vez el archivo privado de variables:

```bash
cp -n .env.test.example .env.test
```

Edita `DB_PASSWORD` en `.env.test` y usa una clave local distinta de la de desarrollo. El archivo está ignorado por Git. En esta máquina ya se creó con una clave aleatoria. Para iniciar la base y la API:

```bash
sudo docker compose --env-file .env.test -f compose.test.yaml up --build -d
sudo docker compose --env-file .env.test -f compose.test.yaml ps
curl --silent --show-error http://127.0.0.1:8081/actuator/health/readiness
```

Espera unos segundos si la API aún está arrancando. Flyway crea el esquema y el catálogo, sin operaciones. La respuesta de salud debe ser `{"status":"UP"}`. La cuenta de administrador de desarrollo **no** existe en esta base. Créala en una terminal interactiva, con un usuario y contraseña exclusivos de pruebas:

```bash
sudo docker compose --env-file .env.test -f compose.test.yaml run --rm --no-deps api --spring.main.web-application-type=none --app.admin-command=create
```

Desde la raíz del repositorio, inicia Angular en otra terminal:

```bash
npm run start:test
```

Abre `http://127.0.0.1:4201/sistema`. Ese puerto usa el proxy `src/proxy.test.conf.json`, dirigido a la API de pruebas. `npm start` sigue conectado a la API de desarrollo en el puerto 8080. Para detener los contenedores de pruebas conservando los datos:

```bash
sudo docker compose --env-file .env.test -f compose.test.yaml down
```

Esta base permite practicar los flujos sin afectar la base de desarrollo. Empieza vacía; el administrador puede cargar el stock físico anterior al sistema desde **Inventario → Ver o corregir inventario inicial**. El procedimiento está en [stock-inicial.md](../docs/stock-inicial.md).

## Reiniciar la demo local sin operaciones

Desde una terminal de esta computadora, en la raíz del repositorio:

```bash
bash scripts/reiniciar_demo_local.sh
npm run start:test
```

Abrir `http://127.0.0.1:4201/sistema`. Si Docker requiere privilegios, el primer comando pide la contraseña local de `sudo`. No es la contraseña del administrador de la aplicación.

El reinicio utiliza exclusivamente el socket Docker local, el proyecto `cabello_test`, `backend/compose.test.yaml` y la base `cabello_test`. Construye la API actual, detiene su servicio, guarda un respaldo PostgreSQL con su configuración en `respaldos/demo-local-*`, valida que el archivo se puede leer y aplica las migraciones. Después limpia en una transacción las operaciones, existencias, proveedores, sucursales, cuentas del personal, sesiones e historiales anteriores.

Conserva el administrador y su contraseña, los catálogos y el color. Si no había administrador, permite crearlo de forma interactiva. Reinicia la API en `127.0.0.1:8081` y muestra la comprobación de las cantidades en cero. La limpieza rechaza cualquier nombre de base diferente de `cabello_test`. El entorno de desarrollo de los puertos 4200/8080 y el VPS permanecen independientes.

## Crear el primer administrador

Con la base de datos en marcha, reconstruye la API después de incorporar el código de cuentas:

```bash
docker compose --env-file .env.local -f compose.local.yaml up --build -d
```

Después, ejecuta en una **terminal interactiva**:

```bash
docker compose --env-file .env.local -f compose.local.yaml run --rm --no-deps api --spring.main.web-application-type=none --app.admin-command=create
```

El comando pide el nombre de usuario y la contraseña dos veces; al teclear la contraseña no se muestran caracteres. No pongas la contraseña en argumentos, variables de entorno ni archivos. El nombre de usuario admite letras, números, puntos, guiones y guiones bajos, sin espacios. La contraseña requiere al menos ocho caracteres. El comando falla si ya existe un administrador.

Si se pierde el acceso, el operador con acceso privado al servidor podrá ejecutar el mismo comando cambiando `create` por `recover`. Esto permite elegir un nuevo usuario y contraseña y revoca las sesiones anteriores de esa cuenta. Es un procedimiento excepcional, no una función del panel ni un endpoint HTTP.

## Autenticación de la API

La ruta Angular `/sistema` usa `ApiClient` y `AuthSession` para ingresar con una cuenta real, cambiar una contraseña temporal y consultar Inventario, Proveedores, Compras y Ventas. El administrador puede gestionar catálogos, proveedores, compras y ventas; los empleados tienen acceso de consulta. El resto del frontend sigue en memoria. En desarrollo, `npm start` escucha en `127.0.0.1:4200` y dirige `/api/**` al backend local en `127.0.0.1:8080`, de modo que el navegador mantiene la cookie de sesión en el mismo origen:

1. `GET /api/auth/csrf` abre una sesión y devuelve `headerName` y `token`. El cliente conserva la cookie `SESSION` y envía el token en ese encabezado para cada solicitud que modifica datos.
2. `POST /api/auth/login` recibe JSON con `username` y `password`, más la cookie y el encabezado CSRF. Devuelve el identificador, nombre visible, rol y estado de cambio obligatorio. Al ingresar, cambia el identificador de sesión y descarta el token CSRF anterior; el cliente debe solicitar uno nuevo.
3. `GET /api/auth/me` devuelve la cuenta asociada a la sesión vigente. Para empleados incluye nombre visible, CI, fecha de nacimiento y celular, de solo lectura.
4. `POST /api/auth/logout` requiere el token CSRF actualizado y cierra la sesión.
5. `PUT /api/auth/profile` permite al administrador actualizar su `fullName` visible sin cambiar el `username` de acceso. Guarda el valor anterior y el nuevo en el historial de la cuenta.
6. `POST /api/auth/password` requiere la sesión y el token CSRF actualizado. Recibe `currentPassword` y `newPassword` (mínimo ocho caracteres), mantiene la sesión actual y cierra las demás. El historial registra el evento sin guardar contraseñas ni hashes.

La sesión se guarda en PostgreSQL, vence después de 24 horas sin actividad o 7 días desde el ingreso y su cookie persiste al cerrar el navegador. Cada solicitud protegida vuelve a consultar si la cuenta está activa, cuál es su rol y si su versión de acceso sigue vigente. Tras varios intentos fallidos, el servidor exige esperas progresivas de hasta cinco minutos y responde `429` con `Retry-After` cuando corresponde. En desarrollo local la cookie permite HTTP; en producción exige HTTPS.

## Gestión de empleados

Estas rutas requieren una sesión de **administrador**. Todas las escrituras requieren la cookie de sesión y el encabezado CSRF obtenido en `GET /api/auth/csrf` después del ingreso. El servidor no permite crear ni editar cuentas de administrador por HTTP. Una cuenta desactivada permanece en la base y en el historial.

| Método y ruta | Uso |
| --- | --- |
| `GET /api/employees` | Lista los empleados activos y desactivados; excluye los eliminados y no devuelve contraseñas ni historial. |
| `GET /api/employees/{id}` | Devuelve el empleado y su historial de cambios. |
| `POST /api/employees` | Crea una cuenta. Recibe `username`, `fullName`, `ci`, `birthDate` (`AAAA-MM-DD`), `phone` y `password`. El administrador elige la contraseña inicial (no vacía, hasta 72 bytes UTF-8, sin requisitos de complejidad). Devuelve los datos del empleado sin contraseña; este puede cambiarla después desde su perfil, sin cambio obligatorio al ingresar. |
| `PUT /api/employees/{id}` | Modifica esos cinco datos y exige `reason`. |
| `POST /api/employees/{id}/deactivate` | Desactiva la cuenta, cierra sus sesiones y exige `reason`. |
| `POST /api/employees/{id}/reactivate` | Reactiva la cuenta con su contraseña vigente y exige `reason`. Si ya no conoce su clave, usa también el restablecimiento. |
| `POST /api/employees/{id}/reset-password` | Recibe `password` elegida por el administrador y `reason`, cierra sus sesiones y devuelve el empleado sin contraseña. No exige cambio al ingresar. |
| `POST /api/employees/{id}/delete` | Elimina el acceso y oculta la cuenta; conserva el historial y las operaciones. Recibe `reason`. |

Desactivar, reactivar y eliminar reciben JSON como `{"reason":"Cambio de personal"}`. Restablecer recibe `{"password":"clave elegida","reason":"Solicitud del empleado"}`. La edición envía todos los datos del empleado más `reason`. Los usuarios y CI no se pueden repetir, incluso si la cuenta fue eliminada; las contraseñas nunca aparecen en respuestas ni historiales. Si falta o es inválido el token CSRF, la API responde `403`; si la sesión es de empleado, estas rutas responden `403`.

## Catálogos de cabello

`GET /api/catalog/categories` y `GET /api/catalog/lengths` permiten consultar las categorías y longitudes actuales con cualquier sesión válida. Se puede consultar una opción individual añadiendo `/{code}` o `/{centimeters}`. El administrador puede modificarlas con las siguientes rutas; todas las escrituras requieren el token CSRF:

| Método y ruta | Cuerpo JSON | Resultado |
| --- | --- | --- |
| `POST /api/catalog/categories` | `{"displayName":"Nueva categoría"}` | `201`, devuelve `code` estable y `displayName`. |
| `DELETE /api/catalog/categories/{code}` | Ninguno | `204` si se quitó. |
| `POST /api/catalog/lengths` | `{"centimeters":65}` | `201`, devuelve la longitud. |
| `DELETE /api/catalog/lengths/{centimeters}` | Ninguno | `204` si se quitó. |

No se admiten nombres de categoría repetidos aunque cambien mayúsculas o espacios exteriores, longitudes repetidas ni valores no positivos. Debe quedar al menos una categoría y una longitud. Las futuras tablas de operaciones referenciarán estos catálogos mediante claves foráneas; esas referencias impedirán eliminar opciones ya usadas. Agregar una opción no crea stock ni combinaciones vacías en Inventario.

## Proveedores

Todas las rutas `/api/suppliers` requieren una sesión de administrador. `GET /api/suppliers` lista los proveedores y `GET /api/suppliers/{id}` muestra uno. `GET /api/suppliers/{id}/history` devuelve el historial de creación, ediciones y eventual eliminación; el historial permanece consultable por ID después de eliminar un proveedor sin referencias.

| Método y ruta | Cuerpo JSON | Resultado |
| --- | --- | --- |
| `POST /api/suppliers` | `name`, `phone`, `city`, `address`, `mapsUrl` | `201` y proveedor creado. |
| `PUT /api/suppliers/{id}` | Los mismos campos y `reason` | Proveedor actualizado. |
| `DELETE /api/suppliers/{id}` | `{"reason":"Motivo de la eliminación"}` | `204` si no tiene referencias. |

Solo `name` y `phone` son obligatorios. `city`, `address` y `mapsUrl` pueden enviarse vacíos u omitirse. El enlace, cuando se registra, debe ser HTTPS de Google Maps. Los nombres no pueden repetirse ignorando mayúsculas. La edición y la eliminación exigen un motivo de 1 a 500 caracteres; el historial guarda actor, fecha y valores anteriores/nuevos. Las compras referencian al proveedor por UUID, muestran su nombre vigente e impiden eliminarlo si ya aparece en una compra.

## Compras: registro, edición y recepciones

`GET /api/purchases` y `GET /api/purchases/{id}` permiten consultar compras con una sesión de administrador o empleado. La lista muestra proveedor, fecha, estado de recepción, pesos e importes; el detalle añade líneas, progreso recibido, recepciones con fecha/hora real y de registro e historial. Cada compra registra su valor total, sin pagos separados ni saldo financiero. Las escrituras requieren administrador y token CSRF.

| Método y ruta | Uso |
| --- | --- |
| `POST /api/purchases` | Crea una compra con varias líneas; opcionalmente recibe todo en el mismo registro. |
| `PUT /api/purchases/{id}` | Edita proveedor, fecha y líneas, con motivo e historial; exige la versión actual. |
| `POST /api/purchases/{id}/receipts` | Registra una recepción parcial de una o más líneas y crea los lotes físicos correspondientes. |
| `PUT /api/purchases/{id}/receipts/{receiptId}` | Corrige fecha/hora real y pesos de una recepción, con motivo e historial. |
| `POST /api/purchases/{id}/receipts/{receiptId}/void` | Anula una recepción errónea sin borrar su rastro. |
| `POST /api/purchases/{id}/cancel` | Anula solo el saldo pendiente, con `{"reason":"..."}`; conserva las recepciones y lotes existentes. |

Ejemplo de creación pendiente (UUID reales para `requestKey` y `supplierId`, y códigos del catálogo):

```json
{
  "requestKey": "14e3ac41-ab32-4b85-ac3b-8778b52f1cbf",
  "supplierId": "07d46174-67ce-45c1-99be-78b8e70f79cb",
  "operationDate": "2026-10-14",
  "lines": [
    {"categoryCode": "normal", "lengthCm": 38, "weight": "400.00", "pricePerGram": "13.00"},
    {"categoryCode": "premium", "lengthCm": 60, "weight": "150.00", "pricePerGram": "18.50"}
  ],
  "receiveNow": false
}
```

Para crearla ya confirmada, usa `receiveNow: true` y añade `effectiveAt` con fecha, hora y zona reales, por ejemplo `2026-10-14T16:30:00-04:00`. Para una recepción posterior, envía `requestKey`, `effectiveAt` y `items: [{"lineId":"UUID de la línea","weight":"125.00"}]`. La operación sigue `PENDING` hasta completar todas las líneas; entonces pasa a `CONFIRMED`. Cada línea conserva su precio por gramo y calcula el importe como peso × precio con redondeo `HALF_UP` a dos decimales. Se rechazan pesos y precios con más de dos decimales y recepciones que exceden el pendiente. Repetir una solicitud con la misma clave y el mismo contenido devuelve la compra existente; reutilizar la clave con otros datos responde `409`.

Para editar, lee primero el detalle y envía en `PUT` la `summary.version` como `expectedVersion`, junto con `supplierId`, `operationDate`, todas las `lines` que permanecerán y un `reason` de 1 a 500 caracteres. Cada línea existente lleva su `id`; una línea nueva no lo lleva. También se permiten cambios de categoría, longitud, cantidad y precio, agregar cabellos y quitar líneas ya recibidas o completadas. En líneas completamente recibidas se actualiza el peso físico al nuevo peso; en líneas parciales se conserva lo recibido, limitado al nuevo total. Las líneas nuevas de una compra completada se reciben en su última recepción activa; las de una compra pendiente quedan por recibir. Al reducir se ajustan primero los movimientos más recientes. Se mantienen las fechas y horas reales y de registro de los movimientos conservados; las fechas reales se corrigen desde la recepción. Si otra acción cambió la versión, se responde `409`.

Para corregir una recepción, envía `expectedVersion`, `effectiveAt`, `reason` y `items` con **todas las mismas líneas originales** y sus pesos corregidos. No se cambian las líneas que componen esa recepción; cada peso debe seguir siendo positivo y el total recibido de cada línea no puede superar lo acordado. El momento de registro (`recordedAt`) permanece intacto. La corrección actualiza el lote físico y puede devolver una compra confirmada a pendiente o completar una pendiente. Para anularla, envía `{"expectedVersion": 2, "reason": "Recepción duplicada"}` al endpoint `/void`; el movimiento y sus lotes quedan marcados como anulados, se excluyen del stock efectivo y permanecen en el historial. Si ya hubo entregas de ventas, el sistema recalcula qué lotes las abastecieron según su fecha real. Si la corrección o anulación deja una entrega sin stock físico en ese momento, rechaza el cambio completo con `409`. El costo vigente del lote puede consultarse desde cada entrega para calcular nuevamente los márgenes históricos.

La anulación cancela únicamente el cabello pendiente. Las recepciones ya realizadas permanecen como lotes. Los importes representan el valor de la operación, sin certificar si hubo una entrega de dinero.

## Ventas: reservas y entregas parciales

`GET /api/sales` y `GET /api/sales/{id}` permiten consultar ventas con una sesión de administrador o empleado. `POST /api/sales` registra una venta inmediata con entrega completa; `POST /api/sales/reservations` registra una venta **Pendiente** con varias líneas; `PUT /api/sales/{id}` edita cliente, fecha y líneas con motivo e historial; `POST /api/sales/{id}/deliveries` registra una entrega real parcial o completa; `POST /api/sales/{id}/cancel` anula el saldo pendiente con motivo. Las escrituras requieren administrador y token CSRF. Una reserva no descuenta stock físico; cada entrega sí lo hace.

| Método y ruta | Uso |
| --- | --- |
| `PUT /api/sales/{id}/deliveries/{deliveryId}` | Corrige fecha/hora real y pesos de una entrega, con motivo e historial. |
| `POST /api/sales/{id}/deliveries/{deliveryId}/void` | Anula una entrega errónea si el inventario sigue siendo coherente. |

Ejemplo de reserva:

```json
{
  "requestKey": "9c4a8cbb-2b0d-487a-ac73-7e412f45b769",
  "customerName": "Cliente de ejemplo",
  "operationDate": "2026-10-14",
  "acceptPendingStock": false,
  "lines": [
    {"categoryCode": "normal", "lengthCm": 38, "weight": "200.00", "finalWeight": "210.00", "pricePerGram": "21.00"}
  ]
}
```

`weight` representa los gramos de cabello que se reservan y salen del inventario. `finalWeight` representa los gramos facturables después de agregar las ligas; debe ser igual o mayor que `weight`. El ingreso acordado de la línea es `finalWeight × pricePerGram`, mientras que el costo se obtiene únicamente del cabello consumido de los lotes. Los registros previos a esta corrección mantienen el importe anterior porque la migración iguala inicialmente ambos pesos.

La API agrupa las líneas de la misma categoría y longitud antes de evaluar disponibilidad. Primero considera el stock físico libre y después el cabello pendiente de recibir, restando las reservas existentes. Si alguna línea supera ambos, rechaza toda la venta con `INSUFFICIENT_HAIR` y un desglose de pesos. Si el stock físico libre no alcanza pero el pendiente sí, responde `PENDING_STOCK_CONFIRMATION_REQUIRED`; el administrador debe aceptar ese uso y repetir la solicitud con `acceptPendingStock: true`. `requestKey` evita duplicados por reintentos. Las compras no se pueden reducir, corregir o anular si ello dejaría reservas sin respaldo. La reserva no confirma la venta: seguirá pendiente hasta registrar la entrega real.

Para una venta inmediata, envía los mismos datos a `POST /api/sales`, sustituye `acceptPendingStock` por `effectiveAt` con la fecha, hora y zona de la entrega real (por ejemplo, `2026-10-14T16:30:00-04:00`). Solo usa stock físico libre. La reserva y la entrega se guardan en una misma transacción: si falta cabello o falla la asignación de lotes, se rechaza la venta completa y no queda una operación pendiente a medias. Una solicitud repetida con el mismo `requestKey` y los mismos datos devuelve la venta creada; si se reutiliza con otros datos, responde `409`.

Para registrar una entrega, envía un UUID único en `requestKey`, la fecha y hora **reales** en `effectiveAt` con zona horaria, y `items` con `lineId`, `weight` (cabello) y `finalWeight` (peso con ligas) por cada línea entregada. Por ejemplo:

```json
{
  "requestKey": "9bd81dac-70b5-4568-b06e-dc9cad2f688f",
  "effectiveAt": "2026-10-14T16:30:00-04:00",
  "items": [{"lineId": "UUID de la línea", "weight": "100.00", "finalWeight": "105.00"}]
}
```

La entrega descuenta solo `weight` del stock. Su ingreso es `finalWeight × pricePerGram`; cada entrega parcial lleva sus dos pesos y no puede dejar menos peso final pendiente que cabello pendiente. La entrega no puede exceder lo pendiente ni el stock físico. Además, el stock debe haber existido en la fecha real indicada. El detalle muestra cuánto se entregó, cuánto falta, cuándo se entregó y registró cada movimiento, y de cuáles lotes salió el cabello. La venta pasa a `CONFIRMED` solo cuando se entregan todas las líneas. El mismo `requestKey` evita registrar dos veces un reintento.

Para corregir una entrega, envía `expectedVersion`, `effectiveAt`, `reason` y `items` con **todas las mismas líneas originales** y sus pesos corregidos. Cada peso debe seguir siendo positivo; ninguna línea puede superar la cantidad acordada. Para anularla, envía `{"expectedVersion": 2, "reason": "Entrega duplicada"}` al endpoint `/void`. La hora de registro original se conserva. Ambos cambios recalculan los lotes consumidos por todas las entregas afectadas según sus fechas reales y vuelven a comprobar las reservas. Si alguna entrega histórica queda sin stock, se rechaza todo con `409`. La corrección puede devolver una venta confirmada a pendiente o completar una pendiente; el detalle conserva el movimiento anulado y sus valores anteriores.

Para editar una venta, envía la `summary.version` como `expectedVersion`, los datos completos, todas las líneas que permanecerán y `reason` de 1 a 500 caracteres. Las líneas existentes llevan su `id`; las nuevas no. Se pueden corregir cliente, fecha de operación, categoría, longitud, pesos de cabello y con ligas, precios, agregar líneas y quitar líneas incluso en ventas completadas. Las líneas entregadas por completo se ajustan al nuevo total; en las parciales se conserva la entrega hasta donde permita el nuevo acuerdo. Los gramos con ligas se ajustan junto al cabello sin dejar pesos imposibles. Las líneas nuevas de una venta completada usan su última entrega activa; las de una reserva quedan pendientes. Una edición mantiene las fechas reales originales; para corregirlas se utiliza el detalle de la entrega. La anulación libera solo el cabello pendiente. La lista y el detalle muestran `agreedTotal` y `deliveredValue`, sin pagos, cobros ni saldos financieros.

## Inventario

Estas rutas son de solo lectura y requieren una sesión de administrador:

| Método y ruta | Uso |
| --- | --- |
| `GET /api/inventory` | Una fila por categoría y longitud con compras o lotes de apertura registrados. |
| `GET /api/inventory/{categoryCode}/{lengthCm}` | Stock y movimientos físicos del tipo seleccionado. |
| `GET /api/inventory/pending-purchases` | Líneas de compras todavía por recibir. |
| `GET /api/inventory/reserved-sales` | Líneas de ventas todavía reservadas. |

Cada fila indica `physicalStock`, `pendingPurchase` y `reservedSale` en gramos. También desglosa cuánto de la reserva se cubre con cabello físico (`reservedFromPhysical`) y cuánto con compras pendientes (`reservedFromPending`), además de `freePhysical` y `freePending`. Una combinación nueva aparece cuando se registra una compra o un lote de apertura de ese tipo; agregarla solo al catálogo no crea una fila de stock vacío.

El detalle muestra la apertura como `OPENING`, las recepciones activas como `PURCHASE` y las entregas activas como `SALE`, ordenadas por fecha y hora reales. Cada movimiento incluye operación, origen o cliente, peso de cabello con signo, precio por gramo, importe y saldo físico acumulado. Las salidas muestran además el peso final facturado con ligas. Las entradas incluyen el lote y su peso restante. Los importes de movimientos parciales reparten los centavos del total de su línea sin duplicarlos. Los movimientos anulados se consultan desde el detalle y el historial de su compra o venta, pues no forman parte del stock efectivo. Inventario no ofrece endpoints para modificar cantidades directamente.

### Apertura de inventario

Solo el administrador puede usar `GET /api/inventory/opening`, `POST /api/inventory/opening/preview`, `POST /api/inventory/opening` y `PUT /api/inventory/opening`. La apertura se crea **una vez y antes de la primera compra o venta**. La fecha y hora de corte se indican con zona horaria; cada lote lleva categoría, longitud, `weight`, `costPerGram`, `costEstimated`, `order` (orden de antigüedad), `originDate` opcional y `note` opcional. Los pesos y costos admiten dos decimales. La vista previa devuelve lotes, peso y valor total; luego el administrador confirma la carga en Inventario. Las ventas consumen estos lotes según el orden registrado, y su costo contribuye al margen bruto. Su valor inicial no figura como compra del periodo.

El detalle de apertura devuelve `header.version`, lotes con peso inicial y restante e historial. `PUT` acepta los lotes completos (con `id` para los existentes), `expectedVersion` y un motivo de 3 a 500 caracteres. Puede agregar, reordenar, corregir o quitar lotes. Recalcula consumos y márgenes; rechaza la corrección completa con `409` si deja entregas o reservas sin respaldo. La fecha de corte también puede corregirse; debe continuar siendo anterior a todas las operaciones y movimientos registrados. Cada corrección conserva el valor anterior, el nuevo y su motivo en el historial. La interfaz muestra el historial como información secundaria.

## Apariencia

`GET /api/theme` devuelve el color principal incluso antes de iniciar sesión para aplicarlo en la pantalla de acceso. Solo el administrador puede cambiarlo con `PUT /api/theme` y `{ "primaryColor": "#171717" }`. Se guarda en PostgreSQL y forma parte del respaldo CSV desde la versión 6. Se aceptan colores hexadecimales oscuros que mantengan el contraste de los textos blancos.

## Reportes

`GET /api/reports/overview`, `GET /api/reports/results`, `GET /api/reports/top-products` y `GET /api/reports/top-categories` son consultas exclusivas del administrador. No incluyen deudas independientes ni usan fechas o importes de pagos para reconocer resultados.

`/overview` devuelve el valor acumulado de cabello recibido, ingresos de entregas, costo del cabello vendido, margen bruto, valor del stock al costo y número de ventas con al menos una entrega. `/top-products` devuelve los tipos más vendidos con peso, ingresos, costo, margen y stock físico; `/top-categories` agrupa las ventas por calidad. Ambas listas admiten `limit` entre 1 y 20; el valor predeterminado es 5.

La apertura cuenta en el valor del stock y en el costo de las ventas que la consumen. No cuenta como compra recibida en `overview` ni en los resultados periódicos.

`/results` admite `period=days|weeks|months`, `asOf=AAAA-MM-DD` y `count`. Sin parámetros muestra los seis meses hasta el actual; `days` muestra 30 días y `weeks` 12 semanas. Las semanas empiezan el lunes. Cada fila devuelve inicio y fin exclusivo del periodo, compras recibidas, ingresos por entregas, costo y margen bruto. Los periodos sin movimientos figuran con cero. `asOf` no puede ser futuro y `count` tiene límites para evitar respuestas excesivas.

Los importes de recepciones y entregas parciales se calculan como diferencias entre el valor acumulado anterior y el nuevo de cada línea, redondeado a dos decimales. El costo de cada lote recibido se distribuye entre sus entregas de la misma forma. Así los centavos de las entregas más el valor restante del lote suman su valor de compra, incluso después de corregir fechas, pesos o precios. El margen bruto es ingresos por entregas menos costo del cabello entregado; no incluye otros gastos.

## Deudas independientes

`/api/debts` está disponible solo para el administrador. Las deudas registran movimientos de efectivo ajenos a compras y ventas, y no alteran inventario ni reportes de margen. `kind` es `RECEIVABLE` (por cobrar) o `PAYABLE` (por pagar). El estado se calcula al consultar: `PAID` si el saldo es cero, `OVERDUE` si pasó el vencimiento, `PARTIAL` si tiene abonos vigentes o `PENDING` en los demás casos.

| Ruta | Acción |
| --- | --- |
| `GET /api/debts` | Lista con importe, pagado, saldo y estado. |
| `GET /api/debts/{id}` | Detalle con abonos vigentes y anulados e historial de cambios. |
| `POST /api/debts` | Crea una deuda con `requestKey`, `party`, `phone`, `kind`, `total`, `openedOn`, `dueOn` y `notes`. |
| `PUT /api/debts/{id}` | Edita datos con `expectedVersion` y `reason`. |
| `POST /api/debts/{id}/payments` | Registra un abono con `requestKey`, `paidOn`, `amount` y `note`. |
| `PUT /api/debts/{id}/payments/{paymentId}` | Corrige un abono con `expectedVersion` y `reason`. |
| `POST /api/debts/{id}/payments/{paymentId}/void` | Anula un abono con `expectedVersion` y `reason`. |

Los importes admiten hasta dos decimales. La fecha del abono va desde el registro de la deuda hasta hoy. La suma de abonos vigentes nunca puede superar el total; al editar la deuda tampoco se puede reducir el total por debajo de lo ya pagado ni mover la fecha de registro después de cualquier abono histórico. Las claves `requestKey` hacen idempotentes las creaciones. Los cambios, correcciones y anulaciones conservan valor anterior, valor nuevo, usuario y motivo. Un abono anulado deja de contar en el saldo y sigue visible en el detalle.

## Respaldo integral

Las rutas `/api/backups/**` son exclusivas del administrador. `GET /api/backups/settings` devuelve `intervalDays`, `lastConfirmedAt`, `pendingExportAt`, `nextReminderAt` y `due`. `PUT /api/backups/settings` acepta `{ "intervalDays": 7 }`, entre 1 y 365. `POST /api/backups/export` descarga el CSV integral y deja pendiente la confirmación; `POST /api/backups/confirm` registra que el administrador comprobó que el archivo quedó guardado. El sistema no puede comprobar por sí mismo si el archivo sigue en la computadora.

La exportación toma una instantánea coherente de PostgreSQL. Usa UTF-8 con BOM, punto y coma y las columnas `Tipo de registro`, `Identificador`, `Datos completos JSON`. El manifiesto tiene versión 8, fecha, zona horaria y cantidad de filas de cada tabla. Incluye cuentas sin credenciales, catálogo, proveedores, apertura de inventario, operaciones, recepciones, entregas, lotes, asignaciones de costo, deudas, configuración, color principal e historiales. Excluye hashes de contraseña, metadatos de acceso y sesiones. La restauración también admite las versiones 3 a 7 anteriores; los respaldos sin peso final de venta reciben el mismo valor que el peso de cabello y los respaldos sin color reciben el predeterminado. La versión 2 del archivo generado por el prototipo usa otra estructura y no se importa automáticamente.

### Restauración

El administrador prepara una restauración en cuatro pasos. Los archivos se envían como `multipart/form-data` en el campo `file` (máximo 50 MB):

1. `POST /api/backups/restore/preview`: recibe el CSV, valida formato, versión, recuentos, columnas, referencias y saldos mediante una importación de ensayo dentro de una transacción que se revierte. Devuelve `preparationId`, fecha de caducidad (dos horas), cantidades y advertencia. Los datos vigentes quedan intactos.
2. `POST /api/backups/restore/{preparationId}/pre-backup`: descarga una copia integral del estado actual. La preparación queda asociada a la huella de ese estado.
3. `POST /api/backups/restore/{preparationId}/confirm-pre-backup`: el administrador confirma que guardó la copia previa en su computadora.
4. `POST /api/backups/restore/{preparationId}`: envía otra vez el mismo archivo y el campo de formulario `confirmation=RESTAURAR`. Si el estado actual cambió desde la copia previa, rechaza la solicitud y exige repetir el proceso. Si coincide, bloquea las tablas del negocio y las reemplaza en una transacción. Un error revierte todo.

La restauración conserva las credenciales, la obligación vigente de cambiar contraseña y la versión de sesión de las cuentas con el mismo identificador. Una cuenta previamente desactivada continúa desactivada. Una cuenta eliminada permanece eliminada si vuelve a aparecer en la copia; tampoco se restaura su asignación activa a una sucursal. Una cuenta nueva del archivo recibe una contraseña aleatoria desconocida: el administrador puede restablecer la de un empleado; si el administrador es nuevo, se recupera mediante el comando privado `recover`. No se cierran sesiones por la restauración; cada solicitud vuelve a comprobar la cuenta. Las restauraciones completadas quedan en `restore_event`, fuera de los datos de negocio exportados.

La vista previa y el reemplazo toman bloqueos exclusivos breves sobre las tablas del negocio; otras lecturas o escrituras pueden esperar mientras terminan. [PostgreSQL garantiza la reversión de `TRUNCATE` dentro de una transacción](https://www.postgresql.org/docs/18/sql-truncate.html). La Configuración de `/sistema` ya consume estos endpoints; las rutas de demostración siguen usando `DemoStore`.

## Qué sigue

La interfaz `/sistema` ya incluye Inicio, Inventario, Proveedores, Compras, Ventas, Reportes, Deudas, Empleados y Configuración conectados a PostgreSQL. Antes de sustituir las rutas de demostración, revisar los flujos completos con datos locales y ajustar los detalles de presentación que surjan.

## Cambios posteriores a v0

Los empleados solo consultan Compras, Ventas y su perfil; Inventario y Reportes requieren administrador también en la API. Las cuentas nuevas usan la contraseña elegida por el administrador sin cambio obligatorio. El restablecimiento también usa una contraseña escrita por el administrador, sin cambio obligatorio. No se modifican las contraseñas ni el estado de cambio obligatorio de las cuentas existentes.

## Sucursales: cabezas y movimientos de dinero

El módulo usa la misma API y base de datos de La Magia del Cabello, con tablas `branch*` propias. Sus existencias y resultados se consultan desde **Sucursales**, separados del inventario por gramos y de los reportes de la tienda principal. El administrador conserva acceso a todas las sucursales; `BRANCH_OWNER` accede exclusivamente a su sucursal y a su perfil. Los empleados no acceden a este módulo.

### Primer uso

1. Ingresar como administrador y abrir **Sucursales → Nuevo dueño**. Elegir usuario y contraseña inicial. No se exige cambio obligatorio; el dueño puede cambiarla desde Configuración.
2. Crear la sucursal y usar **Cambiar dueño** para asignarla. Cada sucursal admite un dueño actual y cada dueño una sucursal. Una sucursal sin asignación puede conservar datos, pero no admite nuevas ventas.
3. Desde **Registrar dinero**, registrar el aporte de capital y, cuando se entreguen, los anticipos. Solo el administrador puede registrar estas entradas.
4. El dueño entra directamente en **Mi sucursal**. Registra cada cabeza con identificación, peso y total pagado. Las compras se pagan completas y las ventas se cobran completas al registrarlas.
5. Para vender, seleccionar las cabezas o mezclas y el peso de cada porción. La interfaz calcula el precio por gramo a partir del total introducido. El backend decide el costo y rechaza una venta por debajo de ese costo. No existen precios preestablecidos por categoría o longitud.
6. Los gastos, retiros, devoluciones de anticipos y entregas de utilidad se registran al mover realmente el dinero. Solo el administrador registra devoluciones de anticipos y entregas de utilidad; no existe un paso adicional de confirmación. El dueño solo registra gastos y retiros de su propia utilidad.

### Reglas de dinero y costo

- `cash`: dinero registrado en la sucursal, considerando todos los métodos de cobro; no es un conteo físico de billetes.
- `capital`: suma de los aportes permanentes registrados por el administrador. No incluye anticipos ni utilidades.
- `advance`: anticipos entregados menos devoluciones reales registradas; no se amortiza automáticamente al vender.
- `adminDue`: utilidad generada para el administrador menos entregas registradas.
- `ownerDue`: utilidad generada para los dueños menos retiros reales registrados.
- `operatingCash = cash - adminDue - ownerDue`: dinero disponible para comprar, pagar gastos o devolver anticipos. Las utilidades pendientes se reservan; no se permite gastar esas cantidades por error.
- `stockCost` y `stockWeight`: costo y peso del cabello disponible, incluyendo mezclas.

Cada venta genera `utilidad = total cobrado - costo de las porciones vendidas`. El costo recuperado vuelve a quedar disponible para comprar. Los gastos no disminuyen el reparto. La mitad para el administrador se trunca a centavos y el centavo indivisible, si existe, queda para el dueño; ambas partes suman exactamente la utilidad. Una venta al costo es válida y deja utilidad cero.

Las porciones consumen costo proporcional al peso disponible en ese momento. La última porción recibe todo el costo residual, evitando perder centavos al dividir muchas veces una cabeza. Una mezcla conserva sus componentes y costos: no crea ingresos ni nuevas compras. Se accede desde la acción secundaria **Mezclar cabezas o porciones** en Inventario de cabezas.

Los gastos financiados por un anticipo reducen el dinero disponible, sin reducir la utilidad repartible. Devolver ese anticipo es otra salida de dinero que reduce el saldo del anticipo. El sistema rechaza saldos negativos y movimientos que dejen sin respaldo utilidades pendientes. No hay cálculo de utilidad neta después de gastos.

### Personal, correcciones e historial

Las asignaciones de dueño tienen fechas de inicio y fin. Reasignar una sucursal cierra las sesiones de los dueños involucrados y retira el acceso anterior. Las ventas conservan al dueño asignado al registrarlas; sus utilidades pendientes no se transfieren a la siguiente persona. El administrador puede registrar retiros a favor de un dueño anterior, seleccionándolo por nombre y saldo.

Las operaciones usan fecha y responsable del servidor y claves de solicitud para evitar duplicados en reintentos. Se bloquea la sucursal durante las escrituras, de forma que dos ventas o compras concurrentes no puedan consumir el mismo stock o dinero.

Las correcciones se realizan por **anulación con motivo y nueva operación**. Solo el administrador puede anular. Se conserva el original y su historial; las anulaciones de dinero generan un movimiento inverso. Si ya se utilizó el cabello o se repartió la utilidad, es necesario revertir primero los movimientos dependientes. Una mezcla puede anularse si todo su cabello sigue disponible, recuperando las porciones de origen. Una sucursal desactivada conserva sus datos y se vuelve de solo lectura para operaciones comerciales; el administrador puede reactivarla.

Una venta a la tienda principal se registra como venta cobrada en la sucursal. La compra correspondiente se registra por el procedimiento habitual de la tienda principal, usando un proveedor que identifique a la sucursal y una referencia común en los detalles. No se transfiere stock directamente ni se crea automáticamente esa segunda operación. Los reportes principales no suman automáticamente las ventas de sucursales: la participación del administrador está identificada en el módulo para evitar interpretar toda la venta como ingreso propio.

### API

Las rutas de escritura usan la cookie de sesión y CSRF habituales. No se aceptan decisiones de sucursal, rol o responsable del navegador como prueba de autorización.

| Método y ruta | Uso |
| --- | --- |
| `GET /api/branches` | Sucursales y saldos permitidos para la cuenta. |
| `POST /api/branches` | Crear sucursal: `{name}` (administrador). |
| `PUT /api/branches/{id}` | Modificar `{name, active, reason}` (administrador). |
| `POST /api/branches/{id}/owner` | Asignar o retirar dueño: `{ownerId, reason}` (administrador). |
| `GET /api/branch-owners` | Usuarios dueños y su asignación actual (administrador). |
| `POST /api/branch-owners` | Crear `{username, fullName, phone, password}` (administrador). |
| `PUT /api/branch-owners/{id}` | Editar `{username, fullName, phone, active, reason}` (administrador). |
| `POST /api/branch-owners/{id}/password` | Asignar `{password, reason}` y cerrar sesiones (administrador). |
| `GET /api/branches/{id}` | Sucursal, saldos, cabezas, últimas 100 ventas, dinero e historial. |
| `GET /api/branches/{id}/sales?offset=100` | Página de hasta 100 ventas, incluidas las anuladas. |
| `POST /api/branches/{id}/purchases` | Compra `{requestKey, label, seller, weight, amount, note}`. |
| `POST /api/branches/{id}/sales` | Venta `{requestKey, items:[{lotId,weight}], amount, method, customer, note}`. |
| `POST /api/branches/{id}/mixes` | Mezcla `{requestKey, label, items:[{lotId,weight}], note}`. |
| `POST /api/branches/{id}/cash` | Dinero `{requestKey, kind, amount, ownerId, note}`. |
| `POST /api/branches/{id}/reverse` | Anular `{requestKey, kind, id, reason}` (administrador). |
| `GET /api/branches/{id}/report?from=2026-11-01&to=2026-11-30` | Resumen general solo para administrador. Sin fechas incluye todos los registros; con ambas fechas aplica el filtro inclusivo de Bolivia. |

`requestKey` es un UUID nuevo por operación, conservado al reintentar la misma solicitud. Los pesos se expresan en gramos y los importes en bolivianos, positivos y con hasta dos decimales. `method` acepta `CASH`, `QR`, `TRANSFER`, `OTHER`. `kind` para dinero acepta `CAPITAL`, `ADVANCE` (solo administrador), `EXPENSE`, `OWNER_WITHDRAWAL`; `ADVANCE_RETURN` y `ADMIN_PROFIT` son exclusivos del administrador. El dueño solo puede retirar su propia utilidad; el administrador debe especificar `ownerId`. Para anular se usan los tipos `PURCHASE`, `SALE`, `MIX` o `CASH`.

### Migración, copias y comprobaciones

La migración V23 amplía los roles y crea las tablas del módulo. No convierte las operaciones de la tienda principal en operaciones de sucursales. Antes de desplegar, guardar un respaldo completo de PostgreSQL y el CSV actual.

Los respaldos integrales nuevos usan **versión 8** e incluyen sucursales, asignaciones, cabezas, mezclas, ventas, dinero e historiales. Se validan referencias, inventario, costos, repartos, reversiones y saldos al restaurar. Las versiones 3 a 7 siguen siendo legibles; como en toda restauración integral, una copia antigua reemplaza el estado completo y elimina los datos de sucursales que no existían en ella. Se debe revisar la vista previa y guardar la copia previa antes de confirmar.

Pruebas: `./mvnw test` inicia PostgreSQL temporal local mediante Embedded Postgres, aplica las migraciones y comprueba compras, ventas parciales, mezclas, dinero, cambios de dueño, concurrencia, permisos y restauración. La dependencia de PostgreSQL embebido es exclusiva de pruebas. En entornos que solo tengan Java 21 sin `ct.sym`, se puede comprobar con `./mvnw -Dmaven.compiler.release= -Dmaven.compiler.source=21 -Dmaven.compiler.target=21 test`; para producción y CI se utiliza un JDK completo.

Los dueños no reciben el historial de auditoría ni pueden consultar reportes. La vista de reportes del administrador carga inicialmente todos los datos y admite filtros opcionales de fechas.


## Eliminar cuentas y asignar contraseñas

El administrador define la contraseña inicial y la de restablecimiento de empleados y dueños de sucursal. Se admite una contraseña no vacía de hasta 72 bytes UTF-8, sin requisitos de complejidad. El cambio posterior desde el perfil sigue disponible; no es obligatorio al ingresar. Restablecer cierra las sesiones anteriores. Nunca se devuelven ni se auditan contraseñas.

Empleados: abrir el detalle para restablecer o eliminar con motivo. Dueños: usar los botones **Contraseña** o **Eliminar** de Sucursales. Las rutas `POST /api/branch-owners/{id}/password` (`password`, `reason`) y `POST /api/branch-owners/{id}/delete` (`reason`) son exclusivas del administrador.

La eliminación usa `app_user.deleted_at`, desactiva la cuenta y revoca sus sesiones. Se oculta del listado y no se puede reactivar, editar, reasignar ni restablecer desde el panel. Se mantienen su identidad, compras, ventas, auditoría y saldos. El nombre de usuario y el CI siguen reservados. Eliminar un dueño finaliza su asignación; la sucursal permanece y puede recibir otro dueño. El administrador puede registrar el retiro de la utilidad pendiente del dueño anterior.

Los respaldos CSV v8 incluyen la marca de eliminación. Las copias v3–v7 siguen siendo compatibles. Restaurar una copia anterior a una eliminación no vuelve a habilitar esa cuenta ni su asignación. El reinicio completo de producción es un procedimiento independiente: borra los datos, incluidas las cuentas, y requiere crear de nuevo al administrador.


## Compras y ventas sin pagos separados

Compras y Ventas registran únicamente sus importes. Sus estados representan recepción o entrega del cabello: **Recibida / Por recibir** y **Entregada / Por entregar**. Las rutas de pagos y cobros `/api/purchases/{id}/payments/**` y `/api/sales/{id}/payments/**` fueron retiradas. Deudas y los movimientos de dinero de sucursales conservan su funcionamiento independiente. Las migraciones antiguas y sus tablas de pagos se mantienen para la compatibilidad de respaldos; no se utilizan en los flujos actuales. El CSV integral conserva el formato v8.

Todas las correcciones requieren administrador en la API, CSRF, versión vigente y motivo obligatorio; guardan usuario, fecha y valores anteriores y nuevos, incluidas recepciones y entregas afectadas. La edición del acuerdo, los movimientos físicos, las asignaciones de lotes y la auditoría se ejecutan en una transacción. Si hay un error, se revierte todo.

Las ediciones reconstruyen el consumo de cabello según las fechas reales. Una compra antigua se puede reducir o cambiar de tipo si las ventas todavía pueden abastecerse con otros lotes que ya existían en la fecha de entrega. Una compra posterior nunca cubre una venta anterior. Un descuadre informa el tipo de cabello, gramos faltantes, cliente y fecha de la venta afectada. También se rechazan cambios que dejen reservas pendientes sin respaldo. Los reportes reflejan los importes y costos corregidos.

Pruebas locales: reconstruir la API con `sudo docker compose -p cabello_test --env-file backend/.env.test -f backend/compose.test.yaml up --build -d`, ejecutar `npm run start:test` y abrir `http://127.0.0.1:4201/sistema`. Crear una compra recibida de 100 g, vender 60 g y corregir la compra a 80 g: debe permitirlo y dejar 20 g. Corregirla a 50 g sin otro lote anterior que la respalde debe mostrar un descuadre y conservar el registro original. Probar categoría, longitud, precios, agregar/quitar cabellos, motivo vacío y una cuenta de empleado. No se requiere vaciar la base ni crear migraciones adicionales para probar estos cambios.


## Tarifa por kilo y colores de sucursales

Las ventas de sucursal reciben `pricePerKg` (Bs./kg, positivo, hasta dos decimales), en lugar de un importe manual. La API calcula `amount = round(sum(items.weight) * pricePerKg / 1000, 2)` con redondeo HALF_UP. El peso sigue ingresándose en gramos. Cada venta aplica una tarifa al cabello seleccionado; si hay tarifas diferentes se registran ventas separadas. La tarifa se conserva en la venta y su historial. Se mantiene la prohibición de vender con pérdida y el reparto de utilidad al 50 %. Ejemplo: 250 g a Bs. 12.000/kg producen Bs. 3.000.

El administrador puede crear una sucursal con `name` y `color`, o editar nombre, estado y color con motivo obligatorio. La paleta tiene diez opciones: azul, verde, rojo, morado, rosa, naranja, mostaza, turquesa, índigo y gris. Se puede cambiar el color aunque la sucursal esté desactivada o tenga movimientos. El dueño ve el color asignado en su sucursal.

La migración V25 asigna azul a las sucursales anteriores y conserva los importes de las ventas existentes, cuya tarifa acordada no se conoce. Los respaldos nuevos utilizan v9; siguen admitiéndose v3–v8. En las copias anteriores se completa el color azul y las ventas conservan su importe, sin inventar una tarifa acordada.
