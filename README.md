# Flujo — tus finanzas personales en cualquier dispositivo

Flujo es una aplicación web (PWA) que reemplaza un libro de Excel de finanzas personales: conserva **todas las hojas con sus fórmulas vivas**
y añade pantallas pensadas para el día a día (registrar un movimiento bancario, ver el resumen, buscar). Funciona en Windows, Mac, Linux,
Android y iPhone/iPad desde el navegador, se puede **instalar como aplicación** y **trabaja sin internet**.

No necesita Excel, Microsoft 365 ni ningún plan de pago: la app es gratuita (GitHub Pages) y tus datos viven en **un repositorio privado de tu propia cuenta de GitHub**.

## Cómo se usa

| Pantalla | Para qué sirve |
|---|---|
| **Resumen** | Saldos de tus cuentas, **inversiones (total y total por banco, con sus vencimientos)**, provisiones, variación contra el mes anterior y gráfico de patrimonio. El botón **«Cerrar mes»** hace el cierre completo de CONSOL (ver abajo). |
| **Movimientos** | Elige una cuenta, mira sus últimos movimientos y agrega uno nuevo (la app escribe en la primera fila libre sin romper fórmulas). |
| **Anotar** (el botón +) | Lista de tus hojas (cuentas y tarjetas): eliges una y **se abre esa hoja en la primera fila libre**, lista para escribir el movimiento. Es la misma lista que sale al pulsar «+ Movimiento». |
| **Hojas** | Las hojas de tu libro, con las mismas fórmulas: edita celdas, copia y pega, rellena hacia abajo, deshaz. |
| **Archivo por mes** (dentro de Hojas) | Una copia de TODAS tus hojas tal como estaban al cerrar cada mes (con los valores que veías, sin fórmulas). Se consulta en solo lectura, con selector de hoja y botón para descargar el Excel. «Guardar el estado de hoy» crea la copia del mes a mano; al cerrar el mes se guarda sola. Se guarda en el dispositivo y se sube a `archivo/AAAA-MM.json.gz` de tu repositorio privado, así la ves también desde el celular. Si un mismo mes tiene dos versiones distintas (la de este dispositivo y otra en GitHub), la app no pisa ninguna: puedes verlas y elegir cuál conservar, y un reemplazo hecho sin conexión tampoco pisa lo que otro dispositivo haya cambiado mientras tanto. Los archivos no van dentro del respaldo (.json): ya están en GitHub. |
| **Ingresos y egresos** (botón del Resumen) | Lo que entró y salió en un mes en tus bancos y tarjetas, **agrupado por rubro**, con los movimientos de cada rubro, flechas para ir de un mes a otro y **«Descargar Excel»** (hojas Resumen y Detalle). Sale sola al terminar «Cerrar mes». |
| **Buscar** | Busca un texto o valor en todas las hojas a la vez. |
| **Ajustes** | Sincronización con GitHub, **código de conexión** para enlazar otro dispositivo, exportar a Excel (.xlsx), respaldo (.json), tema claro/oscuro, instalar la app. |

Al instalar la app (Android, Windows, Mac), mantener pulsado o hacer clic derecho en su ícono ofrece atajos: *Anotar un movimiento* (abre la lista de hojas) y *Ver el resumen*.

### Cerrar el mes

En el Resumen, **«Cerrar mes»** hace lo que hacías a mano en CONSOL: guarda el archivo del mes (copia de todas las hojas), fija como valores la columna del mes que se cierra, abre la columna del mes siguiente, pasa «Mes anterior» al mes cerrado (bancos y patrimonio), actualiza la fecha de CONSOL y prepara la fila de resumen de la lista de ingresos. **Al cerrar diciembre abre el año nuevo** como los anteriores: archiva el año como valores, reinicia el bloque del año, corre el comparativo de diciembres y crea el resumen del año nuevo.

Al terminar sale el **resumen de ingresos y egresos del mes por rubro** (ver abajo, v26).

Antes de escribir nada muestra una **vista previa** en lenguaje sencillo, con avisos y la lista celda por celda (antes → después). Es una sola operación: si algo no cuadra no se cambia nada, y después puedes usar **«Deshacer»** (también desde el Resumen, aunque hayas cerrado la app). Se puede cerrar cualquier día del mes; si todavía no termina, la vista previa lo avisa y pide confirmar.

### Si el navegador borra los datos de la app

Tus datos siguen en GitHub. Al conectar, la app ofrece guardar el token en el administrador de contraseñas del navegador; si después los datos desaparecen, al abrir la app se reconecta sola (o con el botón «Usar el token guardado en el navegador») y baja todo de GitHub. Conectar por primera vez ya trae los datos en un solo paso.

**Cerrar Flujo** (menú lateral y Ajustes → Este dispositivo) guarda y sube lo pendiente y cierra la ventana (si no pudo guardar en este dispositivo, avisa y NO cierra). La app se abre en una sola ventana: en un mismo navegador solo puede haber una ventana o pestaña de Flujo a la vez; si abres una segunda, avisa y espera a que cierres la otra (así una ventana vieja no pisa lo que guardó la nueva, por ejemplo un cierre de mes).

**Fórmulas como en Excel:** un `+` o `-` al principio empieza una fórmula (`+H2050+E2051`); mientras la escribes, un clic en otra celda (o una flecha) inserta su dirección, arrastrar inserta un rango y Mayús+clic lo extiende. Otro clic seguido cambia la celda apuntada.

**Conexión siempre a la vista:** si el dispositivo no está conectado a GitHub (o GitHub ya no acepta el token), sale un aviso rojo arriba con «Conectar ahora». Para reconectar sin crear otro token, pega tu código de conexión; si de verdad hace falta uno nuevo, Ajustes trae «Crear un token nuevo en GitHub», que abre el formulario ya lleno (solo falta elegir el repositorio flujo-datos).

**Funciones en español:** escribe las fórmulas como en tu Excel en español: `=SUMAR.SI(C:C;A5;D:D)`, `=SI(A1>0;"sí";"no")`, `=BUSCARV(A1;B:C;2;FALSO)`, `=REDONDEAR(A1*1,15;2)`; sirven `;` o `,` entre argumentos, mayúsculas o minúsculas, y los nombres en inglés también. Al editar una celda la fórmula se muestra en español con `;`. Por dentro se guarda en inglés (`=SUMIF(C:C,A5,D:D)`, el mismo formato del archivo de Excel), así que la exportación a Excel y todas las demás fórmulas no cambian. Se traducen unas 200 funciones (`js/formula-es.js`); una que no esté en la tabla se escribe tal cual.

**Negrita y colores (para conciliar):** en la barra de la hoja, «N» (o Ctrl+B) pone o quita negrita, «A ▾» cambia el color de la letra, el cuadro amarillo ▾ el relleno y «Sin color» los quita; el formato de número se conserva. Todo se guarda y se sincroniza, y «Deshacer» (Ctrl+Z) lo revierte en orden. En el celular la barra se abre con el botón de herramientas.

