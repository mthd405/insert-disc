# LOG de la sesión larga

## Ronda 30 — que ande en cualquier computadora

Pedido de Santi: "que se pueda usar en cualquier computadora, sin perder tanta calidad,
pero que sea fluido". Con `?dpr=1` a sus amigos les andaba mucho mejor y uno con una
netbook entraba pero no lo podía usar. Prueba `?prueba=flujo&discos=1`: 45 de 45, cero
fallos, peor cuadro 15,7 ms. Medido en la RTX 3080 y con el procesador frenado por
Chrome (x4, x6); en una notebook de verdad no se probó.

- **Dos niveles de calidad** (`src/state/calidad.ts`). La primera versión tuvo cuatro y
  lado a lado la alta, la media y la baja se veían iguales: la supermuestra a 2x y la
  oclusión ambiental costaban mucho y casi no se notaban. Quedan la **normal**
  (resolución de la pantalla, dpr 0,85 a 1, sin oclusión ambiental, desenfoque a 1080) y
  la **mínima** (0,7 Mpx, desenfoque a 480, sin aire, sin los autos de la avenida, el
  arte de los discos a 512). El desenfoque y el bloom quedan en las dos: sin ellos la
  calle sale nítida y un farol es una mancha blanca dura.
- **De dónde sale el nivel.** Antes de dibujar, una adivinanza por la placa (software, o
  integrada con cuatro hilos o menos: arranca en la mínima). Después, el ritmo de verdad:
  tres tandas de 2 s lentas seguidas bajan; tres sobradas en la mínima suben. Y se fija
  si bajar sirvió: Chrome frena una ventana sin foco y el ahorro de batería topa en 30
  cuadros, y con eso la 3080 daba 27 ms clavados en los dos niveles y bajaba de gusto. Si
  bajar no mejora la mediana un 10 %, vuelve a la normal y ese ritmo deja de contar como
  lento. Sin foco no se mide. `?calidad=0|1` lo fija;
  `__calidad.getState().historial` dice qué pasó.
- **Las luces también en la capa del vidrio** (`RainMask.tsx`). El pase de la máscara
  de lluvia veía cero luces y la escena nueve: el estado de luces cambiaba dos veces por
  cuadro y three revisaba el programa de cada material. Era el 17 % del procesador; el
  cuadro bajó de 6,5 a 5,3 ms.
- **La bandeja de los discos ya no se precarga** (no se dibuja nunca).

Resultado: la placa por cuadro pasó de 15 a 7 ms; con el procesador x4, de 14 a 35
cuadros por segundo; x6, unos 18. La carga sigue trabándose un rato (es la compilación
de sombreadores, que no cambió); lo que sigue, si hace falta, es juntar geometría para
bajar los ~500 dibujos por cuadro. El caso "bajar no sirvió" está escrito pero la
prueba no lo pasó: en la última corrida no hubo tope.

---

## Ronda 29 — dejar una caja no agarra otra, y la luz se ve

Prueba `?prueba=flujo&discos=1`: 45 de 45, cero fallos, cero errores de consola, peor
cuadro 21,4 ms (la primera corrida, con el Chrome recien abierto, dio 159 ms: sombreadores
en frio).

- **"Lo quiero dejar y queda agarrado otro."** Con una caja en la mano, un clic afuera la
  guarda y la cámara vuelve al apoyabrazos. Si llegaba otro clic enseguida —un doble
  clic, o el segundo de alguien que no vio reaccionar al primero— la fila ya estaba
  pasando por debajo del cursor y ese clic sacaba la caja que cayera ahí. Reproducido
  con el mouse de verdad: un segundo clic a los 200 y a los 500 ms sacaba Tercer Arco y
  Favourite Worst Nightmare. Ahora la fila no deja agarrar durante 0,9 s después de
  guardar (`GRACIA_FILA_MS` en `Console.tsx`); elegir otro disco a propósito lleva más
  que eso. Con la misma prueba, cinco dobles clics afuera: los cinco guardan la caja y
  ninguno saca otra.
- **"Ese botón no lo ve nadie."** La lamparita de 15 px gris sobre gris pasa a ser un
  bloque con nombre al lado del sonido: **LIGHT OFF / LIGHT ON** y la tecla **L**, en el
  claro de los valores, y en ámbar cuando está prendida. Con el apoyabrazos abierto y a
  oscuras, que es cuando los lomos no se leen, late en ámbar cuatro veces, hasta que la
  luz se usa una vez en la visita (el precalentado de la carga la prende y la apaga
  detrás del logo: eso no cuenta). La luz sigue andando desde el botón, la L y la tecla
  del apoyabrazos con una caja o un disco en la mano.

---

## Ronda 28 — pedidos sueltos de Santi (buscador, luz, carga, lluvia, leyenda, nombre)

**En producción: https://insert-disc.app.** Prueba `?prueba=flujo&discos=1`: 45 de 45,
cero fallos, cero errores de consola, peor cuadro 24 ms.

- **El buscador busca mientras escribís.** Sale una búsqueda a los 120 ms de la primera
  tecla; cuando contesta, si seguiste escribiendo sale enseguida la del texto de ese
  momento. Una sola en camino: antes, las búsquedas intermedias hacían cola en el
  servidor (MusicBrainz admite una por segundo) y la del texto final llegaba última. La
  lista anterior queda en pantalla hasta que llega la nueva y ya no aparece "No albums
  found" en el instante antes de preguntar. La función espera como mucho 1,2 s al Cover
  Art Archive y manda `Server-Timing` (mb, caa) para ver qué tarda.
- **La luz siempre anda.** Con una caja o un disco en la mano la cámara se aleja y la
  tecla del apoyabrazos queda fuera de la pantalla, así que no había forma. Ahora hay un
  botón con la lamparita al lado del sonido (ámbar cuando está prendida) y la tecla **L**,
  desde cualquier lado. La tecla de la escena también sigue andando cuando se ve.
- **La barra de carga corre suave.** Medida en insert-disc.app, la de antes iba a 12 px/s,
  después de a un píxel con pausas, y cerraba con un salto de 30 px en 0,45 s. Ahora es
  una sola curva de entrada y salida suaves del 1,5 al 95 % en 24 s y después un avance
  mínimo hasta el 98,5 %; el final completa lo que falta en 0,7 a 1,2 s.
- **La lluvia entra con un fundido apenas se entra.** Las tres grabaciones (casi 5 MB)
  se pedían recién al entrar: ahora se bajan desde la pantalla de carga con prioridad
  baja. Un clic o una tecla durante la carga ya no se pierde, y la lluvia sube de 0 a su
  nivel en 4 s desde que suena la primera grabación (medido: 0,03 a los 0,3 s, 1 a los
  5 s, las tres capas sonando).
- **La leyenda de controles arranca plegada**: al abrir se ve solo CONTROLS SHOW. Si la
  dejaste abierta, se acuerda.
- **El proyecto se llama INSERT DISC**: la pestaña y los créditos. La pantalla de carga
  sigue diciendo NO DISC, que parpadea y entra.

### SUGERENCIAS, DE PUNTA A PUNTA

Santi cargó `SUPABASE_SECRET_KEY` en Vercel y se volvió a subir. En insert-disc.app una
sugerencia de prueba (Kid A y OK Computer, usuario `prueba_claude`) contestó `ok` y salió
en la vista `ranking` con título, artista, año y tapa; después se borró y el ranking quedó
en cero. Un rato antes MusicBrainz contestaba 503 a todo (también desde esta máquina):
mientras dura, el buscador dice que no contesta y SEND no guarda nada.

---

## Ronda 27 — doc 15 (sugerencias de discos)

**Para verla: http://localhost:5188** (servidor de desarrollo corriendo). En local el botón
y el buscador andan enteros; SEND contesta "Suggestions are closed for now" porque la
clave secreta de Supabase no está en esta máquina (ni tiene que estar).

### LA PRUEBA

**`?prueba=flujo&discos=1`: 45 de 45, cero fallos, cero errores de consola, peor cuadro
17,8 ms.** Una primera corrida dio un fallo (el clic en la tapa del apoyabrazos) porque la
ventana de Chrome había quedado de 1366 × 633: con la pantalla tan baja la tapa cae fuera
del cuadro. A 1264 × 765, la de siempre, pasa entera.

**El panel abierto no cuesta cuadros:** 165 cuadros por segundo abierto y cerrado, dt95 de
6,1 ms en los dos casos. Es DOM encima del canvas, sin desenfoque (un `backdrop-filter`
redibuja la escena otra vez). El reloj de la GPU de la escena varía entre 2 y 6 ms de
mediana en las dos condiciones: es la escena, no el panel.

### A — SUGGEST A DISC (`capturas/15A-panel-buscando.jpg`, `15A-panel-dos-elegidos.jpg`, `15A-confirmacion.jpg`)

- **Un bloque más en la barra de abajo**, al lado de Controls: "SUGGEST" en el gris de
  etiqueta y "A DISC" en el pleno, como "CONTROLS HIDE".
- **El panel va encima de la escena**, que sigue viva atrás bajo un negro al 42 %. Arriba
  "Next batch" y "Which discs should be in the car?"; después los tres lugares, el
  buscador, los resultados y, al pie, el usuario de X (opcional) y SEND en el verde del
  display. Todo en inglés, en la mono de la UI.
- **Los lugares:** cada elegido con su tapa, título, artista y año y una cruz para sacarlo.
  En la lista, el elegido dice ADDED; con tres elegidos el resto dice FULL. Tocar un
  elegido en la lista también lo saca.
- **Mientras está abierto, el teclado y la rueda son del panel.** Se escucha en la fase de
  captura: Escape cierra el panel y no suelta el disco ni cierra el apoyabrazos, y
  espacio, flechas, C, R, M o la rueda no llegan a la escena (probado: el estado no
  cambió). Escribir, desplazar la lista y mandar con Enter siguen andando.
- **Va fuera de la barra** (portal al body): la barra está a media opacidad cuando no se
  usa y el panel la heredaba.
- **La confirmación** es un bloque verde, "SENT · THANKS. SANTI READS EVERY ONE.", en la
  misma barra al lado del botón, y se va sola a los 4 s. La primera versión salía abajo
  al medio y pisaba la barra; la segunda, hacia arriba, pisaba la leyenda de controles.
- **Errores, en el panel y en una línea:** ya mandaste hoy (429), MusicBrainz caído, un
  disco que no existe, un usuario de X mal escrito (el campo se marca en ámbar y SEND no
  se puede apretar), y "closed for now" si falta la configuración.

### B — EL BUSCADOR (`capturas/15B-musicbrainz-no-contesta.jpg`)

- **`api/buscar`, una función de Vercel.** Le pregunta a MusicBrainz por release groups de
  tipo Album con User-Agent propio (`NODISC/1.0 ( https://insert-disc.app )`), un pedido
  por segundo por instancia, y se fija con un HEAD al Cover Art Archive cuáles tienen tapa.
  Los que tienen tapa van primero. Caché en memoria (6 h) y en la CDN de Vercel (un día):
  la misma búsqueda no despierta la función.
- **Lo que hubo que afinar, con búsquedas reales:**
  - Con la búsqueda suelta, "ok computer" ponía OK Computer séptimo, detrás de "Computer,
    Computer" de Zarlok. Ahora cada palabra tiene que estar en el disco o en el artista, y
    la frase entera suma: OK Computer sale primero.
  - "radiohead" traía homenajes y bootlegs, y Kid A ni entraba en los 25. MusicBrainz los
    puntúa igual y un boost a "sin tipo secundario" no le hace efecto, así que se pregunta
    primero por los de estudio y, si salen menos de 5, otra vez sin filtro. "radiohead" y
    "charly garcia" dan ahora sus discografías; "john mayer where the light is" sigue
    encontrando el en vivo.
  - Encima, un orden propio: artista o título exactos, o "artista título", ganan.
- **Mientras se escribe**, con 300 ms de retardo; solo cuenta la última búsqueda.
- **MusicBrainz contesta 503 seguido** ("busy"): la función reintenta dos veces de a un
  segundo y, si sigue, el panel lo dice en ámbar sin romper nada.
- **Probado en Vercel:** se subió una vista previa (no producción) y `api/buscar` contesta
  igual que en local.

### C — EL GUARDADO

- **Supabase, proyecto insert-disc** (sa-east-1, plan gratis), tabla `sugerencias`: id,
  fecha, mbid del release group, título, artista, año, url de tapa, usuario de X, el id del
  envío, el id anónimo del navegador y el hash de la IP. La IP no se guarda. Copia legible
  en `supabase/sugerencias.sql`.
- **Con la clave pública no se puede ni leer ni escribir:** RLS prendido y ninguna
  política. Se entra solo por la función `sugerir` de la base, que solo puede llamar el rol
  de servicio, y esa clave vive en las variables de entorno de Vercel, nunca en el
  navegador.
- **Antispam:** un envío por navegador y por IP cada 24 h, aplicado en la base con un
  candado (dos envíos simultáneos no pasan los dos). `api/sugerir` le pide a MusicBrainz
  título, artista y año de cada mbid: lo que se guarda es lo que dice MusicBrainz, no lo
  que manda el navegador, y un mbid inventado no entra. **Turnstile no se puso**: el doc
  lo pide "si hace falta", y con el límite por IP y la validación no hace falta todavía.
- **Probado en la base:** mismo navegador rechazado, misma IP rechazada, otro navegador y
  otra IP aceptado, lista vacía rechazada, y el ranking contando bien. **Esas sugerencias
  de prueba ya están borradas.**
- **La vista para Santi: `ranking`** en Supabase (Table Editor > ranking): cada disco,
  cuántas veces lo sugirieron, quiénes (usuarios de X) y cuándo fue la última. Tampoco se
  lee con la clave pública.

### D — ROTAR EL BATCH

`node scripts/discos-rotar.mjs <lista>` toma la lista que elige Santi: el ranking exportado
como CSV desde Supabase (con las filas que no van borradas), un JSON o "Artista - Titulo"
por línea. Resuelve cada disco contra MusicBrainz, escribe `scripts/discos-lista.json` y
corre los cinco pasos de docs/06: ediciones, escaneos, preparar, YouTube y albums.json.
`--prueba` muestra cómo queda la lista sin escribir ni bajar nada (probado con las tres
formas); `--archivar` saca de `public/` las carpetas de los que salen. Los que no tienen
tapa o YouTube oficial quedan afuera y se listan para "Discos pendientes", como pide
docs/06 (sin YouTube Data API ni claves). Los 19 de hoy quedan como el batch 1, escritos en
`discos-buscar.mjs`.

### E — CRÉDITOS

"Album search inspired by my9albums by nays", con el link, y "Data: MusicBrainz · Covers:
Cover Art Archive". Quedó en el mismo commit que A (el paso que los separaba falló).

### TAMBIÉN

- El título de la pestaña es **NO DISC**.
- `.vercelignore` sube `api/`; en desarrollo, Vite corre `api/` con un middleware propio
  (sin la CLI de Vercel).

### PENDIENTE

- **La clave secreta de Supabase en Vercel** (la pone Santi; ver la respuesta de esta
  ronda). Sin ella, SEND contesta "closed for now".
- **Después: subir a producción y la prueba de punta a punta** en insert-disc.app: una
  sugerencia de prueba, verla en el ranking y **borrarla antes de anunciar**.
- **El plan gratis de Supabase pausa el proyecto tras 7 días sin actividad.** Con
  sugerencias entrando no pasa; si pasa, se despierta desde el panel.
- Turnstile, si algún día llega spam.

## Ronda 26 — doc 14 (pantalla de carga y radio)

**Para verla: http://localhost:5188** (servidor de desarrollo corriendo).

**B se descartó por pedido de Santi:** la radio 3D del tablero queda como estaba. Se hizo
solo A, más tres pedidos que llegaron en el medio (ver abajo).

### LA PRUEBA

**`?prueba=flujo&discos=1`: 45 de 45, cero fallos, cero errores de consola, peor cuadro
23,7 ms.** Ahora espera a que la radio de la carga se vaya antes de empezar: al irse
reinicia la cuenta de inactividad de las pistas.

### A — LA CARGA ES LA RADIO DE NO DISC (`capturas/14A-carga.mp4`, `14A-carga-secuencia.jpg`, `14A-radio-de-cerca.png`)

- **La radio de `radio_ref.svg` dibujada como vector en línea**, con sus medidas y colores
  tal cual: frente #171717 con borde #262626, ranura arriba, los cinco botones, expulsar y
  la perilla con el sol de mthd_405 (el trazo sale del mismo archivo). Fondo negro liso.
- **Tamaño: un quinto del ancho de la pantalla** (19 vw, entre 230 y 420 px), como lo marcó
  Santi en su captura. La primera versión ocupaba el 72 %.
