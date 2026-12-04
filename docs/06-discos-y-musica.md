# Discos reales y música

Proyecto personal, sin fines comerciales, para mostrar en Twitter. La música se reproduce con el reproductor embebido oficial de YouTube; las gráficas salen del Cover Art Archive. Todo con créditos visibles.

Esto se hace en paralelo a lo que estés haciendo, sin romper nada: los discos ficticios siguen funcionando hasta que los reales estén listos.

## Los discos (19)
| # | Álbum | Artista | Año |
|---|---|---|---|
| 1 | The Dark Side of the Moon | Pink Floyd | 1973 |
| 2 | In Rainbows | Radiohead | 2007 |
| 3 | Oktubre | Patricio Rey y sus Redonditos de Ricota | 1986 |
| 4 | Clics Modernos | Charly García | 1983 |
| 5 | Canción Animal | Soda Stereo | 1990 |
| 6 | Amor Amarillo | Gustavo Cerati | 1993 |
| 7 | Ten | Pearl Jam | 1991 |
| 8 | Currents | Tame Impala | 2015 |
| 9 | Off the Wall | Michael Jackson | 1979 |
| 10 | Sticky Fingers | The Rolling Stones | 1971 |
| 11 | Dire Straits | Dire Straits | 1978 |
| 12 | Led Zeppelin IV | Led Zeppelin | 1971 |
| 13 | Rumours | Fleetwood Mac | 1977 |
| 14 | Nevermind | Nirvana | 1991 |
| 15 | Where the Light Is: Live in Los Angeles | John Mayer | 2008 |
| 16 | Paranoid | Black Sabbath | 1970 |
| 17 | Tercer Arco | Los Piojos | 1996 |
| 18 | Comfort y Música Para Volar (MTV Unplugged) | Soda Stereo | 1996 |
| 19 | Favourite Worst Nightmare | Arctic Monkeys | 2007 |

La consola tiene lugar para 19: queda llena, sin discos ficticios.
Where the Light Is es doble: usar el disco 1 como arte del disco y la playlist completa del show.

El sistema tiene que aceptar sumar discos solo agregando una entrada al archivo de datos y sus imágenes, sin tocar código.

## Paso 1. Gráficas desde el Cover Art Archive
Fuente: https://coverartarchive.org (MusicBrainz). Tiene escaneos por edición del disco, con tipos: Front, Back, Medium (el disco), Tray (la bandeja / inlay), Booklet, Spine.
1. Para cada álbum, buscar en MusicBrainz las ediciones en CD (API: https://musicbrainz.org/ws/2/release/?query=...&fmt=json, con un User-Agent propio y como máximo 1 pedido por segundo, como pide MusicBrainz).
2. Para cada edición, pedir https://coverartarchive.org/release/{mbid} y quedarse con la que tenga el set más completo. Prioridad: Front + Back + Medium + Tray. Si ninguna tiene todo, combinar dentro de la misma edición lo que haya y anotar qué faltó.
3. Bajar las imágenes en la resolución más alta disponible a public/albums/{slug}/front.jpg, back.jpg, disc.jpg, tray.jpg (y booklet-1.jpg, etc. si hay).
4. Si una edición no es en caja de acrílico (por ejemplo, si salió en cartón), usar igual su arte dentro de nuestra caja de acrílico.
5. Preparar cada imagen para su lugar en la caja:
   - front: recorte cuadrado de la tapa, 120 x 120 mm.
   - back: la contratapa con los dos lomos (en un CD real el inlay trasero tiene lomos a los costados). Recortar derecho, sin bordes de escáner.
   - disc: el arte del disco, círculo con el agujero central, centrado.
   - Corregir perspectiva y recortar fondos de escáner. Sin marcas de agua (descartar imágenes con watermark).
6. Anotar en albums.json el mbid de la edición y de dónde salió cada imagen.

## Paso 2. Música desde YouTube
1. Por cada álbum, encontrar el álbum completo en un canal oficial: el canal del artista, el del sello, o el canal "Topic" generado automáticamente por YouTube (que es el oficial del sello). Preferir una playlist del álbum entero, en orden de temas. Nada de subidas de usuarios.
2. Verificar que cada video sea embebible: hay videos con la inserción desactivada. Probarlo con el IFrame Player API y manejar los errores 101 y 150 (no se permite inserción): si un tema falla, saltar al siguiente y anotarlo.
3. Guardar en albums.json el id de la playlist y la lista de temas (título, id de video, duración).

## Paso 3. Reproductor según las reglas de YouTube
Reglas de YouTube (https://developers.google.com/youtube/terms/required-minimum-functionality): el reproductor mide al menos 200 x 200 px, nada puede taparlo ni ponerse encima, y no se modifica fuera de lo que permite la API.
1. Una tarjeta "Now playing" en una esquina de la pantalla, fuera del 3D, con el reproductor de YouTube visible (200 x 200 o más), y debajo: tema, artista, álbum, año, sello, y "via YouTube" con link al video. Estilo coherente con el resto de la interfaz. Se puede minimizar a un tamaño que siga respetando el mínimo, nunca esconder.
2. La radio del auto lo controla con la API oficial: play y pausa, siguiente y anterior, volumen con la perilla, expulsar (detiene y saca el disco).
3. El display de la radio muestra lo que dice el reproductor: número de tema, título y tiempo, leídos del API, no inventados.
4. La lluvia sigue siendo audio propio, con su slider abajo.
5. Mientras el disco está en "READING", el reproductor carga; cuando termina, arranca.
6. Si no hay conexión o YouTube falla, la radio muestra "NO DISC DATA" y no se rompe nada.

## Paso 4. Datos
public/albums/albums.json, una entrada por disco:
```
{
  "slug": "cancion-animal",
  "title": "Canción Animal",
  "artist": "Soda Stereo",
  "year": 1990,
  "label": "(el de la edición elegida)",
  "mbid": "(id de la edición en MusicBrainz)",
  "art": { "front": "front.jpg", "back": "back.jpg", "disc": "disc.jpg", "tray": "tray.jpg" },
  "artSource": "Cover Art Archive (coverartarchive.org), release {mbid}",
  "youtube": { "playlistId": "...", "channel": "(nombre del canal oficial)" },
  "tracks": [ { "n": 1, "title": "...", "videoId": "...", "duration": "3:45" } ]
}
```
Los slugs sin tildes ni espacios: the-dark-side-of-the-moon, in-rainbows, oktubre, clics-modernos, cancion-animal, amor-amarillo, ten, currents, off-the-wall, sticky-fingers, dire-straits, led-zeppelin-iv, rumours, nevermind, where-the-light-is, paranoid, tercer-arco, comfort-y-musica-para-volar, favourite-worst-nightmare.

## Paso 5. Créditos
1. En la tarjeta "Now playing", el crédito del tema que suena (ver paso 3).
2. Al inspeccionar una caja, en la interfaz: artista, álbum, año, sello.
3. En la pantalla de créditos: cada álbum con artista, sello y año; "Music played via YouTube's official embedded player"; "Album artwork via Cover Art Archive / MusicBrainz, © their respective owners"; el modelo del auto (CREDITS.md). Y una línea: "Non-commercial fan project. Artwork and music belong to their owners; contact for removal."

## Al final
En docs/LOG.md: por cada álbum, qué edición se usó, qué imágenes había y cuáles faltaron, la playlist elegida, y qué temas no se pudieron embeber.