**Formatos al anotar:** lo que tecleas en una celda sin formato toma el formato de la celda de arriba en esa columna (como Excel): las fechas quedan como fechas del estilo de la columna y los montos como dólares con centavos. Se guarda el valor completo; solo cambia cómo se muestra.

En una hoja: toca una celda para seleccionarla, vuelve a tocar (o doble clic / F2) para editar. `Ctrl+Z` deshace, `Ctrl+D` rellena hacia abajo,
el cuadrito azul de la esquina de la selección arrastra fórmulas, y la barra inferior muestra suma y promedio de lo seleccionado.

## Puesta en marcha (una sola vez)

1. **Datos privados.** Crea (o deja que el script cree) un repositorio **privado** en tu GitHub, por ejemplo `flujo-datos`, con los archivos generados por `tools/convert.py`.
2. **App pública.** Publica este repositorio en GitHub Pages (Settings → Pages → rama `main`, carpeta raíz). Queda en `https://TU-USUARIO.github.io/flujo-app/`.
3. **Token de acceso** (uno por dispositivo, se guarda solo en ese dispositivo):
   GitHub → *Settings* → *Developer settings* → *Personal access tokens* → *Fine-grained tokens* → *Generate new token* →
   *Repository access: Only select repositories* → `flujo-datos` → *Permissions → Repository permissions → Contents: Read and write* → generar y copiar.
4. Abre la app → **Ajustes → Sincronización**, escribe tu usuario, el repositorio (`flujo-datos`) y pega el token → *Probar conexión* → *Descargar todo desde GitHub*.

Atajo: abre la app con `?owner=TU-USUARIO&repo=flujo-datos` al final de la dirección y esos campos ya vienen rellenos (el token nunca va en el enlace).

### Usar la app en otro dispositivo (celular, otro computador)

El token solo se crea **una vez**. Los demás dispositivos se enlazan con un **código de conexión**, sin volver a entrar a GitHub:

1. En un dispositivo que ya está conectado: **Ajustes → Usar en otro dispositivo → Crear código de conexión**. La pantalla muestra una *clave* de 12 letras y números y un *código* largo.
2. Envíate el **código** (WhatsApp a ti mismo, correo…) con «Copiar código», «Copiar enlace» o «Compartir». La **clave no se envía**: se lee de la pantalla.
3. En el dispositivo nuevo abre la app (la misma dirección) → **Ya tengo un código de conexión** → pega el código, escribe la clave y pulsa **Conectar este dispositivo**. La app te muestra a qué cuenta se va a conectar y pide confirmar antes de seguir.
4. Listo: se descargan tus datos y ya puedes anotar movimientos. Con el enlace («Copiar enlace») el código llega relleno y solo escribes la clave.

El código está cifrado (AES-256-GCM, clave derivada con PBKDF2 de 600 000 rondas): sin la clave no sirve. Para cortar el acceso de un dispositivo, borra el token en GitHub.

Después, cada cambio se guarda en el dispositivo y se sube a GitHub a los pocos segundos; en tus otros dispositivos se baja al abrir la app.
Si editas lo mismo en dos dispositivos a la vez, la app te muestra el conflicto y tú eliges qué versión conservar. Como cada cambio es un *commit*, el historial de GitHub sirve de copia de seguridad.

## Privacidad

* El código de la app es público; **tus datos no**: están en el repositorio privado y en el almacenamiento del navegador de tus dispositivos.
* El token solo se guarda en tu dispositivo y solo se envía a `api.github.com`. El código de conexión viaja cifrado y la clave nunca viaja con él; ninguno de los dos se guarda en el dispositivo.
* Al convertir el Excel, los números de tarjeta de crédito se enmascaran (quedan solo los últimos 4 dígitos).

## Para desarrolladores

```bash
python -m http.server 8765          # sirve la carpeta; abre http://localhost:8765/
python tools/convert.py "Flujo.xlsx" --out data --catalog tools/catalog.private.json    # Excel -> data/
python tools/publish.py data --owner USUARIO --repo flujo-datos --dry-run               # simula la publicación
python tools/drop_sheets.py --data COPIA_DE_LOS_DATOS --catalog tools/catalog.private.json --dry-run   # quita hojas que no se usan
```

`data/` (local, ignorada por git) trae la conversión del libro con solo las hojas que usa la app; son también los datos de prueba de `test/`. Si en una conversión nueva del Excel no quieres todas las hojas, `tools/drop_sheets.py` las quita de una **copia** de
los datos —las hojas con `"hide": true` en el catálogo privado, o las que indiques con `--name`— y convierte en valores fijos las pocas fórmulas que dependían de ellas;
esa copia es la que se sube al repositorio privado. Al abrir la app, cada dispositivo suelta las hojas que `meta.json` ya no lista.

* `js/engine.js` — modelo de hojas y motor de cálculo (HyperFormula) con compatibilidad Excel: `SUMIF` con rangos de distinto tamaño, `VALUE("300,00")`, año bisiesto de 1900, comparaciones con acento. Carga diferida de las hojas "finales".
* `js/grid.js` — cuadrícula virtualizada tipo hoja de cálculo (teclado, ratón, táctil, portapapeles, relleno, deshacer).
* `js/suggest.js` — sugerencias al escribir (lo ya usado en la columna o el campo), para la hoja y los formularios.
* `js/format.js` — formatos de número de Excel (SSF) y conversión de lo que se teclea.
* `js/store.js`, `js/sync-github.js`, `js/settings-ui.js` — almacenamiento local (IndexedDB), sincronización con GitHub y su pantalla de ajustes.
* `js/pairing.js` — código de conexión para enlazar dispositivos (PBKDF2-SHA256 + AES-256-GCM con WebCrypto; formato documentado en el encabezado del archivo).
* `tools/` — `convert.py` (Excel → datos), `drop_sheets.py` (quitar hojas), `publish.py` (publicar app y datos), `make_icons.py`.
* `js/ledger.js`, `js/dashboard.js`, `js/quick.js` — movimientos bancarios, resumen y capturas rápidas.
* `js/invest.js` — tarjeta «Inversiones» del Resumen: lee las pólizas de la hoja de pólizas y suma el total invertido y el total por banco (con los ahorros a plazo aparte y la explicación de por qué el patrimonio cuenta menos).
* `js/close.js` — cierre de mes completo de CONSOL (sin interfaz): `planClose` (calcula y valida sin escribir), `applyClose` (escribe en una sola tanda y verifica; si algo falla restaura todo) y `undoClose`; descubre los bloques anuales y los resúmenes por su estructura, así que sirve también para 2027 en adelante. Pruebas: `test/close-test.html`.
* `js/recover.js` — guarda y recupera el token con el administrador de contraseñas del navegador (Credential Management API) y arma el diagnóstico de almacenamiento. Pruebas: `test/recover-test.html`.
* `js/archive.js` — archivo mensual: congela las hojas como valores, las comprime (gzip), las guarda en IndexedDB y las sube a `archivo/` del repositorio privado; trae la pantalla de lista y el visor de solo lectura (`css/archive.css`). Pruebas: `test/archive-test.html`.
* `js/export.js` — exportación a `.xlsx` y respaldo `.json`. `js/pwa.js` + `sw.js` — instalación y modo sin conexión.
* `test/` — páginas de prueba que se abren en el navegador (`test/verify.html` compara el motor con los valores calculados por Excel: 28 901 de 28 908 fórmulas iguales, 99,98 %).