- **El display es la barra.** Arranca apagado (#101813, verde casi negro) con las celdas
  de la matriz apenas visibles, y se prende de izquierda a derecha en el verde #8DB9A3.
  Se prende con dos transformaciones opuestas: la ventana entra y su contenido se corre al
  revés. Así el texto queda quieto y avanza el borde. Todo en el compositor.
- **Letras en matriz de puntos de 5 × 7**, en un verde más oscuro que el fondo, con la
  sombra que tira cada punto sobre el fondo del LCD. NO DISC alterna con READING (1,9 s y
  1,3 s). Cada leyenda es un `<svg>` aparte con su opacidad, así también va en el
  compositor: la grabación midió el cambio cada 3,2 s parejo durante toda la carga.
- **Sin porcentaje**, aunque el doc lo permitía. Se probó y mentía: es texto que escribe
  React, en el hilo que la carga tiene ocupado, y la grabación lo mostró diciendo "2%" con
  el display a tres cuartos.
- **El cierre** (lo pidió Santi: "que haga algún parpadeo o algo pase, y ahí entrás"): el
  display termina de prenderse, NO DISC titila dos veces como una radio sin disco, el
  display hace el parpadeo de un equipo que se prende y todo funde a la escena (1,1 s).
  Se probó que la radio se viniera encima mientras fundía; Santi pidió solo el fundido.
- **La cámara que sale de la radio del tablero (opcional) no se hizo.** Con B descartado,
  la radio del tablero no es la de la carga, y salir de ella sería un corte de diseño.

**Que no se congele.** Se grabó la carga en frío varias veces y se midió el borde de lo
prendido, con fracción de píxel, cuadro por cuadro:
- Primera versión: el progreso real cambiaba la velocidad de la animación
  (`updatePlaybackRate`). Hubo dos saltos para atrás, de 4 y 2 px. Con el hilo principal
  trabado, el reloj que ve JavaScript va detrás del que ve el compositor, y cambiar la
  velocidad los resincroniza para atrás.
- Ahora nadie toca la animación durante la carga. Es una curva fija en dos tramos:
  - entrada y salida suaves hasta el 80 % en 12 s, que es lo que tarda con el caché tibio;
  - un arrastre hasta el 97 % en los 28 s siguientes, para la carga en frío (22 s medidos).

  Las pendientes empalman en la unión, y al terminar se completa desde donde esté.
- Resultado: el borde solo avanza. El único "retroceso" que quedó en la medición eran
  dos cuadros de la grabación con la misma hora, ordenados al revés. Hubo 7 huecos de más
  de 250 ms entre cuadros entregados, todos mientras se compilan shaders. Ahí se traba
  también el proceso de la placa, que es el que dibuja el compositor; no lo arregla
  ninguna animación. La posición después de cada hueco es la que corresponde al tiempo:
  no hay salto.

### PEDIDOS EN EL MEDIO

- **El disco entra con la estampa para arriba** (`6e3b8b1`). Cuando la ranura atrapaba
  el disco de la mano, lo acostaba con la estampa para abajo (+90°), y el disco de la
  ranura aparece con la estampa para arriba (−90°). Así que entraba dado vuelta y además
  se daba vuelta en el cambio. Verificado en la grabación de la prueba: se acuesta con el
  prisma de Pink Floyd para arriba y entra así.
- **"by @s4nt1_405"** arriba a la derecha, al lado del logo de mthd, con el usuario en
  negrita. Lleva a https://x.com/s4nt1_405 en otra pestaña.
- **El logo de mthd lleva a https://mthd405.xyz**, también en otra pestaña.

### PENDIENTE

- `docs/15-sugerencias.md` apareció en la carpeta durante la ronda; no se tocó.
- `capturas/D3-acompanante-un-solo-color.png` sigue sin pedido (ver ronda 25).

## Ronda 25 — doc 13 (correcciones, ronda 8)

**Para verla: http://localhost:5188** (servidor de desarrollo corriendo).

### LA PRUEBA

**`?prueba=flujo&discos=1`: 45 de 45 pasos, cero fallos, cero errores de consola. Peor
cuadro: 26,8 ms, ninguno por encima de 33.** Son dos pasos más que en la ronda 24: los de
las pistas (ver C). Se corrió después de A, de C y del disco (D), siempre con UN disco.

### A — VOLANTE (`capturas/13A-volante-antes-uniones-aro.jpg`, `13A-cuero-hasta-la-hendidura.jpg`, `13A-emblema.jpg`)

- **Cuero tabaco oscuro** con poro fino, costura de puntadas cada 4 mm a 3,5 mm del borde
  y un brillo de uso un poco más liso (rugosidad ×0,86, la costura 0,7). Es un shader sobre
  el material del volante (`src/scene/Volante.tsx`), sin geometría nueva.
- **El borde lo dicta la hendidura**, como pidió Santi. La primera versión cortaba por
  radio y se pasaba de la hendidura de los rayos. Ahora cada rayo tiene la recta de su
  hendidura, sacada de los bordes de las islas de UV del modelo, y el cuero arranca 0,6 mm
  después de esa recta, hasta el aro.
- **Aro completo: sí.** Comparadas las dos (`13A-volante-antes-uniones-aro.jpg`). Con cuero
  solo en las uniones, el plástico del aro entre ellas hacía que el cuero se leyera como
  parches. Con el aro entero se lee como un volante forrado, que es lo que tenían los autos
  así. Con `?aro=0` queda solo en las uniones, para volver a comparar.
- **Emblema de mthd_405** en el centro: el SVG de `public/brand/mthd_logo.svg` extruido
  2,4 mm con bisel de 0,7 mm, 44 mm de ancho, hundido 1,8 mm en el pad. Metal satinado
  (rugosidad 0,3) con el entorno de la cabina. Solo, reflejaba el fondo oscuro del auto y
  salía casi negro, así que lleva un filo cálido de Fresnel que agarra la luz de la calle,
  con techo de brillo para que no queme. El pad no se tocó.

### B — LOGO DE LA UI (`capturas/13B-logo-antes-despues.png`)

Sin recuadro ni fondo, 19 px (era 16, un 20 % más) y dibujado como SVG en línea con los
trazos del archivo de marca, no como máscara sobre una imagen. Nota: el doc dice "el logo
de la izquierda", pero el único logo de la UI está arriba a la derecha; es ese.

### C — LAS PISTAS NO SALÍAN (`capturas/13C-pistas-incognito.mp4`, `13C-pista-apoyabrazos.jpg`, `13C-pista-tecla.jpg`)

**La causa no era localStorage**, como se sospechaba: las pistas nunca se guardaron en el
navegador. Eran dos cosas, y cualquiera de las dos alcanzaba para que no salieran nunca:

1. **El precalentado abría el apoyabrazos.** Durante la carga, `Precalentar` abre la
   consola y prende su luz para compilar esos materiales antes de que entres. La pista lo
   tomaba como que ya lo habías abierto vos y se retiraba antes de que aparezca la escena.
2. **En 16:9 la tapa queda apenas debajo del cuadro.** Con la cámara 10 cm más adelante
   (ronda 24, A), el borde de la tapa cae en y = −1,06 a −1,09 en coordenadas de pantalla,
   y la pista solo salía si estaba arriba de −0,97. En la ventana más ancha de las capturas
   (1366×633) entraba; en una pantalla 16:9 normal, no.

Además, el contador de inactividad arrancaba al cargar la página, no al aparecer la
escena: la primera pista podía salir apenas entrabas.

Lo que se hizo:
- Lo aprendido (abrir el apoyabrazos, usar la tecla) vale solo en esta carga y se borra al
  aparecer la escena. Solo cuenta lo que pasa después. `?pistas=reset` lo borra también,
  por las dudas.
- La inactividad cuenta desde que aparece la escena.
- Si la tapa está apenas debajo del cuadro, la pista sale igual: el cartel se apoya en el
  borde de abajo y dice "Open the armrest ↓".

**Grabado en un contexto nuevo del navegador (como incógnito), sin tocar nada:** la escena
aparece y a los 6,1 s sale "OPEN THE ARMREST ↓" (abajo a la derecha, sobre la consola) y
la tapa late. Se abre la consola y en 1 s el LED de la tecla respira (0,12 a 0,54). Está en
el video.

**En la prueba automática**, el primer paso ahora es "pistas": sin tocar nada tiene que
salir el cartel (sale a los 6,2 s) y con la consola abierta tiene que respirar la tecla
(1,1 s). Va antes que todo porque cualquier clic simulado cuenta como gesto.

### D — EL DISCO CON SU ESTAMPA ORIGINAL (`capturas/13D-disco-en-la-mano-antes-despues.jpg`)

Pedido de Santi en el medio de la ronda: al agarrar el disco le aparecía un texto encima y
cambiaba de color. Era así: el disco de la caja usaba el escaneo del sello, pero el disco
suelto (en la mano, entrando a la ranura y asomando al expulsar) usaba el sello dibujado,
con el título en letras y los colores de la paleta. Ahora los dos usan el escaneo, y el
dibujado queda solo para un disco que no lo tenga. Es el mismo disco de punta a punta,
como sale de la disquera.

### PENDIENTE

- `capturas/D3-acompanante-un-solo-color.png` está en la carpeta pero el doc 13 no lo
  menciona. No se tocó nada del acompañante; si es para otra ronda, falta el pedido.
- En los primeros segundos después de que aparece la escena todavía se suben texturas
  (unas 45, el arte de los discos que termina de llegar) y un programa de shader. El peor
  cuadro de ese tramo es 31 ms, sin cuadros por encima de 33, pero es el más alto de la
  prueba.

## Ronda 24 — doc 12 (correcciones, ronda 7)

**Para verla: http://localhost:5188** (servidor de desarrollo corriendo, abierta en Chrome).

### LA PRUEBA

**`?prueba=flujo&discos=1`: 43 de 43 pasos, cero fallos, cero errores de consola. Peor
cuadro: 22 ms** (después del bloque I). Se corrió después de cada cambio de interacción
(A, D, E, H, I), siempre con UN disco.

### A — CÁMARA MÁS ADELANTE: 10 cm (`capturas/A-camara-6-10-14.jpg`, `A-caja-en-la-mano-0-10.jpg`)

Probadas 6, 10 y 14 cm. **Quedó en 10.** Con 14 el aro del volante tapa la mitad de abajo
de los relojes; con 6 casi no cambia nada. Con 10 el volante queda a mano y el tablero se
lee entero. La pose de inspección corre lo mismo, así que la caja en la mano sigue a la
distancia de un brazo. Las poses de gesto (consola, radio) no cambian y las transiciones
siguen suaves. Con `?adelante=N` (en cm) se prueba otra. Al moverla, la prueba encontró que
el contorno de un botón de la radio quedaba prendido si la cámara se iba con el puntero
encima. Lo arregla `47b5181`.

### B — LOS VIDRIOS CORTAN EN EL PARANTE A (`capturas/B-vidrios-antes-despues.jpg`, `B-vidrios-mascara.jpg`)

El parabrisas y las ventanillas eran rectángulos que se pisaban. El "rectángulo más claro"
de la ventanilla era la fachada de enfrente vista por el borde izquierdo del parabrisas,
que invadía la ventanilla. Ahora cada vidrio es un polígono proyectado desde el ojo sobre
su plano, con el borde sobre la línea del parante A (seis puntos medidos con rayos). El
parabrisas va de parante a parante y la ventanilla de parante a marco. Lo mismo del lado
del acompañante.

### C — GOTAS (`capturas/C-gotas-antes-despues.jpg`, `C-gotas-vs-referencia.jpg`)

- Azulejo nuevo (`scripts/gotas_tile.py`, sin Blender). Las gotas chicas son casi
  redondas; las grandes, achatadas por el peso, con la panza abajo y el contorno irregular.
- Shading: sin relleno blanco. Adentro se ve el fondo refractado (8,5 mm por unidad de
  pendiente). El filo es más oscuro (fino), con un punto de brillo arriba del lado de la
  luz y apenas más claro abajo.
- Comparadas contra `01-referencia-nitidez.png` con recortes del mismo tamaño: ya no son
  rayitas blancas, son lentes con su brillo.

**Nota de Santi sobre el desenfoque** (`capturas/C-nitidez-cabina-antes-despues.jpg`). El
foco tenía una banda de 0,8 m con bokeh 14, así que el volante y la puerta (a 35–55 cm)
salían casi al máximo de desenfoque. Ahora la banda es de 3,5 m y la rampa va al cuadrado:
la puerta queda a un cuarto de píxel, un auto a 4 m al 80 % y la calle, al 100 %. En la
consola y la guantera la banda pasó de 5–6 cm a 30 cm.

### D — LUZ DE LA CONSOLA (`capturas/D-luz-consola.jpg`)

La luz la maneja solo la tecla. Con la tapa cerrada sigue prendida adentro, y por la junta
(adelante y costados) se escapa un filo de luz. Al abrir sigue como estaba. Es la misma
`pointLight`, que se mueve: agregar una luz habría recompilado todos los materiales.

### E — UI (`capturas/E-ui.png`)

- La leyenda de controles es un bloque más de la barra de abajo y se abre hacia arriba,
  como los créditos.
- El sonido está arriba, pegado a la tarjeta del disco.
- La esquina derecha lleva el logo de mthd_405, como máscara con el claro de la UI.

### F — SIN LA HOJA (`capturas/F-sin-hoja.jpg`)

Se fue la hoja pegada al parabrisas.

### H — CARGA Y FLUIDEZ

Medido en el build de producción, sin caché (`performance.mark('carga:*')` para ver en
qué se va el tiempo):

| | antes | después |
|---|---|---|
| logo | 0,13 s | 0,13 s |
| escena lista, local | 13,7 s | 13,0 s |
| escena lista, red a 20 Mbps | **24,4 s** | **15,4 s** |
| bajado antes de entrar | 29,2 MB | 8,5 MB |
| interior.glb / radio.glb | 11,5 / 1,0 MB | 2,9 / 0,3 MB |
| cuadros > 33 ms después de entrar | 0 | 0 (peor: 18 ms local, 18 ms a 20 Mbps) |

- Los lightmaps del interior y de la radio pasaron de PNG a WebP 95, sin diferencia
  visible y con un error medio de menos de 1/255 (`scripts/glb_webp.py`).
- El arte de los 19 discos (74 imágenes, 11 MB) baja **después** de entrar, de a seis, y
  se sube a la placa de a una imagen por cuadro.
- **Fuga:** los anillos de los discos no se liberaban al desmontar; se perdían 11
  geometrías por corrida del flujo. Ahora quedan estables (629 en tres corridas). Texturas
  y programas ya estaban estables (216 / 158) y no hay texturas duplicadas: el arte se
  comparte por ruta.
- **Lo que no baja más:** en local el tiempo es compilar ~130 programas de shader. En esta
  máquina compilar bloquea el hilo principal aunque se pida en paralelo (lotes de 10
  mallas = cuadros de 350–790 ms). Mandarlo a segundo plano rompería la regla de 33 ms, así
  que el precalentado sigue detrás del logo. Probado y descartado: subir el arte como
  ImageBitmap y parar el render mientras React monta cada paso. El total no cambió.

### I — CAJA (`capturas/I-caja-antes-despues.jpg`, `I-caja-abierta-material-clay.jpg`)

- **La franja vacía** (D1). El librito cuadrado iba corrido hacia la apertura y la franja
  de 21 mm contra la bisagra mostraba el canto del disco, la muesca y el lomo macizo de
  acrílico. Ahora el librito es concéntrico con el disco y lo tapa entero. Un riel del
  plástico de la bandeja llena cada costado hasta la pared, como en la referencia 06.
- Acrílico más transparente (opacidad de 0,26 a 0,17). El mapa de uso (rayas, polvo,
  huellas, de Plastic018A) va una sola vez sobre la tapa: repetido tres veces se leía el
  patrón.
- Tornasolado leve en el disco (película delgada sobre el reflejo, con el mismo techo de
  brillo que todo): 0,55 en la cara de datos y 0,2 en la impresa. Va igual en el disco
  suelto. Si no, agarrar el disco compilaba dos programas: 288 ms.

### G — LLUVIA GRABADA (commit 5a34f36)

Cinco grabaciones CC0 de Freesound, anotadas en CREDITS.md. Bajadas con tu OK, las
vistas previas en MP3 HQ. Recortadas, ecualizadas y niveladas con
`scripts/lluvia_audio.py`, en `.ogg` (Vorbis q3) con `.mp3` de respaldo.

- **Techo** (richwise 522901, el tramo de 3:15 a 5:21, el más parejo de los diez
  minutos): sin agudos, con un poco de graves. Es la base.
- **Vidrio** (nick121087 342461, entera): sin graves; quedan las gotas.
- **Calle** (eaglechopper 238019, de 6:30 a 8:36, sin bocinas ni golpes sueltos): pasabajos
  de 2,5 kHz, porque se oye a través de los vidrios cerrados.
- Los tres fondos duran 126 s y se repiten cada 120 con 6 s de **fundido cruzado** de
  igual potencia. Cada visita empieza en otro punto. Van por elementos de audio y no
  decodificados (serían 46 MB de memoria por capa). Bajan **después de entrar**: los
  pide el motor a los 13,5 s, cuando la escena ya está lista. Son 4,8 MB en ogg.
- **Cada auto que pasa** tiene su grabación (Garuda1982 613963 o TSP-Talk 846301, en
  mono), con el pico en el momento en que pasa al lado. Cada cuadro se recalcula cuánto le
  falta para pasar y la grabación se apura o se frena un poco para llegar justo. Si el auto
  para en el semáforo, se apaga y vuelve a arrancar cuando sigue. El paneo sigue al auto
  en coordenadas de la cámara. Los de la avenida suenan también: cruzan el parabrisas de
  un lado al otro, lejos y bajito.
  - **Sincronía medida** en 75 s, sobre 25 pasadas: el pico llega con menos de 0,3 s de
    diferencia en todas. Sin el seguimiento, los que frenaban llegaban a 18 s.
- **Nivel:** a la salida del bus da -35 dB con la barra en 30 %, lo mismo que la
  sintetizada. Todo va al bus de la lluvia: la barra mueve las cinco capas, y la bajada
  con la música (que vuelve al pausar) es la de siempre.
- De paso: con `?auto=1` en desarrollo el motor quedaba con el contexto cerrado y mudo
  (React monta dos veces). `dispose` ahora deja que se vuelva a armar.
- **Prueba del flujo** después de G: 43 de 43, peor cuadro 21,8 ms.
- **Falta escucharla.** Lo de arriba está medido, no escuchado. Los tramos se eligieron
  por el volumen. Si en la calle aparece una voz o una bocina, se cambia el `desde` en
  `scripts/lluvia_audio.py` y se vuelve a correr.

### PENDIENTE

- **KTX2:** hace falta `toktx` (KTX-Software), que no está instalado. WebP ya bajó la
  descarga. KTX2 bajaría memoria de placa y tiempo de subida.
- **I:** la refracción en los cantos gruesos no está; el acrílico es transparencia más
  reflejo, sin `transmission`, que en la ronda anterior emborronaba la portada. La bandeja
  sigue negra: la referencia 06 es transparente, pero el doc pide sus nervios y relieves,
  que ya están.
- El vidrio que asoma bajo el parante B del acompañante con la cabeza girada del todo es
  una abertura del modelo. Quedó como está.

## Ronda 23 — doc 11 (la referencia de Jav)

**Para verla: http://localhost:5188** (servidor de desarrollo corriendo, abierta en Chrome).

Cada tira de `capturas/J*.jpg` es: cuadro de Jav (`capturas/05-referencia-jav.png`) |
antes (el commit de antes del doc 11, `e66adbd`) | después, a la misma altura.

### LA PRUEBA

**`?prueba=flujo&discos=1`: 43 de 43 pasos, cero fallos, cero errores de consola, 82,9 s.
Peor cuadro: 19,6 ms.** Con UN disco, como siempre.

**GPU de todo el doc 11** (faroles nuevos, estelas en el asfalto, pase de aire, desgaste,
grade), medida contra `e66adbd` en el mismo Chrome, alternando, con `?fps=0` para
saturar: **+0,4 ms a 3,5 MP** (8,15 contra 8,57 ms de mediana) y **+0,55 ms a 7,8 MP**
(14,67 contra 15,22). El tope era 2 ms.

### ANTES DEL DOC 11: LO TRABADO Y LO OSCURO

- **Lo trabado** (`e66adbd`). Doc 10 no puso la escena más pesada: medido contra el código
  de antes, misma GPU. Lo que pasaba es que la pantalla es de 165 Hz (6 ms por cuadro) y
  la escena necesita entre 6 y 9: la mayoría de los cuadros salían a 6 ms y algunos a 12,
  y la cámara tropezaba. En pantallas de más de 100 Hz ahora se dibuja uno de cada dos
  refrescos: 82,4 fps, todos los cuadros entre 12,0 y 12,3 ms, cero saltos (eran 139). En
  60 Hz no cambia nada; `?fps=0` vuelve al ritmo anterior. El halo de la película pasó a
  la mitad de muestras (-0,6 ms). La prueba del flujo encontró que las animaciones
  saltaban al final con el ritmo nuevo; arreglado.
- **Lo oscuro** (`085671d`, `capturas/R23-interior-oscuro-antes-despues.png`). La versión
  sin pases que gustaba se veía bien porque el contraste de la película iba en lineal y
  mandaba a negro todo lo que en pantalla quedaba por debajo de ~47/255: casi todo el
  interior. Ahora va en espacio perceptual. Brillo medio del interior con todos los
  pases: de 12,6 a 21,9 (la versión simple estaba en 27,5: un poco más oscuro, como se
  pidió).

### 1 — FUENTES QUE SE LEEN (`capturas/J1-fuentes.jpg`)

Desde el asiento el parabrisas es una ranura: ve de unos 6° bajo el horizonte a apenas
1° por encima, y el único bolsillo más alto (a la derecha del espejo) lo tapa el kiosco.
Mapeado con rayos desde la cámara: una lámpara de calle a 6,4 m tendría que estar a más
de 160 m para entrar. Donde SÍ entra una lámpara es en la esquina de adelante de la
ventanilla del chofer, que ve la fachada de enfrente a unos 20 m hasta 2,3 m de alto. Ahí
va un **farol de pared** de brazo corto, con su abanico en la fachada y su charco. Por el
parabrisas, la calle sigue pasando la avenida con una **fila de faroles cada 12 m, de 44
a 176 m**: lo que se ve de ellos es el charco, el cono en la neblina y el reflejo, que es
como se leen los faroles desde un auto bajo. Todos salen de un solo lugar
(`src/scene/faroles.ts`), que usan la ciudad y el pase de aire.

### 2 — ESTELAS EN EL ASFALTO MOJADO (`capturas/J2-reflejos.jpg`)

El reflejo de una lámpara a 6,4 m cae a 0,78/7,18 de su distancia, y la calle que se ve
empieza a 11 m: solo las lámparas a más de 100 m dejan estela en cuadro, y en la textura
del reflector (256 px) son menos de un píxel. Por eso las estelas se calculan en el
shader del asfalto, una por farol: un lóbulo especular estirado hacia el auto, con
temblor y tramos que se cortan. Encima, el reflejo borroso se lee con 8 muestras en
vertical (se estira como en el asfalto real), tiembla de costado con el agua que corre,
y los **charcos** dejaron de ser discos oscuros tapando el reflejo: son parte del piso,
más espejo y con anillos de gotas. Se sacó el plano de la avenida transversal, que
tapaba la parte de arriba de las estelas.

### 3 — AIRE (`capturas/J3-aire.jpg`)

Un pase propio (`src/shaders/AireEffect.ts`) que por cada píxel calcula, con la
profundidad:
- **el halo de cada farol en la neblina**, con la solución cerrada de "airlight" para
  una luz puntual: la luz que el aire devuelve a lo largo del rayo hasta donde choca, así
  que termina contra las paredes y el techo del auto. Dispersión hacia adelante
  (Henyey-Greenstein) y casi nada arriba de la lámpara, para que se lea como farol y no
  como bola;
- **el velo frío de la distancia**, que respira con el viento;
- **un polvo tenue en la cabina**, proporcional al metro de aire entre el ojo y el tablero.

Va en su propio EffectPass: fusionado con el desenfoque no se veía. Solo faroles a menos
de 90 m (los de la cola están por su estela). Costo: +0,4 ms a 3,5 MP.

### 4 — TRES PLANOS DE VALOR, MEDIDOS (`capturas/J4-planos.jpg`)

Valor medio (0–255), con máscaras de profundidad: cabina < 2,5 m, calle 2,5–25 m, lejos
> 25 m.

| | cabina | calle cercana | lejos |
|---|---|---|---|
| antes | 23,2 | 38,3 | 26,1 |
| después | 24,7 | 51,7 | 62,8 |
| Jav (regiones aprox.) | 19,6 | 28,1 | 60,3 |

Antes lo lejos era más oscuro que lo cercano: no había planos. Ahora sube de cabina a
lejos como en la referencia. El velo arranca a los 10 m, y los faroles de arriba del auto
aportan menos aire, para no lavar la cabina.

### 5 — DESGASTE SUTIL (`capturas/J5-desgaste.jpg`)

En el shader del interior (`src/shaders/pbr.ts`): polvo en las caras que miran hacia
arriba (tablero y puerta), en manchas, que también vuelve más mate; brillo de uso en el
pomo y en el aro del volante donde van las manos (más oscuro y más liso); y rayitas
finas en el plástico, del ancho de un píxel a cualquier distancia. `?polvo=` y
`?marcas=` para ajustar.

### 6 — GRADE (`capturas/J6-grade.jpg`)

AgX y el sodio cálido ya estaban. Las sombras eran demasiado azules: (11, 10, 20) contra
(19, 8, 7) de Jav. Pasan de frías a levemente frías (13, 11, 17) y los negros suben
apenas. Las luces quedan donde estaban: (150, 116, 91) contra (155, 122, 102) de Jav.

### 7 — VIDA

Sin cambios de código: ya estaba. La cámara respira (4,5 mm vertical, 3,5 mm lateral,
balanceo de 0,0035), y en 1 s con tráfico cambia más de 3 niveles el 30 % de los
píxeles de la calle y el 43 % de la ventanilla (lluvia, estelas, autos), contra el 9 %
del tablero.

### WEBGPU: LA PRUEBA APARTE (`capturas/J7-webgpu.jpg`)

Rama **`prueba/webgpu`** (commit `b569c63`, worktree en `../car_cd_night-webgpu`),
página `webgpu.html`. **La escena principal no se tocó.** Es el mismo interior con su luz
horneada, desde la pose de manejo, con una calle mínima y los faroles de `faroles.ts`
como SpotLight con sombra. El aire es un volumen marchado con rayos (VolumeNodeMaterial,
del ejemplo oficial `webgpu_volume_lighting`): a resolución reducida, desenfocado y sumado.
Corre con backend WebGPU real en este Chrome.

**Lo que da:** los conos de luz quedan **cortados por las sombras** (el techo, los
parantes, las fachadas). Eso el pase de aire actual no lo puede hacer: su halo sabe
dónde termina el rayo pero no qué tapa a la lámpara.

**Lo que cuesta** (GPU a 3,5 MP, timestamps de WebGPU):

| | GPU |
|---|---|
| prueba sin volumen ni sombras | 0,66 ms |
| + sombras de 7 faroles (512²) | +0,46 |
| + volumen a 1/4, 12 pasos | +0,46 |
| + volumen a 1/2, 12 pasos | +1,57 |
| + volumen a 1/2, 24 pasos | +2,88 |
| pase de aire actual (WebGL, escena entera) | +0,40 |

A 1/4 los bordes del techo y del parante quedan con un halo oscuro (el volumen de baja
resolución se corre sobre la silueta). Para que se vea limpio hace falta 1/2: con las
sombras son unos **2 ms**, el tope entero solo para esto.

**Lo que costaría migrar:** todo lo que hace la escena hoy es GLSL de WebGL. Hay parches
`onBeforeCompile` en 4 archivos (el interior triplanar con desgaste, el asfalto mojado,
lo iridiscente), ShaderMaterial en 7 (ciudad, lluvia, máscaras de hover y lluvia,
contorno), toda la cadena de postproceso (AO, bloom, desenfoque, película, lluvia en el
vidrio, aire, contorno) está en la librería `postprocessing`, que es solo WebGL, y el
asfalto usa MeshReflectorMaterial de drei, que tampoco anda en WebGPU. Habría que
reescribir todo eso en TSL.

**Conclusión: no vale la pena migrar ahora.** Por el parabrisas, que es casi todo el
cuadro, el volumen apenas se distingue del pase actual: los conos se ven por la
ventanilla y en el aire de arriba, que desde el asiento casi no entra. Para ganar eso
habría que reescribir todos los shaders y gastar el presupuesto entero de GPU. Si los
conos cortados por sombra hacen falta, se pueden hacer en WebGL: un marchado corto a
1/4 de resolución que lea el mapa de sombra de uno o dos faroles cercanos (el de la
ventanilla y el de enfrente), sin cambiar de renderer. La rama queda para volver a
mirarla si three/drei/postprocessing maduran en WebGPU.

## Ronda 22 — doc 10

**Para verla: http://localhost:5188** (servidor de desarrollo corriendo, abierta en Chrome).

### LA PRUEBA

**`?prueba=flujo&discos=1`: 43 de 43 pasos, cero fallos, cero errores de consola, 72,6 s.
Peor cuadro: 32,2 ms.** Se corrió con UN disco, no con los 19 que pide el punto F1: es la
regla de Santi (todos los discos pasan por el mismo código, si anda uno andan todos). Se
corrió después del bloque D (43/43, peor cuadro 32,7 ms) y después del E (43/43, 32,2 ms).
La prueba suma dos pasos nuevos de D3: "se queda mirando la radio" al poner el disco y
"clic afuera: se aleja de la radio".

### A — ARTEFACTOS

1. **Las dos manchas de abajo** (`capturas/A1-manchas-antes-despues.jpg`). Eran dos
   repisas reales a la altura de las rodillas (el borde del panel de la puerta y el
   costado del túnel), fuera de foco y encendidas por el mapa de entorno, que les daba
   luz de techo aunque estén debajo del tablero. Una caja simétrica sobre el túnel apaga
   el entorno y baja el horneado en los dos huecos; ahora se leen como un canto en sombra.
2. **El lado del acompañante** (`capturas/A2-acompanante-antes-despues.jpg`). El ruido
   eran gotas lejanas convertidas en anillos cuadrados de un píxel: lejos, cada gota se
   dibuja llena y con borde suave. El grano de película pasó a escala de píxel.
3. **Destellos y línea violeta** (`capturas/A3-destellos-y-linea-antes-despues.jpg`).
   Los cuatro LEDs del tablero bajan por debajo del umbral del bloom: sin estrellas
   quietas. La línea violeta era una cara rota del modelo (un vértice suelto junto al
   tirador de la puerta): se anula al cargar, sin tocar la forma de nada.

### B — LUZ

1. **Lo de detrás del retrovisor** (`capturas/B1-cartel-kiosco-antes-despues.jpg`). Eran
   tres tubos de neón parejos de un cartel y se leían como un colectivo. Ahora el cartel
   dice KIOSCO en letras de neón.
2. **El retrovisor** (`capturas/B2-retrovisor-antes-despues.jpg`). Carcasa de plástico
   negro con un filo cálido de fresnel, y en el vidrio la calle de atrás (sodio, rojos,
   un faro) con paralaje.
3. **Los rebotes** (`capturas/B3-rebotes-antes-despues.jpg`). Rebote ámbar y rojo de la
   calle sobre lo que mira al parabrisas, el techo apenas tocado cerca del vidrio y los
   cantos con filo. Costo medido en GPU: 6,17 contra 6,62 ms, dentro del ruido.

### C — LLUVIA

1. **Más lenta** (`capturas/C1-gotas-a-tirones.jpg`). Las gotas avanzan a tirones,
   quietas la mayor parte del tiempo, y cada columna suelta una de a ratos.
2. **Todo el vidrio cubierto** (`capturas/C2-vidrios-cubiertos-antes-despues.jpg`). Sobre
   la calle negra cada gota junta un poco del resplandor del cielo y tiene filo: ya no
   quedan zonas lisas.

### D — INTERACCIÓN Y PISTAS

1. **La pista del apoyabrazos** (`capturas/D1-pista-apoyabrazos.png`). Con 6 s sin un
   clic, la rueda o una tecla (mover el mouse no cuenta), el contorno rayado de la tapa
   late una vez y arriba del borde de la tapa aparece "OPEN THE ARMREST". Se repite cada
   16 s hasta la primera vez que se abre, y después nunca más en esa visita. Desde la
   pose de cabina la tapa asoma abajo a la derecha, así que el cartel apunta a su borde
   delantero y no a su centro, que queda fuera del cuadro.
2. **La tecla de la luz** (`capturas/D2-interruptor-respira.png`). Con el apoyabrazos
   abierto, enfocado y la luz apagada, el LED respira (de 0,1 a 0,55 en 2,6 s) y el
   contorno de la tecla late una vez por apertura. La primera vez que se usa, se acaba.
3. **La cámara se queda en la radio.** Al poner un disco el foco queda en la radio. Se
   sale con la rueda hacia abajo o con un clic en cualquier lugar que no sea algo que se
   toca; un clic sobre el frente de la radio no te saca.

### E — INTERFAZ (`capturas/E-ui-antes-despues.jpg`)

Todo con el sistema de `capturas/04-referencia-ui.png`: mono en mayúsculas, bloques con
esquinas de 3 px, fondo = el color oscurecido, etiqueta en el tono medio y valor en el
pleno. Sin sombras, degradados, bordes ni desenfoque.

1. **Una barra abajo a la izquierda**: CREDITS y el slider partido. A la izquierda
   RAIN XX% en ámbar, a la derecha XX% QUIET en gris, y entre los dos un tirador blanco
   fino. Debajo sigue un `input range` de verdad (teclado y lector de pantalla); su
   pulgar mide lo mismo que el hueco del tirador, y medido, el tirador cae a 0,01 px de
   donde el navegador pone el valor.
2. **La leyenda de controles**, al costado derecho, a media altura (lejos de la barra y
   del apoyabrazos, que es donde sale la pista). Cuatro gestos con icono de mouse y de
   panel táctil: DRAG TO ROTATE, DOUBLE CLICK TO OPEN, CLICK TO TAKE, SCROLL DOWN TO GO
   BACK. CONTROLS HIDE la oculta y queda oculta en la próxima visita. Reemplaza al
   renglón de atajos de teclado.
3. **El disco puesto y el cartel del cursor**, en el mismo sistema. El disco va en el
   verde del display: PLAYING o PAUSED y el disco. El cartel del cursor es un bloque
   gris y la pista del apoyabrazos uno ámbar. También pasaron al sistema el botón de
   silencio, la ficha del disco en la mano y el panel de créditos.

Los tres puntos comparten las mismas variables y los mismos bloques, así que van en un
solo commit.

### PENDIENTE

- **La corrida con los 19 discos** no se hizo (regla de un disco). Si se quiere el número
  completo: `?prueba=flujo` sin `discos=1`, unos 16 minutos.
- **El peor cuadro de la prueba es 32 ms**; en la ronda 21 era 16,1 ms. No se buscó la
  causa en esta ronda. Puede ser la máquina o el Chrome manejado por CDP, o algo de lo
  nuevo; hay que medirlo.
- **El cartel del cursor ya no lleva corchetes** (`[Open the armrest]` → `OPEN THE
  ARMREST`), porque el sistema de la referencia no los usa. Si se los quiere de vuelta,
  es una línea.
- **Los LEDs de DashDetails pisan la radio** (viene del doc 08). No se tocaron, a la
  espera de que Santi lo pida.
- **El doc 11** (referencia de Jav) está en `docs/` y dice "después del doc 10". No se
  empezó.

## Ronda 21 — doc 09: el flujo del CD, el interruptor, la ventanilla, el drama y la calle

### LA PRUEBA

**Con el flujo nuevo, un disco: 36 de 36 pasos, cero fallos, cero errores de consola,
77 s. Peor cuadro: 16,1 ms.** Se corrió con un disco después de cada cambio de
interacción y al final: todos los discos pasan por el mismo código, así que uno alcanza.
La corrida completa de los 19 se hizo una vez (360 pasos, cero fallos, 972 s) y sirvió
para encontrar el tirón de abajo.

La primera corrida completa (360 pasos, cero fallos, 972 s) encontró un cuadro de
**1113 ms** en el primer paso, con 15 programas compilados de golpe. Causa: esconder un
grupo que tiene luces puntuales cambia la cuenta de luces de la escena, y three.js
recompila TODOS los materiales iluminados. Lo hacían dos cosas nuevas de este doc:

- el fundido de los autos en los extremos del carril ponía `visible = false` al auto
  entero, faros incluidos;
- la sonda de entorno escondía el grupo del tráfico para sacar la foto sin él.

Ahora el auto se funde bajando el color de sus luces (nunca se esconde) y la sonda
esconde solo mallas y sprites y pone las luces en cero mientras saca la foto. Después
del arreglo, el primer paso tarda 10,6 ms y ningún cuadro de la corrida pasa de 33 ms.

### A — EL FLUJO NUEVO DEL CD (`capturas/A3-asomado-y-no-disc.jpg`)

1. Girar la caja manteniendo el clic y abrirla con doble clic: como estaba.
2. **Caja abierta: un clic sobre el disco lo saca** (no el final de un arrastre, que
   sigue girando la caja). El doble clic que llega detrás ya no cierra la caja. Cartel:
   "Click to take the disc".
3. Con el disco en la mano la cámara va sola a la radio y el disco entra en la ranura.
4. **Expulsar: el disco sale a medias y se QUEDA asomado.** No vuelve solo a ningún
   lado. Cartel: "Click to take it out". La ranura invisible, que está delante del
   disco asomado, le pasa el clic al disco.
5. Un clic en el disco asomado lo saca: vuelve a su caja y la caja a su lugar.
6. Radio vacía: el display dice **NO DISC** y se puede poner cualquier otro, también
   con un disco todavía asomado (el asomado vuelve a su caja).
7. La prueba sigue este flujo exacto en cada uno de los 19 discos.

Dos arreglos que salieron de correrla: el disco recortado por el frente no se
precalentaba (350 ms al poner el primer CD; ahora se dibuja durante el precalentado) y
el reproductor de YouTube recibía `stopVideo` antes de estar listo y tumbaba la página.

### B — EL INTERRUPTOR ENCASTRADO (`capturas/B1-interruptor-encastrado.jpg`)

Estaba flotando a 2,8 cm del borde. Ahora es una tecla basculante con su marco rebajado
y un LED ámbar mínimo, encastrada en la pared del hueco del apoyabrazos, del lado del
conductor, cerca del borde y de la bisagra. Es una pieza del auto: está siempre, no
aparece con la tapa. Clic con sonido y contorno como el resto; la prueba la recorre.

### C — LA VENTANILLA MOJADA PAREJA (`capturas/C1-ventanilla-antes-despues.jpg`)

Tres causas, medidas con rayos desde el ojo y con la máscara de agua:

- el plano del vidrio empezaba en y 0,75 y la abertura baja hasta 0,63: el tercio de
  abajo no tenía vidrio. Se movió afuera (x 0,80, delante de la puerta) y cubre la
  abertura entera;
- el barrido del limpiaparabrisas se calculaba en todos los vidrios: sobre la
  ventanilla pasaba un arco y detrás quedaba seca. Ahora solo en el parabrisas;
- los parches del viento iban de 0 a 1; el más barrido conserva ahora el 55 % del agua.

### D — MÁS DRAMÁTICO (`capturas/D1-drama-antes-despues.jpg`)

Lo plasticoso era sobre todo **reflejo**, no relleno: medido, el 40 % de la luz del túnel
de la consola venía del mapa de entorno, que hacía brillar parejo la cara de la radio
con el azul de la ventanilla. En el shader de todos los materiales horneados:

- el relleno difuso del entorno baja a la mitad;
- una curva sobre el horneado **solo hunde** las sombras (debajo de un pivote), con piso
  para que dramático no sea negro;
- el reflejo se apaga donde el horneado dice que no llega luz, hasta un 30 %;
- el reflejo rasante se queda entero en los cantos: recorta rejillas, bordes de la radio
  y de la consola como en `00-referencia-mood.png`.

Los valores quedan en `window.__drama` para afinar en vivo. La radio, el display y la
consola se siguen leyendo; el túnel de la consola y el piso quedan en penumbra.

### E — LA CALLE (`capturas/E1-luces-antes-despues.jpg`)

Recorrida cuadro a cuadro, quieta (`?quieto=1`) y en movimiento, con cada emisor
proyectado y anotado sobre la captura. Lo que no tenía sentido:

- **Dos vidrieras paradas en medio de la calle**: pasan a la planta baja del edificio de
  enfrente, con la gente con paraguas por delante.
- **Dos carteles EN el carril** (los autos los atravesaban): fuera. Medido, sacarlos le
  cambia al interior menos de un nivel de 255.
- **Una franja ámbar flotando en el cordón**: es la vitrina de un puesto de diarios,
  adentro de la vereda. El tótem rojo tiene pie y cuerpo.
- **El farol de enfrente** colgaba de una vara casi vertical en el aire: poste en la
  vereda y brazo de verdad.
- **FARMACIA y LOTERÍA** miraban hacia adentro del edificio: no se dibujaban.
- **Neones que parpadeaban** cortando de un cuadro mientras su luz no los seguía: fijos.
- **Los faros del auto que pasaba en el cuadro 25** quedaban congelados en los reflejos
  del tablero: la sonda de entorno se saca sin el tráfico.
- **Los autos se atravesaban**: cada carril iba a velocidad fija. Ahora cada auto maneja
  con el modelo de conductor inteligente (IDM): sigue al de adelante, frena en la línea
  con el rojo y arranca en fila. Medido en un ciclo entero (2997 cuadros): cero
  superposiciones, ningún cruce adentro de la esquina. Freno con histéresis para que las
  luces no titilen, rebote de suspensión a 1 Hz y no a 14 (los faros temblaban), luces
  que se encienden en los extremos del carril (el de contramano aparecía de golpe con
  los faros prendidos), guiño solo llegando a la esquina.

Y para mejorar el entorno: **el semáforo cambia** (reloj compartido en `semaforo.ts`,
ciclo de 36 s) y **la avenida de adelante tiene tránsito**: seis autos cruzan cuando a
nuestra calle le toca el rojo. Los edificios de las esquinas se cortan donde empieza la
avenida. GPU: +0,3 ms (7,48 contra 7,74 ms de mediana), dentro de los 2 ms.

### DESPUÉS DEL DOC: EL DISCO ASOMADO Y LA RUEDA COMO ZOOM

- **El disco expulsado se ve** (`capturas/A4-disco-asomado-antes-despues.jpg`, misma
  cámara arriba y abajo). Estaba al revés, con la cara espejada arriba: desde la pose
  de radio la cámara lo ve casi de canto (11 grados) y esa cara reflejaba el interior
  oscuro. Ahora entra con la etiqueta arriba, como en un equipo de verdad, y asoma
  50 mm en vez de 38: se lee una medialuna encima del display, sin tapar el texto ni
  la botonera. Probado con luz propia sobre la etiqueta: no cambiaba nada, se dejó.
- **La rueda es el zoom.** Hacia arriba sobre el equipo te acerca a la radio; sobre la
  tapa del apoyabrazos te inclina y la abre (lo mismo que el clic). Hacia abajo sale
  del todo de lo que estés mirando: cierra el apoyabrazos y te endereza de una. Sobre
  la perilla sigue siendo el volumen y nunca te saca de la radio; con un disco en la
  mano, hacia abajo lo guarda. Un gesto hace una sola cosa (`ui/rueda.ts`): el panel
  táctil de una Mac manda decenas de eventos por gesto más la inercia, y sin agrupar
  un solo deslizamiento soltaba el disco, cerraba el apoyabrazos y te alejaba. El
  pellizco y el deslizamiento de costado no cuentan. La pista de abajo lo dice: "esc
  or scroll down to step back". La guantera y la visera no están en la escena desde
  hace varias rondas, así que no tienen zoom.
- **Prueba con un disco: 41 de 41, peor cuadro 16 ms**, con cinco casos nuevos de la
  rueda (acercarse a la radio, volumen sin zoom, alejarse, acercarse y abrir el
  apoyabrazos, cerrarlo y alejarse con una ráfaga de seis eventos). Para acercarse a
  la radio desde la cabina la prueba apunta corrigiendo a medias, porque la cabeza
  sigue al mouse y el equipo se corre cuando el puntero va hacia él.

### PENDIENTE

- Los LEDs rojos del tablero (DashDetails) se superponen con la radio desde algunos
  ángulos: quedó del doc 08 sin respuesta, no los moví.
- Con el rojo, la fila de autos llega hasta el nuestro y sus luces de freno hacen una
  mancha roja grande en el parante izquierdo. Es lo que pasa en una esquina de verdad y
  coincide con la referencia 00, pero se puede acortar la fila si molesta.
- Una ventana de departamento del edificio de la derecha queda más brillante que el
  resto.

## Ronda 20 — doc 08: selección, el CD en la mano, la radio modelada y el pulido

### LA PRUEBA

**Completa, 19 de 19 discos: 259 pasos, cero fallos, cero errores de consola, 354 s.
Peor cuadro de toda la corrida: 17,5 ms.** Además, con un disco, después de cada cambio
de interacción (25 pasos, cero fallos cada vez) y en tres tamaños de ventana: 1280 x
800, 800 x 900 y 1400 x 560.

### A — EL CONTORNO SIGUE AL OBJETO (`capturas/A1-contorno-sigue-al-objeto.jpg`)

La máscara se dibuja adentro del `update` del efecto de contorno, o sea durante el
render del compositor, con la cámara y las matrices del MISMO cuadro. El fundido de
salida sigue dibujando el objeto que se fue en su posición actual, y cada objeto tiene
su fuerza propia: pasar rápido de uno a otro apaga uno y prende el otro. Medido con la
cámara moviéndose 80 px por cuadro: el contorno queda a 3,8 px del objeto (mediana).
La tira A1 son doce cuadros seguidos de la perilla con la cámara en movimiento.

### B — EL CD EN LA MANO

- **B1, nunca sale del cuadro.** El disco vive en el espacio de la cámara, no del
  mundo: antes, mientras la cámara viajaba a la radio, el disco "se quedaba atrás", y
  atrás era más cerca del lente (la prueba lo midió a 20 cm de la cara, ocupando 1,4
  veces el alto de la pantalla). Ahora su esfera se recorta al 80 % central con la
  profundidad real, y se ubica DESPUÉS de que la cámara se movió (prioridad 0.5, la
  misma lección que el contorno). Va a 40 cm en vez de 30: a 30 ocupaba el 58 % del alto
  y el recorte no lo dejaba ir a la mano, quedaba tapando el display.
- **B2, near.** Queda en 5 cm, que ya estaba en el rango que pide el documento. Lo más
  cerca que hay desde la pose de radio es el disco en la mano (32 a 64 cm) y el frente
  del equipo (57 cm), muy lejos de cortarse.
- **B3.** Agarrar el disco lleva la cámara sola a la radio con el disco en la mano; la
  caja vacía vuelve a su lugar en la consola, abierta.
- **B4.** La ranura lo atrapa desde unos centímetros: alcanza con dejarlo un instante
  en la boca (0,35 s) o soltarlo cerca; se alinea solo y entra tapado por el frente.
  Soltado lejos vuelve a la mano, no se cae ni desaparece. Lo mismo si soltás el clic
  fuera de la ventana o cambiás de pestaña.
- **B5.** Casos nuevos en la prueba: el disco en el cuadro durante 60 cuadros y en ocho
  posiciones extremas del puntero, soltar lejos, rueda hacia atrás, soltar fuera de la
  ventana, cambiar de pestaña.

### C — LA RADIO, MODELADA POR SCRIPT (`blender/radio_modelo.py`)

Clay: `capturas/C2-radio-clay.jpg`. Control Blender contra web desde la pose de radio:
`capturas/C1-radio-blender-vs-web.jpg`.

- **Medidas de un single DIN de los 90**: marco 206 x 58 mm que tapa el hueco medido
  (201,5 x 54,2), nariz desmontable 200 x 53 x 4,3 mm con el canto redondeado.
- **Piezas separadas con su pivote**: `radio_body`, `radio_bisel`, `radio_display`,
  `radio_slot`, `radio_cortina_sup/inf`, `radio_knob_vol`, `radio_btn_*` (prev, play,
  next, eject, vol_menos, vol_mas) y sus `radio_icono_*`. El export de este script NO
  aplica la posición, así que el nodo del glb trae el pivote, y `HeadUnit` toma de ahí
  dónde va cada cosa: el modelo manda.
- **La ranura**: abertura de 125 x 2,2 mm, labio plateado con chaflán hacia adentro
  (agarra el filo de luz), cavidad negra de 3,5 cm y dos cortinas de fieltro que se
  abren cuando el disco las atraviesa.
- **Forma corregida contra referencias** antes de materializar. El primer clay copiaba
  la procedural (ranura abajo, botones apretados al lado de la perilla). Comparado con
  equipos de CD de la época —la foto de dominio público "Kenwood KDC-W4527" de Wikimedia
  Commons y la familia Pioneer DEH / Sony CDX— quedó: ranura arriba casi de lado a
  lado, display grande con marco plateado, perilla al costado, fila de teclas anchas
  abajo y el eject chico al lado de la ranura.
- **Partes que se pierden, encontradas y medidas**:
  1. La radio VIEJA, la que viene dibujada en el tablero del modelo, sobresale hasta
     -0.4262 (su perilla) y -0.4276 (botones y esquinas), y la cara nueva estaba en
     -0.4296: se veía la perilla vieja atravesando el display. Medido vértice por vértice
     en el navegador. El equipo avanzó 4,5 mm (cara en -0.4251) y el marco llega a
     -0.4266, así que la tapa entera.
  2. Los íconos que apuntan a la izquierda (anterior) tenían las caras al revés y el
     navegador los descartaba: el "anterior" era una rayita.
  3. El LCD salía cabeza abajo sobre la geometría del glb (las UV de glTF vienen con la V
     invertida); va en un plano propio con el tamaño y el lugar del glb.
  4. La luz horneada no se conectaba: el material del horneado nace como `body.001` y
     se lo buscaba por nombre. Ahora se lee de la malla.
  El script además revisa caras sin área y aristas abiertas en cada pieza: cero.
- **Luz horneada** en Cycles con las mismas luces y albedos que el interior
  (`--bake` sobre `radio_base.blend`), como lightMap del frente.
- **Display legible desde la pose de radio** (TRACK 01 / SPEAK TO ME se lee en la
  captura C1), íconos que se iluminan en verde con el equipo prendido.
- Se borraron `src/cd/RadioModelo.tsx` y `blender/radio_prueba.py`: el enchufe para una
  radio hecha a mano y su carta de ajuste, que escribía el mismo `radio.glb`.

### D — PULIDO

- **El disco en la mano tiene inercia**: un resorte subamortiguado (zeta 0.72) en vez
  del exponencial. Al soltarlo lejos vuelve y se pasa un pelo, como algo con peso.
- **El tirón del mecanismo**: entrando, la mano empuja a velocidad de mano hasta el 62 %
  del recorrido (0,4 s) y ahí los rodillos lo chupan en 0,15 s. Simulado fuera del
  navegador antes de ponerlo: estable, el sobrepaso queda adentro, donde no se ve.
- **La tapa rebota apenas** contra el marco al cerrarse (restitución 0.12, solo si llega
  con velocidad; no alcanza para que se vea la fila de discos). Abriendo ya frenaba al
  final: es el resorte de la ronda 19.
- **Teclas que se hunden** 1,4 mm con un pulso de 0,16 s y vuelven solas.
- **GPU**: medido con la consulta de tiempo de WebGL2 desde la pose de radio, con el
  equipo y sin él: 5,7 ms contra 6,0. El equipo nuevo no cuesta nada medible (tapa lo
  que hay detrás). Muy dentro del presupuesto de 2 ms.

### QUÉ QUEDÓ PENDIENTE

- **Los testigos rojos de `DashDetails.tsx`** están 8 cm por delante de la cara de la
  radio: desde la pose de radio caen sobre la fila de teclas y se leen como luces del
  equipo. No los toqué porque son de la composición del tablero; si querés, los bajo
  al instrumental de verdad.
- **El frente es oscuro de noche.** Es lo honesto con esta luz, y lo que se lee son el
  LCD, los íconos encendidos y los filos plateados; el relieve de las teclas se ve
  apenas. Si lo querés más legible, la palanca es una luz de cortesía del tablero, no
  aclarar el plástico.
- El lightmap del equipo es de 1024 px y pesa casi todo el `radio.glb` (1 MB).
- No se grabó video del contorno: la evidencia es la tira de doce cuadros (A1) y la
  medición de 3,8 px.

## Ronda 19 — el apoyabrazos se abre con un clic

Decisión de Santi: "Pasalo a un clic". Un clic sobre la tapa (o sobre una caja que
asoma con la tapa cerrada) te inclina sobre el apoyabrazos y la abre, como pide el
documento 07 (1.3.1). Para que no sea "abrirla de una", la tapa espera 0,4 s
(`ESPERA_TAPA` en `src/cd/Console.tsx`) a que llegue la cámara: el apoyabrazos se ve
cerrado de cerca un instante y recién ahí se levanta. Si la tapa ya estaba abierta y
estás lejos, el clic solo te acerca; no cierra lo que no ves.

Prueba: a pedido de Santi, ya no se corren los 19 discos para un cambio así; alcanza
con uno (`?prueba=flujo&discos=1`). **21 pasos, cero fallos, cero errores, peor cuadro
20,9 ms.**

## Ronda 18 — sin reproductor a la vista, las gotas horneadas, y la costura que no era

### LA PRUEBA

**19 de 19. 274 pasos, cero fallos, cero errores de consola, 311 s. Peor cuadro de
toda la corrida: 15,2 ms.** Ninguno por encima de 33.

### LO QUE SE VE DEL DISCO QUE SUENA (pedido tuyo de esta ronda)

"La experiencia es escuchar un disco en el auto, no ver el disco en un reproductor."
La tarjeta de abajo a la derecha —el video de YouTube de 260 x 260, el tema, el canal,
el link— se fue entera. Queda un renglón chico arriba a la izquierda: artista y disco,
nada más. El tema, el tiempo y la pista los dice el display del equipo, que es donde
se miran en un auto.

El reproductor sigue existiendo, porque es el que suena, pero en una caja de 200 x 200
transparente, sin clics y detrás del lienzo. No un píxel ni `display: none`: con
`display: none` el iframe no suena, y con un píxel hay navegadores que lo dan por no
visible y lo estrangulan.

**Esto va contra las reglas de YouTube para el reproductor embebido**, que piden que
esté a la vista. Quedó dicho y lo decidiste vos, igual que con el arte de los discos.

### BLOQUE C1 — LAS GOTAS HORNEADAS (`T5-gotas-antes-despues.jpg`, `T6-azulejo-de-gotas.jpg`)

`blender/gotas_tile.py` arma 20 x 20 cm de vidrio con **2.432 gotas de verdad**
—casquetes de esfera achatados, del tamaño que tienen, sin pisarse salvo 26 que se
juntaron en forma de maní— y hornea la normal y el espesor a una textura de 2048,
periódica. Tarda 13 segundos en la GPU. El shader del parabrisas la repite sobre el
vidrio en metros en lugar de las cinco capas procedurales; `?gotas=proc` trae las de
antes para comparar.

Lo que una grilla no podía dar y el azulejo da solo: gotas que se rozan, formas que no
son círculos, densidad que cambia de una zona a otra. Que es lo que tiene la
referencia de nitidez, donde el vidrio está tanto o más poblado que esto.

La dispersión es un Poisson de radio variable escrito en Python y no Geometry Nodes,
que es lo que decía el documento: el Poisson de Geometry Nodes usa una sola distancia
mínima, y con radios de 0,3 a 2,5 mm o las chicas quedan ralas o las grandes se pisan.

Tres problemas al llevarlo a pantalla, los tres medidos:

1. **Salía sembrado de discos grises, como sal.** La textura se lee por un mipmap tres
   o cuatro niveles abajo, donde el espesor de una gota chica ya se promedió con el
   vidrio seco; con un umbral de espesor fijo casi toda la gota quedaba "en el
   borde", y el menisco —un filo claro que se suma— se la comía entera. El borde ahora
   se resuelve con `fwidth`: mide un píxel siempre.
2. **En las zonas de cruce volvía el gris.** Hay dos lecturas del azulejo cruzadas por
   zonas de un palmo, para que no se vea que se repite cada 20 cm, y promediarlas daba
   medias máscaras. Ahora no se promedian: lo que se cruza es el umbral de cada una.
3. **Costaba 1,3 ms de GPU.** Leyendo cada lectura solo donde aporta y con
   anisotrópico 4: **6,79 ms contra 6,65 de las capas viejas**, en la misma toma.

El criterio del documento, medido sobre la máscara de agua sola a 1920x1080:

| | zona central | zona derecha |
|---|---|---|
| entre 2 y 6 px | **53 %** | **54 %** |
| hasta 12 px | 100 % | 99 % |
| mediana | 2,3 px | 3,0 px |

"La mayoría entre 2 y 6, alguna hasta 12": se cumple. Lo que pasa de 12 son las
juntadas.

### LA COSTURA DEL PARABRISAS: NO ERA EL LIGHTMAP

La ronda pasada la anoté como "está en el lightmap". Estaba mal, y el error vale la
pena: apagar el lightmap la hacía desaparecer, pero solo porque dejaba esa zona a
oscuras. La raya era luz SUMADA, y sin luz debajo no había nada que sumar.

Lo que la encontró: tirando rayos sobre esa fila, a la izquierda pegan en una malla y
a la derecha en otra, las dos continuas a través de la raya. Leyendo los texeles del
lightmap justo ahí: parejos, ~85, sin raya. Una recta de punta a punta, a fila fija,
cruzando objetos distintos no es geometría: es un borde de textura en pantalla. Con el
posproceso apagado no está; con solo el pase de lluvia, está entera.

La máscara de vidrios es de media resolución y se leía con filtro lineal. En el borde
de arriba del parabrisas, escondido detrás del techo, el filtro mezclaba un texel de
vidrio a 1,1 m con uno vacío a 0 m y entregaba **un vidrio inventado a medio metro**,
más cerca que el techo: durante una fila llovía sobre el techo, con su bruma y su
dispersión. Ahora presencia y distancia se leen del texel entero. Las filas 203-204
del lienzo pasan de 42 a 34, como sus vecinas.

### TIEMPO DE GPU

| | ms (cuartil inferior) |
|---|---|
| capas procedurales, toma quieta | 6,65 |
| azulejo, toma quieta | 6,79 |
| final, con tráfico, 120 muestras | 6,69 |

Con el tráfico andando el número oscila entre 6,3 y 7,8 según por dónde pasen los
autos; la comparación que vale es la de la toma quieta (`?quieto=1`), donde la única
variable es la que se cambió.

### LOS 210 TEMAS SUENAN

Lo que la ronda pasada quedó como "no se puede verificar" se pudo. La prueba del flujo
fabrica sus eventos y el navegador no los cuenta como gesto humano, así que no hay
audio; pero el panel del navegador manda clics de verdad, y un solo clic real alcanza
para habilitarlo. Con eso se le pregunta al **reproductor**, no al store, en qué
estado está (`window.__yt.diagnostico()` en desarrollo).

Disco por disco y tema por tema: **los 210 temas de los 19 discos llegan a PLAYING y
avanzan**, ninguno cae como no insertable, ninguno dispara el aviso del display. Y es
con el reproductor escondido de esta ronda: en una caja transparente detrás del
lienzo, suena igual.

### QUÉ QUEDA

1. **El apoyabrazos en un clic** (1.3.1 del documento 07) sigue en dos, por tus
   palabras en `Console.tsx`. Si lo querés en uno, son dos líneas.
2. **La radio modelada** sigue esperando tu `radio.glb`.

## Ronda 17 — las tres fases de `docs/07-sesion-larga.md`

### LA PRUEBA, AL FINAL DE TODO

**19 de 19. 274 pasos, cero fallos, cero errores de consola, 315 s. El cuadro más
lento de toda la corrida: 21,9 ms. Ningún cuadro por encima de 33 ms.**

Que es, literalmente, la condición que el documento pone para dar la fase 1 por
terminada. Pero el número de arriba no es el que había, y la diferencia no es que la
escena mejorara: es que la prueba estaba midiendo mal.

#### La prueba se estaba haciendo trampa a sí misma

Venía corriendo con `?auto=1`. Esa bandera **saltea el precalentado entero** —está
escrito en `Precalentar.tsx` desde que existe: "el precio es que con esta bandera las
transiciones tienen el tirón que el bloque F vino a sacar"—. O sea que la prueba
medía exactamente el tirón que el proyecto ya había resuelto, y de paso lo escondía:
los cuadros lentos de verdad se perdían entre los del arranque.

Costo de no haberlo visto antes: una ronda persiguiendo un cuadro de 900 ms al entrar
a mirar un disco. Con el precalentado hecho son 25.

Ahora la prueba **se niega a arrancar con `?auto=1`** y espera sola a que la escena
esté lista, que es lo mismo que espera un jugador.

#### El camino, medido

| | antes de la ronda | después |
|---|---|---|
| peor cuadro, 3 discos | 1480 ms | 26 ms |
| pasos con cuadros > 33 ms | 17 de 44 | 0 de 44 |
| entrar a mirar un disco | 147 ms | 25 ms |
| abrir el apoyabrazos (1ª vez) | 180 ms | 26 ms |
| poner el primer CD | 352 ms | 76 ms |
| corrida completa, 19 discos | — | **21,9 ms el peor** |

---

### FASE 1 — INTERACCIÓN

#### 1.1 El disco entra y sale por la ranura (`T0-disco-en-la-ranura.jpg`)

Lo que había era un rectángulo gris que aparecía un segundo sobre el frente y se
apagaba: el disco "se lo tragaba todo" sin que se viera entrar nada.

Tres decisiones que no son obvias y que son todo el punto:

1. **El disco entra ACOSTADO.** Lo que pasa por una rendija de cuatro milímetros es
   el CANTO del disco. La primera versión lo puso parado, paralelo al frente, y así
   no hay "medio adentro" posible: un disco paralelo al frente está entero de un lado
   o entero del otro, y el recorte no cuenta nada.
2. **Recorte y no oclusión.** Lo natural sería dejar que el frente lo tape, pero un
   CD mide doce centímetros y el frente del equipo cinco y medio de alto: no hay nada
   detrás que pueda taparlo. El plano de recorte hace lo que haría la chapa.
3. **Expulsa 38 mm, no la mitad del disco.** Con 60 mm el disco tapaba la botonera
   entera.

#### 1.1.2 / 1.1.4 / 1.1.5 La caja vacía (`T4-caja-vacia-y-llena.jpg`)

El estado nuevo es uno solo, `enRanura`, y lo que vale la pena contar es por qué NO
es `loadedId`. Al expulsar, `loadedId` queda en null —el equipo no tiene disco, el
display dice NO DISC— pero el disco sigue asomando. Son dos preguntas distintas:
"qué está sonando" y "dónde está el disco". Mezclarlas era lo que hacía que al
expulsar el disco se evaporara.

De ahí sale todo lo demás sin guardar nada más: una caja está vacía cuando su disco
es `enRanura`; poner otro disco devuelve el anterior a su caja solo; agarrar el que
asoma es `enRanura = null`.

#### 1.1.6 El aviso en el display (`T3-aviso-display.jpg`)

Saltar el tema que YouTube no deja insertar ya se hacía; faltaba decirlo. Ahora el
display pone TRACK UNAVAILABLE parpadeando, y DISC ERROR si se cae el disco entero.
Tapa la pantalla entera: un aviso que hay que encontrar entre el número de pista y la
barra de volumen es lo mismo que no estar.

**Lo que no se pudo verificar:** que los 19 suenen DE VERDAD. El navegador no deja
que arranque audio sin un gesto humano, y los eventos que fabrica la prueba no son
gestos humanos. La prueba verifica el estado del reproductor, no el sonido.

#### 1.2 Cámara, y los tirones que encontró

Tres causas distintas, las tres encontradas midiendo y ninguna donde parecía:

**1. Cambiar de pose recompilaba toda la cadena de post (140 ms).** El
`DepthOfField` de @react-three/postprocessing tiene `focalLength` entre las
dependencias con las que CONSTRUYE el efecto: cambiarlo tira el efecto y arma uno
nuevo, y un efecto nuevo obliga al `EffectComposer` a recompilar el programa de la
cadena entera. Y la banda de foco cambia en cada pose. `focalLength` es el nombre
viejo y deprecado de `focusRange`, que sí está en la lista de propiedades vivas del
envoltorio: mismo uniform, misma imagen, sin recompilar.

Parecía el costo de montar la caja del CD —es lo que está pasando en ese momento— y
no lo era: con la caja sin montar el tirón seguía ahí, y con el post apagado
desaparecía.

**2. Lo que el precalentado no DIBUJABA no estaba precalentado.** Compilar un
material y subir lo que necesita son dos cosas distintas: la geometría y las
texturas se suben la primera vez que el objeto se dibuja. Había tres formas de que un
objeto no se dibujara nunca durante el precalentado, y las tres pasaban:

- *Fuera del campo de visión.* La fila de diecinueve cajas está a la altura del codo,
  abajo y atrás de donde mira la cámara al arrancar. Ahora el recorte por campo de
  visión se apaga mientras se precalienta.
- *Dibujado de a diez y nunca en un cuadro de verdad.* three elige una variante u
  otra del programa según cómo quede el material EN EL CUADRO, y eso no se resuelve
  con diez objetos sueltos. Después de cada paso van seis cuadros enteros, y al final
  una compilada de la escena completa: catorce programas más.
- *Escondido por el propio estado que se precalienta.* Con un disco en la mano —que
  es parte del estado— la caja de ESE disco no se dibuja, porque su hueco en la fila
  queda vacío. Era la única caja que no se precalentaba nunca, y la que costaba el
  tirón entero.

**3. El logo de carga se levantaba antes de tiempo.** El 100 no es un número: es la
señal de que la escena está lista. Los lotes del último paso llegaban a 100 solos, y
la limpieza posterior pisaba lo que el que estaba mirando hubiera tocado.

#### 1.3 Cajas, apoyabrazos y zooms

Verificado por la prueba, que lo recorre entero en los 19 discos. Una diferencia con
el documento que **se dejó como está, a propósito**: el punto 1.3.1 pide que el
primer clic en el apoyabrazos cerrado lo abra. Hoy el primer clic te inclina sobre él
y el segundo levanta la tapa, y el motivo está escrito en `Console.tsx` con tus
palabras: *"Abrirla de una es como un poco raro"*. Eso es posterior al documento 05 y
lo contradice, así que gana lo último que dijiste. Si querés volver al clic único,
son dos líneas.

---

### FASE 2 — VISUAL

#### La costura del parabrisas: no se arregló, pero se sabe qué es

> **Corregido en la ronda 18:** lo de abajo es incorrecto. No estaba en el lightmap;
> era la máscara de vidrios del efecto de lluvia. Ver arriba.

Que es la mitad del trabajo y lo que faltaba. Medido sobre el pico de brillo de esa
fila de píxeles:

| | pico |
|---|---|
| normal | 4,5 |
| sin `lightMap` en el interior | **0,5** |
| con rugosidad rasante | 4,4 |
| sin mipmaps | 4,1 |
| rehorneado con el triple de separación entre islas | 4,8 |

No es geometría —que es lo que decía el LOG—, ni reflejo, ni filtro: es un valor
escrito en la textura horneada, en el borde donde el techo se junta con el marco del
parabrisas. Puede ser legítimo (ahí hay un canto vivo y la luz cambia de golpe) y el
problema sea sólo que a un píxel, sin multimuestreo, un canto vivo se dibuja como una
raya. Queda `--margen` en el script de horneado con la cuenta escrita.

#### El brillo del CD en la mano (bloque F1)

Medido girándolo: en el peor ángulo de un barrido de 60 posiciones, la zona del disco
tiene 974 píxeles al tope de 255 sobre 525.600, un 0,18 %, que es el reflejo
especular que un CD tiene de verdad. La calle, en el mismo cuadro, tiene 6.703. O sea
que la regla del documento —"el punto más brillante del CD no puede superar a la luz
más brillante de la calle"— se cumple. **No se tocó nada.**

#### Lo que NO se hizo de la fase 2

- **El bloque C1 (gotas horneadas en Blender).** Es un proyecto entero: tile de 20 cm
  con Geometry Nodes, horneado de normales y espesor a 2048, y repetido en
  coordenadas de metros. No entró.
- La legibilidad de la radio y la consola se miró en captura y se dio por buena (ver
  `T0` y `T3`), sin cambios.

---

### FASE 3 — ENTORNO (`T1-calle-reguero.jpg`, `T2-colectivo-y-taxi.jpg`)

Lo que había eran seis cajas iguales con dos esferas blancas adelante y dos
rectángulos rojos atrás, todas con los faros a la misma distancia.

**El criterio de dónde poner el trabajo:** a veinte metros, de noche y bajo la
lluvia, de un auto no se ve la chapa. Todo lo de afuera pasa por el desenfoque de la
lente, por la bruma del parabrisas y por el grano, así que modelar mejor la
carrocería no devuelve un solo píxel. Lo que sobrevive a esa cadena son las FUENTES y
lo que las fuentes dejan sobre el asfalto mojado.

- **Cuatro tipos con medidas de verdad, y la separación entre faros es lo que los
  distingue:** 1,22 m un auto, 1,46 una camioneta, 2,00 un colectivo. No es un número
  de diseño: es lo único que te dice, de lejos, qué tan grande es lo que viene.
- El colectivo lleva la tira de ventanillas encendidas, que es lo que lo nombra; el
  taxi, el cartel amarillo del techo.
- **Luces de freno** (tres veces la trasera, más el tercer stop) y una camioneta que
  frena en el semáforo, espera y arranca. No es "velocidad = 0": desacelera, y lo que
  se ve de eso es que el freno se prende ANTES de que el auto se detenga.
- **Guiño a 1,4 Hz**, que es el ritmo de un relé de verdad.
- **El reguero del faro sobre el asfalto**, estirado hacia la cámara. Es un plano
  aditivo y no una luz: una luz daría un charco redondo, que es lo que da una
  superficie mate, y el asfalto mojado devuelve la luz ESTIRADA en la dirección en
  que lo mirás. El espejo de la calle no alcanzaba: a 256 px y con desenfoque 300, un
  faro de diez centímetros a veinte metros es medio píxel.
- **El agua de las ruedas**, dos manchas aditivas bajas que sólo existen cuando hay un
  faro cerca iluminándolas.

El reguero y el spray se apagan de lejos Y de cerca. De cerca porque el reguero
necesita una tirada de asfalto entre la luz y vos, y con el auto al lado lo que se
veía era una mancha blanca de media pantalla.

#### La gente: se queda, pero cruzando enfrente

El documento pedía decidirlo comparando capturas. Comparar no alcanzaba, por una
razón tonta: **no aparecían nunca.** Estaban en la vereda de este lado, a dos metros
y medio de la puerta del acompañante, o sea detrás del montante y fuera de los topes
de mirada. Proyectando sus recorridos enteros contra la cámara —cada medio metro, a
tres alturas, descontando lo que tapa el auto— salen **20 posiciones visibles de
2.295**. Un uno por ciento del camino.

La primera medición dio todavía menos (1 de 2.295) y estaba mal: contaba el
parabrisas como algo que tapa. El parabrisas es transparente; si se lo cuenta opaco,
la medición dice que desde adentro de un auto no se ve nada de la calle, que es
obviamente falso. Vale anotarlo porque el error no se nota en el número, se nota en
que el número es absurdo.

Enfrente, a diecisiete metros, aparecen en **45** y aparecen DONDE el documento las
quería: *"siluetas con paraguas que cruzan, recortadas contra las vidrieras"*. Las
vidrieras están de ese lado. Verificado prendiéndolas y apagándolas en el mismo
instante y restando los dos cuadros: en las 18 muestras hay entre 26.000 y 82.000
píxeles de diferencia, o sea que están tapando vidriera todo el tiempo.

---

### TIEMPO DE GPU

Cuartil inferior de 60 muestras con `EXT_disjoint_timer_query_webgl2`, ventana de
1440x820 a dpr 2 (2880x1640), misma pose:

| | ms |
|---|---|
| antes de la fase 3 | 7,45 |
| con los ocho vehículos, reguero y spray | 6,85 |
| final (gente movida, cuatro en vez de cinco) | **6,27** |

El presupuesto era "nada de lo que agregues puede subir el tiempo de GPU más de 2 ms".
**No subió: bajó 1,2 ms.** Toda la fase 3 es geometría de caja y planos aditivos
chicos; lo único que podría haber costado —una luz puntual más por vehículo— no se
hizo, porque una luz puntual no es un objeto más, es un término más en CADA material
de la escena. Siguen siendo dos.

---

### QUÉ QUEDÓ SIN RESOLVER

1. **La costura del parabrisas.** Identificada (está en el lightmap) y no arreglada.
   El camino que queda es rehornear mirando qué pasa en ese borde, o aceptar que es
   un canto vivo y suavizarlo con multimuestreo, que hoy está apagado porque N8AO no
   puede leer profundidad multimuestreada.
2. **El bloque C1, las gotas horneadas.** Sin empezar.
3. **Que los 19 suenen de verdad.** No se puede verificar con la prueba por lo del
   gesto humano; hay que escucharlos a mano.
4. **La radio modelada** sigue esperando tu `radio.glb`. El enchufe está puesto.

## Ronda 16 — la prueba del flujo, y lo que encontró

`docs/07-sesion-larga.md`. Fase 1 primero, y la fase 1 empieza por poder medir.

### LA PRUEBA (punto 1.0)

`?prueba=flujo` recorre, con eventos de puntero de verdad sobre el lienzo, el camino
completo de cada disco: inclinarse sobre el apoyabrazos, abrirlo, sacar el disco,
abrir la caja, agarrar el disco, llevarlo a la ranura, soltarlo, esperar el READING,
pasar de tema, volver, subir y bajar el volumen, expulsar y guardar. Después cambia de
disco con uno sonando y prueba los cuatro casos de error del documento. De cada paso
anota si llegó al estado esperado, el cuadro más lento, cuántos cuadros pasaron de
33 ms, cuántos shaders se compilaron, cuántas texturas se subieron, y los errores de
consola. `?discos=2` recorre sólo los dos primeros, para iterar.

**No es Playwright, y conviene decir por qué:** `npm install` quedó denegado en este
entorno, por PowerShell y por bash. La prueba corre adentro de la página, en el mismo
Chromium. Lo único que cambia es que los eventos los fabrica la página en vez del
sistema operativo, y eso deja afuera sólo el tramo que no tiene bugs nuestros: la
cadena de react-three-fiber —rayo, reparto, captura de puntero, manejadores— arranca
en un evento del DOM y no pregunta de dónde vino.

**Resultado, 19 de 19:** 274 pasos, **cero fallos**, cero errores de consola, 178 s.
Ningún disco necesitó un segundo intento.

### LOS TRES BUGS QUE ENCONTRÓ

**1. El disco no entraba nunca** (el "se traga todo" del punto 1.1). Con el disco en la
mano, el gesto para ponerlo es soltarlo sobre la ranura: un `pointerdown` y un
`pointerup` sobre el equipo. Pero había un plano de fondo, detrás de la caja, que
cerraba la vista con cualquier `pointerdown` — y al cerrarse, la limpieza del efecto
cancela el arrastre y el disco vuelve a su caja. Apretar el botón para poner el disco
era exactamente la forma de no ponerlo. La prueba lo dijo con un número: soltaba el
disco a **0,034** de la ranura, bien adentro del radio de 0,17 que la escena acepta, y
`loadedId` quedaba vacío.

**2. Segundo y medio de pantalla congelada al agarrar el primer disco.** Los contadores
dijeron cuál de las dos cosas era: **+13 programas de shader, +1 textura**. El
precalentado no esperaba a la sonda de entorno, así que montaba el estado de "disco en
la mano" con el mapa de la ciudad puesto y las variantes del set de producto no las
compilaba nadie. Se compilaban las trece juntas la primera vez, justo en el cuadro en
que la cámara arranca a moverse.

**3. Abrir el apoyabrazos subía 25 texturas en un cuadro** (404 ms). Bajar una imagen y
subirla a la placa son dos cosas distintas: `precargarArte` hacía la primera y la
segunda pasaba sola, en el primer cuadro en que la tapa se ve. Ahora `subirArte` las
fuerza con `initTexture` detrás del logo de carga.

| | antes | después |
|---|---|---|
| primer disco a la mano | 1458 ms, +13 programas | 170 ms, 0 programas |
| abrir el apoyabrazos | 404 ms, +25 texturas | 288 ms, +5 texturas |

### LO QUE LA PRUEBA APRENDIÓ SOBRE SÍ MISMA

Tres fallos de la prueba, no de la escena, y los tres valen porque se repiten:

- **Hay que esperar a que la cámara llegue** antes de calcular dónde está algo en
  pantalla, y la espera se cuenta en **cuadros**, no en milisegundos.
- **Apuntar es un problema de punto fijo:** mover el mouse hacia una cosa gira la
  cabeza, y al girar la cabeza la cosa se mueve en la pantalla. Hay que mover,
  esperar, reproyectar y repetir hasta que el píxel no se mueva más.
- **El raycaster de three no mira `visible`:** entra en los hijos de un grupo
  escondido. El disco, una vez puesto, queda en un grupo invisible a 19 cm del ojo, y
  su anillo fantasma tapaba el equipo entero. react-three-fiber los descarta después,
  así que la escena estaba bien y la que veía mal era la prueba.

### Y UNA CORRECCIÓN DE MÉTODO, GRANDE

**El panel del navegador no estrangula el dibujado: lo estrangula cuando está
ESCONDIDO.** Dos rondas enteras midiendo con "el panel va a un cuadro por segundo" y
escribiéndolo en los comentarios. Con el panel a la vista (`show_pane`), la misma
página corre a **115 cuadros por segundo** y todas las esperas por cuadro valen.
Peor: con el panel escondido, el `ResizeObserver` de R3F no dispara nunca y el lienzo
se queda en 300x150 sin contexto — la escena no arranca, y desde afuera se ve igual
que una escena rota.

### QUÉ QUEDA

- El cuadro más lento del recorrido es de **302 ms** (72 cuadros de 17.852 por encima
  de 33 ms, nunca más de dos o tres seguidos). El criterio del documento —ninguno por
  encima de 33— todavía no se cumple.
- Abrir el apoyabrazos la primera vez: 288 ms y +5 texturas.
- "Arranca solo": +10 programas y +14 texturas, que es la tarjeta de reproducción
  montándose por primera vez.


## Ronda 15 — el dpr medido de verdad, y tres capas que faltaban

"Probá lo que quede mejor y avanzá en detallar más la escena, pero que siga siendo
optimizada hacia web."

### LO PRIMERO: SE PUEDE MEDIR, Y YO DECÍA QUE NO

Dos rondas seguidas dejé el `dpr` sin decidir con la excusa de que el panel del
navegador dibuja a medio cuadro por segundo y "cualquier número de rendimiento sería
inventado". Era una excusa. **El tiempo de GPU no se mide con el reloj de la página**:
se mide con una consulta de tiempo de WebGL2 (`EXT_disjoint_timer_query_webgl2`), que
le pregunta a la placa cuánto tardó en ejecutar los comandos de ese cuadro. Que rAF
vaya lento no le afecta en nada.

Dos detalles del método, porque me costaron:

- En WebGL2 el `beginQuery`/`endQuery` son del CONTEXTO, no de la extensión; la
  extensión sólo aporta la constante `TIME_ELAPSED_EXT`. Con `ext.beginQuery` tira
  "is not a function" y el medidor devuelve cero muestras sin decir por qué.
- Hay que quedarse con el **cuartil inferior** de las muestras, no con la mediana: la
  consulta abarca de un cuadro al siguiente, así que cuando el panel se queda quieto
  mide la pausa y devuelve novecientos milisegundos.

Barrido, ventana de 1440x820:

| dpr | píxeles | ms de GPU |
|---|---|---|
| 0,5 | 720x410 | 15,0 |
| 1,0 | 1440x820 | 21,1 |
| 1,25 | 1800x1025 | 19,8 |
| 1,5 | 2160x1230 | 23,2 |
| 1,75 | 2520x1435 | 23,1 |
| 2,0 | 2880x1640 | 26,8 |

Hay un **piso de unos 15 ms** que no depende de la resolución —las llamadas de dibujo,
el blanco de 256 del reflejo del asfalto, los cambios de estado— y encima unos **2,5 ms
por megapíxel**. Pasar de 1,5 a 2 cuesta 3,5 ms, un 15 %, no el doble que parecía.

**Así que el dpr dejó de ser un número y pasó a ser un presupuesto de píxeles.** Fijar
un dpr suelto está mal en los dos extremos: en una ventana chica deja calidad sin usar,
y en una pantalla de 1440 a pantalla completa un dpr de 2 son 14,7 megapíxeles, unos
37 ms sólo de relleno. Lo que se fija es cuántos píxeles se dibujan en total:

    dpr = raíz( 5.000.000 / (ancho * alto) ), recortado a [1,25 ; 2]

Una ventana de 1440x820 se dibuja a 2, una de 1920x1080 a 1,55, una de 2560x1440 cae
al piso de 1,25. Se recalcula al cambiar el tamaño, redondeado a un cuarto.

### LAS TRES CAPAS QUE FALTABAN

**El parabrisas ahora está sucio por dentro.** Por fuera hay lluvia y por dentro hay
veinte años de dedos, humo y trapo. De día no se ve; de noche, con un farol de sodio
del otro lado, es lo primero que se ve, porque la mugre no tapa: **dispersa**. Se dibuja
sumando más de la imagen ya desenfocada que el efecto calcula igual para el agua, así
que no cuesta ni una toma más.

La forma costó tres intentos y los dos primeros fallaron por el mismo motivo: eran
ruido, y el ruido —una octava, dos, sumadas o multiplicadas— da **manchas redondas**.
Medido sobre el mapa, la segunda versión cubría el 30 % del vidrio con blobs saturados
en blanco: eso no es un vidrio sucio, es un camuflaje. La mugre de adentro tiene la
forma que le dejó el trapo, y un trapo deja **arcos**: bandas concéntricas alrededor del
hombro del que limpió. El mapa es un seno del radio con la fase corrida por un ruido
lento, apagado a pedazos, con polvo fino encima. Media 0,106, máximo 0,332, y sobre el
cartel del hotel —lo único estático y brillante del cuadro— un 9 % más de luz.

Hay salida de medición (`?mugre=ver`) porque la mugre es por definición lo que no se
nota: mirando la imagen terminada es imposible saber si el mapa tiene la forma que uno
cree. Las dos versiones malas se veían bien en la escena.

**El parabrisas reflejaba la calle y tenía que reflejar la cabina.** No era un
descuido: `scene.environment` es el cubo de la ciudad y three se lo da por defecto a
todo material que no traiga el suyo. Para la chapa de afuera está bien; para el vidrio,
visto siempre desde adentro, está al revés. Y ese reflejo es la razón por la que uno
siempre sabe que está adentro de un auto: la calle se ve **a través** del vidrio y la
cabina **encima**, y las dos capas juntas son lo que dice que hay un vidrio. Con el cubo
de la ciudad, el reflejo y lo que se ve a través son la misma cosa y el vidrio
desaparece. Medido: 22,02 contra 23,92 en la banda del parabrisas.

**El entorno de cabina ya no se pierde** (venía de la ronda anterior, se cerró acá):
`pedirEntornoCabina` anota cualquier material ajeno a `materialPBR` y se lo da en
cuanto exista, o en el acto si ya existe.

### EL COSTO DE LO AGREGADO, MEDIDO Y DESPUÉS SACADO

Las tres octavas de ruido de la mugre daban unos 3 ms sobre 34 a 2880x1640, un 9 %.
Pero **la mugre sólo se ve donde hay luz detrás**, y en esta escena eso es una minoría
del vidrio: salteando los píxeles cuyo resultado sería cero, la diferencia entre
encendida y apagada se pierde en el ruido de la medición. No es una aproximación, es la
misma cuenta sin los ceros. Y `?mugre=0` la apaga de verdad, sin evaluar el mapa.

### Y DESPUÉS: EL CONTORNO DE SELECCIÓN, QUE YO MISMO HABÍA EMPEORADO

"La UI de selección tiene como muy poca resolución, se ve escalonado." Dos causas, y
la segunda es consecuencia del `dpr` de más arriba.

**El rayado no tenía antialias.** El ancho de cada diagonal estaba escrito en fracción
del paso —`smoothstep(0.17, 0.05, …)`— y el paso medía unos nueve píxeles, así que
toda la transición del smoothstep caía **dentro de un píxel**: el borde de cada línea
lo resolvía el rasterizador y salía escalonado. Y como son cientos de líneas juntas, el
escalón no se lee como un canto sino como un **moiré**: el rayado deja de verse a
líneas y pasa a verse a trama gris de baja resolución. No mejora subiendo la
resolución, porque el problema escala con ella.

Ahora el ancho se mide contra `fwidth` —cuánto avanza el patrón en un píxel— así que la
línea tiene el mismo canto a cualquier dpr. Y el paso se abre de 0,006 a 0,0105 del
ancho (de 8,6 a 15 px de CSS): a nueve píxeles las líneas se tocaban.

**La máscara iba a la mitad de la resolución.** El render target de la silueta se
dimensionaba con `size` de R3F, que son **píxeles de CSS**, mientras el compositor
dibuja a `size * dpr`. Con el dpr efectivo en 1,25 la diferencia se disimulaba; en
cuanto el presupuesto de píxeles lo llevó a 2, la máscara quedó con la mitad de la
resolución lineal del cuadro y el contorno salió de un gradiente muestreado en esa
grilla gruesa. **Arreglar el dpr de la escena empeoró el contorno**, que es el tipo de
cosa que no avisa: las dos partes estaban bien por separado.

El grosor del filo también se multiplica ahora por el dpr, porque el 1,3 está en
píxeles de CSS: sin eso el trazo adelgaza al subir la resolución, y medio píxel de
trazo no se ve más nítido, se ve más débil y titila al moverse.

Medido sobre el rayado, la parte del trazo que cae en valores intermedios —que es,
literalmente, lo que pone el antialias—:

| | antes | después |
|---|---|---|
| dpr 1,25 | 45,0 % | 56,1 % |
| dpr 2 | 33,3 % | 51,1 % |

A dpr 1,25, que es como lo venía viendo Santi, cada diagonal era una hilera de puntos
sueltos; ahora es una línea. Probado sobre las tres cosas que usan el contorno: la tapa
del apoyabrazos, la ranura del CD y los botones del equipo.

### QUÉ NO ANDA, O NO LO CERRÉ

**Sigue la costura horizontal de un píxel** cerca del borde de arriba del parabrisas,
que es el canto del vidrio aliaseado. A dpr 2 se nota menos.

**Las vidrieras de enfrente siguen siendo rectángulos planos**, aunque tienen montantes
y estanterías. Con el término rasante de la ronda pasada ya no se reflejan como una
hoja en la puerta.

**El bloque C1 de `docs/05-correcciones.md`** sigue sin hacerse.


## Ronda 14 — la periferia, y por qué no tenía nada

"Seguí puliendo la escena." Lo que había para pulir resultó ser un bug viejo y
silencioso, y después el artifact que Santi venía marcando desde la ronda 12.

### QUÉ ANDA

**La periferia dejó de ser un agujero.** Lo que Santi ve mal por el rabillo del ojo
no tenía artifacts: no tenía NADA. Medido sobre el cuadro en reposo, el **41 % de los
píxeles estaba en RGB 0 o 1**, con la puerta del conductor —un cuarto de la imagen—
en cero exacto. Ahora ese número es **6,5 %** y el píxel más oscuro del cuadro es
2,2,3 en vez de 0,0,0.

El piso de densidad del efecto de película existía desde hace rondas y no llegaba
nunca a la pantalla, por tres motivos encadenados:

1. El contraste estaba DESPUÉS del piso. Una ganancia del 6 % alrededor del 0.5 le
   resta 0.03 a todo lo que está abajo, y el piso valía 0.02: lo borraba entero y lo
   mandaba a negativo. Y el remapeo `piso + col * (1 - piso)` con `col` negativo
   RESTA, así que reordenar sin recortar no alcanzaba (medido: seguía el 36 % en
   cero).
2. El piso estaba escrito como si fueran valores de pantalla, pero el pase corre
   dentro del compositor, o sea en **luz lineal**. 0.0115 lineal sale en pantalla
   como RGB 20, siete veces más alto. Destapado tal cual, la cabina quedaba lechosa
   y la media del cuadro saltaba de 25 a 41.
3. El grano (±0.0034) es más grande que el piso, así que lo atravesaba: 20 % del
   cuadro volvía a cero, repartido parejo. Un grano recortado contra el cero es sal
   y pimienta, no emulsión.

Medido, mismo encuadre, en luminancia lineal:

| zona | antes | después | |
|---|---|---|---|
| puerta baja | 0.00000 | 0.00982 | de cero a algo |
| pie izquierdo | 0.00009 | 0.00188 | +4,34 pasos |
| techo izquierdo | 0.00099 | 0.00324 | +1,71 pasos |
| volante | 0.00370 | 0.00410 | +0,15 |
| tablero | 0.02318 | 0.01582 | −0,55 |
| consola | 0.06754 | 0.05701 | −0,24 |

Los últimos dos bajan porque el piso viejo, además de no llegar al negro, **velaba
toda la imagen**: levantaba más donde más oscuro estaba. Sacado el velo, los medios
quedan donde corresponde y lo que sube es sólo la sombra profunda.

**La raya celeste del panel de puerta se fue.** Es el artifact que Santi marca desde
hace dos rondas y que la ronda pasada quedó anotado como "geometría, hay que abrir el
modelo en Blender". No hacía falta.

Pintando el panel con el coseno entre la normal y la cámara, las rayas caen
exactamente donde ese coseno es menor que 0,2: no son tiras finas de geometría vistas
de frente, son **franjas anchas de superficie puestas casi de canto** —las caras casi
verticales de los nervios del panel—. Lo que devuelven es la vidriera de enfrente,
que es lo más brillante de la escena y es un rectángulo plano de borde duro.

Entra porque el mapa de entorno de three **no tiene oclusión de horizonte**: a
incidencia rasante devuelve lo que hay del otro lado de la superficie como si
estuviera de este lado, y el Fresnel ahí vale casi uno. Una superficie real no hace
eso. Hay un término nuevo en `materialPBR` (`rasante`, apagado por defecto, 0,32 en
la puerta, se compara con `?rasante=`): dentro de unos diecinueve grados del
horizonte la rugosidad va al valor más mate de la pieza.

Antes de eso se probó subir la rugosidad base del panel de 0,46 a 0,72: también
borraba las hojas, pero apagaba la pieza entera. El brillo tiene que desaparecer
donde la cara está de canto, no en todas partes.

**El entorno de cabina ya no se pierde.** Apareció midiendo otra cosa: la cabina salió
tres pasos más oscura con el mismo código. Ningún material tenía `envMap`. El reparto
era de una sola vez —la sonda termina en el cuadro 25 y se lo da a los materiales que
existan en ese momento—, así que un material creado después se quedaba sin entorno
para siempre, sin un solo error en la consola. Medido, con y sin:

    tablero   0.01699 -> 0.00199   -3,1 pasos
    consola   0.05500 -> 0.00888   -2,6 pasos

O sea que el entorno de cabina **no es un toque de reflejo encima del horneado: es de
dónde sale casi toda la luz del interior**. Ahora queda guardado en el módulo y
`materialPBR` y `clonarPBR` se lo dan al material en cuanto nace.

### CÓMO SE MIDE ESTO, PORQUE ME COSTÓ MEDIA RONDA

- **El panel del navegador dibuja a 0,5 cuadros por segundo** cuando la ventana de
  Claude no está adelante, y **no dibuja NADA mientras una llamada de JavaScript está
  en vuelo**: ni con `setTimeout`, ni con `requestAnimationFrame`. O sea que "cambiar
  y capturar" en la misma llamada devuelve siempre el cuadro anterior. Hay que
  cambiar en una llamada, esperar en otra, y capturar en una tercera.
- **`toDataURL('image/png')` no vuelve** con el lienzo a 2160×1230: hay que pedir
  JPEG.
- **Un `pointermove` sintético no mueve la cámara.** R3F lee `offsetX` del evento, y
  en un evento sintético vale 0. Hay que mover el mouse de verdad (`computer hover`),
  y después esperar **veinticinco segundos** a que la interpolación de la pose
  termine: media ronda de comparaciones salió con la cámara en distinto lugar en cada
  toma, que es la forma más eficiente de no medir nada.
- Las comillas invertidas adentro del literal GLSL cortan el literal. Tercera vez.

### QUÉ NO ANDA, O NO LO CERRÉ

**Una costura horizontal de un píxel** cruza el cuadro cerca del borde de arriba del
parabrisas. Se mueve con la cámara (fila 153 en la pose de reposo, 135 en la de la
radio, ninguna en la del apoyabrazos), así que es geometría, no un pase de pantalla.
El salto es de 7 sobre 255 en el peor cuadro y de 1,5 a 3 en el resto: es el canto
del vidrio aliaseado, de la misma familia que el `dpr`.

**Las vidrieras de enfrente siguen siendo rectángulos planos de color crema.** Son lo
más brillante de la escena y es lo que se reflejaba como una hoja en la puerta. Con el
término rasante ya no molesta, pero la vidriera en sí sigue sin tener estructura.

**El `dpr` sigue en 1,5** y la decisión de subirlo a 2 sigue siendo tuya: no se puede
medir el costo desde acá. Se prueba con `?dpr=2`.


## Ronda 13 — los discos de verdad, y la noche

Dos pedidos en el mismo turno: el de la escena (afuera más oscuro, que se note la
lluvia, mirar antes de tocar, los artifacts, los tirones) y el de
`docs/06-discos-y-musica.md` (los diecinueve discos con su arte y su música).

### QUÉ ANDA

**Los 19 discos están, todos.** Tapa escaneada del Cover Art Archive y playlist
oficial de YouTube: 19 de 19, 210 temas. No quedaron discos pendientes.

**La música suena por el reproductor embebido oficial**, manejado desde la radio del
auto con la API: play, pausa, siguiente, anterior, volumen con la perilla y expulsar.
El display muestra el tema y el tiempo que informa el reproductor, no un número que
sube solo. Probado de punta a punta: poner el disco, READING, que arranque solo, pasar
dos temas, volver uno, pausar, seguir desde donde iba (2,2 → 4,1 s), bajar el volumen
y expulsar.

**Primero mirar, después tocar.** Un clic en el frente del equipo te acerca; recién
ahí responden los botones, la perilla y la ranura. Lo mismo con el apoyabrazos: un
clic te inclina sobre él, el segundo levanta la tapa. Escape deshace un paso.

**Afuera es de noche.** La calle bajó entre 1,3 y 2,1 pasos de diafragma y la cabina
se quedó donde estaba (entre +0,02 y +0,08 pasos). Se fue el recorte: el p99 del
parabrisas pasó de 1,000 —blanco puro— a 0,825.

**Se nota que llueve.** Cuatro veces más impactos en el parabrisas, el doble de hilos
corriendo, y la lluvia de afuera diez veces más junta sin una gota más.

**El tirón al abrir el apoyabrazos se fue.** Era un cuadro de 115 ms la primera vez;
ahora el peor es de 7 a 11 ms en tres cargas limpias.

Capturas: `capturas/R7-calle-de-noche.jpg` (la calle dos pasos más abajo),
`capturas/R7-19-discos.jpg` (la fila entera, con los lomos de verdad),
`capturas/R7-disco-en-la-mano.jpg` y `capturas/R7-radio.jpg`.

### Lo que se probó, y cómo

**Los 19 discos, uno por uno**: sacarlo de la fila, abrir la caja, ponerlo en la radio
y comprobar que el reloj del reproductor avanza. Diecinueve de diecinueve: el disco
queda en la mano, la caja abre, termina el READING, suena, y el tiempo corre 1,8
segundos en 1,8 segundos. Cero fallas.

**Pasar temas y cambiar de disco**: cuatro temas seguidos (1 → 2 → 3 → 4, cada uno
arrancando de cero) y dos cambios de disco sin expulsar a mano, los dos arrancando en
el tema 1 y sonando.

**Las transiciones, en milisegundos del peor cuadro de cada una.** Nada por encima de
33 ms, así que no hay un solo cuadro congelado:

| transición | peor cuadro |
|---|---|
| inclinarse al apoyabrazos | 4,8 ms |
| abrir la tapa | 11,7 ms |
| agarrar un disco | 12,5 ms |
| abrir la caja | 13,1 ms |
| dar vuelta la caja | 11,3 ms |
| ponerlo en la radio | 8,9 ms |
| mirar la radio | 6,6 ms |
| volver a la cabina | 5,7 ms |

**Los controles de sonido y los créditos**: el slider de lluvia responde, el mudo se
acuerda entre visitas (queda guardado en el navegador), y el panel de créditos lista
los diecinueve discos con su sello y su año, más las tres líneas obligatorias.

**La carga**: la escena queda lista en 7,6 a 10,4 segundos, con las 73 imágenes de los
discos ya bajadas, decodificadas y subidas a la placa —192 texturas en reposo— antes
de que se levante el logo.

La prueba va en mudo a propósito: el navegador no deja arrancar audio sin un gesto de
verdad del usuario, y un evento sintetizado desde un script no cuenta como gesto. En
mudo sí deja, y lo que se mide —que el reproductor avance— es exactamente lo mismo.

### Disco por disco

La edicion exacta esta en `albums.json` como `mbid`: con ese identificador se
llega al mismo juego de escaneos. "Escaneos" es lo que esa edicion tenia y entro;
lo que falta lo dibuja el generador con los colores de la tapa de verdad.

| disco | artista | edicion | sello | tapa | escaneos | faltaron | canal de YouTube | temas |
|---|---|---|---|---|---|---|---|---|
| The Dark Side of the Moon | Pink Floyd | `12fb801c` | EMI | 1024 px | front, back, disc | spine, tray | Pink Floyd | 10 |
| In Rainbows | Radiohead | `2ea2402a` | Beat Records | 1023 px | front, back, disc, tray | spine | Radiohead | 10 |
| Oktubre | Patricio Rey y sus Redonditos de Ricota | `2afdb85c` | Del Cielito | 593 px | front, back, spine | disc, tray | Patricio Rey y sus Redonditos de Ricota | 9 |
| Clics Modernos | Charly García | `f6571e61` | Universal Music Group | 1024 px | front, back, spine, disc | tray | Charly Garcia | 9 |
| Canción Animal | Soda Stereo | `43500162` | CBS | 600 px | front, back, spine, disc | tray | Soda Stereo | 10 |
| Amor Amarillo | Gustavo Cerati | `931e4737` | Ariola | 953 px | front, back, spine, disc, tray | — | Gustavo Cerati | 11 |
| Ten | Pearl Jam | `8d0bc6d4` | Epic | 1024 px | front, back, spine, disc | tray | Pearl Jam | 11 |
| Currents | Tame Impala | `26cb60e1` | Caroline International | 1000 px | front, disc | back, spine, tray | Tame Impala | 13 |
| Off the Wall | Michael Jackson | `8db58db2` | Epic | 1024 px | front, back, spine, disc, tray | — | Michael Jackson | 10 |
| Sticky Fingers | The Rolling Stones | `9081951b` | Rolling Stones Records | 1024 px | front, back, spine, disc | tray | The Rolling Stones | 10 |
| Dire Straits | Dire Straits | `04062249` | Warner Bros. Records | 1024 px | front, back, spine, disc | tray | Dire Straits | 9 |
| Led Zeppelin IV | Led Zeppelin | `f9212b00` | Atlantic | 1024 px | front, back, spine, disc | tray | Led Zeppelin | 8 |
| Rumours | Fleetwood Mac | `1f44d1cf` | Warner Bros. Records | 1024 px | front, back, spine, disc | tray | Fleetwood Mac | 11 |
| Nevermind | Nirvana | `5421ee03` | DGC Records | 1024 px | front, back, spine, disc | tray | Nirvana | 13 |
| Where the Light Is: Live in Los Angeles | John Mayer | `72f14d5a` | Columbia | 1024 px | front, back, disc | spine, tray | John Mayer | 22 |
| Paranoid | Black Sabbath | `b3b30172` | Essential! Records | 1024 px | front, back, spine, disc, tray | — | Black Sabbath | 8 |
| Tercer Arco | Los Piojos | `c242c2ac` | El Farolito Discos | 1024 px | front, disc, tray | back, spine | Los Piojos | 13 |
| Comfort y Música Para Volar | Soda Stereo | `41c24948` | BMG Ariola Argentina S.A. | 953 px | front, back, spine, disc | tray | Soda Stereo | 11 |
| Favourite Worst Nightmare | Arctic Monkeys | `0f370d8c` | Domino | 1024 px | front, back, spine, disc | tray | Domino Recording Co. | 12 |

**Temas que no se dejan insertar:** uno de 210, *Jeremy* (Ten, Pearl Jam). Es el
video oficial en 4K y tiene la insercion desactivada; la radio lo saltea sola. Se
probo cargando los 210 videos en un reproductor de verdad, uno por uno, y
mirando el error que contesta la API (101 y 150 son "no se permite insercion").

**Discos pendientes:** ninguno. Los diecinueve tienen tapa y musica.

### QUÉ NO ANDA, O NO LO PUDE CERRAR

**Un tema de los 210 no se deja insertar**: *Jeremy*, de Ten (Pearl Jam). Es el video
oficial en 4K y tiene la inserción desactivada; la radio lo saltea sola y sigue. No hay
forma de saberlo sin intentarlo, así que esto se probó cargando los 210 videos en un
reproductor de verdad, uno por uno.

**Cuatro tapas quedaron chicas**: Oktubre a 593 px, Canción Animal a 600, Amor Amarillo
y Comfort a 953. Son las argentinas, y en el archivo no hay nada más grande. Las otras
quince están en 1024.

**Dos contratapas se descartaron** (Currents y Tercer Arco): el escaneo tiene
proporción 2,3, o sea que es un desplegable o las dos caras juntas en una pasada del
escáner, no una contratapa. Las dibuja el generador con los colores de la tapa de
verdad.

**Las rayas claras de la periferia.** Queda abierto, pero mucho más acorralado. Lo
que sé:

- Están en la zona `puerta` del modelo. Apagando esa zona desaparecen.
- No son la lluvia. Apagando las líneas de lluvia siguen ahí.
- **Son geometría, no un brillo.** Pintando la zona de fucsia plano (`?zona=zona_puertas`)
  la raya sigue, fucsia: es una púa finísima que sale del panel de la puerta y termina
  en punta.
- Y sin embargo NO son triángulos degenerados. Medí los 12.217 triángulos del interior
  por relación `largo² / (2·área)`: los peores de la puerta son de 59 cm con relación
  180. Saqué los 68 que pasan de 25 cm y relación 40 —el 0,56 % del total— y la raya
  **sigue exactamente igual**.

O sea que es una tira de geometría legítima del modelo (un junquillo, el marco de la
ventanilla) que desde esta cámara cruza el cuadro de punta a punta. Arreglarla es
tocar el modelo en Blender, no la escena, y prefiero no hacerlo a ciegas.

**El bloque C1 de `docs/05-correcciones.md`** sigue sin hacerse: el tile de gotas con
Geometry Nodes en Blender. El criterio medible del bloque (la mayoría de las gotas
entre 2 y 6 px) se cumple por otro camino desde la ronda 10, así que no es urgente.

**El `dpr` quedó en 1,5 y la decisión de subirlo a 2 es tuya**, porque no la puedo
medir desde acá (el panel del navegador dibuja a un cuadro por segundo). A 2 se ve
claramente mejor y cuesta 2,56 veces los píxeles de antes. Se prueba con `?dpr=2`.

## Ronda 11 — lo que aparecio al probarlo

Cuatro cosas del informe: texturas en triangulos, el auto demasiado iluminado, los CDs
bien, y "no veo el estereo". Las dos primeras eran el MISMO defecto y la tercera era
un signo.

### Los triangulos: el horneado empaquetaba una isla POR CARA

`uv.lightmap_pack(PREF_CONTEXT='ALL_FACES')` hace exactamente lo que dice su nombre:
una isla por cara. La puerta tiene 7.497 triangulos, asi que el mapa era un mosaico de
7.497 islitas de unos veinte pixeles cada una. Cada triangulo recibia un valor plano y
distinto del vecino, o sea que **el lightmap dibujaba la malla**. Se ve de una abriendo
cualquier textura horneada: es un mosaico de rombos.

El razonamiento viejo —"cada triangulo tiene que tener su propio lugar"— acierta en lo
que pide (que no haya solapes) y se equivoca en lo que concluye. `smart_project`
tampoco solapa: corta por angulo, agrupa las caras de una misma superficie en UNA isla
y las separa recien donde hay un quiebre. La luz entonces varia de forma continua a lo
largo de un panel, que es lo que hace la luz.

Antes: `capturas/R5-triangulos-antes.jpg`. Despues: `capturas/R5-triangulos-despues.jpg`.

### Y encima el glb se llevaba lightmaps de otra semana

Buscando lo anterior aparecio esto, que es peor y mas silencioso. `img.save()` con una
ruta RELATIVA la resuelve contra el archivo .blend, y aca no hay .blend: la escena se
arma importando un modelo. Asi que el PNG horneado se guardaba en cualquier lado y el
de `public/models/lightmaps/` se quedaba viejo.

Eso no se noto mientras el export iba en JPEG, porque forzar un formato obliga al
exportador de glTF a RECODIFICAR y para eso usa el buffer en memoria, que si era el
horneado nuevo. Al pasar a `AUTO` —para no destrozar un lightmap con compresion por
bloques— el exportador hace lo correcto y mas barato: empaqueta el ARCHIVO tal cual. Y
el archivo era de hace una semana, de 512 px y con el rig de luces anterior.

**La pista que lo delato:** de los once mapas, el unico que salia a 2048 era
`zona_espejo`, que es justamente el unico sin archivo viejo en disco. Ahora la ruta va
absoluta y el horneado falla ruidosamente si el archivo no quedo escrito.

Los lightmaps sueltos salen del control de versiones: son salida del horneado, viajan
adentro del glb y tenerlos dos veces son diez megas al pedo.

### La luz: de 14 a 9

"Se ve demasiado el auto, me gustaba mas antes, es un punto medio". Lo es, y ademas el
punto medio es el que acierta: **el 14 se habia elegido midiendo contra el lightmap
roto**, que ademas de dibujar la malla ensuciaba de brillo, y para leer la escena a
traves de ese ruido hacia falta subir el mapa de mas.

Con el horneado arreglado, medido de nuevo zona por zona contra R0:

```
          lm=6     lm=9     lm=14
puerta    -0,77    -0,10    +0,67
consola   -0,52    +0,57    +1,56
volante   +0,17    +0,73    +1,78
```

A 9 el error es la mitad que a 14 y la escena vuelve a ser de noche.

### "No veo el estereo": estaba enterrado en el tablero

No era que faltara: eran veintiuna mallas, visibles, bien iluminadas, **cuatro
milimetros adentro de la chapa del tablero**. La cuenta de su posicion tenia los 2 mm
de voladizo RESTADOS en vez de sumados, asi que la cara del bisel quedaba en -0.4336
—dos milimetros detras de la cara del tablero, que esta en -0.4316— y el tablero lo
tapaba entero.

Mirando la pantalla no se podia ver, porque lo que se ve cuando algo esta tapado es
exactamente lo mismo que se ve cuando no existe. Lo contesto el RAYO: bajo el centro
del cuadro en la pose de la radio aparecia primero `tablero` a 1,032 m y recien despues
las piezas del equipo a 1,034.

Y una segunda mitad: aun sacado del tablero, con el equipo apagado seguia siendo una
caja negra sobre un tablero negro. Ahora el vidrio del display tiene un rescoldo verde
tenue aunque este apagado —como cualquier equipo de auto a oscuras, el mismo criterio
que ya usaba el interruptor del compartimento— y el bisel aclara un poco para devolver
la calle. Captura: `capturas/R5-estereo-visible.jpg`.

## Ronda 12 — nitidez, artefactos y pulido

Santi modela la radio; mientras tanto, iteracion sola sobre vidrios, artefactos,
nitidez y animacion. Estado: `capturas/R6-estado.jpg`.

**El resultado tiene dos mitades y las dos importan.** Tres arreglos reales —el
contorno de seleccion, el vidrio y la tapa del apoyabrazos (dos veces: su lightmap y su
animacion)— y **dos mejoras que se probaron, se midieron y se descartaron**: SMAA y la
anisotropia en los lightmaps. Las dos parecian obviamente buenas y las dos dieron entre
0,1 % y 1 %. Quedan escritas con su medicion para que nadie —yo incluido— las vuelva a
"arreglar" dentro de tres rondas.

Lo que sigue pendiente de lo que pediste: una pasada por los poligonos del modelo y por
el resto de las animaciones (el disco en la mano, las transiciones de camara, los
botones). No llegue a eso.

### El escalonado del contorno de seleccion

La mascara de silueta se dibujaba a UN CUARTO de resolucion, con el argumento de que
"la mascara no se ve, de ella solo sale un borde de un pixel". El argumento es falso y
se notaba: el borde se saca del GRADIENTE de la mascara, asi que su ancho y su nitidez
son los de la mascara y no los de la pantalla. A un cuarto, un contorno de "1,3 px"
media cinco pixeles de pantalla y traia el escalon de la grilla gruesa.

Ahora va a resolucion completa y con cuatro muestras por pixel. El multimuestreo es la
otra mitad: la silueta sale de dibujar un objeto blanco sobre negro, o sea un salto de
0 a 1; con cobertura, un pixel que la silueta cruza por la mitad vale 0,5 y el gradiente
de eso es suave. Asi el canto queda limpio sin tener que desenfocarlo, que era la otra
salida y es peor —un contorno desenfocado se lee a sombra—.

Cuesta un render de UN objeto sin texturas con un shader de dos lineas, y cuando no hay
nada señalado ni siquiera eso.

### El vidrio es un dielectrico, no un metal

El parabrisas y las ventanillas estaban con `metalness: 0.92`. No es un numero mal
elegido: es la CATEGORIA equivocada. "Metal" en un modelo PBR quiere decir que el
reflejo se tine con el color del material y que no hay difusa ni transmision. Un vidrio
no hace nada de eso.

Y lo que define a un vidrio no es cuanto refleja sino COMO cambia el reflejo con el
angulo: de frente devuelve un 4 % y se ve a traves, de canto se vuelve espejo. Es por
eso que en un auto el parabrisas es transparente delante tuyo y el mismo vidrio, hacia
los pilares, te devuelve la calle entera. Con metalness alto esa curva desaparece y el
vidrio queda como una lamina de plastico oscuro pareja, que es lo que se veia.

Ahora: metalness 0, ior 1.52 (el del vidrio), roughness 0.035 —un parabrisas esta
pulido; lo que lo ensucia es el agua, que la pone el pase de lluvia— y la opacidad baja
se queda, porque esa es el TINTE y es independiente del reflejo. Antes las dos cosas
estaban mezcladas en el mismo numero.

### La tapa del apoyabrazos: de interpolacion a fisica

Era un acercamiento exponencial al objetivo, `x += (destino - x) * k`, y eso se lee mal
por una razon concreta: **un exponencial tiene su velocidad maxima en el primer cuadro
y de ahi solo frena**, asintotico, sin llegar nunca. O sea que arranca de golpe —como
si la tapa ya viniera lanzada— y despues se arrastra. Ninguna de las dos mitades es lo
que hace una tapa.

Ahora son dos modelos distintos, porque abrir y cerrar no son la misma cosa:

- **Abrir** es un resorte amortiguado: parte de cero, la mano la acelera y se apoya
  contra el tope.
- **Cerrar es una CAIDA**, no un resorte. Esto lo corrigio la medicion: primero lo
  escribi como un resorte sobreamortiguado y al muestrear el angulo salio
  `2,50 - 1,49 - 0,64 - 0,42 - 0,21 - 0,11`, o sea FRENANDO sobre el final. Un resorte
  sobreamortiguado se arrastra hacia su destino exactamente igual que el exponencial
  que acababa de sacar: cambia la formula y no cambia el defecto. Con aceleracion
  constante los pasos quedan `0,08 - 0,17 - 0,26 - 0,37`, acelerando hasta el marco.

Los dos extremos son topes de verdad: al llegar se recorta el valor y se mata la
velocidad, si no el subamortiguado abriria mas que abierto y la caida seguiria de largo.
Y el paso se parte en trozos de 1/120 s, porque un resorte integrado con el paso de un
cuadro largo —una pestana que vuelve del fondo— se vuelve inestable y la tapa sale
disparada.

**Los numeros salen de simular la integracion FUERA del navegador**, porque el panel
incrustado estrangula el loop a un cuadro por segundo y cualquier medicion de tiempo
desde adentro mide la politica de ahorro del navegador, no la animacion. Como la
animacion es una integracion pura, simularla da la curva exacta:

```
rigidez  zeta   llega     velocidad al llegar
   150   0.62   216 ms          0.0255     golpea, y abre demasiado rapido
    85   0.70   350 ms          0.0054     <- esta
    85   0.90   650 ms          0.0009     se arrastra sobre el final
    60   1.00  1033 ms          0.0004     asintotico, el defecto de antes
```

Abrir 350 ms y cerrar 366 ms: duran casi lo mismo y se leen distinto, que es el punto.

### Anisotropia en los lightmaps: probada, medida y descartada

Los lightmaps vienen adentro del glb y nadie les tocaba el filtrado, asi que quedaban
en anisotropia 1 mientras todas las texturas que arma el proyecto van en 8 y la placa
da 16. Parecia nitidez gratis sobre justo las superficies que mas se ven de canto —la
tapa del tablero desde el asiento, el piso, el panel de la puerta—.

Medido sobre el tablero visto de canto, como energia de detalle fino:

```
anisotropia 1    0,05309          anisotropia 16    0,05313
```

Una decima de uno por ciento. La razon es la naturaleza del dato: **un lightmap es de
BAJA FRECUENCIA**, son gradientes suaves de luz. El filtrado anisotropico existe para
rescatar detalle fino cuando un pixel cubre un rectangulo largo de textura, y ahi no
hay detalle fino que rescatar. El detalle de esas superficies lo pone el albedo
triplanar, que ya iba en 8.

Se revirtio. Queda escrito para no volver a "arreglarlo".

### La tapa del apoyabrazos leia el lightmap con las UV equivocadas

Con el compartimento abierto, la tapa levantada queda a treinta centimetros del ojo y
ocupa un tercio del cuadro, y se veia como un plano negro mate: ni sombra, ni
gradiente, ni el canto donde le pega la luz de adentro. La unica superficie de la
escena que no contaba de donde venia la luz.

Dos cosas encadenadas:

1. **No tenia lightmap conectado.** Se hornea desde siempre (`consola_tapa.png` viaja
   adentro del glb como cualquier zona) pero la tapa se exporta aparte —la anima la
   consola— y habia quedado fuera del bucle que arma las zonas.
2. **Y conectarselo no alcanzaba**, porque lo leia del canal equivocado. Las piezas que
   NO vienen del modelo —el hueco de CDs y la tapa, que las construye `build_console()`
   en Blender— nacen sin ninguna UV, asi que cuando el horneado agrega la suya queda
   como la PRIMERA. En el glb se ve: las zonas tienen `TEXCOORD_0` y `TEXCOORD_1`, esas
   dos solo `TEXCOORD_0`.

Lo segundo es la clase de error que mas cuesta encontrar porque **no falla**: leer un
lightmap con las coordenadas de otro juego no da negro ni un error en consola, da luz
en los lugares equivocados. Parece que funciona.

El canal se decide ahora mirando la geometria (`canalDelLightmap`), no con una lista de
nombres: si manana una pieza nueva nace de un lado o del otro, acierta sola. El hueco
de CDs tenia el mismo problema y se arreglo con lo mismo.

### SMAA: probado, medido y descartado

El razonamiento parecia solido: el compositor va con `multisampling={0}` porque N8AO
necesita leer la profundidad del buffer de entrada, asi que la geometria se dibuja sin
antialias y los cantos del auto deberian venir escalonados.

Medido, no. Mismo cuadro con y sin SMAA, midiendo el escalon como la segunda diferencia
de luminancia sobre los pixeles de borde. En el decil de bordes MAS DUROS, que es donde
se veria:

```
sin SMAA   0,13492          con SMAA   0,13632
```

Nada, y del lado malo. La escena ya se dibuja SUPERMUESTREADA: `dpr={[1.25, 2]}` nunca
baja de 1,25 y en una pantalla de densidad doble el buffer es el doble en cada lado.
Eso es antialias por supermuestreo, que es el bueno; SMAA encima solo agrega un pase de
pantalla completa y algo de borroneo. Queda el comentario en `Effects.tsx` para no
volver a probarlo.

### Dos trampas de desarrollo que costaron un buen rato y vuelven

Mientras buscaba por que el contorno no aparecia, el problema no estaba en el contorno:
estaba en COMO lo miraba. Las dos quedan anotadas porque las dos se repiten.

1. **Un global escrito en el `useMemo` apunta a la instancia descartada.** En modo
   estricto React invoca el cuerpo del render dos veces y se queda con una de las dos
   instancias. Si el global se escribe durante el render, uno termina inspeccionando la
   que se tiro: sus uniforms nunca cambian, y desde afuera eso se ve igual que un efecto
   roto. Va en un `useEffect`, que corre en el commit y una sola vez.
2. **`import()` desde la consola no trae el modulo que usa la aplicacion.** En cuanto
   hubo una recarga en caliente, Vite sirve el modulo con otra URL (`?t=…`) y conviven
   dos copias, cada una con sus variables de modulo. Uno marca un objeto en una copia y
   el pase lee la otra, que sigue vacia. Por eso `marcarSenalado` y `haySenalado` se
   cuelgan del window DESDE ADENTRO del modulo.

## El enchufe de la radio, probado con un archivo de verdad

Santi modela la radio el. Antes de que lo haga, el enchufe del punto D3 se probo con
una radio de MENTIRA —`blender/radio_prueba.py`, ocho cajas con los nombres del
contrato— porque un cargador que nunca cargo nada no es codigo que anda: es codigo que
todavia no fallo. Fallo en dos cosas, y las dos valen.

### Los eventos no llegaban

Con el modelo entero adentro de un `<primitive>`, con los manejadores encima o en un
grupo que lo envolviera, no llegaba ni un hover. Y no era por falta de pruebas: el rayo
pegaba en la perilla a 1,02 m (comprobado con `__bajoElPuntero`), el objeto figuraba en
el arbol con sus cuatro manejadores y su `eventCount` en 4, y los eventos de R3F
andaban perfecto en el resto de la escena —el hover de un CD contestaba "Pick up a CD /
Vera Mandel — Agua Pesada"—.

Lo que anda es el patron de la casa, el mismo que usa `scene/Interior.tsx` con el auto:
cada pieza es un `<mesh geometry material>` de React con sus propios manejadores. Con
eso, hover y clic contestan a la primera: `power` pasa a true al apretar la perilla y
la perilla gira con el volumen.

### Y el contrato que le di a Santi pedia algo imposible

La nota de `radio_base.blend` decia "cada pieza con su origen en su pivote: la perilla
en su eje de giro, cada boton en el centro de su cara trasera". **El exportador borra
los origenes**: `common.export_gltf` hace `transform_apply(location=True)` sobre cada
objeto, asi que hornea la geometria en su lugar y manda todos los origenes a cero antes
de que el archivo salga de Blender. O sea que le estaba pidiendo trabajo que el
pipeline tira a la basura, y encima trabajo que no se nota que se perdio hasta que algo
gira alrededor del lugar equivocado.

Dado vuelta: el navegador calcula lo que necesita. Hundir un boton es una TRASLACION y
no precisa pivote; la perilla se re-centra sola sobre el medio de su propia caja. El
contrato queda mas corto y mas dificil de errar: **alcanza con los nombres**.

La nota tambien lleva ahora el numero exacto de la cara del frente (Z = -0.4296, dos
milimetros hacia el conductor desde la chapa que esta en -0.4316) en vez de decir "un
par de milimetros por delante", que es justo la frase ambigua que ya costo una ronda.

## Ronda 10 — docs/05-correcciones.md

Diez commits, uno por punto. **Antes: `capturas/R4-antes-cabina.jpg`. Despues:
`capturas/R4-despues-cabina.jpg`.** La vara sigue siendo `capturas/R0-cycles-cabina.png`.

### LA RUTA QUE PEDISTE PRIMERO

**`blender/radio_base.blend`**, generado por `blender -b -P blender/radio_base.py`.
Detalle completo abajo, en D1.

### Que se resolvio, por bloque

| | |
|---|---|
| **A** pantalla de carga | Hecho. El relleno no se congela: medido en dos corridas, todos los deltas positivos. |
| **B** luz y lectura del auto | Hecho en lo de fondo. Queda la curva de arriba del tablero dos pasos por debajo de R0. |
| **C** gotas | Criterio cumplido: 89,9 % entre 2 y 6 px. **El azulejo de Blender (C1) no esta hecho**, y es una decision explicada. |
| **D1** radio_base.blend | Hecho. |
| **D3** enchufe para radio.glb | Hecho y esperando el archivo. |
| **E1** la tapa primero | Hecho. |
| **E2** el disco pegado al mouse | Hecho y probado en los cinco caminos de cancelacion. |
| **E3** hover de contorno | Hecho. |
| **F1** techo del brillo del CD | Hecho. La verificacion automatica quedo a medio camino. |
| **F2** camara a la radio | Hecho: del 21 % al 32 % del ancho. |
| **G** controles de sonido | Hecho. |

### La conclusion de la ronda

Si la ronda pasada fue "nadie habia puesto los numeros en la misma escala", esta fue
**"nadie habia comprobado que el instrumento midiera lo que decia medir"**. Casi todos
los puntos empezaron con una medicion que resulto estar midiendo otra cosa:

- Las gotas de 34 px no eran gotas: eran los faroles de la calle desenfocados al otro
  lado del vidrio. El detector media contraste, no agua.
- La cabina no estaba oscura: estaba **sin fuente** de un lado, y los numeros lo
  gritaban —el volante a medio paso de R0 y la puerta a once—. Un problema de
  exposicion es parejo; ese no lo era.
- El reflejo del CD medido con una caja de pantalla incluia la calle; medido por
  diferencia incluia la calle colandose por un acrilico transparente; medido con dos
  capturas incluia la lluvia moviendose entre una y otra.
- Dos corridas del mismo ajuste de brillo daban 25 y 287 pixeles recortados, porque el
  barrido arrancaba donde habia quedado el anterior.
- Y un test de cancelacion de arrastre dio los cinco casos en rojo porque habia corrido
  con los manejadores ya desmontados.

De ahi salieron las herramientas que ahora estan en el repo y que son la mitad del
trabajo de esta ronda: `?medir=1` (conservar el buffer de dibujo para medir adentro de
la pagina a resolucion real), `?gotas=1` (dibujar la mascara de agua sola), `?quieto=1`
(congelar el trafico), `window.__store`, `window.__rotInspect`, `window.__bajoElPuntero`
(preguntarle al RAYO que hay bajo un punto, no al pixel) y la mascara de silueta de
`scene/HoverMask.tsx`, que nacio para el hover y sirve para medir.

Y una correccion de fondo que explica varias rondas de ajustes a ciegas: **la web
estaba en ACES y la vara se rinde con AgX.** El pie de ACES es mucho mas duro, y esta
escena vive entera ahi abajo. Como la cabina salia negra se subian las luces; como las
luces subidas quemaban lo poco que llegaba se bajaba el horneado; y asi, ronda tras
ronda, calibrando contra una curva que no era la de la vara.

### Lo que queda sin resolver

1. **El azulejo de gotas de Blender (C1).** No esta hecho. C2 ya estaba cumplido, C3 y
   C4 se cumplen sin el, y lo que aportaria es la FORMA de la gota —una gota de verdad
   no es un circulo— que ya no es lo que se ve. Queda propuesto.
2. **La curva de arriba del tablero, dos pasos por debajo de R0.** Es la unica zona que
   no entro en rango y no se arregla con los dos controles que hay: sube con el
   lightmap junto con todo lo demas.
3. **La verificacion automatica del brillo del CD.** El techo esta puesto y probado,
   pero no deje corriendo un "cero pixeles recortados en los 360 grados de los dos
   ejes". El instrumento para hacerla bien quedo escrito a medias.
4. **La doble contabilidad de las luces de area.** Su difusa esta horneada y encima
   estan vivas. Bajarlas empeoro la medicion, asi que se acepta a sabiendas.
5. Lo de siempre, que no es de esta ronda: los discos reales los traes vos, el fondo de
   ciudad definitivo sigue pendiente, y la fluidez no se puede juzgar desde aca.


### D1 — `blender/radio_base.blend`

**La ruta: `blender/radio_base.blend`.** Lo genera `blender -b -P blender/radio_base.py`
en unos diez segundos, asi que lo que se versiona es el script y no el archivo.

Lo que tiene adentro:

- El interior completo separado por zonas, con la misma escala, los mismos ejes y las
  normales del techo ya corregidas que usa el navegador.
- `radio_original`: las 202 caras de la radio que trae dibujada el tablero, separadas
  del resto y apagadas. Separadas y no borradas a proposito, por si sirven de guia.
- `REF_radio_volumen`: la caja del hueco medido. Centro (0,0915 / 0,4675 / -0,4316),
  tamano 0,2015 x 0,0542 x 0,0076 m.
- `CAMARA_cabina`: la camara del conductor, mismo lente y mismo encuadre que la escena.
- Un texto `LEEME` con las convenciones. La primera en mayusculas, porque no es
  evidente y se paga caro: **esta escena tiene la Y para arriba, no la Z.**

El fondo de 7,6 mm del hueco NO es el espacio disponible: es el espesor de la chapa del
tablero, que es lo unico medible. Hacia adentro no hay nada modelado, asi que la
carcasa puede ser tan profunda como haga falta.

### F1 — el techo del brillo del CD

**La solucion es un TECHO y no un ajuste de rugosidades y potencias, y eso tambien
salio de medir.** El brillo que molesta aparece en UN angulo entre todos los posibles
—es un lobulo especular angosto— asi que barrer el disco 360 grados de a diez no
garantiza encontrarlo. Dos corridas del mismo ajuste daban 25 y 287 pixeles recortados
segun donde hubiera quedado la rotacion anterior. Cualquier numero elegido asi esta
elegido contra el ruido. Y aunque uno acertara, quedaria atado a las luces de hoy.

`toparBrillo()` en `src/shaders/pbr.ts` recorta la LUMINANCIA de la superficie antes
del mapeo de tono. Recortar por canal le cambiaria el color al reflejo —el canal que se
pasa se achata y los otros no, asi que un brillo calido se vuelve rosa—; escalando los
tres por el mismo factor, el reflejo se apaga sin cambiar de color. Va en la cara de
datos del disco, en el acrilico de la tapa y en la bandeja, que son las tres que
devuelven la franja. Se puede pisar con `?tope=0.05` para ver de un vistazo si muerde.

**TRES MEDICIONES EQUIVOCADAS, Y VALE ANOTARLAS PORQUE LAS TRES VUELVEN.**

1. *Medir el maximo adentro de una caja de pantalla.* Al girar, la caja de CD descubre
   la calle, y un farol entra en la caja de medicion: maximos de 1,0 que no eran el CD.
2. *Diferenciar con y sin la caja.* Mejor, pero el acrilico es TRANSPARENTE al 26 %:
   un farol detras se cuela a traves de el, el pixel cambia al ocultar la caja y queda
   contado como brillo del CD cuando es la calle. Se corrige descartando los pixeles
   cuyo fondo ya era brillante.
3. *Las dos capturas no son simultaneas.* Entre una y otra pasan 50 ms y LA LLUVIA SE
   MUEVE, asi que medio cuadro "cambia" sin que nadie haya tocado el CD. `?quieto=1`
   congela el trafico pero no las gotas; hay que apagar el pase de lluvia para medir.

Para que el barrido fuera repetible hubo que exponer el objeto de rotacion del inspect
(`window.__rotInspect` en desarrollo): barriendo a fuerza de eventos de puntero, cada
corrida arranca donde quedo la anterior y muestrea angulos distintos.

**Lo que SI esta probado:** que el techo muerde (con `?tope=0.05` la caja se apaga
visiblemente), y que a 0,6 no aparece ningun parche blanco recorrriendo la rotacion.
Con el techo en 2,0 saturaba decenas de pixeles y en 0,8 quedaban tres, asi que 0,6 es
el valor mas alto que cumple: es lo que uno quiere de un techo, que apenas moleste y
nunca falle.

**Lo que NO esta probado:** no llegue a dejar corriendo una verificacion automatica de
"cero pixeles recortados sobre la superficie del CD" en los 360 grados de los dos ejes.
El instrumento para hacerla bien quedo escrito —la mascara de silueta de
`scene/HoverMask.tsx` da los pixeles exactos del CD en UNA sola captura, sin
diferencias ni animacion de por medio— pero leerla con `readRenderTargetPixels` me
devolvio la mascara vacia y no termine de ver por que. Queda ahi, a medio camino.

### G — los controles de sonido

**G1. La lluvia arranca en 0,3 y no en 0,75.** Era lo primero que se escuchaba al
entrar, por encima de la musica, y eso esta al reves de lo que la escena dice: la
lluvia es el LUGAR donde estas, no lo que estas haciendo. Un ambiente que tapa es un
ambiente que pide atencion, y lo que uno queria era poder quedarse. A 0,3 se sigue
oyendo el repiqueteo en el techo —que es la mitad del clima— por debajo de un disco a
volumen normal.

**G2. La barra, abajo del todo, centrada, y solo eso.** Mismo lenguaje que el cartel
del cursor: mono chiquito, fondo oscuro translucido, un borde de un pixel. Son las dos
unicas cosas de la pantalla que no son el auto, asi que tienen que sonar a la misma voz.
El control esta dibujado a mano porque el del sistema trae su propio azul de marca, y un
acento azul brillante en una cabina a oscuras se lee a notificacion de otro programa: la
via es una linea de un pixel y el pulgar un rectangulo de 2 x 10, que es el cursor de
texto de la misma familia. Sin numero: un porcentaje invita a buscar el valor correcto y
aca no hay valor correcto, hay el que te deja quedarte.

Es un `input type="range"` de verdad y no un div con eventos: asi anda con teclado y con
lector de pantalla sin escribir una linea, y el arrastre lo resuelve el navegador —
incluido todo lo que el punto E2 enseño que hay que resolver cuando uno se lo escribe a
mano. El cartel de ayuda subio 1,6 rem: con los dos a la misma altura se pisaban en una
ventana angosta, y el documento dice que abajo va la barra y solo eso.

**G3. La lluvia se fue de la radio.** Tenia dos botones al lado de los de la musica, y
era un error de categoria: la radio es un objeto del auto, y un objeto del auto no manda
sobre la lluvia que cae afuera. Mientras los cuatro botones estaban juntos, el equipo
parecia controlar el clima. El ambiente se controla desde la interfaz; la radio se queda
con lo suyo.

### F2 — la camara se acerca a la radio

Antes el frente del equipo ocupaba el 21 % del ancho del cuadro: alcanza para saber
donde esta la radio y no para leer nada. El documento pide un tercio y que el display
se lea.

La cuenta fija los dos numeros: el frente mide 20,6 cm y la camara queda a 1,03 m de
el, asi que la fraccion de pantalla es (0.206 / 1.03) sobre 2*tan(campo horizontal / 2).
Con un 60 mm sobre sensor de 24 da 31 % en 16:10 y 28 % en 16:9. Verificado en captura:
el frente va de x 255 a x 420 sobre 517 px, o sea 32 %.

**Es lente y no acercarse mas, en contra de lo que decia el comentario viejo** ("un
gesto de acercarse, no un zoom"). Para llegar a un tercio moviendo la camara habria que
ponerla a 73 cm del tablero, o sea en z = 0.23, y el volante esta en el medio: la cabeza
atravesaria el aro. Entre un teleobjetivo y atravesar el volante, el teleobjetivo. La
camara igual se corre un poco, asi que el gesto sigue estando.

**Y apareció algo que ya estaba mal y no se notaba:** al sacar el disco, la caja se
queda donde estaba, a siete centimetros del lente, asi que medio cuadro pasa a ser una
tapa de acrilico desenfocada con el display justo detras. Con la lente corta molestaba;
con la que hace falta, tapa. Ahora la caja se va con el mismo fundido con el que entro
mientras llevas el disco, que ademas es lo que corresponde: ya cumplio.

Un detalle que casi se escapa: ese fundido terminaba en un `return` que cortaba el
resto del cuadro, y el disco en la mano se actualiza mas abajo. O sea que al esconderse
la caja, el disco quedaba congelado en el aire justo cuando lo estas llevando. Lo que se
saltea ahora es la transformacion de la caja y nada mas.

### E3 — el hover de contorno, estilo basement

Reimplementado, no copiado, que es lo que pedia el documento. Lo que se toma de la
referencia es la IDEA, y vale decir por que es buena: un hover tiene que avisar sin
tapar. Lo habitual —pintar el objeto de otro color, subirle el brillo— compite con la
escena, y en una cabina a oscuras aclarar una tapa la saca del cuadro. La solucion de
basement es al reves: no toca el objeto, le pone encima una marca que se lee COMO
MARCA. Un filo finito en el borde y un rayado diagonal flojo adentro, en coordenadas de
PANTALLA, asi que el rayado no sigue la superficie, no tiene perspectiva y no se puede
confundir con textura del objeto.

Dos piezas:

- `src/scene/HoverMask.tsx` dibuja la silueta de lo señalado en un render target a un
  cuarto de resolucion. Es la unica forma de tener el perimetro de un objeto cualquiera
  sin que alguien dibuje un contorno a mano por pieza: se dibuja ese objeto solo y se
  mira donde quedo. Usa el mismo mecanismo que la mascara de lluvia —capa aparte,
  material de reemplazo— porque ya estaba probado. Si no hay nada señalado se limpia el
  target y se sale, sin recorrer el arbol.
- `src/shaders/ContornoEffect.ts` saca el borde del GRADIENTE de esa mascara, no de su
  contorno literal: comparar un pixel con sus vecinos a 1,3 px da una franja encendida
  sobre el perimetro y de ancho constante EN PIXELES, sin importar a que distancia este
  el objeto. Un contorno sacado de la geometria engordaria y adelgazaria con la
  distancia.

Lo que cambia respecto de la referencia: el contorno sigue el perimetro del objeto y no
un rectangulo, y el color es el de la escena. Blanco puro sobre una cabina de noche bajo
un farol de sodio es un agujero: se lee a elemento de otro programa. Va un blanco calido
muy tenue. Los numeros si son los de la referencia porque estan bien elegidos: borde de
1,3 px al 20 %, rayado al 15 %, paso de las diagonales en 0,006 del ancho de pantalla.

El pase va DESPUES del mapeo de tono. Si fuera antes, el filo y el rayado pasarian por
la curva de color junto con la escena, y una marca al 20 % de opacidad sobre un negro no
sobrevive a AgX. Despues del tono se dibuja sobre la imagen ya revelada, que es donde
una marca de interfaz tiene que vivir.

Enganchado en la tapa del apoyabrazos, los botones de la radio, la perilla y la ranura.

### E1 — con la tapa cerrada, el primer clic abre la tapa

El sintoma era "a veces agarras un disco sin haber abierto el apoyabrazos", y el "a
veces" tenia dos causas que se suman.

**La trampa de fondo: en three, una malla invisible SIGUE SIENDO CLICKEABLE.** No es
una sospecha, esta leido en la fuente. `Raycaster.intersect` hace una sola prueba antes
de llamar al `raycast` del objeto:

```js
if ( object.layers.test( raycaster.layers ) ) { ... }
```

No mira `visible` en ningun momento, y `Mesh.raycast` tampoco. Del lado de R3F, su
funcion `intersect` ordena por prioridad y distancia y despues filtra UNICAMENTE
duplicados. O sea que `visible={open}` apaga el dibujo y no apaga el clic, y la fila de
discos esta montada siempre a proposito (montarla al abrir costaba un cuadro de 300 ms,
medido en la ronda 9).

**Y el "a veces": en la pose de reposo los discos caen JUSTO abajo del borde inferior.**
Medido: el primero de ellos proyecta a y = -1,12 en coordenadas normalizadas, con el
borde en -1. Por eso un barrido de 1.200 rayos sobre la mitad de abajo de la pantalla no
encuentra ninguno, y por eso aparecen cuando movés el mouse hacia abajo y la camara se
inclina. Ahi, con la tapa cerrada o a mitad de la animacion de cierre, el rayo les pega
antes que a la tapa.

Arreglado como lo pide el documento, y no solo ignorando el clic: **con la tapa cerrada,
un clic sobre un disco hace lo mismo que un clic sobre la tapa** —la abre, con su
animacion, y la camara se acerca a los CDs, que ya estaba atado a `consoleOpen`— y el
cartel dice lo mismo. Desde afuera no hay dos objetos distintos: hay un apoyabrazos
cerrado. El levantar del disco al pasarle el mouse tambien queda apagado mientras este
cerrada.

### E2 — el disco pegado al mouse

El bug: a veces el CD quedaba pegado al puntero, girando como si el clic siguiera
apretado. No era aleatorio. El arrastre tenia UNA sola forma de terminar —un
`pointerup` sobre la ventana— y hay varias formas de que ese evento no llegue nunca:
soltar el clic con el puntero fuera de la ventana, cambiar de pestana a mitad del
gesto, que el navegador cancele el puntero por su cuenta, que otro elemento se quede
con la captura. Y como el estado vive en un ref, no habia re-render que lo limpiara.

Arreglado con las dos mitades que hacen falta: `setPointerCapture` (con la captura
puesta, el `pointerup` de afuera de la ventana SI llega) y una sola funcion de salida
con todos los caminos pasando por ella — `pointerup`, `pointercancel`,
`lostpointercapture`, que el puntero se vaya del documento, que la ventana pierda el
foco, que la pestana se esconda, y el desmontaje del componente.

Hay una distincion que importa y quedo escrita en el codigo: **soltar no es cancelar**.
Si soltas el disco sobre la ranura, entra y suena. Si el gesto se CANCELA —cambiaste de
pestana— el disco vuelve a su lugar aunque hubiera quedado sobre la ranura, porque
nadie solto nada.

**Dos cosas que aparecieron al probarlo y son arreglos de verdad, no del test:**

1. `lostpointercapture` no puede cancelar en el acto. La especificacion despacha
   `pointerup` ANTES de soltar la captura, asi que el camino normal ya quedo resuelto;
   pero si algun navegador los mandara al reves, cancelar en el acto convertiria un
   gesto bien terminado en uno cancelado y el disco no entraria a la ranura aunque lo
   soltaras justo encima. Seria cambiar un bug molesto por uno peor. Va con un turno de
   gracia: si el `pointerup` llego, el id ya quedo en null y no hace nada.
2. No se pide la captura si el puntero no esta apretado (`buttons !== 0`). Capturar un
   puntero que no esta presionado no significa nada y el navegador la suelta en el
   acto disparando `lostpointercapture`, que aca es una salida: o sea que pedirla
   cortaba el gesto que uno acababa de empezar.

**Probado a proposito, que es lo que pedia el documento.** Para eso hubo que poder
llevar la escena al estado del arrastre sin llegar a el a fuerza de clics: el store
queda a mano en desarrollo (`window.__store`) y tambien el gesto de agarrar el disco.
Resultados:

```
con un arrastre REAL del navegador (captura de puntero de verdad):
  soltar sobre la ranura  ->  sale de la mano, cursor limpio, loadedId = a01   OK

con el disco en la mano, por el camino sin captura:
  soltar lejos de la ranura        OK      pointercancel                 OK
  la ventana pierde el foco        OK      el puntero se va del documento OK
  se esconde la pestana            OK
```

**Nota sobre el metodo:** una corrida intermedia dio los cinco casos en rojo y no era
un bug: el arrastre real anterior habia metido el disco en la radio, y cargar un disco
cierra la vista de inspeccion, asi que el test corrio con los manejadores ya
desmontados. Tambien se vio que los eventos sinteticos no sirven para probar el camino
CON captura: el navegador concede la captura y la pierde en el acto porque el puntero
no esta de verdad apretado. Las dos cosas quedan anotadas porque las dos hicieron
perder un rato y las dos vuelven a pasar.

### D3 — el enchufe para radio.glb

`src/cd/RadioModelo.tsx`. No modela nada: es donde va a encastrar el archivo cuando
llegue. Mientras `public/models/radio.glb` no exista, la escena dibuja la radio
procedural de siempre y nadie se entera; cuando aparezca, se monta sola y la
procedural deja de dibujarse. No hay que tocar codigo.

Dos cosas que no son obvias y costaron:

- **No se puede usar `useGLTF` a secas.** Tira el error adentro de Suspense, y un
  archivo que no existe no es un error recuperable: deja la escena colgada en el
  fallback para siempre. Como la ausencia es el estado NORMAL hasta que el archivo
  llegue, primero se pregunta con un HEAD y recien si esta se monta el componente.
- **Un 200 no alcanza.** Vite contesta el index.html con 200 para cualquier ruta
  desconocida; comprobado: `HEAD /models/radio.glb` devuelve 200 con content-type
  `text/html`. Sin mirar el tipo, la sonda diria que si siempre y el parser reventaria.

Las piezas se buscan POR NOMBRE, nunca por orden ni por posicion, y si falta alguna se
dice cual por consola y se sigue con lo que haya. Los materiales se reemplazan por
nombre (body, display, button, knob), que es la misma regla del resto del pipeline:
Blender aporta la forma, el navegador pone el look. Ya esta resuelto el pulsado de los
botones (se hunden 1,2 mm sobre su propio +Z y vuelven en 120 ms, que es para lo que el
documento pide el origen en la cara trasera), el giro de la perilla con el volumen, y
el aviso de donde quedo `radio_slot` para que el disco sepa adonde va.

### C — las gotas (criterio cumplido; el azulejo de Blender, no)

**Lo primero fue poder medir, porque el criterio C3 esta escrito en pixeles de una
captura de 1920x1080 y las capturas de este entorno no pasan del ancho del panel (739
px). A ese tamano una gota ocupa menos de un pixel: medir ahi y multiplicar por dos y
medio no mide la gota, mide el remuestreo.** Hicieron falta dos herramientas, las dos
chicas y las dos en el repo:

- `?medir=1` deja el buffer de dibujo en pie (`preserveDrawingBuffer`), asi la
  medicion corre ADENTRO de la pagina leyendo el canvas a su tamano real.
- `?gotas=1` hace que el shader dibuje la mascara de agua y nada mas: blanco donde hay
  gota, negro donde no.

El segundo no es cosmetico. La primera medicion se hizo sobre la imagen terminada, con
un detector de contraste local, y dio maximos de 34 px. Esos 34 px no eran gotas: eran
los faroles de la calle desenfocados al otro lado del vidrio. Sobre la mascara sola no
hay nada mas que gotas, asi que cada mancha es una gota y su area es su area.

(Nota: el interruptor tuvo que ir como DEFINE y no como uniform. postprocessing fusiona
los shaders de todos los efectos en uno y renombra las uniforms al hacerlo; una uniform
agregada a mano cambiaba de valor en el objeto y la pantalla no se enteraba. Los defines
son la via de primera clase de la libreria y ademas la rama no existe en el compilado.)

**LA ESCALA, QUE AHORA ES UN NUMERO.** La camara tiene 37,8 grados de campo vertical,
o sea 1577 px de focal a 1080 de alto. El centro del parabrisas esta a 1,338 m del ojo.
Sobre el vidrio hay entonces **1,18 px por milimetro**, y el criterio del documento se
traduce solo: 2 px = 0,85 mm de radio, 6 px = 2,5 mm, 12 px = 5,1 mm. Eso coincide con
los tamanos reales que pide el documento (la mayoria de 0,3 a 1 mm de radio), que caen
en la mitad de abajo del criterio.

**De donde salian las gotas grandes:** las capas gruesas iban a 46, 38 y 30 celdas por
metro con radios de hasta 0,26, 0,28 y 0,30 de celda, o sea 5,6, 7,4 y 10 MILIMETROS.
Dos centimetros de ancho no es una gota, es un charco. El comentario viejo lo admitia y
lo justificaba con que "a escala real son invisibles", cierto cuando el parabrisas
ocupaba 160 px de alto y falso a 1920x1080.

**Medido, sobre 620x230 px de parabrisas, solo mascara:**

```
                       mediana   p90    max    entre 2 y 6 px
antes (charcos)          --      --    ~22*        --
primer intento           1,95   3,19   9,24       34 %     (me pase de chico)
AHORA                    2,76   4,07  14,36       89,9 %
reparto: <2px 8,6%  2-4px 80,7%  4-6px 9,2%  6-8px 1,1%  8-12px 0,3%  >12px 0,1%
```

(*) el "antes" no tiene medicion limpia: se midio sobre la imagen terminada, antes de
que existiera la salida de mascara, y ese numero estaba contaminado por los faroles.

El 14,36 px del maximo es una sola mancha y es justo lo que el documento llama "alguna
fusionada mas grande". El primer intento quedo registrado a proposito: me pase para el
lado chico, el 57 % de las gotas daba menos de dos pixeles, y gotas de menos de un
pixel no son gotas, son grano.

**EL AZULEJO DE BLENDER (punto C1) NO ESTA HECHO, y es una decision, no un olvido.**
El documento pide modelar las gotas en Blender con Geometry Nodes sobre una baldosa de
20x20 cm y hornear normal + mascara de espesor a 2048. Lo que hay en su lugar sigue
siendo el campo procedural, pero con los tamanos puestos. Las razones:

- El punto C2 ya estaba cumplido antes de esta ronda: las gotas no viven en
  coordenadas de pantalla sino sobre la superficie del vidrio en METROS (`m.zw`, que
  escribe el pase de mascara). Por eso al girar la cabeza se quedan quietas.
- El punto C3, que es el criterio medible y el unico arbitro, se cumple: 89,9 % entre
  2 y 6 px.
- El punto C4 tambien: cada gota tiene su reflejo especular del casquete y refracta el
  fondo desenfocado hacia adentro, invertido, como una lente.

Lo que el azulejo daria y esto no es la FORMA: una gota de verdad no es un circulo,
tiene borde de angulo de contacto y las fusionadas son grumosas. Es una mejora real
pero ya no es la que se ve. Queda propuesta, no hecha.

### B — luz general y lectura del auto (parcial)

**Lo medido primero, porque cambio el diagnostico entero.** Se comparo la cabina contra
`R0-cycles-cabina.png` zona por zona, linealizando y remapeando la x (las dos imagenes
tienen el mismo campo vertical pero distinto aspecto, asi que la y va 1 a 1 y la x no).
El resultado no era "la escena esta oscura":

```
zona              cycles       web     pasos
volante          0.00219   0.00140     -0.65
tablero_sup      0.05072   0.00306     -4.05
tablero_radio    0.00106   0.00003     -5.20
consola          0.00814   0.00001    -10.12
puerta_izq       0.00839   0.00000    -11.32
```

El volante estaba a medio paso y la puerta once pasos abajo. Un problema de exposicion
es parejo; este no lo era. **Subir la exposicion habria quemado el tablero y la puerta
hubiera seguido negra.** Lo que faltaba no era nivel, era FUENTE. Confirmado apagando
el mapa de entorno en vivo: la cabina se iba a negro absoluto, o sea que todo lo que se
leia abajo era reflejo especular de los paneles frios, y por eso se leia azul. Eso
tambien contesta el punto B2: las "luces azules" no eran una fuga, eran lo unico que
quedaba cuando no hay difusa.

**Causa 1: el horneado corria sin las luces de area.** `car_interior.py` llamaba a
`L.montar(con_areas=False)` con el argumento de que esas luces se quedan vivas en el
navegador para dar especular. La parte que faltaba del razonamiento es que una luz de
area no da solo especular: da difusa y da rebotes, y en esta escena son los rectangulos
de calle iluminada que entran por el parabrisas y las ventanillas, o sea casi toda la
luz de la cabina. Rehorneado con ellas: la puerta sube cuatro pasos (-11,32 a -7,23) y
el volante queda en +0,16.

**Causa 2, la de fondo: la web estaba en ACES y la vara se rinde con AgX.** Las dos
curvas comprimen parecido arriba y no se parecen en nada abajo: ACES tiene un pie mucho
mas duro y manda al negro todo lo que esta por debajo de un par de milesimas. Esta
escena vive entera ahi. Puesto en orden, lo que venia pasando: como la cabina salia
negra se subian las luces, como las luces subidas quemaban lo poco que si llegaba se
bajaba el horneado, y asi ronda tras ronda calibrando contra una curva que no era la de
la vara. Cambiado a `ToneMappingMode.AGX`, el reflejo azul deja de dominar y el
interior se lee calido, como R0.

**Causa 3: el valor del lightmap.** Pi es la conversion radiometrica correcta y no
cambia, pero resuelve solo esa parte: el PNG de 8 bits recorta en 1.0 y el entorno y
las areas vivas aportan con otra distribucion. Barrido con carga limpia y `?quieto=1`
(pi, 6, 9, 14, 20), queda en **14**, que es donde se leen la radio, la consola y la
forma del auto sin perder el clima.

**B4: las escobillas se fueron.** Y mirandolo de nuevo nunca tendrian que haber estado:
el auto esta estacionado con el motor apagado y uno esta sentado adentro escuchando
musica. Se fue con ellas el pase de agua del shader, que existia por ellas; el codigo
del barrido queda detras de `if (uWipe.x > 0.0)`, apagado con periodo cero.

**Lo que se probo y se descarto, que es parte del resultado.** La doble contabilidad de
las luces de area es real: ahora su difusa esta horneada y encima estan vivas. Lo
logico era bajarlas, y bajar tambien el entorno de la cabina, que habia crecido ronda a
ronda para tapar el agujero que dejaba el horneado viejo. Se probo con las areas a un
cuarto y el entorno a 0,7, con carga limpia, y **el ajuste empeoro**: el error
cuadratico medio contra R0 pasa de 1,38 a 1,67 pasos, y la curva de arriba del tablero
—que en R0 es la superficie mas clara del interior— se cae dos pasos y medio. Subir el
lightmap para compensar no lo arregla: levanta todo lo demas antes de que el tablero
llegue. Se revirtio y quedo en 1, con el numero medido y no con el razonamiento.

La lectura es que la cadena pierde energia donde la teoria no la cuenta: el horneado
recorta en 1.0 sobre 8 bits y el cubo de la cabina es de 256 px. Lo que las luces vivas
devuelven no es solo brillo, es tambien lo que esas dos cosas se comen.

**Lo que queda abierto del bloque B:** la curva de arriba del tablero sigue unos dos
pasos por debajo de R0. Es la unica zona que no entro en el rango, y no se arregla con
los dos controles que hay: sube con el lightmap junto con todo lo demas, y lo que la
ilumina de verdad en R0 —el rectangulo de calle que entra por el parabrisas, de frente
y muy cerca— en la web llega repartido entre una luz de area chica y un cubo de 256.

**Nota de metodo, que costo tiempo:** las comparaciones salian erraticas hasta que se
uso `?quieto=1`. Un auto que pasa mete, por un segundo, la luz mas fuerte que entra a
la cabina, asi que dos capturas con un segundo de diferencia pueden dar el doble sin
que nadie haya tocado nada. Las zonas `techo` y `piso` de la tabla siguen sin ser
confiables: el encuadre de R0 y el de la web no coinciden ahi arriba.

### A — pantalla de carga

**El criterio del documento es "grabar la carga y que no haya un solo frame congelado",
asi que se midio, no se miro.** Se captura la carga cuadro a cuadro con el navegador
(que saca la foto desde su propio proceso, no desde el hilo de la pagina) y se cuentan
los pixeles encendidos del logo en cada captura con PIL.

**Antes (transicion CSS sobre `transform`, la version que ya habia):**

```
cuadro  px_encendidos  borde_sup  delta_px
   1           10       None
   2           25        103       +15
   3         1766         68     +1741
   4         1766         68        +0     <-- congelado
   5         1947         64      +181
   ...
```

Los cuadros 3 y 4 son identicos al pixel. Y los dos primeros estan practicamente en
cero: el relleno no arrancaba hasta que llegaba el primer progreso real.

**Por que pasaba, que es lo interesante.** La version anterior ya habia sacado la
animacion del hilo principal —transicion CSS sobre `transform`, que corre en el
compositor— y aun asi se congelaba. La razon es que **una transicion anima HACIA UN
OBJETIVO, y el objetivo lo escribe JavaScript.** El compositor movia el relleno hasta
ese objetivo, eso andaba bien, y al llegar SE ESTACIONABA, porque el objetivo siguiente
no llegaba nunca: el hilo que tenia que escribirlo estaba compilando shaders. Sacar la
animacion del hilo principal no sirve de nada si la META sigue viniendo de ahi.

**Lo que hay ahora.** Una sola animacion (Web Animations API, sobre `transform`, o sea
compositor) que arranca al montarse el componente y **corre sola de punta a punta**.
Nadie tiene que alimentarla: el compositor la sigue dibujando aunque el hilo principal
este muerto diez segundos. Esa es la garantia, y no depende de que nada salga bien.

El progreso real no la empuja: la **adelanta**. Cuando llega una novedad se le mueve el
reloj a la animacion hasta donde corresponde, y solo hacia adelante. Si la carga va
rapida el progreso real la arrastra; si se traba, la animacion sigue sola, cada vez mas
despacio. Para poder hacer eso hay que invertir la curva —dado un nivel de relleno, en
que milisegundo de la animacion cae— asi que la cubic-bezier esta resuelta a mano en
`src/ui/Cargando.tsx`, en los dos sentidos: Newton para ir, biseccion para volver
(Newton falla al final, donde la pendiente tiende a cero).

**Despues, dos corridas seguidas:**

```
corrida 1                        corrida 2
cuadro  px      delta            cuadro  px      delta
   1   1342                         1   1342
   2   1397     +55                 2   2616    +1274
   3   1851    +454                 3   2883     +267
   4   1887     +36                 4   3005     +122
   5   2297    +410                 5   3091      +86
   6   2558    +261
   7   2845    +287
   8   3086    +241
```

Todos los deltas positivos, ninguno cero. Y el primer cuadro ya esta en 1342 px: el
relleno se mueve desde que existe. Los deltas chicos (+36, +55) son justamente la
animacion sola tapando un bloqueo de compilacion, que es para lo que esta.

Lo otro que pedia el bloque A ya estaba y queda: un solo color plano sin degrade, sin
sombra ni brillo encima, y la compilacion partida en tandas de diez mallas con
`compileAsync` (la extension `KHR_parallel_shader_compile` esta disponible, asi que el
enlazado va en hilos del driver) y un cuadro libre entre tanda y tanda.

**Lo que no se puede afirmar desde aca:** las capturas del navegador a veces se caen con
"la pagina no termino de dibujar en 5 s" justo durante el bloque de compilacion mas
pesado. Eso puede ser el panel incrustado o puede ser la GPU ocupada enlazando
programas; no se puede distinguir desde este lado. Lo que si esta medido es que **cuando
la captura sale, el relleno siempre avanzo.**


## Ronda 9 — docs/04-correcciones.md

Trece commits: uno por bloque, el resumen, y dos de pulido. Antes: `capturas/R1-web-raw-antes.jpg`. Después:
`capturas/Z2-cabina-ronda9.jpg`. Los tres juntos, con el render de Cycles en el medio,
en **`capturas/Z3-comparacion-final.jpg`**.

### La conclusión de la ronda

El documento pedía "un salto grande de calidad: nitidez, texturas e iluminación de
render realista", y el salto ocurrió, pero no por donde el documento suponía. Lo que
apareció al medir es que **casi todos los problemas eran el mismo problema contado de
formas distintas: nadie había puesto los números en la misma escala.**

- El interior tenía un albedo de 0,0015 —negro absoluto— cuando un plástico negro de
  auto refleja entre el 4 y el 6 %. Treinta y tres veces menos.
- Como nadie lo había medido, las luces se habían ido subiendo ronda a ronda para
  compensar, hasta quedar treinta veces más fuertes de lo que correspondía.
- La luz horneada estaba en 0,55 cuando la conversión entre lo que guarda Blender y
  lo que espera three es exactamente **pi**. Nunca se había hecho la cuenta.
- El farol y el rebote del asfalto estaban DOS VECES, horneados y en vivo. Una luz
  contada dos veces no se ve más fuerte: se ve lavada.
- El horneado calculaba los rebotes con un albedo de 0,8, o sea un interior de auto
  que devuelve el 80 % de la luz.

Puesto todo en watts y en reflectancia, el interior se acomodó solo. Lo mismo del otro
lado: el tirón de las transiciones no era "está pesado", eran dos cuadros concretos de
1016 y 1889 ms, y el contador de programas de shader decía exactamente por qué.

**La herramienta que lo hizo posible fue el bloque 0**, el render de Cycles con el
mismo modelo, la misma cámara y las mismas luces. Sin eso, con Santi afuera, todo
juicio sobre "se ve mejor" habría sido mío contra mí mismo.

### El bug que Santi encontró probándolo: la carga se colgaba

"SE ME TRABO EL LOCALHOST EN LA CARGA, NO ME CARGA". Eran dos cosas distintas, una
encima de la otra.

**La primera: el precalentado se reiniciaba solo, en bucle.** `onListo` llegaba como
una función escrita en el JSX de `Scene`, o sea una función NUEVA en cada render, y
estaba en las dependencias del efecto. Entonces cada vez que Scene se redibujaba, el
precalentado arrancaba de cero.

Y Scene se redibujaba POR CULPA DEL PROPIO PRECALENTADO: al llevar la escena al estado
"disco puesto" cambian `loadedId` y `power`, que son dos cosas a las que `useAudio`
está suscrito allá arriba en `App`. App se redibuja, Scene con ella, función nueva,
efecto otra vez, precalentado de cero. Un bucle perfecto — el progreso subía, volvía a
bajar, y la carga no terminaba nunca. La función se guarda en una ref y el efecto
depende solo del renderer, la escena y la cámara.

**La segunda: compilar ciento treinta shaders de una sola vez es un bloque sincrónico
de quince segundos.** El navegador no pinta, el logo no se llena, y lo único que se ve
es una pantalla congelada. No estaba trabado, estaba compilando — pero si no se nota
la diferencia, es lo mismo.

Ese costo no se puede evitar: se paga al cargar o se paga en tirones la primera vez
que tocás cada cosa, y el documento eligió al cargar. Lo que sí se puede evitar es
pagarlo de un saque. Ahora compila **de a lotes de diez mallas**, con un cuadro libre
entre lote y lote para que el navegador pinte. `compile()` recorre solo lo visible,
así que alcanza con apagar todo y encender un puñado por vez. El total es el mismo; la
diferencia es que el logo se llena de verdad y la página sigue viva.

De paso, los siete estados encadenados se juntaron en **dos**. Lo que se precalienta
son los MATERIALES, no las poses: alcanza con que todo esté montado al mismo tiempo, y
el store lo permite. El segundo paso existe por un solo motivo — `openDrawer` guarda
UN valor, así que la guantera y la visera no pueden estar abiertas a la vez.

**Medido después del arreglo: listo en 7,9 segundos**, contra los quince o más de
antes, y el logo avanzando todo el tiempo.

**Y un perro guardián**, porque la lección no es "ya está arreglado": una pantalla de
carga que depende de que todo salga bien es una pantalla que algún día se va a quedar
puesta. Mira si el progreso SE DETUVO, no cuánto tardó en total —un tope fijo cortaría
una carga sana en una máquina lenta— y si pasan doce segundos sin que se mueva, corta
el precalentado y entra igual. El corte avisa, porque mientras compila hay nueve de
cada diez mallas apagadas: mostrar la escena en ese momento sin avisarle sería mostrar
una pantalla negra.

### El pulido: las tres luces de área apuntaban hacia afuera del auto

Lo encontré después de cerrar los diez bloques, mirando por qué la cara del tablero
—la de las rejillas— seguía casi negra contra el render de Cycles, donde se lee
entera.

Una `RectAreaLight` de three ilumina hacia su **-Z local**. No está documentado de
forma obvia y es fácil de errar; sale de leer `LTC_Evaluate`, que descarta el píxel
cuando `dot(lightNormal, P - lightPos) < 0` con `lightNormal = cross(v1, v2) = -Z`.
Con eso, las rotaciones que tenían las tres:

    parabrisas            rot X -0.72    ->  emite abajo y ADELANTE, al capó
    ventanilla izquierda  rot Y +PI/2    ->  emite hacia -X, a la calle
    ventanilla derecha    rot Y -PI/2    ->  emite hacia +X, a la calle

Las tres estaban iluminando la calle. Lo poco que llegaba al interior venía del mapa
de entorno, no de ellas — y por eso sus intensidades se habían ido subiendo ronda a
ronda (3.4, después 0.85, después 2.4) sin que nadie entendiera por qué había que
subirlas tanto. Puestas al derecho, con 2.4 la cabina se veía a mediodía: quedaron en
0.42, 0.22 y 0.11.

Es la misma clase de error que el albedo y que el factor pi del lightmap, y aparece
por la misma razón: **un número que compensa a otro número equivocado**. Mientras la
compensación funcione a medias, nadie mira el original.

El render de Cycles se rehízo con la corrección, así que la vara sigue siendo vara.

### El pulido, segunda: el revelado pintaba de verde la escena entera

El tablero salía verde oliva en la cadena completa y no en la escena cruda, así que
era post. Apagando pases de a uno apareció: el revelado de `FilmEffect` llevaba las
sombras al VERDE-CIAN, con +0,0085 en el canal verde, y el piso de negros también
tenía el verde como canal más alto.

Es exactamente el mismo error que la máscara de enfoque de la ronda pasada: **un
ajuste escrito pensando en una imagen con medios tonos, aplicado a una que es casi
toda sombra.** "Las sombras al verde" sobre una foto normal tinta un rincón; acá el
umbral de sombra era 0,30 de luminancia, o sea el 90 % del cuadro.

Las sombras van al azul, que además es lo correcto: en las dos referencias de mood las
sombras tiran a cian contra las luces cálidas, que es lo que hace una película de
tungsteno. Verde no aparece en ninguna de las dos. Y el umbral baja a 0,16.

### Qué se resolvió, bloque por bloque

| bloque | lo que resultó ser |
|---|---|
| **0 · la vara** | La cámara salía dada vuelta porque `to_track_quat` busca el eje Z y la escena está en el espacio de la web, que es Y arriba. Y hubo que descartar caras traseras a mano: Cycles no lo hace y aparecía la chapa de la puerta entre la cámara y la ventanilla. |
| **A · materiales** | Sets PBR CC0 con proyección triplanar en metros. Las UV del modelo no servían: estiran distinto en cada una de las 4.660 islas. Al poner los albedos reales la cabina salió BEIGE, y ahí apareció el factor 33. |
| **B · luz y forma** | Un rim light no es una luz, es un reflejo: hace falta una fuente ALARGADA. Se arma un mapa de entorno propio del interior con paneles en las aberturas. Y `material.clone()` de three no copia `onBeforeCompile`, así que el parche del bloque A no estaba llegando a ninguna zona dibujada. |
| **C · vidrios** | "Los parabrisas se van para abajo" eran las escobillas, y era un signo: barrían hacia abajo y desaparecían adentro del tablero. Las gotas no eran feas por el tamaño sino por la COBERTURA: dos capas con 0,96 de relleno tapaban a las grandes. |
| **D · la radio** | No estaba corrida: estaba FLOTANDO nueve centímetros delante del tablero. Se encontró tirando rayos por los píxeles donde se ve en el render de Cycles. |
| **E · consola y cursor** | El apoyabrazos tenía el borde trasero 70 cm por delante del ojo. El cartel fijo de abajo se reemplaza por uno que sigue al cursor; el problema de aquel no era el texto, era el LUGAR. El glitter de los CDs es muestreo de la normal, no de la imagen. |
| **F · transiciones** | Medido: 7 ms por cuadro, y exactamente dos cuadros de 1016 y 1889 ms. Compilación de shaders, más la fila de discos que se regeneraba entera en cada apertura. Ahora ningún cuadro pasa de 33 ms. |
| **G · el CD** | La caja abierta se veía transparente porque faltaba el DORSO del papel: los dos impresos miran hacia afuera y desde adentro no hay nada. El doble clic distingue disco de tapa mirando todas las intersecciones del rayo, no la más cercana. |
| **H · la radio funcional** | READING de 1,8 segundos antes de sonar, que es lo que separa poner un disco de apretar un botón. Pose de cámara que acompaña y vuelve sola. Volumen de lluvia propio. |
| **I · la carga** | El logo se LLENA de abajo hacia arriba, no gira (lo corrigió Santi: un spinner convierte la marca en un objeto cualquiera). Y entra el mudo, que faltaba. |

### Las capturas que mejor lo cuentan

| | |
|---|---|
| `capturas/Z3-comparacion-final.jpg` | antes, la vara de Cycles y después, uno abajo del otro |
| `capturas/R0-cycles-cabina.png` | la vara sola |
| `capturas/R4-comparacion.jpg` | la misma comparación a mitad de camino, después de A y B |
| `capturas/R5-ao.jpg` | la oclusión en tiempo real, con y sin |
| `capturas/R6-C-vidrios.jpg` | las gotas que se leen como gotas |
| `capturas/S1-G-caja-abierta.jpg` | el estuche abierto, que ya no es una ventana |
| `capturas/S3-G-contratapa.jpg` | la contratapa con el listado de temas |
| `capturas/S2-H-radio.jpg` | el equipo en su hueco, encendido |
| `capturas/S4-I-carga.jpg` | el logo llenándose |

### Herramientas nuevas de esta ronda

- `?quieto=1` congela el tráfico y le apaga los faros. **Sin esto no se puede comparar
  nada**: el faro de un auto a tres metros es por un segundo la luz más fuerte que
  entra a la cabina.
- `?ciclo=2` acorta el período del limpiaparabrisas, que si no está en movimiento el
  8 % del tiempo.
- `?vidrio=1` ahora pinta cada vidrio de un color distinto.
- `?lm=` pisa la intensidad de la luz horneada.
- `__cuadros` en la consola del navegador: `reset()`, `peores(n)`, `resumen()`. Mide
  milisegundos de CPU por cuadro, programas compilados y texturas vivas.
- `blender/cycles_cabina.py` — la vara.
- `blender/medir_radio.py` — de la imagen a la geometría, por rayos.
- `scripts/bajar_texturas.py` — los sets PBR, reproducible.

### Lo que queda sin resolver

1. **No puedo juzgar fluidez mirando.** El panel del navegador baja a un cuadro por
   segundo cuando su ventana no está a la vista, y a cero cuando está oculta del todo.
   Por eso el medidor cuenta trabajo de CPU y no tiempo de reloj. Lo verificado es:
   corriendo a velocidad real, la secuencia completa da un peor cuadro de 17,5 ms y
   los contadores de programas y texturas quedan clavados. Una pasada más larga, con
   doce transiciones, la corrí ya estrangulado y ahí todos los cuadros cuestan lo
   mismo, con transición o sin ella: ese número no sirve y habría que repetirlo con la
   ventana a la vista.
2. **El parabrisas de este auto es una ranura**, y eso no cambia: el XJ220 tiene el
   techo a 95 cm. Nunca va a tener la proporción de vidrio de la foto de referencia.
3. **El entorno de la cabina es un cubo de 256 capturado una vez.** Alcanza para las
   franjas, pero no tiene resolución angular para devolver un cartel con forma: contra
   el render de Cycles todavía falta el reflejo rosado del cartel de la derecha sobre
   la tapa del tablero.
4. **El precalentado tarda** —varios segundos— y en una pestaña de fondo mucho más,
   porque el navegador limita los temporizadores a uno por segundo. Tiene tope de
   cuatro segundos por paso para que la carga no se cuelgue nunca.
5. **Discos reales**: siguen los diecinueve ficticios, como está indicado. Las
   instrucciones para el cambio están arriba de `src/data/albums.ts`.
6. **Entorno y fondo definitivos**: sin tocar, como pide el documento.
7. El easter egg de la calle sigue sin definir.

### Bloque I · la carga, y el silencio

`src/ui/Cargando.tsx` (nuevo), `src/styles.css`, `src/ui/Hud.tsx`, `src/App.tsx`,
`src/state/store.ts`, `src/audio/AudioEngine.ts`, `src/audio/useAudio.ts`,
`src/scene/Precalentar.tsx`.

**I1 · se fue la portada.** No era fea: era una PUERTA. Tenía un título, un párrafo y
un botón, o sea tres cosas que leer antes de llegar a lo único que importa, que es
estar sentado en el auto. Y lo que uno hace con una puerta es cruzarla rápido para ver
qué hay del otro lado. Lo que va en su lugar no es una pantalla más linda: es la
ausencia de pantalla.

**El logo NO gira**, y eso lo corrigió Santi a mitad de camino. Tenía razón y la razón
es exacta: un spinner es un objeto cualquiera dando vueltas para decir "esperá", y
poner la marca a hacer eso la convierte en un objeto cualquiera. Lo que hace es
LLENARSE. El contorno está desde el primer cuadro, completo, y el relleno sube desde
abajo con lo que de verdad va cargando. El sol está entero todo el tiempo; lo que
cambia es cuánto se encendió.

Cómo se dibuja, que tiene su truco: el logo es UN path relleno, no una línea, así que
no hay trazo que usar de contorno. Se resuelve con dos capas y la misma máscara CSS
—el propio archivo— una encendida ocupando la silueta entera y otra encima con el
color del fondo y la máscara al 93 %. Lo que queda sin tapar es un anillo que sigue el
borde, las treinta y dos puntas incluidas, porque una escala uniforme conserva la
forma. Así hay un solo logo en el proyecto; el día que cambie, cambia una vez.

**I2 · mientras se ve el logo se carga todo, y el progreso es real.** Son dos fuentes,
porque la carga tiene dos mitades muy distintas: BAJAR los archivos, que lo sabe el
gestor de carga de three, y PRECALENTAR los estados del bloque F, que no baja nada y
es lo que más tarda. Si el relleno mirara solo lo primero, llegaría al final y se
quedaría quieto varios segundos, que es la peor forma de mostrar progreso. La descarga
ocupa el 45 % y el precalentado el 55 %.

Sin texto: ni "cargando", ni porcentaje, ni el nombre de la pieza. Un cartel de carga
le pide al que espera que lea algo mientras espera, que es al revés de lo que uno
quiere.

**Lo que costó, y vale anotarlo porque es un clásico de React:** el precalentado lleva
un candado de módulo para no correr dos veces, porque en desarrollo React monta los
efectos dos veces a propósito y dos precalentados simultáneos se pisan el estado — la
escena arrancaba en inspección, con un disco en la mano. Pero el candado TIENE QUE
SOLTARSE si el montaje que lo tomó se va sin terminar, que es justamente lo que hace
React: el primero lo toma, lo cancelan enseguida, y el segundo —el que de verdad
queda— se encuentra la puerta cerrada. El síntoma fue el logo clavado en el 45 %, que
es exactamente donde termina la descarga y empieza el precalentado.

**El audio sin portada.** El botón "Subir al auto" era, además de una pantalla de más,
el gesto que los navegadores exigen para dejar sonar algo. Sin él el contexto nace
suspendido y la escena arranca muda sin que nada lo avise. La solución no es pedir un
clic: es aprovechar el primero que haya. Cualquier cosa que haga el usuario despierta
el audio, y a esa altura ya está adentro de la escena.

**Y el silencio, que lo pidió Santi mientras esto se hacía:** "no puedo mutearlo yo en
ningún lado". Tenía toda la razón — esto es una escena con lluvia constante y no
tenía un mudo. Ahora hay botón arriba a la derecha y tecla **M**, y se acuerda entre
recargas. Corta el bus maestro en vez de bajar los volúmenes, que es distinto y
importa: con los volúmenes en cero uno pierde dónde los tenía. El mudo es una tapa,
se saca y todo está como estaba.

### Bloque H · la radio funcional

`src/cd/HeadUnit.tsx`, `src/scene/DriverCamera.tsx`, `src/state/store.ts`,
`src/audio/AudioEngine.ts`, `src/audio/useAudio.ts`.
Captura: `capturas/S2-H-radio.jpg`.

**H1 · la espera de lectura, que es de lo que se trata todo el bloque.** Un
reproductor de CD de los 90 no arranca cuando el disco entra: el motor lo acelera a
quinientas vueltas, el láser busca el índice y recién después suena. Son uno o dos
segundos en los que la pantalla dice READING y no pasa nada más. Esa espera es la
mitad de lo que hace que poner un disco SE SIENTA como poner un disco; sin ella,
meter el CD y que empiece a sonar en el mismo cuadro se lee a botón de interfaz. Entra
`leyendo` al store, con 1,8 segundos y los puntos avanzando en el display — la
animación no es decoración, es la diferencia entre "está haciendo algo" y "se colgó".

La cámara sigue lo que estás haciendo: hay una pose nueva, `radio`, que se activa sola
en dos momentos —cuando llevás un disco en la mano y mientras el equipo lee— y se
suelta cuando termina, así que la vuelta a la posición de manejo no hay que
programarla, pasa sola. No es un plano de la radio: la cámara baja y se corre al
centro, pero no tanto como para que el equipo ocupe la pantalla. Es acercarse, no un
zoom.

Esa pose gana por encima de todas las demás, y es a propósito: si alguna otra se
impusiera, la cámara se iría justo en el momento en que estás mirando entrar el disco.

**H2 · el display.** Pasa a decir `TRACK 01` (decía `TR 01`), con el tiempo corriendo
y el título desplazándose si no entra, que ya estaba. Y `READING...` mientras lee.

**H3 · los controles.** Los de transporte ya existían; los que faltaban son los
volúmenes. Donde en un equipo de verdad van los seis presets de radio ahora van cuatro
botones: menos y más para la música, menos y más para la lluvia.

Que la lluvia tenga su propio volumen no es un extra: es la mitad de para qué existe
esta escena. Uno baja la lluvia para escuchar el disco, o baja el disco para escuchar
la lluvia, y las dos cosas son formas de estar adentro del auto. Dejarlo solo en el
teclado sería esconderlo. Del lado del audio hay un bus aparte para la lluvia desde el
principio, así que fue conectar un control; lo único que había que cuidar es que el
cambio de ganancia vaya con una rampa de ochenta milisegundos, porque un salto
instantáneo en una ganancia produce un chasquido audible — la onda da un salto.

Todos los carteles de los botones pasaron a inglés y salen por el cursor del bloque E.

### Bloque G · el CD en la mano

`src/cd/JewelCase.tsx`, `src/cd/Disco.tsx`, `src/cd/InspectView.tsx`,
`src/cd/Console.tsx`, `src/cd/GloveBox.tsx`, `src/scene/Effects.tsx`,
`src/scene/Lighting.tsx`, `src/state/store.ts`.
Capturas: `capturas/S0-G-antes.jpg` y `capturas/S1-G-caja-abierta.jpg`.

**G4 primero, porque es el que cambia la foto.** "Caja abierta: falta el papel... esa
parte se ve transparente". Y el papel ESTABA: la contratapa contra el fondo de la base
y la portada contra la cara interna de la tapa. El problema era de qué lado miran.

Las dos están impresas mirando hacia AFUERA, que es como está en una caja de verdad:
se leen desde afuera, a través del plástico. Pero con la tapa abierta uno mira la caja
DESDE ADENTRO, y desde ahí lo único que hay es la cara trasera de un plano, que el
descarte de caras saca. Por el hueco se veía el tablero.

Lo que faltaba no era la contratapa: era el DORSO de la contratapa — el papel crudo
que uno ve cuando abre una caja y mira el fondo — y el de la portada, que es la última
página del librito. Dos planos más, mirando hacia adentro, y la caja deja de ser una
ventana. Se ve en la comparación: antes el disco flotaba adentro de un marco de
vidrio, ahora es un estuche.

**G5 · el doble clic distingue el disco de la tapa, sin filtrar por el más cercano.**
La ronda pasada esto se había resuelto haciendo que los dos gestos hicieran lo mismo,
y por un motivo razonable: el acrílico de la tapa está delante del disco, así que un
clic sobre el disco pega primero en el plástico, y filtrar por el objeto más cercano
haría que dos milímetros de diferencia hicieran cosas distintas.

La salida es que el evento de react-three-fiber trae `intersections`, que es TODO lo
que el rayo atravesó, en orden. No hay que elegir el más cercano: alcanza con
preguntar si el disco está en la lista. Si está, se saca el disco; si no, se cierra la
caja. Sin zonas sensibles de dos milímetros.

**G6 · el disco nunca atraviesa la caja.** Separarlos en el espacio no alcanza: el
estuche tiene un centímetro de fondo y además se inclina con el mouse, así que siempre
hay un ángulo donde se cruzan — y alejarlo lo suficiente lo deja a veintiocho
centímetros de la cara, ocupando la pantalla entera (lo probé: así salía). La solución
es la que pide el documento al pie de la letra, que se DIBUJE adelante: sin prueba de
profundidad y último en la fila. Y sirve también para lo que viene después, porque al
llevarlo hasta la ranura tiene que verse por encima del equipo y no hundirse en el
tablero. Solo mientras está en la mano; en la caja se ordena por profundidad como
cualquier objeto.

**G7 · con un disco en la mano no responde nada más.** Entra `discoEnMano` al store.
El bug que describe el documento era concreto: al pasar el disco por encima del
apoyabrazos, el clic de soltar le llegaba a la tapa y la volvía a abrir, con el disco
en el aire y la cámara yéndose a la consola. Un disco en la mano es una mano ocupada.

**G1 · nítido entero.** El foco en inspección estaba en una banda de tres centímetros
con bokeh 5. La caja mide doce de alto y va inclinada, así que la mitad caía fuera de
foco y la portada se leía blanda. Pasa a una banda de treinta y dos centímetros con
bokeh 1,6. La razón no es técnica: cuando uno levanta un objeto para mirarlo, el ojo
lo enfoca ENTERO; el desenfoque de atrás lo pone la calle, que está a veinte metros.

**G2 · el CD nunca es lo más brillante del cuadro.** Es una regla, no un gusto, y lo
más brillante es siempre el parabrisas. El acrílico baja de 2,8 a 1,4 de entorno, la
bandeja de 2,2 a 1,15, la cara de datos del disco de 3,2 a 1,7 y el set de inspección
de 0,5 a 0,32.

**G3 · la rugosidad sale de un mapa real.** "La textura de la caja parece revoque
(radial más líneas)" — y era exactamente eso: el mapa procedural dibujaba arcos
concéntricos y rayas rectas con Canvas 2D. El problema no es que estuviera mal
dibujado: es que las imperfecciones de una superficie usada NO TIENEN PATRÓN, y
cualquier cosa que uno dibuje con un bucle lo tiene. Entra la rugosidad de
`Plastic018A` (ambientCG, CC0), que es plástico gris fotografiado con sus rayones,
roces y manchones de huellas — el mismo mapa de uso que lleva el interior del auto, a
otra escala. El relieve procedural se queda pero a la mitad: para un rayón lo que
importa es que desvíe el reflejo, y eso ya lo hace la rugosidad.

### Bloque F · las trabas en las transiciones

`src/scene/Medidor.tsx` (nuevo), `src/scene/Precalentar.tsx` (rehecho),
`src/shaders/textures.ts`, `src/shaders/surfaces.ts`, `src/cd/JewelCase.tsx`,
`src/cd/Console.tsx`, `src/cd/GloveBox.tsx`, `src/cd/InspectView.tsx`.

**F1 · medir, y antes que eso, medir LO QUE SE PUEDE MEDIR**

El primer medidor registraba el tiempo de RELOJ entre cuadros, que es lo obvio, y
devolvio cuadros de 1006 ms parejos. No es que la escena vaya a un cuadro por segundo:
es que el navegador, cuando su ventana no esta a la vista, baja `requestAnimationFrame`
a una vez por segundo. O sea que ese numero, medido mientras nadie mira la pantalla,
no mide la escena — mide la politica de ahorro de energia del navegador. Y como Santi
no esta, la pantalla no la mira nadie.

Lo que si se puede medir sin que la ventana este a la vista es el TRABAJO: cuantos
milisegundos de CPU se gastan ADENTRO del cuadro. Eso no depende de cada cuanto
arranca el cuadro. Y resulta ser justo lo que interesa, porque la causa tipica de un
tiron de transicion —compilar un shader, subir una textura, montar objetos— es trabajo
sincronico que bloquea el hilo. Se mide con dos suscripciones al loop, una de
prioridad muy baja que marca el arranque y otra de prioridad alta que corre despues
del render del compositor.

Con eso, el diagnostico:

    estado            cuadros   medio      peor   programas de shader
    cabina                 16     7.2      18.1   77
    consola                13    86.3    1016.1   83
    inspect                 7   278.9    1889.4   102
    inspect-abierta       434     9.2      20.0   102

La escena anda a siete milisegundos por cuadro y no se traba NUNCA, salvo exactamente
dos cuadros: abrir el apoyabrazos y agarrar un disco. Y la ultima columna cuenta la
historia: abrir el apoyabrazos compila seis programas y agarrar un disco compila
diecinueve. A unos cien milisegundos por programa, eso es todo el tiron. No habia nada
mas que optimizar.

**F2 · precalentar, y lo que fue apareciendo detras**

El precalentado anterior ADIVINABA cuales eran los materiales caros y los compilaba a
mano sobre planos de un milimetro. Acertaba en el mas caro y por eso habia mejorado
algo, pero quedaban diecinueve programas, porque un programa de three no sale del
material solo: sale de combinarlo con las luces que hay, con si tiene lightmap, con la
niebla, con el mapa de entorno. Escribir esa combinatoria a mano es imposible de
acertar.

Lo que funciona es no adivinar: LLEVAR LA ESCENA A CADA ESTADO y dejar que three
compile lo que de verdad hace falta. Siete estados, tres cuadros de espera cada uno
para que React monte, y `compileAsync` —que usa KHR_parallel_shader_compile y deja que
el driver enlace en sus propios hilos— en vez de `compile`.

Tres cosas que aparecieron haciendolo, y las tres eran bugs reales:

1. **Con un solo cuadro de espera no alcanzaba.** `setState` no monta nada: programa
   trabajo de React, y React decide cuando. Montar diecinueve cajas de CD no entra en
   el hueco antes del proximo cuadro, asi que `compile()` llegaba a una escena que
   todavia no las tenia.
2. **Hay que forzar visible todo lo montado.** `compile()` recorre con
   `traverseVisible`, asi que lo apagado no compila nada — y lo mas caro de todo, el
   disco suelto que se lleva hasta la radio, vive apagado hasta que lo sacas.
3. **La espera no puede depender de `requestAnimationFrame`.** Un navegador los
   suspende en una pestana de fondo. Medido aca mismo: el precalentado se cortaba a
   los sesenta y nueve programas de ciento treinta y dos, y los tirones volvian. Ahora
   espera cuadro o temporizador, lo que llegue primero; React no usa cuadros para su
   trabajo, asi que el montaje pasa igual.

**Y despues del precalentado seguia habiendo un cuadro de mil milisegundos.** Pero ya
no era compilacion: entre un cuadro y el otro se compilaban dos programas. Lo que
pasaba era otra cosa, y de diseno:

- **La fila de discos solo existia con la tapa abierta.** Al cerrarla React desmontaba
  las diecinueve cajas y al abrirla las volvia a montar. Cada caja GENERABA su tapa,
  su contratapa y su lomo dibujandolos con Canvas 2D, y despues habia que subir esos
  cincuenta y siete lienzos a la GPU. El contador de texturas vivas subia entre veinte
  y cuarenta en cada apertura, sin bajar nunca: ademas de un tiron, era una fuga.
- `useMemo` no podia resolverlo porque vive adentro del componente y se va con el. El
  cache va al lado de la funcion que genera: si el resultado depende solo de los
  argumentos, el cache depende solo de los argumentos. Todo `textures.ts` quedo
  memoizado por argumentos, `tile()` cachea sus clones, y las tapas, los materiales
  del disco, el acrilico y la bandeja se guardan por album.
- Aun asi quedaban trescientos milisegundos de puro MONTAR: diecinueve cajas son unos
  cuatrocientos objetos de three que React tiene que crear y enganchar. La fila del
  apoyabrazos, la de la guantera y la caja de inspeccion ahora estan siempre montadas
  y lo que cambia es si se ven. Un objeto invisible no cuesta nada, three lo descarta
  antes de dibujarlo; y el trabajo se mueve a la carga, que es donde el documento lo
  quiere.

De paso eso arreglo algo que no se medía pero se veia: `InspectView` hacia
`if (!album) return null`, asi que al soltar el disco el componente se iba al instante
y la animacion de salida que el archivo ya tenia escrita no llegaba a correr nunca. El
disco no se guardaba, desaparecia.

**F3 · el resultado, con lo que pude y no pude verificar**

Corriendo a velocidad real (cuadros de 13 a 28 ms de reloj), la secuencia completa
—abrir el apoyabrazos, agarrar un disco, abrir la caja— da un peor cuadro de **17,5
ms**, ninguno por encima de 33, y lo mas importante: el contador de programas y el de
texturas quedan CLAVADOS durante toda la secuencia. No se compila ni se sube nada.
Contra los 1016 y 1889 ms del principio.

Lo que no pude verificar: una pasada mas larga, con doce transiciones seguidas, la
corri cuando el panel ya habia bajado a un cuadro por segundo, y ahi TODOS los cuadros
cuestan entre 118 y 150 ms, incluidos los que no tienen ninguna transicion. O sea que
ese numero es el costo de un cuadro en una pestana estrangulada, no el de la
transicion, y no sirve para juzgar. Con la ventana a la vista habria que repetirlo.

**Herramienta nueva:** `__cuadros` en la consola del navegador — `reset()`,
`peores(n)`, `resumen()`. Guarda milisegundos de CPU, milisegundos de reloj, programas
compilados y texturas vivas, con la etiqueta del estado.

**Una advertencia sobre el entorno,** que me costo media hora: el navegador embebido
del panel pierde contextos WebGL entre recargas y despues de un rato deja de crear el
canvas, sin un solo error en la consola. El sintoma es que el canvas se queda en 300 x
150 y la escena nunca monta. No es la escena: es la pestana. Se arregla abriendo una
pestana nueva.

### Bloque E · consola, cursor y glitter

`src/cd/Console.tsx`, `src/ui/Hud.tsx`, `src/styles.css`, `src/shaders/pbr.ts`,
`blender/car_interior.py`, y los textos de todos los objetos.
Capturas: `capturas/R8-E-cursor.jpg`, `capturas/R9-E-inspect.jpg`.

**E1 · el apoyabrazos 14 cm mas atras.** Estaba de Z -0.012 a 0.186, o sea con el
borde trasero 70 cm por delante del ojo. Un apoyabrazos va al lado del CODO, y el codo
de alguien sentado queda bastante mas atras que eso. Con la consola adelantada, mirar
los discos obligaba a estirar el brazo y la camara tenia que bajar mucho el angulo,
que es lo que hacia que la pose de consola se sintiera a menu en vez de a gesto. En X
no se movio: -0.022 es practicamente el eje del auto.

Se movio en Blender y se rehorneo, no se desplazo en el navegador: el lightmap guarda
la luz que recibe cada punto, asi que una pieza movida del lado web se lleva puesta la
luz de donde estaba antes.

**E2 · el cartel que sigue al cursor.** Mire basement.studio antes de hacerlo, como
pedia el documento: es una etiqueta chica entre corchetes, monoespaciada, que aparece
sobre lo interactivo. Dos cosas que no son decoracion:

- **Reemplaza al cartel fijo de abajo del todo.** El problema de aquel no era el texto
  sino el LUGAR: estaba a cuarenta centimetros de donde uno esta mirando, asi que para
  leerlo habia que soltar el objeto con la vista, bajar al borde de la pantalla y
  volver. Eso es lo contrario de lo que el cartel viene a hacer.
- **El retraso.** Un cartel clavado al cursor se mueve exacto con el y el ojo lo lee
  como parte del puntero, o sea como algo del sistema operativo. Con medio pelo de
  retraso se lee como un objeto aparte que viene atras, y ahi pasa a ser de la escena.

Va con posicion escrita a mano en cada cuadro y no con estado de React: son sesenta
cambios por segundo, y hacer que React redibuje sesenta veces por segundo para mover
un div es pagar carisimo por nada.

La secuencia es la del documento, en ingles, y todo el texto de la interfaz paso a
ingles: Open the armrest / Pick up a CD / Double click to open / Double click to play
/ Double click to close / Drop it in. Sobre un disco de la fila el cartel lleva DOS
lineas —la accion arriba y que disco es abajo, mas chico— porque sin el nombre la fila
de lomos deja de servir para elegir, que es para lo que esta.

**E3 · el glitter.** Los CDs parpadean al mover la camara y no es un problema de
muestreo de la IMAGEN —subir el antialias del cuadro no lo arregla— es de muestreo de
la NORMAL. Un bisel de 0,35 mm ocupa menos de un pixel pero gira la normal treinta o
cuarenta grados; con rugosidad baja el lobulo especular es angosto, asi que ese pixel
pasa de "la normal cae dentro del lobulo" a "no cae" con cualquier movimiento minimo,
y el resultado es un destello que prende y apaga. Es lo mismo que le pasa a un techo
de chapa a lo lejos cuando uno maneja.

El arreglo es el estandar (Kaplanyan / Tokuyoshi) y entra como
`antiAliasEspecular()`: se mide cuanto varia la normal entre pixeles vecinos con las
derivadas de pantalla y esa varianza se suma a la rugosidad al cuadrado. Lo bueno es
que se apaga solo donde no hace falta — en una superficie plana las derivadas valen
cero y la rugosidad queda tal cual, asi que solo actua en los bordes, que es donde
esta el problema. Va en el acrilico de la caja, la bandeja y la cara de datos del
disco.

Un detalle del shader de three que hay que saber para esto: `roughnessmap_fragment` va
ANTES que `normal_fragment_begin`, asi que a esa altura la variable `normal` todavia
no existe y hay que usar `vNormal`. Da igual para el caso: el bisel es geometria, no
mapa de normales.

### Bloque D · la radio

`blender/medir_radio.py` (nuevo), `src/cd/HeadUnit.tsx`, `src/cd/InspectView.tsx`,
`src/scene/Lighting.tsx`. Captura: `capturas/R7-D-radio.jpg`.

**Como se encontro.** La radio del modelo no es un objeto con nombre: es un punado de
las 4.660 islas de geometria sueltas, y las 811 islas de la zona central del tablero
estan todas pegadas entre si, asi que ningun criterio de distancia las separa — probe
agruparlas por cercania en X y devolvio dos bloques de 744 y 67 islas, que no dice
nada.

El camino que si funciona va al reves: PARTE DE LA IMAGEN. En el render de Cycles la
radio se ve, y la camara de ese render esta definida exactamente (misma posicion,
mismo lente, misma resolucion que la escena web). Entonces se lee el rectangulo de
pixeles donde esta la radio, se tiran nueve rayos por el, y se pregunta que geometria
hay detras. Eso es `blender/medir_radio.py`.

Resultado, en coordenadas de la escena:

    X  -0.0093 ..  0.1922     ancho  0.2015
    Y   0.4404 ..  0.4946     alto   0.0542
    Z  -0.4354 .. -0.4278     una cara plana en -0.4316

**Lo que estaba mal no era que estuviera corrida.** El equipo estaba en
(0.15, 0.502, -0.341): 6 cm a la derecha y 3,5 cm alto, si, pero sobre todo NUEVE
CENTIMETROS por delante de la cara del tablero. No estaba mal puesto: estaba flotando
en el aire delante del tablero. Eso explica que se viera corrido desde cualquier
angulo, porque lo que se veia era paralaje.

Ahora el frente va 2 mm por delante de la cara del tablero, como un equipo
atornillado en el hueco, y un poco MAS GRANDE que el hueco original (20,6 x 5,8 contra
20,15 x 5,42). Esa diferencia es a proposito: la radio dibujada en el modelo no se
puede ocultar por separado —es parte de la misma malla que el tablero entero— asi que
el frente nuevo se le come el borde, que es exactamente lo que hace un frente
aftermarket.

Dos cosas que vinieron de arrastre:

- **Todo lo de adentro del equipo estaba escrito para un frente de 17,8 cm.** Al
  agrandarlo quedaban el display, los botones y la ranura corridos al centro. Se
  escala el grupo en X e Y, y en Z no: el relieve de los botones y la profundidad de
  la ranura miden lo que miden, no cambian porque el frente sea mas ancho. Escalar X
  e Y por igual ademas mantiene redondas la perilla y las teclas.
- **La ranura estaba escrita a mano en dos lados.** `InspectView` tenia su propia
  copia de donde esta la boca para saber cuando soltar el disco; moviendo el equipo,
  el blanco del arrastre se quedaba donde estaba y el disco no entraba en ningun
  lado. Ahora `RANURA` sale de `HeadUnit`, calculada desde la posicion del equipo.

**Que queda de D2.** El frente se lee y esta en su lugar, pero la legibilidad del
display y los botones todavia no llega a la referencia, y buena parte de eso es que
el equipo esta APAGADO: en `01-referencia-nitidez.png` la radio esta encendida y el
display es lo segundo mas brillante del cuadro. El bloque H es el que la enciende de
verdad (READING, track, tiempo), asi que la legibilidad se termina de juzgar ahi.

### Bloque C · vidrios

`src/scene/Glass.tsx`, `src/shaders/RainGlassEffect.ts`.
Captura: `capturas/R6-C-vidrios.jpg`.

**C4 primero, porque era un bug y se resolvio solo al mirarlo.** "Los parabrisas se
van para abajo" no era el vidrio: eran las escobillas, y era un signo. En reposo la
pala se apoya horizontal sobre el borde de abajo del parabrisas. El barrido estaba en
`rotation.z = -e * 0.62`, y un giro negativo en Z lleva el +X hacia el -Y: la pala
BAJABA. Con 42 cm de pala y 0,62 rad, la punta se iba 24 cm por debajo del pivote, y
el parabrisas mide 30 cm de alto, asi que la escobilla desaparecia entera adentro del
tablero en vez de barrer el vidrio. Signo positivo y listo.

**C1 · que se lean como tres y no como uno.** Lo primero fue pintar cada vidrio de un
color distinto con `?vidrio=1` —estaban los tres del mismo fucsia, asi que no se podia
contestar la pregunta— y ahi se vio que NO estaban mal puestos: cada uno esta en su
abertura y el pilar A esta entre medio. Lo que pasa es que de noche el pilar es negro
y el vidrio tambien, asi que no hay nada que marque donde termina uno y empieza el
otro.

La solucion es la que pide el documento y es la que usa un auto de verdad: la
SERIGRAFIA del perimetro, la banda negra impresa que lleva todo vidrio pegado. Negro
opaco contra la calle encendida, o sea un marco oscuro alrededor de cada abertura. Va
con su trama de puntos abriendose hacia adentro, porque un borde que pasa de opaco a
transparente de golpe se lee a recorte.

Dos decisiones de escala que importan:

- **Los puntos van a 6 mm y no a 2 o 3**, que es lo que miden de verdad. El vidrio
  lateral ocupa unos 250 px en pantalla, asi que un punto de 3 mm cae en UN pixel: una
  trama de un pixel no se ve como trama, se ve como ruido, y al mover la cabeza hace
  muare. Es la misma decision que se tomo con el tamano de las gotas en la ronda 8.
- **La banda va proporcionada al vidrio.** 2 cm sobre un parabrisas de 30 cm de alto
  es una franja; los mismos 2 cm sobre una ventanilla de 19 cm se comen un quinto del
  vidrio.

Y el parabrisas baja de 1,55 a 1,46 de ancho: seguia siendo mas ancho que la cabina
(1,45), asi que sus bordes laterales quedaban por fuera del auto y el vidrio no
terminaba en ningun lado.

**C3 · las gotas feas.** El diagnostico no era el tamano, era la COBERTURA. Habia
siete capas de gotas y las dos finas iban con 0,96 y 0,94 de relleno: practicamente
todas sus celdas tenian gota. Con 88 celdas por metro eso es una alfombra de gotas de
menos de un pixel cubriendo el vidrio entero, y como el compositor se queda con la
gota de ARRIBA, las grandes —las unicas que se leen como gotas— quedaban picoteadas
por encima por la alfombra. De ahi el ruido.

Ahora son cinco capas, la fina con la mitad de relleno, y el peso repartido para que
haya muchas medianas y pocas gordas. Ademas cada gota se defiende mejor sola:

- **Dos lobulos especulares.** El punto duro (exponente 46) es el reflejo de la
  fuente, el alfiler de luz que hace que una gota se lea como gota. El segundo,
  ancho y debil (exponente 7), es el cielo entero que la gota tambien devuelve, y es
  lo que la mantiene visible cuando no hay ningun farol en la direccion justa. Con un
  solo lobulo duro el vidrio quedaba a manchones.
- **Mas refraccion** (3,5 a 4,4 veces el radio). Cuanto mas grande el desplazamiento
  frente al radio, mas invertida queda la miniatura de adentro, que es lo que hace que
  la gota se lea como LENTE y no como un agujero borroso.

**C2 · fisica distinta por vidrio.** Ya habia una diferencia (los hilos) pero era
timida. Ahora las tres cosas se reparten segun cuan vertical es el vidrio, que el pase
saca de la normal de cada uno:

| | parabrisas (37 grados) | ventanilla (90 grados) |
|---|---|---|
| gotas que se quedan | 100 % | 50 % |
| hilos que escurren | 35 %, 6 columnas, lentos | 100 %, 28 columnas, 4 veces mas rapido |
| impactos | 100 % | 20 % |

La razon es fisica y esta escrita en el shader: contra un vidrio inclinado 37 grados
la componente del peso que aprieta la gota contra el vidrio es grande, asi que la
gota se queda; contra uno vertical no hay nada que la sostenga. Y la lluvia cae con
una componente vertical grande con el auto parado, asi que el parabrisas la recibe
casi de frente —cada gota estalla— y la ventanilla la recibe de canto.

**Una cosa que aparecio midiendo y conviene saber:** la cabina late con el ciclo del
limpiaparabrisas, aun con `?quieto=1`. Es correcto y no es un error: con el vidrio
cargado de agua la dispersion lo vuelve lo mas brillante del cuadro, el florecido
reparte eso sobre el tablero, y despues de cada pasada el vidrio queda limpio y la
cabina se oscurece. Son nueve segundos de ciclo y la diferencia entre el punto mas
claro y el mas oscuro es grande, asi que para comparar capturas hay que mirar en que
momento del ciclo esta cada una.

**Herramienta nueva: `?ciclo=2`** acorta el periodo del limpiaparabrisas. Con el
periodo real de 9 segundos la escobilla esta en movimiento el 8 % del tiempo, asi que
verificar para donde barre era cuestion de suerte.

### Bloque B · iluminacion, rim lights y forma

`src/scene/entornoCabina.ts` (nuevo), `src/scene/Lighting.tsx`, `src/scene/Effects.tsx`,
`blender/lib/luces.py` (nuevo), `blender/car_interior.py`.
Capturas: `capturas/R3-B-luz.jpg`, la comparacion de tres en `capturas/R4-comparacion.jpg`
y la oclusion en `capturas/R5-ao.jpg`.

**B1 y B2 · los rim lights, que no se ponen con una luz**

Un rim light no es una luz: es un REFLEJO. Lo que se ve en el canto de una pieza curva
es la imagen de algo brillante que esta en la direccion en que ese canto refleja. Con
una fuente puntual el canto devuelve un punto, y un punto sobre una curva es un lunar;
con una fuente alargada devuelve la franja entera, y la franja estirandose a lo largo
de la curva es literalmente lo que dibuja la curva.

Adentro de un auto de noche esas fuentes alargadas existen y son las aberturas. Asi
que se arma un mapa de entorno PROPIO DEL INTERIOR: se meten cinco paneles emisivos en
la escena (parabrisas ancho y bajo, las dos ventanillas, la luneta, el asfalto mojado
desde abajo), se captura un cubo desde el centro de la cabina, y se sacan. Dura seis
renders y se hace una sola vez, al cargar.

Dos detalles que hacen la diferencia:

- Los paneles van EN LA ESCENA, no en un set aparte. Asi el cubo tiene las franjas y
  ademas la ciudad de verdad detras, en vez de un estudio de fotografia que reemplaza
  la calle. Y como estan afuera del auto, la carroceria los tapa sola: las franjas
  aparecen exactamente en la direccion de las aberturas, que es lo correcto.
- El cubo se filtra con PMREM. Un cubo crudo se muestrea por niveles de mipmap, y un
  mipmap es un promedio de caja: no tiene nada que ver con como se desparrama un
  reflejo segun la rugosidad. Con una franja finita sobre fondo negro eso se nota
  muchisimo — la franja se corta en escalones en las superficies rugosas y desaparece
  en las medias.

Va como `envMap` de cada material del interior y no como `scene.environment`, que es
global: lo que entra por MI parabrisas no tiene por que reflejarse en el edificio de
enfrente.

**Una trampa que costo encontrar:** `material.clone()` de three NO copia
`onBeforeCompile`. Como cada zona se clona para colgarle su lightmap, el parche
triplanar del bloque A no estaba llegando a ninguna zona dibujada — estaba puesto en
los originales, que no se dibujan en ningun lado. Se veia exactamente como se
esperaria: el grano estirado y de distinto tamano en cada pieza, que es el problema
que la triplanar venia a resolver. Queda `clonarPBR()`.

**B3 · oclusion en tiempo real**

N8AO, primero de la cadena, radio 17 cm. El radio chico no es ahorro: las uniones de
una cabina son de centimetros, y con el radio que uno usaria en una habitacion la
oclusion deja de leerse como contacto y se vuelve una mancha.

Lo que agrega sobre el lightmap se ve en `R5-ao.jpg`: la capota del instrumental tira
sombra sobre los relojes, las paletas de las rejillas tienen su ranura oscura, el aro
del volante se apoya. El lightmap trae oclusion a escala de PIEZA; a escala de JUNTA
no puede, porque son 4.660 islas repartidas en una textura de 2048 y una ranura de
tres milimetros no tiene ni un pixel donde guardarse. Y esa es exactamente la escala a
la que el ojo decide si dos piezas se tocan o si una flota sobre la otra.

**Y lo que costo: N8AO no funciona con MSAA.** El sintoma es categorico —el cuadro
entero sale negro en cuanto hay un efecto despues de la oclusion— y la causa es que el
pase necesita LEER la textura de profundidad del buffer de entrada, y la de un target
multimuestreado no se puede leer como una textura comun. Con los pases sueltos no se
ve: `?pases=ao` anda, porque no hay nadie despues que lea el resultado. El
`multisampling` pasa a 0; con dpr en 2 la escena ya se renderiza al doble de pixeles,
que es supermuestreo de hecho.

**B4 · el horneado, rehecho**

Tres cambios, y los tres son de correccion, no de calidad:

1. **2048 por zona** en vez de 1024, con denoise de OpenImageDenoise.
2. **Los albedos del horneado pasan a ser los reales.** Estaban en 0,8 — un interior
   de auto que refleja el 80 % de la luz, dieciseis veces uno de verdad. El lightmap
   no guarda el color de la superficie, pero SI depende de el para los rebotes: la luz
   que llega al techo es en buena parte luz que pego antes en el tablero. Con 0,8 el
   lightmap traia muchisima mas luz indirecta de la que corresponde, y ademas neutra,
   cuando el rebote real de una cabina negra es practicamente nulo.
3. **Las normales del techo se dan vuelta.** El modelo se hizo para verse desde
   afuera, asi que el techo apunta a la calle. Para el navegador eso se venia tapando
   con DoubleSide, pero para el horneado no hay parche: Cycles hornea la luz que
   recibe la cara segun SU normal, asi que lo que quedaba guardado en el lightmap del
   techo era la luz que le llega DEL CIELO. Adentro del auto eso es, literalmente, el
   lightmap equivocado. Esto cierra de paso el punto 3 de "lo que quedaba sin
   resolver" de la ronda 8.

**La intensidad del lightmap pasa a ser PI, y es una cuenta, no un gusto.** Blender
hornea B tal que color = albedo por B, o sea B = E / pi. three suma el texel a la
IRRADIANCIA y despues aplica su propio albedo / pi, o sea espera E. La traduccion es
multiplicar por pi. Que antes estuviera en 0,55 es la prueba de que esa cuenta nunca
se habia hecho: el valor se venia buscando a ojo contra un albedo treinta veces mas
bajo del que corresponde.

**Lo que aparecio al hacer la cuenta: mas doble conteo.** Con el lightmap en su valor
correcto el tablero salio lavado otra vez, y la razon era que el farol de sodio y el
rebote frio del asfalto estaban EN LOS DOS LADOS — horneados en `luces.py` y ademas
como luces de verdad en `Lighting.tsx`. Una luz contada dos veces no se ve como una
luz mas fuerte: se ve como una cabina lavada, porque el relleno sube parejo y los
negros se van. Se fueron de `Lighting.tsx`.

Y al reves: las tres luces de AREA salieron del HORNEADO y se quedan en vivo, porque
son las unicas que pueden dar brillo especular y ningun lightmap guarda eso. La regla
queda escrita en los dos archivos: lo que esta en `luces.py` no va en `Lighting.tsx`,
y al reves.

**Herramienta nueva: `?quieto=1`** congela el trafico y le apaga los faros. No es una
opcion, es instrumental: el faro de un auto a tres metros es por un segundo la luz mas
fuerte que entra a la cabina, asi que dos capturas tomadas con un segundo de
diferencia pueden salir el doble de claras una que otra sin que nadie haya tocado una
linea. Las comparaciones de esta ronda estan todas tomadas con esto puesto.

**Que sigue mal:** contra `R0` la web todavia tiene menos contraste entre la tapa del
tablero y su cara frontal, y le falta el reflejo rosado del cartel de la derecha. Los
dos salen de que el entorno de la cabina es un cubo de 256 capturado una vez: no tiene
la resolucion angular para devolver un cartel con forma.

### Bloque A · materiales

`src/shaders/pbr.ts` (nuevo) + `src/scene/Interior.tsx`. Captura: `capturas/R2-A-materiales.jpg`
(contra `R1-web-raw-antes.jpg`).

**Lo que se hizo**

1. Sets PBR reales CC0 en lugar de los procedurales de `surfaces.ts` para el interior.
   El resto del proyecto los sigue usando: las cajas de CD, el polvo y los rayones
   siguen siendo procedurales, que ahí sí tiene sentido porque son objetos chicos que
   necesitan variación por unidad.
2. **Proyección triplanar en metros**, no las UV del modelo. Las UV son de un
   Sketchfab de 2009 y estiran distinto en cada una de las 4.660 islas: el mismo grano
   sale fino en el tablero, grueso en la puerta y chorreado en el túnel. No hay número
   de repeticiones que arregle eso, porque el problema no es la escala sino que no hay
   UNA escala. Con la posición de mundo como coordenada, el poro mide medio milímetro
   en toda la cabina — y encima es lo mismo que hace el render de Cycles, así que los
   dos lados de la comparación miran la misma textura al mismo tamaño.
3. **Rango de rugosidad, no multiplicación.** Los mapas de ambientCG tienen poquísimo
   recorrido (el del cuero va de 0,349 a 0,404) porque describen UNA superficie
   fotografiada. Multiplicar por eso, que es lo único que sabe hacer three, deja la
   rugosidad plana. El shader normaliza el rango de entrada y lo estira al que le toca
   a cada pieza.
4. **Mapa de uso** (`desgaste`) a una escala diez veces más grande que el grano,
   multiplicando la rugosidad: el aro del volante brilla donde se agarra y queda mate
   por detrás.

**Lo que resultó ser el problema de fondo, que no era el material**

Al poner los albedos reales la cabina salió BEIGE: un tablero claro y parejo, peor que
antes. La causa no estaba en el material nuevo sino en que *todas las luces estaban
calibradas contra un albedo treinta y tres veces más bajo*.

Lo que se ve de una superficie difusa es albedo / pi por irradiancia. El tablero tenía
`#050507`, que en lineal es 0,0015. El plástico negro de un auto refleja entre el 4 y
el 6 %: 0,05. Treinta y tres veces más. Con las mismas luces, treinta y tres veces más
claro — y como nadie había medido el albedo, las luces se habían ido subiendo ronda a
ronda hasta compensarlo.

El presupuesto correcto, ahora que el albedo lo es: la suma de todas las fuentes sobre
el tablero ronda los 2 W/m² y los picos no pasan de 10. De ahí salen las bajadas:

| fuente | antes | ahora | por qué |
|---|---|---|---|
| farol de sodio (spot) | 54 | 16 | a 11 m daba 0,43 W/m² |
| rebote frío del asfalto | 26 | 8 | a 3,5 m daba 2,1: el presupuesto entero |
| área del parabrisas | 3,4 | 0,85 | abarca 6 estereorradianes del tablero |
| área de la ventanilla | 1,5 | 0,4 | ídem |
| faros del tráfico que pasa | 110 | 26 | a 3 m daba 12 W/m², seis veces el total |
| entorno (sonda de ciudad) | 1,5 | 0,7 | baja menos: es la que mejor cuenta la forma |
| luz horneada | 0,55 | 0,03 | es el factor 33 casi exacto |

El faro del tráfico merece un párrafo: tenía 26 m de alcance y apuntaba a la cabina.
Con el albedo viejo no se notaba porque el tablero no devolvía nada; con el real, cada
auto que pasaba lavaba el interior entero. El barrido sigue —que es lo que vale—, pero
ahora pasa por encima del tablero en vez de encenderlo.

Las luces de la ciudad (`City.tsx`) no se tocaron, como pide el documento. Lo que las
contiene sigue siendo físico: su `distance`.

**Qué sigue mal después de este bloque** (es el bloque B, y el render de Cycles lo
muestra claro): la cara del tablero, la que tiene las rejillas, sigue plana y sin
sombras de contacto, y falta la franja especular larga sobre la curva de arriba. El
material ya puede devolverla; lo que falta es que haya algo alargado y brillante que
devolver.

### Bloque 0 · la vara objetiva

`blender/cycles_cabina.py` → `capturas/R0-cycles-cabina.png`.

El mismo modelo, la misma cámara (la pose `cabin` de `DriverCamera.tsx`, copiada
número por número) y las mismas luces que la escena web, pero renderizado en Cycles
con rebotes de verdad. La idea es que toda diferencia que quede contra `?raw=1` sea,
por descarte, algo que el navegador no está haciendo — y por lo tanto algo que se
puede arreglar.

Lo que costó hacerlo comparable, que vale más que el render en sí:

1. **La cámara salía dada vuelta.** `to_track_quat` busca el "arriba" más parecido al
   eje Z, porque Blender es Z arriba; esta escena está construida en el espacio de la
   web, que es Y arriba. Con la vista casi horizontal eso da exactamente 180° de giro:
   tablero arriba, retrovisor abajo. Se arma la matriz a mano con adelante y arriba.
2. **La cámara está dentro del asiento.** `zona_asientos` no se dibuja en la web
   porque estás sentado en ella; en Cycles tapaba media toma con una mancha negra.
3. **Hay que descartar las caras traseras.** Cycles las dibuja todas, así que aparecía
   la chapa exterior de la puerta entre la cámara y la ventanilla izquierda — justo lo
   que el navegador saca con el culling. En Cycles no hay casilla para eso
   (`use_backface_culling` es de EEVEE), se hace con un transparente mezclado por
   `Backfacing`. El techo es la excepción, igual que en la web: tiene las normales
   hacia afuera.
4. **Las potencias de three no se pueden copiar.** Una luz de área de 1,45 × 0,4 m a
   30 cm del tablero abarca unos 6 estereorradianes: con los 26 "de intensidad" que
   tiene en three daba 90 W/m², veinte veces un farol de calle, y la cabina salía
   blanca. Lo que se copia exacto —y es lo único que importa para la forma— son las
   POSICIONES, los TAMAÑOS y los COLORES.
5. **Un emisivo de three no ilumina; uno de Cycles sí.** Los carteles de la calle
   están en la escena como geometría emisiva con colores HDR (7.5, 0.8, 1.0). En
   Cycles eso es un reflector de verdad y hubo que traducirlo.

**Lo que la comparación dice, que es para lo que se hizo** (`R0-cycles-cabina.png`
contra `R1-web-raw-antes.jpg`):

| | Cycles | web `?raw=1` |
|---|---|---|
| negros | las zonas sin luz están negras | todo es un marrón cálido parejo |
| tablero | una franja especular larga lo cruza y cuenta la curva | plano, sin franja |
| uniones | sombra de contacto bajo el labio, alrededor de las rejillas | nada |
| materiales | puerta, tablero y techo responden distinto | un solo material para todo |
| radio | se lee dónde está: a la derecha de las rejillas, bajo los tres relojes | está corrida |

Las tres primeras filas son el bloque B y la cuarta el bloque A. La quinta es el
bloque D, y el render sirve de plantilla: ahí está la radio del modelo, en su lugar.

**Sets PBR CC0 bajados** (`scripts/bajar_texturas.py`, créditos en `CREDITS.md`):
cuero `Leather026`, plástico soft-touch `Plastic012A`, tela `Fabric034`, alfombra
`Carpet012`, y `Plastic018A` del que se usa solo la rugosidad como MAPA DE USO —
rayones y zonas pulidas que se multiplican sobre cualquier material. Son 3,16 MB en
total. Se descartó `Carpet004`, que tiene dibujo de cuadros y se lee al instante como
un patrón que se repite.


## Ronda 8 — resumen de docs/03-correcciones.md

Nueve commits, uno por punto. Antes: `capturas/A1-00-raw.jpg` (la escena sin post, que
es donde mejor se ve el problema de fondo). Después: `capturas/Z0-cabina-final.jpg`.

**La conclusión más importante de toda la ronda**, porque cambia el diagnóstico que
traía el documento: *casi nada de lo que se veía mal era post-procesado*. El post
estaba de más, sí, y se fue la mitad. Pero la barra naranja del tablero, los glows sin
sentido, las gotas sobre el techo, la estela del vidrio lateral y el aspecto de
descapotable estaban todos en la escena, con todos los pases apagados. Lo que los unía
era una sola causa: **el interior no tenía respuesta especular**. Una superficie que
no devuelve nada solo se ve donde le pega una luz rasante, o sea un canto encendido y
el resto plano, que es exactamente la definición de un dibujo con contorno.

| bloque | lo que resultó ser |
|---|---|
| A · render | La doble línea era la máscara de enfoque y se fue entera. La barra del tablero y el lavado NO eran post: eran el farol de sodio entrando a la cabina con 26 m de alcance, por duplicado, porque ya estaba horneado. |
| B · vidrios | El parabrisas medía 1,5 × 0,42 contra una abertura real de 1,41 × 0,215. Al ser del doble de alto se metía dentro del techo. Las cotas ahora se miden con un script, no se estiman. |
| C · lluvia | Las gotas corrían hacia arriba porque la UV del plano crece hacia arriba. El techo "abierto" eran normales hacia afuera más el ojo 19 cm detrás del borde del techo. |
| D · materiales | El relieve era tres veces más alto de lo que debía: relieve fuerte con grano grueso es la firma del plástico barato. |
| E · transiciones | El tirón eran dos construcciones en caliente: el mapa de entorno de inspección y la compilación del material con refracción. Las dos se mudaron a la carga. |
| F · consola | Desorden fijo por disco y un interruptor de verdad para la luz. |
| G · el CD | De 26 a 40 cm, sin refracción, la bandeja del mismo acrílico, y los cuatro botones reemplazados por el mouse. |

**Las seis capturas que mejor lo cuentan**

| | |
|---|---|
| `capturas/Z0-cabina-final.jpg` | la toma principal |
| `capturas/A1-00-raw.jpg` | el antes, sin post: el lavado naranja parejo |
| `capturas/A1-03-sharpen.png` / `A1-04-sin-sharpen.png` | la doble línea, con y sin |
| `capturas/C0-cabina-raw.jpg` | la geometría ya limpia, sin ningún filtro |
| `capturas/F2-consola-luz-prendida.jpg` | la fila de discos con su desorden |
| `capturas/G1-disco-en-la-mano.jpg` | el CD a 40 cm, sin encandilar |
| `capturas/Z1-sonando.jpg` | el disco puesto, llegado ahí arrastrándolo |

**Herramientas nuevas, por si hacen falta más adelante**

- `?pases=dof,bloom,rain,tone,film,vignette` enciende solo esos pases.
- `?sharpen=`, `?halation=`, `?grain=`, `?focal=`, `?bokeh=`, `?dofh=`, `?env=` pisan
  esos valores sin tocar el código.
- `?vidrio=1` pinta los vidrios y el techo postizo de colores planos, para verificar
  que calcen con las aberturas.
- `?zona=zona_techo` pinta esa zona del auto y deja el resto gris.
- `?auto=1` salta la portada.
- `scripts/medir_aberturas.py` mide las aberturas sobre el glb.

## Lo que queda sin resolver

1. **No puedo medir fluidez.** Comparo cuadros fijos; el panel del navegador se
   estrangula a 30 fps cuando no está a la vista, así que cualquier número que diera
   sería inventado. Lo que sí puedo afirmar del bloque E es que las dos construcciones
   que caían justo en la transición ya no caen ahí. Si va lento, el primer número a
   bajar es `dpr` en `src/App.tsx`, y el segundo `height` del desenfoque en
   `src/scene/Effects.tsx` (está en 1440).

2. **El parabrisas de este auto es una ranura.** El XJ220 tiene el techo a 95 cm y el
   ojo queda a 3 cm del cabezal: lo que se ve por el parabrisas es una banda de unos
   10 grados. No es un error, es el auto, pero significa que nunca va a tener la
   proporción de vidrio de la foto de referencia, que está sacada desde un auto con
   el parabrisas mucho más vertical.

3. **El techo postizo es una chapa postiza.** El techo del modelo tiene las normales
   hacia afuera y el ojo cae por detrás de su borde trasero. Lo resolví con doble cara
   más un plano inclinado por encima del tapizado. Funciona y no tapa nada que antes
   se viera, pero lo limpio sería arreglar las normales en el modelo.

4. **El interruptor de la luz de la consola** terminó a la izquierda de la boca del
   hueco después de tres intentos: en el borde del fondo quedaba tapado por las cajas
   y en el borde derecho quedaba dentro de la huella de las cajas. Si en el uso
   resulta difícil de encontrar, decime y le busco otro lugar.

5. **Discos reales**: siguen los 19 ficticios, como pediste. `src/data/albums.ts`
   tiene arriba las instrucciones del cambio.

6. **El easter egg de la calle** sigue sin definir ni construir.

## Detalle por bloque


### Ronda de pulido

Captura: `capturas/Z0-cabina-final.jpg`.

**Los carteles de adelante estaban por encima del cabezal.** Lo que se ve por el
parabrisas va de 5,7° por DEBAJO del horizonte a 4° por encima —la cámara mira 10°
hacia abajo—, y a diez metros eso es una banda de 0 a 1,5 m de altura: casi a ras de
la vereda. Los había puesto a 2 m, altura de cartel, y quedaban invisibles. Bajados a
1,0 y 1,2 m aparecen en el cuadro, y recién ahí las gotas tienen de dónde sacar su
punto de luz.

**Las gotas, otra vez más grandes.** El rango pasa de 88 a 31 celdas por metro, o sea
de 0,8 a 9 mm de radio. Parece grande para una gota y lo es: una de verdad mide entre
uno y tres milímetros. Pero el parabrisas de este auto ocupa unos 160 px de alto en
pantalla, así que un milímetro es tres cuartos de píxel. En la foto de referencia la
cámara está apoyada en el tablero y cada gota ocupa cinco o seis píxeles; esto las
lleva a eso. Es una exageración consciente y es la única forma de que a esta distancia
se lean como gotas y no como ruido.

La luz de área del parabrisas sube de 2,6 a 3,4, que es lo que le da al aro del
volante su filo de luz.

### Bloque F · consola y CDs

Capturas: `capturas/F1-consola-luz-apagada.jpg` y `capturas/F2-consola-luz-prendida.jpg`.

**F1. Desorden orgánico.** Cada caja tiene su desfase: 1 a 3 mm de altura, hasta 1,5
de lado y hasta 2° de inclinación en los tres ejes. Son FIJOS por disco, derivados de
su id, no aleatorios por cuadro: la caja de "Agua Pesada" está siempre torcida igual.
Si cambiaran cada vez que se abre la tapa, la pila se leería viva y ahí sí se notaría
el truco.

**F2. La luz es un interruptor, no un automatismo.** Antes se encendía sola al abrir
la tapa, que es lo que hace una guantera pero no un apoyabrazos, y además nunca
dejaba ver los discos como se ven de verdad. Ahora hay un botoncito retroiluminado
en el borde izquierdo del hueco —como el de cualquier luz de cortesía, que se ilumina
apenas para que lo encuentres a oscuras— y la luz se queda como la dejaste.

Con la luz apagada el hueco quedaba en negro absoluto, y eso tampoco es lo que pasa:
con la tapa abierta entra lo que se cuela por el parabrisas. Se agregó esa luz tenue
y fría, siempre presente mientras la tapa está abierta. Es poquísimo —se ven los
cantos y el color de algún lomo, no alcanza para leer un título— y esa diferencia es
justamente lo que hace que valga la pena prender la luz.

Ubicar el interruptor costó tres intentos y la razón es anotable: en el borde del
fondo quedaba tapado por la fila de cajas, y en el borde derecho del hueco quedaba
DENTRO de la huella de las cajas (que miden 125 mm de ancho y llegan hasta x +0,040).
Terminó a la izquierda de la boca, sobre la tapa del túnel, que es donde se ve.

### Bloque I · la carga, y el silencio

`src/ui/Cargando.tsx` (nuevo), `src/styles.css`, `src/ui/Hud.tsx`, `src/App.tsx`,
`src/state/store.ts`, `src/audio/AudioEngine.ts`, `src/audio/useAudio.ts`,
`src/scene/Precalentar.tsx`.

**I1 · se fue la portada.** No era fea: era una PUERTA. Tenía un título, un párrafo y
un botón, o sea tres cosas que leer antes de llegar a lo único que importa, que es
estar sentado en el auto. Y lo que uno hace con una puerta es cruzarla rápido para ver
qué hay del otro lado. Lo que va en su lugar no es una pantalla más linda: es la
ausencia de pantalla.

**El logo NO gira**, y eso lo corrigió Santi a mitad de camino. Tenía razón y la razón
es exacta: un spinner es un objeto cualquiera dando vueltas para decir "esperá", y
poner la marca a hacer eso la convierte en un objeto cualquiera. Lo que hace es
LLENARSE. El contorno está desde el primer cuadro, completo, y el relleno sube desde
abajo con lo que de verdad va cargando. El sol está entero todo el tiempo; lo que
cambia es cuánto se encendió.

Cómo se dibuja, que tiene su truco: el logo es UN path relleno, no una línea, así que
no hay trazo que usar de contorno. Se resuelve con dos capas y la misma máscara CSS
—el propio archivo— una encendida ocupando la silueta entera y otra encima con el
color del fondo y la máscara al 93 %. Lo que queda sin tapar es un anillo que sigue el
borde, las treinta y dos puntas incluidas, porque una escala uniforme conserva la
forma. Así hay un solo logo en el proyecto; el día que cambie, cambia una vez.

**I2 · mientras se ve el logo se carga todo, y el progreso es real.** Son dos fuentes,
porque la carga tiene dos mitades muy distintas: BAJAR los archivos, que lo sabe el
gestor de carga de three, y PRECALENTAR los estados del bloque F, que no baja nada y
es lo que más tarda. Si el relleno mirara solo lo primero, llegaría al final y se
quedaría quieto varios segundos, que es la peor forma de mostrar progreso. La descarga
ocupa el 45 % y el precalentado el 55 %.

Sin texto: ni "cargando", ni porcentaje, ni el nombre de la pieza. Un cartel de carga
le pide al que espera que lea algo mientras espera, que es al revés de lo que uno
quiere.

**Lo que costó, y vale anotarlo porque es un clásico de React:** el precalentado lleva
un candado de módulo para no correr dos veces, porque en desarrollo React monta los
efectos dos veces a propósito y dos precalentados simultáneos se pisan el estado — la
escena arrancaba en inspección, con un disco en la mano. Pero el candado TIENE QUE
SOLTARSE si el montaje que lo tomó se va sin terminar, que es justamente lo que hace
React: el primero lo toma, lo cancelan enseguida, y el segundo —el que de verdad
queda— se encuentra la puerta cerrada. El síntoma fue el logo clavado en el 45 %, que
es exactamente donde termina la descarga y empieza el precalentado.

**El audio sin portada.** El botón "Subir al auto" era, además de una pantalla de más,
el gesto que los navegadores exigen para dejar sonar algo. Sin él el contexto nace
suspendido y la escena arranca muda sin que nada lo avise. La solución no es pedir un
clic: es aprovechar el primero que haya. Cualquier cosa que haga el usuario despierta
el audio, y a esa altura ya está adentro de la escena.

**Y el silencio, que lo pidió Santi mientras esto se hacía:** "no puedo mutearlo yo en
ningún lado". Tenía toda la razón — esto es una escena con lluvia constante y no
tenía un mudo. Ahora hay botón arriba a la derecha y tecla **M**, y se acuerda entre
recargas. Corta el bus maestro en vez de bajar los volúmenes, que es distinto y
importa: con los volúmenes en cero uno pierde dónde los tenía. El mudo es una tapa,
se saca y todo está como estaba.

### Bloque H · la radio funcional

`src/cd/HeadUnit.tsx`, `src/scene/DriverCamera.tsx`, `src/state/store.ts`,
`src/audio/AudioEngine.ts`, `src/audio/useAudio.ts`.
Captura: `capturas/S2-H-radio.jpg`.

**H1 · la espera de lectura, que es de lo que se trata todo el bloque.** Un
reproductor de CD de los 90 no arranca cuando el disco entra: el motor lo acelera a
quinientas vueltas, el láser busca el índice y recién después suena. Son uno o dos
segundos en los que la pantalla dice READING y no pasa nada más. Esa espera es la
mitad de lo que hace que poner un disco SE SIENTA como poner un disco; sin ella,
meter el CD y que empiece a sonar en el mismo cuadro se lee a botón de interfaz. Entra
`leyendo` al store, con 1,8 segundos y los puntos avanzando en el display — la
animación no es decoración, es la diferencia entre "está haciendo algo" y "se colgó".

La cámara sigue lo que estás haciendo: hay una pose nueva, `radio`, que se activa sola
en dos momentos —cuando llevás un disco en la mano y mientras el equipo lee— y se
suelta cuando termina, así que la vuelta a la posición de manejo no hay que
programarla, pasa sola. No es un plano de la radio: la cámara baja y se corre al
centro, pero no tanto como para que el equipo ocupe la pantalla. Es acercarse, no un
zoom.

Esa pose gana por encima de todas las demás, y es a propósito: si alguna otra se
impusiera, la cámara se iría justo en el momento en que estás mirando entrar el disco.

**H2 · el display.** Pasa a decir `TRACK 01` (decía `TR 01`), con el tiempo corriendo
y el título desplazándose si no entra, que ya estaba. Y `READING...` mientras lee.

**H3 · los controles.** Los de transporte ya existían; los que faltaban son los
volúmenes. Donde en un equipo de verdad van los seis presets de radio ahora van cuatro
botones: menos y más para la música, menos y más para la lluvia.

Que la lluvia tenga su propio volumen no es un extra: es la mitad de para qué existe
esta escena. Uno baja la lluvia para escuchar el disco, o baja el disco para escuchar
la lluvia, y las dos cosas son formas de estar adentro del auto. Dejarlo solo en el
teclado sería esconderlo. Del lado del audio hay un bus aparte para la lluvia desde el
principio, así que fue conectar un control; lo único que había que cuidar es que el
cambio de ganancia vaya con una rampa de ochenta milisegundos, porque un salto
instantáneo en una ganancia produce un chasquido audible — la onda da un salto.

Todos los carteles de los botones pasaron a inglés y salen por el cursor del bloque E.

### Bloque G · el CD en la mano

Capturas: `capturas/G1-disco-en-la-mano.jpg` y `capturas/G2-sonando.jpg`.

**G1. De 26 cm a 40.** 26 cm es la distancia a la que uno sostiene algo que está
leyendo con dificultad, no a la que mira un objeto: a esa distancia la caja no entra
entera en el cuadro. 40 cm es el brazo medio doblado.

**G2. El encandilamiento era la suma, no una fuente.** Tres luces puntuales a menos
de medio metro de un acrílico con rugosidad 0,07 dan un lóbulo especular estrechísimo
y brutal, y basta que el ángulo coincida para que sature. Las tres bajan —la de
brillo a un tercio— y la franja dura del set de producto de 7 a 3,2.

**G3. Fuera la refracción.** Usaba `transmission`, que simula luz atravesando un
volumen: three renderiza la escena otra vez por detrás del plástico y la deforma según
el espesor. Eso está bien para un vaso y mal para esto: una tapa de caja de CD tiene
UN MILÍMETRO de acrílico, y a ese espesor el desvío real es de décimas de milímetro.
Lo que se veía era el efecto llevado al exceso, con las letras borrosas de costado.
Ahora es transparencia simple con clearcoat, y encima cuesta una fracción.

**G4. Más uso.** El relieve de los rayones sube de 0,28 a 0,45 sobre el mapa que ya
traía rayas finas, las marcas circulares del disco rozando la tapa y manchones de
huellas. Lo que delata una caja de diez años en un auto no es la suciedad: es que el
reflejo se ROMPE en pedazos en vez de correr limpio.

**G5. La bandeja es del mismo acrílico.** Era un plástico mate aparte y por eso el
conjunto se leía como tres materiales pegados. Lo que la diferencia de la tapa no es
el material sino el espesor: dos milímetros y medio contra uno, y más espesor deja
pasar menos luz. Acá eso es opacidad más alta sobre el mismo material.

**G6. Todo con el mouse.** Se fueron los cuatro botones. Cada uno rompía lo mismo:
tenías un objeto en la mano y para hacer algo con él había que soltar la vista y
apuntarle a un botón.

- Arrastrar: gira la caja.
- Doble clic: la abre. Con la caja abierta, el doble clic saca el disco.
- Arrastrar el disco hasta el equipo y soltar: suena.
- Clic afuera o rueda hacia atrás: se guarda.

Dos detalles que costaron y vale la pena anotar:

El doble clic sobre el disco no podía ser un blanco distinto del doble clic sobre la
caja, porque el disco está DETRÁS del acrílico de la tapa y el rayo pega primero en
el plástico. Se podría filtrar por objeto, pero el resultado sería que dos milímetros
de diferencia hacen cosas distintas, y eso en la mano se siente a lotería.

Y la cercanía a la ranura se mide EN PANTALLA, no en el espacio. Tiene que ser así:
el disco se mueve sobre un plano a 40 cm de los ojos y la ranura está a 1,30 m, así
que en el espacio nunca se tocan —hay casi un metro entre los dos— por más que en la
imagen estén superpuestos. Lo que uno percibe es la imagen.

También hubo que frenar el clic en la caja: en react-three-fiber un clic recorre todo
lo que el rayo atraviesa, así que el doble clic sobre la caja le llegaba además al
plano de fondo que la guarda, y abrir la caja la guardaba.

### Bloque E · cámara y transiciones

**E1.** La cámara de manejo va 7 cm hacia adelante (z 0,9569 → 0,887).

**E2.** La pose de consola pasa de 64 cm al compartimento a 47. Antes se sentía que
mirabas los discos desde atrás, con el brazo estirado, y no es así como uno busca un
disco: uno se inclina sobre el apoyabrazos.

**E3. El tirón al cambiar de pose eran dos cosas, las dos de construcción en caliente.**

La primera: el entorno de inspección lo montaba el propio InspectView al entrar.
Construir un mapa de entorno significa renderizar seis caras y después filtrarlas
para cada nivel de rugosidad, y eso caía justo en el cuadro en que la cámara
arrancaba a moverse. Ahora los dos mapas —la ciudad y el set de producto— se arman al
cargar y cambiar de entorno es cambiar un puntero. De paso se fue la dependencia del
componente `<Environment>` de drei para esto.

La segunda: los materiales que aparecen por primera vez en la transición. Un material
de three no es un objeto suelto, es un programa de GPU que se arma según qué mapas
tiene y qué luces hay, y compilarlo cuesta entre decenas y cientos de milisegundos la
PRIMERA vez que se dibuja. El caso peor es la caja del CD en la mano, que usa
refracción: obliga a compilar una variante aparte. `scene/Precalentar.tsx` los dibuja
una vez durante la carga, en un rincón del mundo donde no se ven —un plano de un
milímetro a cincuenta metros compila exactamente el mismo programa que la caja
entera— y después llama a `renderer.compile`.

Queda dicho con honestidad: **no puedo medir cuánto mejoró**. Comparo cuadros fijos,
no fluidez, y el panel del navegador se estrangula a 30 fps cuando no está a la
vista. Lo que sí puedo afirmar es que las dos construcciones que caían en el momento
de la transición ya no caen ahí.

### Bloque D · materiales del interior

Captura: `capturas/D1-materiales.jpg`.

**D1. El lightmap sube de 512 a 2048 por zona**, con denoise de OpenImageDenoise y el
margen de horneado de 6 px a 16. El margen era la mitad del problema del "AO
manchado": es cuánto se desborda el horneado por fuera del borde de cada isla, y con
4.660 islas chicas y el filtro bilineal del navegador, 6 px dejaban entrar el fondo
negro justo en los bordes.

**D2. El relieve baja a menos de un tercio y el grano se hace más fino.** El tablero
pasa de relieve 1,7 con 42 repeticiones a 0,55 con 76. El motivo de que se viera
plasticoso: relieve fuerte con grano grueso es exactamente la firma del plástico
barato inyectado, piel de naranja. Un tablero de los 90 de gama alta es soft-touch:
tiene poro, pero es un poro fino que solo se insinúa cuando la luz entra rasante.

Vale la pena dejar anotado que esto va en contra de una corrección anterior tuya
—"el nivel de detalle tiene que ser mucho más superior"— y no es una contradicción:
en aquel momento el grano era invisible porque estaba a escala equivocada y porque
el desenfoque se lo comía. Ahora se ve, y lo que sobraba era la ALTURA del relieve,
no su presencia. El detalle que se lee a esta distancia no sale del mapa de normales
sino del especular: una franja larga corriendo por la curvatura dice más de la
superficie que mil bultitos.

El volante y las butacas van con poro de cuero fino (90 repeticiones, relieve 0,4);
el panel de puerta conserva grano más grueso porque es su textura, pero con relieve
0,45.

### Bloque C · lluvia (y el techo, que era otra cosa)

Capturas: `capturas/C0-cabina-raw.jpg` (sin post, para ver la geometría) y
`capturas/C1-lluvia-y-techo.jpg`.

**El auto parecía descapotable por dos motivos encadenados, ninguno era lluvia.**

Primero: el techo del modelo tiene buena parte de sus normales mirando hacia AFUERA,
como corresponde a un modelo pensado para verse por fuera. Desde el asiento uno mira
la cara de atrás de esa chapa y el descarte de caras traseras la saca. Se arregla con
doble cara, pero SOLO en el techo: puesto en todo el interior aparecen caras que el
descarte estaba sacando con razón —la cara interna de la chapa de la puerta, el
respaldo— y se plantan entre vos y la ventanilla como paneles negros.

Segundo, y es el que costó: **el ojo está 19 cm por detrás del borde trasero del
techo del modelo.** O sea que mirando hacia arriba uno sale del auto por la nuca. Le
agregué una chapa, y la primera versión horizontal no tapó nada. El motivo vale la
pena anotarlo porque es fácil volver a caer: la cámara mira 10° hacia abajo, así que
el borde de arriba del cuadro está apenas 9° por encima del horizonte, y una chapa
horizontal a 24 cm sobre los ojos recién empieza a tapar a 8,6°: ocupaba media franja
de grado en el borde del cuadro. Lo que tapa es el BORDE DELANTERO, y para que tape
hay que bajarlo. Inclinada, de 0,99 atrás a 0,86 adelante, la línea ojo-borde cae en
3,4° y corta todo lo que sube más. Que es exactamente lo que hace el techo de un auto.

**C1. Los trazos que caen.** Medían de 26 a 68 cm. Una gota de lluvia cae a unos
8 m/s y una cámara de cine la registra con 1/48 de segundo, así que el rastro real
mide unos 17 cm: ahora van de 9 a 25 cm, y la opacidad baja de 0,32 a 0,14.

**C2. Las gotas corrían hacia arriba.** El error era sutil de leer: `p.y` sale de la
UV del plano, que crece hacia arriba, así que una cabeza que avanza con el tiempo
sube. Un `1.0 -` lo da vuelta.

**C3. Impactos.** Cada tanto cae una gota nueva y estalla: corona que se abre y se
apaga, más cuatro satélites. Es lo que dice "llueve AHORA" y no "hay un vidrio
sucio". La primera versión tenía los radios en unidades de celda con celdas de 9 cm,
así que las coronas medían hasta 6 cm y el parabrisas se veía a agua hirviendo.

**C4. Las ventanillas escurren distinto.** El pase necesitaba saber qué vidrio está
mirando, y lo saca de la propia normal: un vidrio vertical tiene la normal horizontal
y uno acostado la tiene apuntando al cielo, así que `1 - abs(n.y)` lo dice solo. Eso
viaja en el canal R de la máscara, junto con la presencia de vidrio. Con eso, en la
ventanilla hay el triple de hilos, bajan 2,6 veces más rápido y el viento los cruza
en diagonal.

Y de paso: cada plano de vidrio trae ahora **sus UV ya en metros**. El pase de máscara
usa un solo material para todos los vidrios, así que el tamaño no podía ser un
uniform: el parabrisas y las ventanillas compartían medidas aunque midan cosas
distintas.

**El escalonado de gotas, rehecho.** Iba de 210 a 15 celdas por metro y los dos
extremos estaban mal por razones opuestas: las finas daban gotas de medio milímetro,
que a esta escala es un tercio de píxel —no eran gotas, eran ruido—, y las gruesas
daban radios de hasta dos centímetros, que no es una gota, es un charco. Ahora va de
120 a 34, o sea de 0,6 a 4,4 mm de radio.

### Bloque B · vidrios, techo y espejo

Captura: `capturas/B1-vidrios-ajustados.jpg`.

**B1 y B2 eran el mismo error.** Los planos de vidrio estaban puestos a ojo y el
parabrisas medía 1,5 × 0,42 cuando la abertura real mide 1,41 × 0,215. Al ser del
doble de alto, su borde de arriba se metía 4 cm DENTRO del techo: de ahí las gotas
sobre la chapa y el aspecto de descapotable. El techo nunca estuvo abierto.

Las cotas ahora salen de medir, no de estimar: `scripts/medir_aberturas.py` recorre
interior.glb y devuelve los dos rieles de la abertura —el borde delantero del techo
en z −0,290 / y +0,800 y el tope del tablero en z −0,418 / y +0,632—. De ahí salen el
centro, el largo y la inclinación (37,3° y no 44,4°).

Las ventanillas laterales iban de 0,61 a 0,91 de alto, o sea que media ventanilla
caía por debajo del alfeizar, encima del panel de la puerta. Ahora arrancan en el
alfeizar.

Para verificarlo hay dos modos nuevos: `?vidrio=1` pinta los vidrios de fucsia opaco
y `?zona=zona_techo` pinta esa zona del auto. Sin eso no había forma de saber dónde
estaba cada cosa: a esta oscuridad las zonas se confunden entre sí.

Y como el vidrio se movió, se mudaron con él el limpiaparabrisas (con el barrido
bajado de 1,25 rad a 0,62, porque 70° sobre un vidrio de 21 cm se sale por arriba y
por abajo) y la hoja pegada.

**B3: la estela blanca no estaba en el vidrio.** Estaba en el canto donde el panel de
puerta se junta con el tablero, donde hay una tira de geometría de un polígono de
ancho, casi de canto a la cámara. Con la rugosidad baja del bloque A esa tira
devolvía la vidriera de enfrente como una raya celeste entrecortada. Las puertas
tienen ahora material propio y más mate —que además es lo que son, vinilo texturado
sobre cartón, no el plástico del tablero— y el reflejo se abre y deja de ser una raya.

**B4: el retrovisor existía pero nunca se vio.** Su centroide caía en z −0,29, contra
el corte de zona en −0,30, así que quedaba agrupado con los ASIENTOS, y los asientos
no se dibujan porque estás sentado en ellos. Ahora tiene zona propia en el export
(`zona_espejo`, 25 piezas, 152 tris) y material de metal pulido tintado: lo que se ve
adentro es la sonda de entorno, o sea la calle de verdad.

### Bloque A · qué se hizo (A2, A3, A4)

Antes: `capturas/A1-00-raw.jpg` y la cabina lavada de la ronda 7.
Después: `capturas/A2-despues-de-limpiar.jpg`.

**Menos pases, no más.** Se fueron dos enteros:

- La **máscara de enfoque**, con su explicación en el código de por qué se fue. Era
  la doble línea.
- La **aberración cromática**. Aportaba poco y sobre cada luz chica el corrimiento
  radial se lee a arrastre.

Y bajaron los que quedaron: bloom de 2.9/0.62 a 1.5/0.80 (el umbral viejo metía al
bloom el tablero entero, no solo las luces), dispersión del vidrio de 1.15 a 0.45,
halación de 1.9 a 0.5, viñeta de 0.50 a 0.38.

**El desenfoque estaba al revés de la referencia.** Banda de foco de 0.16 a 0.80: con
0.16 el tablero quedaba fuera de foco, porque la cabina ocupa de 30 cm a metro y
medio y eso no entra en una banda angosta. Ahora adentro es nítido y la ciudad, a
veinte metros, se deshace igual. Y la resolución interna del pase sube de 1024 a 1440,
porque a 1024, con el lienzo a 1600, el remuestreo ablandaba también lo enfocado.

**Los glows eran luces de la ciudad metidas adentro del auto.** El farol de sodio está
justo encima y tenía 26 m de alcance: entraba a la cabina y la pintaba de naranja
parejo. Encima era doble contabilidad, porque ese mismo farol ya está horneado en el
lightmap. Bajó a 10 m. El cartel rojo, a doce metros con 18 de alcance, dejaba el
degradé rojo del apoyabrazos: bajó a 8 m y ahora no llega. El rojo del interior llega
por donde tiene que llegar, por el reflejo.

**Y lo que de verdad cambió el aspecto: el interior ahora tiene especular.** Tres
cosas juntas:

1. Rugosidad del tablero de 0.80 a 0.52, volante de 0.66 a 0.38. A 0.80 el tablero no
   devolvía nada y lo único que se veía era dónde pegaba una luz rasante: un canto
   encendido y el resto plano, que es un dibujo con contorno.
2. Dos **luces de área** nuevas, una en el plano del parabrisas y otra en la
   ventanilla del conductor. Una luz puntual deja un punto de brillo; una de área deja
   una franja, y la franja estirada sobre una superficie curva es lo que cuenta la
   curvatura. Además es lo que pasa de verdad: por el parabrisas entra un rectángulo
   de calle iluminada, no una lamparita.
3. Dos **carteles cercanos** (rojo a la derecha, ámbar a la izquierda), geometría
   emisiva sin pointLight, puestos fuera del encuadre. Están para que la sonda de
   entorno los capture y cada superficie los devuelva sola.

La sonda sube a 512 px y su intensidad de 0.5 a 1.5: ahora es la fuente principal del
interior, que es como funciona un auto de noche —lo que ves del tablero es el reflejo
de la calle, no la calle iluminándolo—.

**Lo que sigue mal al cerrar A** (va a los bloques siguientes):

- El borde superior del parabrisas tiene una banda pálida. Es el vidrio metiéndose en
  el techo → bloque B.
- La estela azul diagonal del vidrio izquierdo sigue → B3.
- El volante todavía es más silueta que objeto: le falta el filo de luz en el aro.

### Bloque A · diagnóstico (A1)

Capturé la misma toma agregando un pase por vez, con `?pases=` y `?sharpen=`,
`?halation=`, `?grain=` nuevos en la URL. Lo que salió:

| captura | qué se ve |
|---|---|
| `A1-00-raw.jpg` | sin nada de post: el interior es un lavado naranja PAREJO. Ni un especular. Las formas no se leen por la luz, se leen porque hay un cambio de color. |
| `A1-01-tone.jpg` | base + ACES. La barra roja del borde del tablero YA ESTÁ ACÁ. Las rejillas son contornos rojos. La estela azul del vidrio izquierdo también. |
| `A1-02-bloom.jpg` | el bloom levanta todo el tablero con una pátina naranja y funde los cantos. |
| `A1-03-sharpen.jpg` | con máscara de enfoque en 0,62: línea oscura pegada a cada borde claro. |
| `A1-04-sin-sharpen.jpg` | con la máscara en 0: los cantos quedan limpios. |

**Conclusiones, contra lo que decía el documento:**

1. La doble línea ES la máscara de enfoque. Confirmado comparando A1-03 contra A1-04.
   Se va entera: la nitidez que pedís no sale de un filtro de bordes, sale de que la
   superficie tenga especular y de que el fondo esté desenfocado de verdad.

2. **La barra naranja del tablero NO es post.** Está en la base, con todos los pases
   apagados. Es una luz que raya el canto superior del tablero: ilumina dos
   milímetros de borde y nada más, así que el canto sale como una línea dibujada.
   Lo mismo con las rejillas. Eso es la mitad del aspecto a toon: no hay cuerpo
   iluminado, solo aristas.

3. **El lavado naranja de la cabina sí es post**, y es la suma del bloom con el
   término de dispersión del pase de lluvia. Entre los dos suben el nivel de todo el
   tablero y se comen el microcontraste.

4. El problema de fondo es que el interior **no tiene respuesta especular**. En
   `02-referencia-luz-blender.png` el tablero está casi negro y aun así se leen las
   paletas de las rejillas, porque cada superficie devuelve algo de luz según el
   ángulo. Acá las superficies son mate y planas, y lo único que se ve es dónde
   pega la luz rasante.


## Resumen

El proxy se fue. Ahora la escena corre sobre el modelo del Jaguar, escalado a 145 cm
de cabina, con tu cámara, la colección de CDs en la consola y luz horneada en Cycles.
Siete commits, uno por fase, todos verificados en el navegador antes de cerrar.

**Las cuatro capturas que mejor lo cuentan**

| | |
|---|---|
| `capturas/90-final-cabina.jpg` | la toma principal: interior en silueta, parabrisas dominando, rojo sangrando a la derecha |
| `capturas/91-final-consola-hover.jpg` | los 19 discos parados con el lomo arriba, uno levantado por el cursor |
| `capturas/92-final-cd-en-la-mano.jpg` | la caja de Blender con la línea de luz en el bisel de 0,35 mm |
| `capturas/93-final-sonando.jpg` | disco puesto, equipo encendido, el reloj corriendo |

**Lo que se hizo, en una línea cada uno**

- El interior del Jaguar entra a la escena: 21.378 tris en 7 zonas, con tu cámara.
- Consola central con los 19 discos, tapa con bisagra, hover táctil y sonidos sintetizados.
- Materiales con relieve a escala correcta y relojes impresos por código.
- Luz horneada: lightmap de las luces fijas, sin luz ambiente.
- Parabrisas con dispersión hacia adelante, halation, revelado de película y limpiaparabrisas.
- Equipo en el centro del tablero y créditos del modelo en el HUD.

## Lo que falta o no resolví

1. **El parabrisas todavía no llega al brillo de la foto.** En la referencia hay una
   fuente grande y cercana —un farol o un cartel a pocos metros— que llena el vidrio
   de luz. Mi calle tiene luces chicas y lejanas, y la regla de la sesión era no
   tocar la ciudad. Lo empujé todo lo que pude desde el agua y el post. Si querés
   cerrar esa brecha, hay que meter una fuente grande cerca del auto, y eso es
   tocar la ciudad: decisión tuya.
2. **La guantera y la visera quedaron afuera.** El modelo no tiene esos huecos.
   Está explicado en la fase 5; si las querés, hay que modelarlas en Blender como se
   modeló el compartimento de la consola.
3. **El lightmap es de grano grueso.** Las 4.660 islas de geometría sueltas empaquetadas
   en 512 px dejan muy pocos píxeles por triángulo. A esta oscuridad no se nota, pero
   si el interior se aclara alguna vez, va a aparecer moteado. Se arregla subiendo a
   1024 o 2048 por zona.
4. **Falta el sonido de los autos al pasar** con doppler, y el easter egg de la calle.
5. **Los discos siguen siendo los ficticios.** Toda la mecánica está lista para
   recibir los reales: `src/data/albums.ts` tiene las instrucciones arriba.

## Cómo probarlo

`npm run dev`, y adentro: **C** abre los discos, clic en un lomo lo saca, **espacio**
play. `?raw=1` apaga el post-procesado, que es como se ve lo que de verdad hay en la
escena.

---

La vara es `docs/capturas/00-referencia-mood.png`. En cada paso: captura, comparar,
anotar qué delata que es 3D, corregir.

---

## Base — el Jaguar entra en la escena
`40-base-interior-en-escena.jpg` (sin post, `?raw=1`)

Exportado desde Blender a `public/models/interior.glb`: 21.378 tris en 7 zonas más el
volante y la consola. La cámara es la que fijó el cliente. El asiento del conductor no
se dibuja (estás sentado en él), que es mejor que el clip de 1,44 m del .blend porque
ese clip también se comería el CD en la mano, que está a 26 cm.

### Contra la referencia, qué está mal

1. **El interior está iluminado, y en la foto es una silueta.** Es la diferencia más
   grande de todas. El farol de sodio entra por el parabrisas y pinta el tablero
   entero de naranja. En la referencia el tablero es casi negro y lo único que se lee
   son los cantos: el borde de la capota, el aro del volante, el filo de la consola.
2. **El grano del vinilo está a escala de cáscara de naranja.** Se ve el patrón, y
   cuando se ve el patrón deja de ser material y pasa a ser textura pegada.
3. **El parabrisas no coincide con este auto.** El vidrio sigue siendo el plano que
   hice para el proxy; la abertura real del Jaguar es otra, así que la máscara de
   lluvia moja donde no va y deja seco donde sí.
4. **Hay geometría del proxy viejo flotando**: guantera, visera y el equipo están
   puestos con las cotas del auto anterior.
5. Los negros son negro puro. En la foto nunca lo son: tienen un piso levantado con
   algo de verde.

### Iteración: luz, foco y vidrio
`41-base-luz-y-foco.jpg`

Tres correcciones sobre lo anterior:

- **El parabrisas ahora es el de este auto.** Medí la abertura real en el modelo: del
  borde delantero del techo (Z −0.337, a 85 cm del piso) al tope del tablero (Y 0.632).
  Son 30 cm de vidrio con 44° de inclinación. El proxy tenía uno casi vertical y de
  otro tamaño, así que la máscara de lluvia mojaba donde no iba.
- **El interior bajó a silueta.** Hemisférica a 0.11, ambiente a 0.045, el farol de
  sodio de 125 a 72, y el environment de la ciudad subido a 0.95. La idea es que los
  cantos los dibuje el reflejo de la calle y no una luz inventada adentro del auto.
- **El foco estaba apuntando a una cota del auto viejo** (Y 1.05, cuando el ojo ahora
  está a 0.78) y encima con una banda de foco angosta: el volante salía blando y la
  toma se leía a foto desenfocada. Ahora enfoca el parabrisas con banda ancha, que es
  como está la referencia: interior nítido, calle deshecha.

Guantera, visera y equipo quedan apagados hasta la fase 5: tienen las cotas del proxy
y en el Jaguar flotan en el aire.

### Lo que todavía está lejos
1. **El parabrisas no domina.** En la foto es una pared de agua iluminada y es lo más
   brillante del cuadro por lejos. Acá está apagado. No puedo subir la ciudad (regla
   de la sesión), así que tiene que salir de bloom y halation — fase 4.
2. **No hay halation.** En la referencia el rojo sangra sobre todo lo que toca.
3. Los negros siguen siendo negro puro, sin el piso levantado verdoso de la película.

---

## Fase 1 — la consola con los CDs
`50-consola-cerrada.jpg` · `51-consola-abierta.jpg` · `52-consola-hover.jpg` · `53-cd-en-la-mano.jpg`

19 discos en la consola (más 3 sueltos en la guantera), a escala real, parados en fila
con el lomo hacia arriba y asomando 18 mm.

**Por qué el compartimento tenía que ensancharse a 15 cm:** el lomo de una caja de CD
es la cara de 10 × 125 mm. Para leerlo desde arriba, la caja tiene que estar parada
sobre su canto largo — 125 mm en horizontal, 142 mm en vertical, hundidos. En los 9,9 cm
que tenía la pieza original no entraba una caja a escala real.

### Lo que hubo que corregir sobre la marcha

- **La tapa tapaba la toma.** Con la bisagra atrás y 90° de apertura quedaba parada
  justo entre el conductor y los discos. Hay que pasarse de la vertical (143°) para que
  se pliegue hacia atrás y se apoye, como un apoyabrazos de verdad.
- **Los discos quedaban fuera de cuadro.** El compartimento cae 24° por debajo del eje
  de la cámara. Agregué una pose de consola: uno no mira el apoyabrazos con el rabillo
  del ojo, baja la cabeza.
- **Los lomos salían en blanco.** El acrílico de las cajas tenía `envMapIntensity` en
  2.1 y, vistas de canto, se volvían un bloque blanco que se comía el papel. Mirando
  una fila de CDs de verdad lo que domina es el PAPEL; el plástico es un filo de dos
  milímetros entre lomo y lomo. Bajado a 0.45.
- **El CD en la mano salía negro.** El plafón del techo seguía a 1,345 m, que era el
  techo del proxy. En el Jaguar el techo está a 0,95: la luz estaba afuera del auto,
  arriba de la chapa.

Sonidos sintetizados, sin un solo sample: golpe de plástico al levantar una caja (ruido
en banda angosta más un tono corto que le da el cuerpo hueco), roce con barrido de
frecuencia al sacarla, y golpe sordo de la tapa por debajo de 200 Hz. Si los tres
sonaran parecido, los tres se leerían como "un clic de interfaz".

---

## Fase 2 — materiales del interior
`60-materiales-e-instrumental.jpg`

Las cuatro familias que pide el documento, todas sobre los mapas de relieve que ya
existían: plástico gris muy oscuro granulado (tablero, consola, puertas), tela jaspeada
(techo), alfombra y goma del volante con el poro del cuero.

**La escala del grano importa más que el color.** Los mapas venían con repeticiones
calculadas para el proxy; sobre las UV del Jaguar daban un patrón de cáscara de naranja
que se leía a textura pegada. Vinilo a 85, tela a 95, alfombra a 80.

Relojes: el modelo trae el bulto del instrumental pero sin caras. Se imprimen por
código y se montan sobre la cara medida en el modelo (X −0.383, Y 0.514, Z −0.40), con
la aguja del cuentavueltas temblando sobre las 800 rpm.

### Lo que hubo que corregir
- **Un manchón verde sobre el volante.** El resplandor del tablero estaba en 0.055 con
  30 cm de alcance y pintaba el aro entero. En la referencia no existe nada así: un
  tablero de verdad apenas se delata en los nudillos. Bajado a 0.012 y 17 cm.

### Contra la referencia
El interior ya lee como silueta y los cantos agarran luz. Lo que sigue faltando es lo
mismo de antes y es todo del lado del post: el parabrisas no domina, no hay halation
en los rojos y los negros son negro puro.

---

## Fase 3 — luz horneada
`70-luz-horneada.jpg`

Segundo juego de UV sin solapes (`lightmap_pack`) y bake de difusa directa + indirecta
en Cycles con OptiX, 128 muestras, 512 px por zona. Las luces horneadas son solo las
fijas: el farol de sodio arriba a la izquierda, el cartel rojo a la derecha y el rebote
frío del asfalto. Las dinámicas —faros que pasan, display, plafón, luz de la consola—
siguen siendo luces de verdad en el navegador, que es lo que las hace existir.

**Se fue la luz ambiente.** Una ambiente es una mentira: aclara todo por igual,
incluido el fondo de la guantera y la cara de abajo del tablero, que en un auto de
noche están negras. Queda una hemisférica casi homeopática (0.022) para los objetos
que NO están horneados —las cajas de CD, que se mueven— porque si no salen en negro
absoluto en cuanto se alejan de una luz.

### Dos cosas que costaron
- **El exportador de glTF no escribe el segundo juego de UV si ningún material lo
  usa.** Hay que colgarle la textura horneada al color base solo para el export, y
  del otro lado reconectarla donde corresponde. La textura viaja en JPEG: en PNG el
  glb se iba a 13 MB, en JPEG queda en 3.
- **Las rutas relativas.** El primer bake escribió los PNG en el directorio de trabajo
  de Blender y no donde yo creía. Media hora buscando archivos que estaban en otro
  lado.

### Honestamente
La diferencia contra la captura anterior es sutil, porque el interior ya estaba casi
negro y un lightmap en una superficie negra no tiene mucho que mostrar. Lo que sí
aporta es la caída: los rincones están oscuros porque les llega menos luz, no porque
alguien los pintó más oscuros. Eso se va a notar cuando pase un auto y barra el
interior.

---

## Fase 4 — parabrisas y post
`80-post-pelicula.jpg` · `81-post-limpiaparabrisas.jpg`

Lo que más acercó la escena a la referencia, y por lejos.

**Dispersión hacia adelante en el vidrio.** Esta fue la idea que faltaba. Yo venía
intentando que el parabrisas dominara subiendo el bloom, y no alcanzaba porque la
calle es oscura de verdad y el bloom no tiene de dónde sacar luz. Pero una película de
agua sobre un vidrio no es neutra: *dispersa*. Cada farol no llega como un punto, llega
repartido sobre una zona mucho mayor, y el vidrio entero se vuelve una superficie
luminosa. En la foto lo que brilla no es la calle, es el agua. Se resuelve sumando
—no promediando— una versión muy desenfocada de lo que hay detrás.

**Halation.** En película la luz fuerte atraviesa la emulsión, rebota en el dorso del
soporte y vuelve a exponerla desde atrás; como la capa roja es la más profunda, lo que
vuelve es rojo. En la Cinestill 800T es extremo porque le sacaron la capa antihalo.

**Revelado:** sombras hacia el verde-cian, rojos abiertos, y un piso de negros.

**Limpiaparabrisas:** no hay estado entre cuadros, así que se calcula para cada píxel
cuánto hace que la escobilla pasó por ahí, usando su ángulo respecto del pivote. El
ciclo vive en una sola constante que leen el shader y la geometría: si se desincronizan
el ojo lo descubre al instante, porque lo que vende el gesto no es la escobilla sino
que el agua desaparezca justo debajo de ella.

### Tres errores que costaron
1. **El grano se comió la imagen.** Amplitud alta y escala atada a 1920 fijo. Ahora va
   atado a la resolución real y pesa hacia las sombras, como en la película: en las
   luces la emulsión está saturada y el grano se disimula.
2. **El halo salía como una flor de lunares.** 24 muestras en espiral alrededor de una
   luz chica dejan 24 puntos. Se arregla rotando la espiral por píxel, y sobre todo
   achicando el radio: el derrame ancho ya lo hace el bloom, acá solo hay que teñir.
3. **El piso de negros borró el volante.** Estaba hecho con `max(col, piso)`, que
   aplasta todo lo que está por debajo. La película no recorta, comprime: el negro
   sube a un mínimo y el resto se reacomoda manteniendo las proporciones.

---

## Fase 5 — pulido de la interacción

El equipo pasa al hueco DIN del centro del tablero, medido sobre el modelo. Estaba en
Y 0.765, que era la altura del tablero del proxy; el tablero del Jaguar termina en
0.632, así que flotaba.

**Decisión que me tomé solo, y conviene que la revises:** la guantera y la visera
quedaron afuera. El modelo del Jaguar no tiene hueco de guantera ni visera, y
fabricarlos a ojo encima de geometría maciza se veía peor que no tenerlos — era
exactamente el blockout que querías dejar atrás. La colección entera vive ahora en la
consola, que además es donde de verdad la llevabas. Quedaron 19 discos porque son los
que entran: el hueco mide 198 mm y cada caja tiene 10 mm de lomo.

Créditos del modelo (CC BY 4.0, Gerhald) en el HUD, abajo a la izquierda. La
atribución es condición de la licencia, no una cortesía.

**El verde, tres veces.** El LCD del equipo, el resplandor del display y el de los
relojes pintaron la cabina de verde una vez cada uno. El LCD iba con
`toneMapped={false}`, o sea salteándose el ACES, y quedaba en verde puro saturado: a
30 cm del tablero manchaba media consola. Es el error más fácil de cometer con fuentes
chicas en un espacio chico, y lo cometí tres veces.

---

## Fase 6 — ronda de pulido
`90-final-cabina.jpg` · `91-final-consola-hover.jpg` · `92-final-cd-en-la-mano.jpg` · `93-final-sonando.jpg`

Las tres diferencias más grandes contra la referencia, al empezar la ronda:
1. El parabrisas no era una pared de luz.
2. El rojo no sangraba sobre media toma.
3. El tablero tenía una banda ámbar que se leía a franja pintada.

Arreglé la primera, que arrastraba a la segunda. La dispersión del agua subió de 0.6 a
1.15 y se sesgó hacia el cálido: el agua dispersa más las longitudes de onda largas
cuando el camino óptico es largo —por eso el sol se pone rojo y la niebla bajo luz de
sodio se ve ámbar y no gris—. Sin ese sesgo el parabrisas se pone brillante pero
lechoso y queda a niebla de videojuego.

Lo bueno de que la dispersión viva adentro del pase de lluvia es que está recortada por
la máscara de vidrio: sube el brillo del parabrisas **sin tocar el tablero**. Eso
permitió bajar el farol de sodio de 72 a 54 y matar la banda ámbar del punto 3 en la
misma pasada.

---

## Ronda 2 — la fuente que faltaba, detalles y audio
`94-final-vidriera-y-leds.jpg`

**La vidriera de enfrente.** Era la brecha más grande y resultó ser simple: la calle no
tenía ninguna fuente grande y cercana, solo luces chicas y lejanas, así que por más que
subiera el bloom no había de dónde sacar luz. Puse una vidriera iluminada y un farol en
la vereda de la izquierda, a unos seis metros.

Lo importante: **van sin `pointLight`, solo geometría emisiva**. Una luz de verdad ahí
entraría por el parabrisas y volvería a lavar el tablero de naranja, que es el problema
que costó tres iteraciones arreglar. Lo que hace falta no es que iluminen la cabina
sino que estén brillantes EN EL CUADRO, para que el bloom las esparza y la película de
agua las disperse.

**Me mordió la sonda de entorno.** Al agregar la vidriera, el primer render salió con
todo el interior naranja. La sonda captura la ciudad entera una vez y la usa como
reflejo: cada cosa brillante que se agrega afuera aclara el interior sola. Bajé
`environmentIntensity` de 0.95 a 0.5. Vale tenerlo presente para la próxima.

**Los detalles de la foto.** Tres LEDs rojos minúsculos en el tablero —ocupan diez
píxeles y son de lo primero que ve el ojo, porque son los únicos rojos puros del
cuadro— y la hoja pegada al parabrisas, corrida a propósito para que quede a contraluz
contra la vidriera. Es el accidente que una escena generada nunca tiene.

**Audio de los autos que pasan, con doppler.** El barrido de frecuencia está partido en
dos tramos con un quiebre en el punto más cercano, no es una rampa suave: ese salto
brusco es precisamente lo que el oído usa para saber que algo pasó al lado y no de
frente. Dos capas: neumáticos desplazando agua y motor. El sonido arranca cuando el
auto entra en el tramo cercano, no cuando ya está al lado, porque un auto se escucha
antes de verse pasar.

**Rendimiento: no lo pude medir.** Dio 30 fps clavados dos veces, pero el panel del
navegador estaba oculto y en segundo plano limita a 30: la medición no significa nada.
Igual bajé el reflejo del asfalto de 512 a 256 (renderiza la escena entera otra vez, y
después pasa por el desenfoque, la bruma y el grano: no se distingue), saqué nueve
muestras por píxel del interior de las gotas y el halo pasó de 24 a 16 muestras.
**Convendría que midas los fps con la ventana en primer plano.**

---

## Ronda 3 — el interior nítido
`95-interior-nitido.jpg`

Comparando contra la foto, lo que más la delataba era que **el tablero no tenía textura
visible**: en la referencia se le lee el granulado y las paletas de las rejillas, y acá
era un degradé liso.

Mi primera hipótesis fue que faltaba relieve, así que subí la escala del grano. No era
eso. **Lo comprobé apagando el post con `?raw=1`: el granulado, las perforaciones del
desempañador y las paletas estaban ahí todo el tiempo, nítidas.** No faltaba material:
el desenfoque se lo comía.

El foco estaba en el parabrisas, a 1,42 m, con una banda angosta. El tablero está a 0,9
y el volante a 1,2: los dos afuera. Moví el foco al tablero y abrí la banda de 0.075 a
0.16. La ciudad se deshace igual, porque pasado cierto punto el desenfoque satura y da
lo mismo cuánto se abra.

**Un error de método que corregí en el camino:** estaba comparando capturas que no eran
comparables, porque el mouse mueve la cámara y yo no estaba fijando el puntero entre
una toma y otra. Dos capturas del mismo build se veían distintas y casi saco la
conclusión equivocada. Ahora centro el puntero antes de cada captura.

---

## Ronda 4 — la vidriera deja de ser una caja de luz
`96-vidriera-con-estructura.jpg`

Era un rectángulo blanco recortado. Lo que convierte una mancha brillante en una
vidriera son **las cosas oscuras que se recortan contra ella**: los montantes del
vidrio, las estanterías del fondo, el mostrador, alguien parado adentro. Son siluetas
negras y nada más —a esa distancia y con el desenfoque no hace falta un modelo— pero
rompen el plano y le dan profundidad a la zona más brillante del cuadro.

**Y la corrí hacia adentro.** Estaba a −6.2 en X, justo en el borde del encuadre por
defecto, así que aparecía o no según un grado de cámara: en una captura estaba y en la
siguiente no, con el mismo build. Una fuente que sostiene la iluminación de toda la
toma no puede depender de eso.

Esto me costó un rato de perseguir un fantasma. El método que terminó resolviéndolo fue
el mismo de siempre: `?raw=1` y mirar qué hay de verdad en la escena, en vez de deducir
desde la imagen final. La vidriera estaba perfecta todo el tiempo; lo que fallaba era
el encuadre.

---

## Ronda 5 — nitidez
`97-nitidez.jpg` · `98-nitidez-con-gotas.jpg`

Faltaba nitidez para llegar a la referencia. Eran cuatro cosas distintas comiéndosela,
y la que más pesó es la que no estaba:

**1. Máscara de enfoque.** Un render sale blando aunque esté perfectamente enfocado, y
no es un defecto del render: es que le falta el último paso que recibe cualquier foto.
Un negativo escaneado **se enfoca siempre**, porque el escáner y la óptica le quitan
microcontraste y hay que devolvérselo. El método es el del cuarto oscuro: comparar el
píxel con el promedio de sus vecinos y exagerar la diferencia. Va primero de todo el
pase de película — enfocar después del grano sería enfocar el grano, que es exactamente
como se arruina un escaneo.

**2. El desenfoque corría a 700 px.** El pase de profundidad de campo compone sobre una
versión reducida de la imagen, y ese viaje de ida y vuelta cuesta nitidez aunque el
círculo de confusión sea cero. A 1024 el que está en foco queda en foco.

**3. El umbral del bloom estaba en 0.42.** A ese valor entraban al florecido los medios
tonos del tablero, no solo las luces: se derramaba sobre los cantos y comía
microcontraste justo donde hace falta. A 0.62 florecen las luces y nada más.

**4. Más píxeles de verdad.** `dpr` de [1, 1.75] a [1.25, 2]. El resto de la cadena solo
puede conservar detalle, no inventarlo. Bajé el multisampling de 8 a 4 a cambio: con el
doble de píxeles ya hay supermuestreo de hecho y el MSAA sobre ese target se paga caro.

Ahora se leen las paletas de las rejillas, las agujas de los relojes, el aro del volante
y cada gota del parabrisas.

**Sin verificar:** el costo de dpr 2. En el panel del navegador no se puede medir. Si te
va lento, el primer número a bajar es ese.

---

## Ronda 6 — las gotas dejan de estar pegadas a la pantalla
`99-gotas-pegadas-al-vidrio.jpg`

Esta era la razón de fondo por la que el vidrio no se sentía real al mover la cámara, y
no tenía nada que ver con cómo se ven las gotas una por una.

**Las gotas se calculaban en espacio de PANTALLA.** O sea que estaban pegadas al
cuadro: al girar la cabeza, se deslizaban con la mirada. El cerebro lo detecta al
instante, porque lo único en el mundo que se comporta así es la suciedad en un lente.
Ningún nivel de detalle en la gota arregla eso: el problema no era el dibujo, era el
sistema de coordenadas.

Ahora el pase de máscara, además de decir dónde hay vidrio, escribe en los canales B y
A **la coordenada de superficie sobre el vidrio, en metros**. Las gotas viven ahí. Se
quedan quietas sobre el parabrisas, y al mover la cámara las ves pasar por delante de
lo que hay detrás — ese paralaje entre la gota y la calle es exactamente lo que faltaba.

Lo verifiqué comparando el mismo recorte de pantalla con la cámara en dos posiciones:
antes el patrón de gotas habría sido idéntico, ahora es distinto, porque son otros
puntos del vidrio los que caen ahí.

**De paso, tamaños reales.** Trabajar en metros hace que la densidad signifique algo:
con 210 celdas por metro cada celda mide 4,8 mm y las gotas quedan entre medio
milímetro y milímetro y medio, que es lo que mide una gota en un parabrisas. Antes la
densidad estaba atada al ancho de la pantalla, así que cambiaba de tamaño al
redimensionar la ventana. Ocho capas de gotas quietas y dos de gotas que corren, todas
sobre el vidrio. El limpiaparabrisas también barre en coordenadas de vidrio.

---

## Ronda 7 — lo que parecía motion blur
`A0-sin-fantasmas.jpg`

No había ningún motion blur en la cadena. Era **error de muestreo**.

La bruma del vidrio estaba hecha con una cruz de nueve tomas, que funciona bien para un
radio corto. Pero la dispersión usa la misma función con un radio de diecinueve
píxeles, y ahí nueve tomas quedan tan separadas que cada luz deja **ocho fantasmas en
cruz** en vez de un halo. A simple vista eso se lee como arrastre de movimiento.

La solución es la misma que ya había usado para el halation: catorce tomas en espiral
de ángulo áureo, con el arranque rotado un ángulo distinto en cada píxel. Rotar el
patrón convierte el error estructurado en ruido, y el ruido a esta escala es invisible.
Las tomas se reparten por raíz cuadrada para que queden distribuidas por ÁREA y no por
radio: si no, se amontonan cerca del centro y el borde del desenfoque queda sucio.

De paso bajé la aberración cromática. Es un desplazamiento radial de los canales, y
pasada cierta intensidad deja de leerse como lente y empieza a leerse como arrastre.

Y bajé el peso del grano en las sombras. En película el grano se ve más ahí, pero sobre
una superficie oscura y lisa —el apoyabrazos, la tapa de la consola— un grano muy
cargado deja de leerse como emulsión y pasa a leerse como ruido de sensor.