### Diferencias conocidas con Excel
Cinco celdas antiguas de la hoja de tarjetas de consumo (por ejemplo, una resta entre un texto «9-12» que Excel interpreta como fecha) no coinciden con el valor que Excel había guardado.
Una fórmula de `SUMIF` cuyo rango ampliado generaba una referencia circular se recorta al tamaño de su rango de suma (mismo resultado numérico).

## Licencia

GPL-3.0 (ver `LICENSE`). Incluye [HyperFormula](https://hyperformula.handsontable.com/) (GPL-3.0), [SSF](https://github.com/SheetJS/ssf) y [SheetJS Community](https://sheetjs.com/) (Apache-2.0); sus licencias están en `vendor/`.

## Celdas de la fórmula encendidas (v20)
Al editar una celda con fórmula (doble clic, F2, Enter o en la barra de fórmulas), cada celda o rango de **esta hoja**
que usa la fórmula se enciende con un recuadro de color (como Excel). Se actualiza al escribir y se apaga al terminar.
Las referencias a otras hojas no se marcan.

## Clave única para los otros dispositivos (v22)

En el computador donde Flujo ya está conectado: **Ajustes → «Clave única para tus otros dispositivos»**, escribe tu clave
dos veces y pulsa «Crear acceso con mi clave». Se descarga `acceso.json`: la conexión con GitHub cifrada con esa clave
(PBKDF2-SHA256 de 2 000 000 rondas + AES-256-GCM, formato «FLUJO2.…» en `js/pairing.js`). Ese archivo se publica junto
con la app (`tools/publish.py` lo incluye y comprueba que tenga exactamente la forma esperada y que nada lleve un token en
claro). Desde entonces, en el iPhone, el iPad o cualquier otro dispositivo, la pantalla de primer uso pide **solo la clave**:
la abre, prueba la conexión, la guarda en el dispositivo y baja los datos. No importan mayúsculas, tildes ni espacios.

- La clave nunca sale del dispositivo donde se escribe; `acceso.json` es público, por eso se exige una clave larga
  (mínimo 12 caracteres; mejor una frase de 3 o 4 palabras que no tenga que ver con la persona).
- Si el token de GitHub vence o se cambia, hay que crear la clave única de nuevo y volver a publicar `acceso.json`.
- El código de conexión de siempre sigue disponible («¿Tienes un código de conexión? Úsalo aquí»).
- Pruebas: `_e2e/clave_unica_e2e.py` (32) y `_e2e/ios_reabrir_e2e.py` (10: conectar en la app del ícono, cerrar y abrir).

- v23: si el dispositivo ya tiene la conexión guardada pero no datos (se cerró la app en plena primera descarga), al abrir
  termina de bajar todo sin volver a pedir la clave (`resumeDownload` en js/app.js).
- v24: en el celular (≤ 640 px) la fila de la hoja muestra siempre ↶ Deshacer, ↷ Rehacer, Negrita, color de letra, relleno y
  «Sin color»; el resto de herramientas sigue detrás de «⋯» (`_e2e/movil_herramientas_e2e.py`, 17).
- v25 (revisión): la clave nueva exige 3 palabras y 16 letras (o 20 seguidas) y rechaza palabras típicas; la puntuación de iOS
  (’ “ ” —) cuenta como la simple y los accesos ya creados siguen abriendo; sin señal se ofrece «Reintentar»; acceso.json no
  pasa por la caché del service worker; Ajustes avisa si cambiaste el token después de crear la clave y que **crear otra
  clave no anula la anterior** (los accesos viejos quedan en el historial público: para cortar el acceso hay que cambiar el
  token en GitHub). `tools/publish.py --update` se detiene si el sitio tiene acceso.json y la carpeta no (`--quitar-acceso`
  para apagarla a propósito) y revisa en bytes que ningún archivo lleve un token en claro.
- Ojo: todas las apps de `<usuario>.github.io` comparten el mismo origen (almacenamiento del navegador y llavero). Para
  aislar Flujo del todo convendría servirla desde un dominio propio o una cuenta de GitHub dedicada.

## Aviso de pólizas y resumen por rubro (v26)
- **Aviso de pólizas**: al abrir la app (y si queda abierta y vuelve a primer plano otro día), si una póliza de la hoja de
  pólizas vence en **5 días o menos** o ya venció, sale una ventana con cada póliza (banco · destino, monto, «Vence dd/mm/aaaa
  (en N días)») y el total, con «Entendido» y «Renovar póliza». Usa la misma lista que el formulario «Renovar póliza»
  (`listPolicies`); al renovarla el aviso desaparece solo (`duePolicies` / `showDueAlert` en js/invest.js).
- **Ingresos y egresos del mes** (js/rubros.js, `summarizeMonth`): cuentas bancarias (concepto = descripción), tarjeta de
  consumos (rubro = columna B; si C es un número es la cuota de una compra diferida) y la hoja de tarjeta + cuenta de ahorros
  (la cuenta se lee como un banco; la zona de la tarjeta no tiene fechas: los consumos de un mes son los anotados después del
  pago del mes anterior y hasta el pago de ese mes, ubicando los pagos por monto en la cuenta; lo anotado después del pago va
  al mes siguiente). El mes de cada fila (`assignMonths`; también fechas escritas como texto: «nov26», «mzo-27»): **en los
  bancos manda la fecha que escribiste** (v28: si cambias la fecha de un movimiento, pasa a ese mes) y, si está anotado entre
  movimientos de otro mes, sale en «Para revisar» en los dos meses; solo un año mal tipeado (2025 por 2026), una fecha a más
  de 2 meses del bloque o una fila sin fecha cuentan en el mes del bloque donde están. En la tarjeta de consumos cuenta el corte
  donde está la fila (las cuotas copiadas conservan el mes de compra). Así ninguna fila cae en dos meses. Un ajuste grande de la tarjeta
  (columna E, más de $10) va a «Ajustes de la tarjeta» y no deforma el rubro de la fila.
  **No suman** (para no contar dos veces): pagos de tarjeta desde un banco, dinero entre tus cuentas (palabras como «de bol»,
  «a produb» o el mismo monto que sale de una y entra en otra) y pólizas. Comisiones pequeñas pegadas a un egreso van a
  «Comisiones bancarias». Pantalla `#/rubros/AAAA-MM`; ventana automática al cerrar el mes; Excel con hojas Resumen y Detalle.
- El aviso de pólizas espera si al abrir hay otra ventana (por ejemplo, el atajo «Anotar») y se revisa también cada 5 minutos
  y al volver el foco, por si la app queda abierta de un día para otro.
- La tabla «Por cuenta y tarjeta» termina con una fila **Total** (suma de ingresos, egresos y lo que no suma; ingresos y egresos
  coinciden con los totales de arriba) y va también en la hoja Resumen del Excel (v29). En el celular las 4 columnas caben sin deslizar.
- Pruebas: `test/rubros-test.html` (167 con 8 meses de datos reales: `?data=` apunta a una copia local; incluye casos de
  `assignMonths`) y `_e2e/rubros_e2e.py` (41: aviso al abrir con el reloj en 03/12, pantalla, cierre de noviembre con la
  ventana y el Excel, celular y pantalla ancha). `close-test.html` y `dashboard-test.html` montan el Resumen con
  `closeSummary: false` (no abren la ventana del resumen al cerrar).

## Sin conflictos falsos al sincronizar (v58)

Si la app se cerraba (o el celular la pasaba a segundo plano) justo después de subir un cambio a GitHub, al volver a abrirla podía mostrar «Hay 1 hoja(s) en conflicto» aunque nadie más hubiera tocado esa hoja. Lo mismo pasaba si GitHub respondía con una lista de archivos de hace unos segundos.

Ahora cada dispositivo recuerda las últimas versiones que él mismo subió de cada hoja. Si lo que hay en GitHub es una de esas versiones, ya no es un conflicto: lo de este dispositivo es más reciente y se sube normalmente. Los conflictos de verdad (cambios hechos en otro dispositivo) se siguen detectando igual y nunca se pisa nada sin que elijas.

## Ver el mes anterior completo (v57)

- Nuevo botón «Mes anterior» en el Resumen: abre la copia completa del mes anterior (todas las hojas, tal como quedaron al cerrarlo), en modo solo lectura y con la opción de descargarla en Excel.
- Si ese mes no tiene copia (se guarda sola al tocar «Cerrar mes»), lo explica y ofrece los meses que sí la tienen.

## Deshacer y rehacer varios pasos · Cerrar mes y Cerrar año (v56)

- Nuevo botón con un reloj en la barra de arriba: «Deshacer y rehacer». Guarda los últimos 20 cambios (cada guardado es un paso), aunque se cierre la app. Se puede deshacer uno o varios pasos y volver a rehacerlos. Al deshacer, la app se recarga para mostrar las hojas como estaban.
- Si una hoja cambió después de ese paso (otro dispositivo o un respaldo), avisa antes de pisarla.
- En el Resumen hay dos botones: «Cerrar mes» y «Cerrar año». «Cerrar año» es el cierre de diciembre (fija el año y abre el siguiente); en otro mes explica cuántos meses faltan.
- Se pueden deshacer los últimos 5 cierres, uno tras otro: deshecho uno, se ofrece deshacer el anterior.

## Renovar póliza más directo (v55)

- Al tocar «Renovar póliza» en el aviso de vencimiento, el formulario se abre con esa póliza ya elegida y la pantalla baja sola hasta los datos de la renovación.
- Los campos salen en este orden: días de la nueva póliza, nuevo vencimiento (se calcula solo al escribir los días: inicio + días), tasa de renovación y monto. La fecha de inicio va al final y por omisión es el día en que vence la póliza actual.
- Al guardar se escriben en la misma fila de la tabla de pólizas el monto, la tasa, el inicio y los días; el vencimiento y los intereses son fórmulas de la fila y se recalculan.
- Al elegir otra póliza de la lista, los campos quedan a la vista.

## Arreglos de las sugerencias (v54)

- **Doble clic o doble toque en una sugerencia:** el segundo clic ya no cae en la celda que queda debajo de la lista. Antes
  la abría, y lo que se escribía después cambiaba otra fila.
- **Copiar, pegar y rellenar (Ctrl+D) una celda de texto** que la hoja guarda como texto (por ejemplo «Verdadero» o un número
  con ceros a la izquierda): la copia sigue siendo texto. Antes quedaba como la fórmula ="…".
- **Deshacer y rehacer** (Ctrl+Z, Ctrl+Y) devuelven también qué celdas son texto. Antes, al deshacer algo escrito, pegado,
  rellenado, borrado o movido encima de un texto como «0012345678», volvía como la fórmula ="0012345678"; y una fórmula pisada por
  un texto podía volver marcada como texto.
- **Volver a escribir lo mismo:** si una celda tiene como texto algo que escrito sería una fecha o un número (por ejemplo
  «nov-26» o «45.30», que vinieron así del Excel) y lo escribes otra vez igual, ahora queda como fecha o número. Antes no
  cambiaba, porque era lo mismo. Si de verdad es lo mismo, no se agrega un paso a Deshacer.
- **Mover la hoja hacia los lados con la lista abierta:** la lista se esconde cuando ya casi no se ve la celda y no se sale
  de la parte visible de la hoja. Antes podía quedar encima de los números de fila o del menú de la izquierda, y un clic ahí
  escribía en la celda escondida.
- **Celular acostado:** si el campo queda detrás de la barra de Guardar, la lista se esconde, y vuelve cuando el campo se ve.
  Antes quedaba encima de otros botones, y un toque escribía en el campo tapado.
- **Lista hacia arriba** en computadoras con barras de desplazamiento visibles: ya no queda separada de la celda.
- **Lectores de pantalla:** mientras la lista está escondida, el campo ya no la anuncia como abierta.
- **Formularios:**
  - Enter o Tab con una sugerencia marcada la escriben y pasan al campo siguiente, como Enter sin la lista. Antes Enter se
    quedaba en el campo, y Tab caía en un botón de opciones («Detalle» / «Saldo diferido») y lo que se escribía después se
    perdía. Mayús+Tab la escribe y vuelve al control anterior. Con un toque se sigue en el mismo campo.
  - Los botones de opciones y la lista de pólizas no pierden el foco al usarlos con Espacio o Enter: el siguiente Tab sigue
    desde ahí (antes volvía al principio del formulario).
  - Cuenta de ahorros: si marcaste «También registrar este pago en la tarjeta» y luego cambias el concepto y ya no dice
    «pago», la casilla se va y tampoco se registra el pago en la tarjeta. Antes se registraba aunque la casilla no se viera.
- **Clic justo después de elegir una sugerencia:** un clic o toque en otro campo o celda en el medio segundo siguiente ya
  funciona. La protección contra el doble clic cubre solo el lugar donde se eligió; antes bloqueaba cualquier clic y lo
  escrito después iba al campo anterior. Un arrastre que empieza lejos de ese lugar tampoco se queda pegado.
- **Tab después de elegir** deja marcado el contenido del campo siguiente, como un Tab normal: lo que escribas lo reemplaza.
  Antes se agregaba a lo que ya había.
- **Formularios en portátiles de pantalla baja:** al pasar al campo siguiente con Enter o Tab, el campo queda entero arriba de
  la barra de Guardar y su lista sale. La página ya no queda más alta que la ventana: el menú de la izquierda se desplaza
  solo y la barra de Guardar se ve completa.
- **Hoja:**
  - Rehacer (Ctrl+Y) después de deshacer un cortar y pegar deja los textos como textos. Antes volvían como la fórmula ="…"
    y así se guardaban.
  - Cortar un bloque con celdas vacías y pegarlo en otra hoja ya lo mueve entero. Antes fallaba a medias: el origen quedaba
    vacío y al destino le faltaban datos.
  - Pegar un corte en el mismo lugar no hace nada (antes daba error). Si un corte no se puede pegar en un lugar, se conserva
    para pegarlo en otro.
  - F2 o doble clic y Enter sin cambiar nada ya no toca la celda. Antes la volvía a leer, y un texto como «nov-26» pasaba a
    fecha. Escribir de nuevo lo mismo sí la vuelve a leer, como en el punto de arriba.
  - Ctrl+R (rellenar a la derecha) se deshace con un solo Ctrl+Z.
  - Después de deshacer un pegado sobre celdas vacías, lo que se escribe ahí se reconoce bien. Antes un número podía quedar
    como texto.
  - Si deshacer o rehacer falla a mitad (pasa con algunos cortar y pegar entre hojas), lo que quedó a medias ya no se guarda:
    sale un aviso, y al recargar la app vuelve a lo último guardado. Antes se podía guardar así, con fórmulas de saldo cambiadas
    o filas que no quedaban en ninguna hoja, y salía un error sin aviso.
- **Movimientos con una tarjeta:** la barra «+ Movimiento» va al final del formulario. Antes se pegaba abajo encima de la barra
  de Guardar, y un clic en Guardar abría «+ Movimiento» hasta bajar al final.
- **Límites conocidos (ya existían):** un relleno o pegado de muchas filas puede no deshacerse completo (el historial guarda
  100 pasos del motor); deshacer un cortar y pegar en un libro grande tarda; deshacer un cortar y pegar entre hojas sobre
  celdas que usan otras fórmulas puede fallar (la app lo avisa y vuelve a lo último guardado).
- Para desarrolladores: `attachSuggest` acepta `obstruct` (barras fijas que pueden tapar el campo; sirve cualquier objeto con
  `getBoundingClientRect`); `copyPaste` del motor copia también la marca de texto de cada celda, y `undo`/`redo` la rehacen
  para las celdas que cambiaron (`_retext`).
  `undo` guarda las celdas de cada paso para su `redo` (el motor no las avisa al rehacer un mover), y `clearHistory()` vacía
  los dos historiales. `patchMoveToOtherSheet` corrige el mover entre hojas de HyperFormula con celdas vacías. Si HyperFormula
  falla a mitad de un deshacer, rehacer o mover, el motor queda `broken`: `AutoSaver` no guarda nada de él y la cuadrícula llama
  a `onBroken` (la app avisa y recarga lo guardado).

## Meses en la hoja (v53)

- En una columna de meses (las fechas que se ven como «nov-26»), al escribir la primera letra sale la lista de meses con su
  año, desde ene-26 hasta el año que viene: «n» → nov-26, nov-27; «m» → mar-26, may-26, mar-27, may-27.
- Sale marcado el más cercano a hoy (en diciembre de 2026: «n» → nov-26, «e» → ene-27, «d» → dic-26), así que basta la primera
  letra y Enter. Con ↓ ↑ se elige otro; tocarlo también sirve. Queda la fecha de ese mes, igual que si se escribiera «nov-26»
  completo. Esc cierra la lista y Enter guarda lo escrito, como antes.
- Vale el mes abreviado o completo («nov», «noviembre») y las formas que ya entiende la hoja («sept», «set», «mzo», «myo»).
  Para acortar la lista se puede seguir con el año: «nov 27». Escrito completo («nov 27») ya es una fecha y no hace falta la lista.
- Una columna es de meses si la mayoría de lo escrito arriba (las 12 celdas con algo más cercanas) son meses: fechas con formato
  de mes y año, o textos que escritos serían un mes («nov26», «nov-26»; así quedaron algunos al pasar del Excel). Si arriba no
  hay nada, cuenta el formato de la propia celda. En las demás columnas siguen saliendo los textos ya usados (v52); si lo escrito
  no es un mes («Pago»), también.

## Sugerencias al escribir (v52)

- **En la hoja:** al escribir texto en una celda sale una lista con lo que ya escribiste en esa columna y empieza con esas
  letras (o tiene una palabra que empieza así). En el celular y la tableta se escribe en la barra de arriba y la lista sale
  debajo de ella. Se toca una y queda en la celda, sin escribirla completa; la celda sigue elegida.
- No importan tildes ni mayúsculas («res» encuentra «Restaurante»). Si escribiste lo mismo de dos formas, sale la forma más
  usada. Primero sale lo más usado y lo más reciente. Si la columna de la izquierda tiene texto (por ejemplo, el detalle junto
  a la categoría), primero sale lo que usaste junto a ese mismo texto.
- **Con teclado:** ↓ y ↑ eligen, Enter o Tab usan la elegida (Enter baja, Mayús+Enter sube, Tab pasa a la derecha) y Esc
  cierra la lista. Si no eliges ninguna, Enter guarda lo que escribiste, como siempre.
- Lo elegido se guarda tal cual, como texto: una sugerencia como «nov-26» no se vuelve fecha. (En una columna de meses sale
  en cambio la lista de meses de la v53, y el mes elegido sí queda como fecha.)
- Si la lista es larga se desplaza con el dedo. Si mueves la hoja y la celda deja de verse, la lista se esconde (y vuelve al
  regresar); así no queda encima de los botones.
- **Cuándo no sale:** con números, fechas («15 nov», «nov-26») o fórmulas (lo que empieza con = + −) ni en columnas sin textos.
- **En los formularios de la tarjeta** (Movimientos) la categoría, el detalle y el concepto usan la misma lista. Antes era la
  lista del navegador, que no se veía igual en todos los equipos. El detalle muestra primero lo usado con la categoría escrita.
  Con teclado, Tab usa la elegida y pasa al campo siguiente. Después de guardar, los campos quedan en blanco para el
  siguiente movimiento (antes quedaba el texto anterior y había que borrarlo para que salieran las sugerencias).
- **Modo oscuro:** con el teléfono en modo oscuro, la barra donde se escribe en la hoja (y el cuadro de la celda) era gris
  oscuro con letra casi negra y no se leía lo escrito. Ahora es blanca con letra oscura, como la hoja.
- Para desarrolladores: `js/suggest.js` (índice y orden de las sugerencias, sin DOM; y la lista flotante). Se carga aparte:
  si no cargara, la hoja y los formularios funcionan igual, sin la lista.

## Ajustes del reloj (v51)

- **El título manda.** Cuando la fecha va en la misma fila que el título (iPad, celular horizontal y laptop), el título de
  la pantalla se ve completo primero y el reloj usa el espacio que sobra: día largo («Jueves 3 de diciembre de 2026») →
  día corto («jue 3 dic 2026») → día recortado con «…» → solo la hora. La hora nunca se recorta. En el celular vertical
  (franja debajo de la barra) no cambia nada.
- **Flujo abierto de un día a otro:** a medianoche, Resumen (su línea con la fecha) y Pendientes (el mes) se ponen al día
  solos, junto con el reloj. Las demás pantallas no se vuelven a dibujar, así no se pierde nada a medio escribir.
- **Más contraste:** la fecha ya no va atenuada, también se lee bien en modo oscuro.

## Fecha y hora arriba (v50)

- La fecha y la hora del equipo se ven arriba en **todas las pantallas**, como el «Disponible»:
  - **Laptop e iPad horizontal**: a la derecha de la barra de arriba, junto a la sincronización («Jueves 3 de diciembre de 2026 · 3:07 p. m.»).
  - **iPad vertical y celular horizontal**: en la misma fila de la barra, en versión corta («jue 3 dic 2026 · 3:07 p. m.»).
  - **Celular vertical**: en una franja fina al pie de la barra de arriba; la fila del título, el «Disponible», la lupa y la
    sincronización queda igual que antes.
- Cambia sola al pasar cada minuto (también a medianoche y en el cambio de año) y se pone al día en cuanto la app vuelve a
  verse después de bloquear el iPhone. Hora de 12 horas («a. m.» / «p. m.»), como en Ajustes. Si falta espacio se acorta el
  día, nunca la hora (ver v51).

## Pendientes del mes (v49)

- Nueva hoja **Pendientes del mes**: una lista de cosas por hacer cada mes, con casillas. Se abre desde el menú de la izquierda
  (laptop), desde el botón «Pendientes» del Resumen o desde la tarjeta de arriba en **Hojas** (iPhone y iPad).
- Al marcar un pendiente, la casilla queda marcada con una **flecha roja** y la fecha en que se marcó; el pendiente no se borra
  ni se tacha. Se desmarca tocándolo otra vez.
- Cada **mes nuevo del calendario** la misma lista aparece sin marcar. Lo marcado en los meses anteriores queda guardado:
  con «‹» se consulta (y se puede marcar algo que se hizo tarde).
- **Editar lista**: cambiar el texto, ordenar con ↑ ↓ y quitar con 🗑. Agregar se hace en el campo «Nuevo pendiente».
  Quitar un pendiente lo deja de mostrar desde el mes en curso; los meses anteriores lo conservan.
- Se guarda dentro de `meta.json` (clave `pendientes`), así que se guarda en el dispositivo y se sincroniza con GitHub como el
  resto de los datos.

## Lo anotado antes de cerrar un mes no pasa al mes nuevo (v48)

- «Ingresos y egresos»: la zona de la tarjeta de la hoja de tarjeta y ahorros (`quick.js` · produb) no tiene fechas y su mes se
  deducía solo por los pagos. Lo anotado después del último pago reconocido caía en el mes que se consultara, así que al abrir un mes
  nuevo aparecían consumos del mes anterior.
- Ahora cada mes **termina en su corte de cierre** (la última fila de la tarjeta en el archivo mensual que se guarda al cerrar) o, si no
  hay corte, en su último pago reconocido. Empieza después del fin más reciente de un mes anterior. El mes en curso (L21 de CONSOL)
  llega hasta la última fila, así que un mes recién abierto empieza en cero. Un mes cerrado sin corte ni pago no se lleva nada (sus
  consumos entran en el siguiente) y un mes que aún no se abre no tiene consumos de la tarjeta. Un corte vale solo para meses ya
  cerrados: si se deshace un cierre, el mes vuelve a estar abierto.
- Cortes (`loadCardCuts`): se leen primero de los archivos de este equipo y después de GitHub, solo los meses que hacen falta, una vez
  por archivo. Al cerrar un mes se guardan al instante (`rememberCardCut`). Cuando llegan, la pantalla se vuelve a pintar
  (`onCardCutsChange`). Sin red se espera una sola vez y se reintenta después.
- Un abono cuyo concepto es solo una etiqueta de mes («nov26») cuenta como pago si su monto es el de un pago de tarjeta de la cuenta
  de ahorros. Antes se restaba como un consumo negativo. Una devolución nunca se toma por pago.

## Voz en el iPhone con el dictado del teclado (v47)

- En el iPhone y el iPad la respuesta se da con el **dictado del teclado** (el 🎤 del teclado de Apple) y «Enviar»: el reconocimiento de
  voz de las páginas (`webkitSpeechRecognition`) no entrega lo dicho dentro de la app instalada en la pantalla de inicio (limitación de
  WebKit) y suele fallar justo después de que la página habla. La app sigue haciendo las preguntas en voz alta y en pantalla; la ventana
  va arriba para que el teclado no tape la pregunta, y el teclado queda abierto entre respuestas.
- En Android y Chrome se sigue escuchando con el micrófono de la app; la escucha tiene un tope de 10 s (antes podía quedarse
  «Escuchando…» para siempre) y si dos veces no oye nada pasa al dictado del teclado.

## Consumo de la Tarjeta Pichincha por voz (v46)

- Solo en el iPhone y el iPad (en la laptop se anota a mano): botón «🎤 Consumo por voz · Tarjeta Pichincha» en Anotar, y «🎤 Por voz»
  en Movimientos cuando se ve la tarjeta.
- La app pregunta en voz alta y escucha la respuesta: **mes y año** («¿El consumo es de noviembre de 2026?»; si se dice solo el mes,
  pregunta el año), categoría o comercio (usa la escritura que ya tiene la hoja, para que las tablas por categoría sumen juntas, y avisa
  si es nueva), detalle (o «diferido» → saldo diferido pendiente), monto y ajuste. Repite lo que entendió, lee el resumen y guarda con un «sí».
- Guarda con el mismo formulario de Anotar (`quick.js` → `tcpich.add`): mismas validaciones (un mes lejano pide confirmar), misma fila,
  mismo Deshacer. Después dice la fila y la deuda del corte, y ofrece anotar otro.
- Montos con cifras o palabras («45.30», «cuarenta y cinco con treinta», «mil doscientos», «menos 20», «42.48 más 6.01»). En cualquier
  momento: «atrás», «repite», «corrige el monto», «cancelar».
- Voz del navegador (Web Speech API: `webkitSpeechRecognition` y `speechSynthesis`). Si el navegador no deja usar el micrófono, se
  responde escribiendo o con el micrófono del teclado: la conversación es la misma. Código: `js/voice.js` (lógica sin navegador + ventana).

## Mover celdas como Excel y «Disponible» a la vista (v45)

- **Cortar y pegar = mover, como Excel.** Ctrl+X / Ctrl+V (y el botón nuevo «Cortar» de la barra de la hoja, que en el celular está en «⋯»)
  ya no desplazan las referencias: `=I44+J44` en M40 movida a M41 sigue siendo `=I44+J44`. Solo copiar y pegar las desplaza (`=I45+J45`).
  Las fórmulas que usaban las celdas movidas pasan a usar su nuevo lugar en cualquier hoja (si CONSOL apuntaba a la celda, la sigue), y el
  formato viaja con las celdas. Un solo Deshacer lo revierte todo. Motor: `Engine.moveRange` (HyperFormula `moveCells`; entre hojas se
  escribe antes el nombre de la hoja de origen en las referencias, porque HyperFormula 3.4 lo pierde) y `Engine._dependentsOf`, que marca
  para guardar también las hojas cuya fórmula solo cambió de texto. Antes de mover se cargan las hojas diferidas que usan la hoja de origen.
- **Disponible mientras se anota.** La cifra de «Disponible hoy» (`readAvailable`: M9 de CONSOL, o D22) se ve en el menú de la izquierda
  (computador e iPad en horizontal) y en la barra de arriba (celular e iPad en vertical; no en Resumen, donde ya está en grande). Se lee
  después de cada cambio (`ctx.changed`): cuando se mueve, destella en verde o rojo y muestra cuánto subió o bajó con el último cambio.

## Formato de número en la hoja (v44)

- Botón «123 ▾» en la barra de la hoja: dólares con o sin centavos, número con o sin decimales, porcentaje, fecha, mes y año y General. Cambia solo el formato (`nf`) de lo seleccionado; se deshace con Ctrl+Z (`grid._numFormat`, `_numMenu`).

## Saldos bancarios en el Resumen (v42)

- v43: cada cuenta de la tarjeta es un botón que abre su hoja en el último movimiento.

- Tarjeta «Saldos bancarios» bajo «Disponible hoy»: el saldo de cada libro de banco (`ledgerInfo().balance`) y de la libreta de ahorros (`quick` → `prepare().account.balance`), tal cual está en su hoja, sin redondear y sin sumar. Incluye las cuentas que no entran en el disponible.

## Guardado al salir de la app sin conexión (v41)

- Al pasar a segundo plano (`visibilitychange`, `pagehide`, `freeze`) lo escrito sin confirmar se pasa a la hoja y se guarda en el equipo de inmediato, haya o no red.

## Correcciones de la auditoría de consistencia (v40)

- **Al teclear, como Excel:** `(300)` y `$(1,234.50)` son negativos; `12.` es 12; `nov-26`, `15-nov` y `15-nov-2026` son fechas; `15/11` es fecha
  solo en una celda con formato de fecha; año de dos dígitos 30–99 = 1930–1999; en una celda de porcentaje `4.25` es 4,25 %.
  Un monto tecleado sobre un texto queda número. Pruebas: `test/input-test.html` (579).
- **Fórmulas que siguen solas:** al escribir un dato bajo una lista, cada columna vacía recibe la fórmula de arriba si se repite en al menos
  3 de las 5 filas anteriores (`grid._planExtend`); en las hojas de banco, al abrir la hoja se preparan filas con la fórmula de saldo y se
  mueve la celda que lee el tablero (`ledger.keepRoom`).
- **Copiar y pegar:** lo copiado vive a nivel de la app; pegar después de cambiar de hoja pega fórmulas, no valores fijos.
  Cortar y pegar encimado mueve el bloque sin borrar nada. Un solo Deshacer revierte cada operación.
- **Deshacer y rehacer** solo actúan sobre lo hecho en la hoja abierta; el motor marca para guardar las hojas que toca.
- **Enter** sobre una celda baja (Mayús+Enter sube); se edita con F2, doble clic o escribiendo.
- En el celular, lo escrito y no confirmado se guarda al pasar la app a segundo plano.
- Movimientos cuenta también las fechas escritas como texto (`nov26`, `nov-26`).
- Pruebas: `_e2e/hoja_e2e.py` (11).

## Tarjeta Patrimonio con los dos valores (v39)

- El número grande sigue siendo el patrimonio de los cálculos, que no cuenta las reservas (pólizas marcadas «reserva» y ahorros a plazo); debajo se muestra, solo como dato, el patrimonio «Con reservas».

## Correcciones de las fórmulas a mano tras revisión independiente (v38)

- Un dato con signo (`-50`, `+12,5`, un teléfono `+593…`) ya no se toma como fórmula: al cambiar de hoja se guarda como siempre
  (en v37 se perdía). Solo viaja a otra hoja una fórmula de verdad (o un `+`/`-` recién escrito).
- La fórmula se retiene solo cuando el foco pasa de verdad a la lista de hojas (`blur` con `relatedTarget` = la lista,
  `opts.keepDraftFor`). Si la lista se cierra sin cambiar de hoja: volver al campo sigue la fórmula (la barra conserva «modificada»),
  tocar una celda tras un signo la agrega (como Excel) y cualquier otro destino la guarda en SU celda; nunca queda pendiente sobre otra.
- La lista usa la cuadrícula de su propia pantalla (no `state.grid`), y una hoja que termina de cargar cuando ya se navegó a otra no
  toca `state.grid`.
- Con el dedo, el cuadrito de la esquina (≈48 px) mientras se escribe una fórmula agrega la celda en vez de guardarla a medias;
  con una fórmula de otra hoja abierta no rellena, pegar va a la fórmula y cortar no hace nada.
- Nombres de hoja: el nombre real tal cual gana; luego el de la lista (solo hojas visibles); luego el real sin mayúsculas, tildes ni
  espacios. Nombres con punto o «Verdadero»/«Falso» van entre comillas. `#REF!`, `#DIV/0!` y demás errores no se tocan.
- Pruebas: `_e2e/formulas_e2e.py` (50, computadora y celular).

## Fórmulas escritas a mano: tocar celdas y usar otras hojas (v37)

- Escribiendo una fórmula (empieza con `=`, `+` o `-`), **tocar una celda con el dedo** la agrega, igual que el clic del ratón:
  `+`, tocar, `-`, tocar… Antes, en el celular el toque guardaba la fórmula a medias (`+` como texto o `=sum(` con error).
- **Celdas de otra hoja, como en Excel:** con la fórmula a medio escribir se elige otra hoja en la lista; la fórmula viaja con ella
  (aviso arriba con **Listo** y **Cancelar**), el toque agrega `'Hoja'!A1` y Enter o «Listo» la guarda en la celda de origen y vuelve
  ahí. Volver a la hoja de origen con la lista sigue la fórmula; salir a otra pantalla la descarta. Antes, cambiar de hoja la guardaba a medias.
- **Nombres de hoja escritos a mano:** valen sin comillas, sin espacios de más, sin importar mayúsculas ni tildes y con el nombre que
  se ve en la lista de hojas (`=+Mis gastos!H5`, `='mis gastos'!H5`); se guardan con el nombre exacto (`'Mis gastos '!H5`).
  `Engine.fixSheetRefs` / `resolveSheetName` (alias del catálogo en `engine.sheetAliases`).
- Una fórmula que vino del Excel guardada como texto pasa a calcular al confirmarla otra vez (tocar dos veces o F2 y Enter).
- Pruebas: `_e2e/formulas_e2e.py` (32, computadora y celular táctil).

## «Disponible hoy» más compacta (v36)

- Número más pequeño (1.6rem; 1.75rem en la computadora) y la variación al lado del número: la tarjeta es más baja.

## «Disponible hoy» más discreta (v35)

- Tarjeta más pequeña (cifra y márgenes menores, sin el brillo). En la computadora ya no se estira a lo alto de los indicadores: debajo de ella van los accesos rápidos.

## «Año Acumulado» en Disponible hoy (v34)

- Última línea de la tarjeta «Disponible hoy»: **Año Acumulado** = celda H17 de CONSOL («dif acumulada» = patrimonio actual − diciembre base).

## Resumen con indicadores clave y acumulado del año (v33)

- **Indicadores clave** arriba del Resumen: patrimonio (con su tendencia, el cambio frente al mes anterior y lo que va del año),
  resultado del mes y acumulado del año (ingresos − egresos de bancos y tarjetas, con la tasa de ahorro) e inversiones
  (total, lo que cuenta en el patrimonio, la reserva aparte y el próximo vencimiento). Cada indicador lleva a su detalle.
- Tarjeta **Ingresos y egresos**: el mes frente al acumulado del año, el promedio por mes y «En qué se fue el dinero»
  (los 5 rubros con más egresos, del mes o del año).
- Orden nuevo: disponible e indicadores; accesos; ingresos y egresos con el patrimonio mes a mes; bancos y provisiones;
  inversiones; últimos movimientos.
- En «Ingresos y egresos» (#/rubros) hay **Mes | Acumulado del año**: la vista del año tiene la tabla mes a mes y su Excel
  trae la hoja «Meses»; la vista del mes muestra una franja con el acumulado.

## Seleccionar un rango y ver su suma (v32)
- Abajo de la hoja, al seleccionar varias celdas, se lee **Suma · Promedio · Cuenta** (en negrita; en el celular tiene prioridad
  sobre el nombre de la hoja y se lee entera).
- Computadora (ratón): como Excel — arrastrar desde una celda selecciona el rango; el cuadrito de la esquina copia hacia abajo o
  a la derecha.
- Celular y tableta (pantalla táctil, `pointer: coarse`): el asa de la esquina es un **circulito** que, al arrastrarlo con el
  dedo, **selecciona** el rango (como Excel y Google Sheets en el celular); para copiar hacia abajo está «Rellenar ↓». Arrastrar
  sobre la hoja sigue desplazándola. En solo lectura (visor del archivo) el circulito también sirve para sumar.
- Rellenar (asa o «Rellenar ↓») se deshace y se rehace de una sola vez (antes, fila por fila).
- Prueba: `_e2e/rango_e2e.py` (16, con toques reales simulados por CDP).

## Patrimonio (v30, v31)
Por decisión de la usuaria (18/11/2026): **patrimonio = bancos menos provisiones + inversiones SIN la póliza «reserva»** (v31;
en v30 eran todas). CONSOL L24 = `total invertido − SUMAR.SI(destino del bloque de pólizas; "reserva"; montos)`: sigue bien si la
reserva se renueva o cambia de monto. La reserva sigue en inversiones y se muestra aparte (tarjeta Inversiones: «Reserva: … no
cuenta en el patrimonio» y «Incluye … de reserva» en su banco; nota bajo el gráfico). No entran Guayaquil Ahorros, Produbanco
Ahorros ni los ahorros a plazo. Hasta v29 la hoja CONSOL
contaba las inversiones como «total pólizas − inversiones out». `migratePatrimonio` (js/invest.js) cambia UNA sola vez CONSOL L24
(desde la fórmula vieja o desde la de v30) y, si venía de la vieja, L27 «total pólizas» (pasa a leer el total de la hoja de
pólizas, así su celda de control sigue en cero). Lo hace el primer dispositivo conectado que abre la app y acaba de bajar lo último de GitHub sin
conflictos (así no choca con otro); se guarda y se sube como un cambio más de CONSOL y los demás lo bajan hecho. Los meses ya
cerrados no cambian (son valores): el gráfico explica el salto del primer mes. Pruebas: `test/invest-test.html` (67) y
`_e2e/patrimonio_e2e.py` (16: ajuste, subida, no se repite, cierre con las cifras nuevas, otro dispositivo, sin conexión).

## Bordes en la hoja (v27)
En la barra de la hoja, junto a los colores, el botón **Bordes ▾** (también a la vista en el celular) pone rayas finas como en
Excel sobre lo seleccionado: **Raya abajo** (borde inferior del rango), **Raya arriba**, **Raya arriba y abajo**, **Todos los
bordes**, **Contorno** (solo el borde exterior) y **Sin bordes** (quita también la raya de la celda vecina que toca lo
seleccionado). Se guarda en el estilo de cada celda (`bd`), se deshace con ↶ o Ctrl+Z, se sincroniza y sale en el Excel
descargado. En solo lectura (visor del archivo mensual) el botón no aparece. Prueba: `_e2e/bordes_e2e.py` (24).

## Excel con formato (v21)
«Descargar Excel» (y el Excel de un mes archivado) sale con negrita, cursiva, subrayado, tachado, tamaño y color de
letra, relleno, bordes, alineación, ajuste de texto y sangría, además de los formatos de número. SheetJS Community no
escribe estilos: `applyCellStyles` (js/export.js) cambia xl/styles.xml y el `s=""` de cada celda dentro del zip. Las
celdas vacías con relleno o borde también salen. Si el coloreado fallara, el archivo se entrega igual, sin colores
(`report.stylesError`). Prueba: `_e2e/excel_formato_e2e.py`.
