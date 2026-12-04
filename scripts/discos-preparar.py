# -*- coding: utf-8 -*-
"""Prepara cada escaneo para su lugar exacto en la caja de acrilico.

    python scripts/discos-preparar.py [slug ...]

Lee los `crudo-*.jpg` que dejo `discos-bajar.mjs` y escribe, en la misma carpeta,
`front.jpg`, `back.jpg`, `spine.jpg`, `disc.jpg` y `tray.jpg`.

---------------------------------------------------------------------------
POR QUE NO ALCANZA CON PONER EL ESCANEO EN LA CAJA

La caja de acrilico de la escena esta modelada con las medidas de una caja de verdad:
la tapa es un cuadrado de 120 mm, el inlay de atras mide 150 x 118 mm CON los dos
lomos de 6,5 mm incluidos, y el disco es un circulo de 120 mm con un agujero de 15.
Un escaneo no viene asi. Viene con el borde de la tapa del escaner, a veces torcido,
a veces con la contratapa entera de 150 mm que hay que partir en tres.

Si uno pega el escaneo tal cual, pasan dos cosas, las dos feas: los lomos de la
contratapa quedan aplastados contra la cara de atras —o sea que el disco tiene dos
franjas raras a los costados que no son nada— y el lomo de la caja, que es lo UNICO
que se ve cuando los discos estan parados en fila, queda vacio.

---------------------------------------------------------------------------
LAS TRES COSAS QUE HACE

1. RECORTAR EL BORDE DEL ESCANER. Se buscan, desde cada lado, las filas y columnas
   que son casi de un solo color y muy distintas del centro. Es la forma barata y
   suficiente: un borde de escaner es uniforme y la obra no lo es.

2. PARTIR LA CONTRATAPA. Si la proporcion dice que el escaneo trae los dos lomos
   (150/118 = 1,27) se corta el 4,33 % de cada lado y el lomo izquierdo se guarda
   aparte. Si dice que no los trae (137/118 = 1,16) se deja entera y se anota que no
   hay lomo, que entonces lo pone el generador de siempre.

   La proporcion es el dato, no una conjetura sobre el escaneo: las dos medidas estan
   normalizadas desde 1982 y la diferencia entre 1,27 y 1,16 es grande comparada con
   lo que varia un recorte.

3. CUADRAR LA TAPA. La tapa es cuadrada; un escaneo casi nunca lo es. Se recorta al
   centro sobre el lado corto, que es lo que hace cualquiera que arma una caja.

Lo que NO hace, y vale decirlo: corregir perspectiva. Los escaneos del archivo salen
de un escaner plano, asi que estan planos; los pocos que son fotos de una caja en
angulo se notan y es mejor descartarlos a mano que enderezarlos a ciegas.
"""
import json
import os
import sys

from PIL import Image, ImageChops, ImageStat

AQUI = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.dirname(AQUI)
ALBUMS = os.path.join(RAIZ, 'public', 'albums')

# medidas reales de una caja de CD, en milimetros
TAPA_MM = 120.0
INLAY_ANCHO_MM = 150.0
INLAY_ALTO_MM = 118.0
LOMO_MM = 6.5

#: a partir de donde se considera que el escaneo trae los dos lomos
CON_LOMOS = (INLAY_ANCHO_MM / INLAY_ALTO_MM + (INLAY_ANCHO_MM - 2 * LOMO_MM) / INLAY_ALTO_MM) / 2

#: y hasta donde. Un inlay con los dos lomos mide 1,271 de ancho sobre alto; con un
#: margen generoso para recortes torcidos, cualquier cosa por encima de 1,45 YA NO ES
#: un inlay: es un desplegable, una doble pagina, o el escaneo de la tapa y la
#: contratapa juntas. Partirle el 4,33 % de cada lado a eso no da un lomo, da una
#: tajada del dibujo.
#:
#: Lo encontre mirando los numeros de los diecinueve: diecisiete caen entre 1,26 y
#: 1,29, y dos se van solos —Tercer Arco en 2,34 y el vivo de John Mayer en 1,52, que
#: es doble—. Sin el tope, esos dos quedaban con un lomo que era un pedazo de la
#: contratapa.
INLAY_MAX = 1.45

#: El lado mas largo de cada imagen, por lugar.
#:
#: No es un numero para todas, porque no todas se miran igual. La tapa y la
#: contratapa se ven a veinte centimetros de la cara cuando agarras el disco, y ahi
#: ocupan unos mil pixeles de alto: mas de 1024 no se llega a ver nunca. El disco se
#: ve a traves del acrilico y girado. El lomo se ve de canto, en una franja de 6,5 mm
#: que en pantalla son cuarenta pixeles de ancho.
#:
#: Y hay un segundo motivo, que es el que fija los numeros: los diecinueve discos se
#: cargan ANTES de entrar, para que agarrar un disco no tenga tiron. Cada megabyte de
#: mas son segundos de espera. Con estos tamanos son unos 400 kB por disco.
LADOS = {'front': 1024, 'back': 1024, 'disc': 800, 'tray': 800, 'spine': 512}
LADO = 1024


def recortar_borde(im, tolerancia=14):
    """Saca el marco uniforme del escaner, si lo hay.

    Mira el color de las cuatro esquinas: si las cuatro coinciden, ese es el fondo del
    escaner y se recorta todo lo que se le parezca. Si no coinciden, el escaneo esta
    al ras y no se toca nada. Preguntar por las cuatro esquinas evita el caso que
    arruina este tipo de recorte: una obra con un borde blanco de diseño, donde el
    "fondo" es parte del disco.
    """
    g = im.convert('RGB')
    w, h = g.size
    esquinas = [g.getpixel(p) for p in ((0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1))]
    base = esquinas[0]
    for e in esquinas[1:]:
        if max(abs(a - b) for a, b in zip(e, base)) > tolerancia:
            return im
    fondo = Image.new('RGB', g.size, base)
    dif = ImageChops.difference(g, fondo).convert('L')
    caja = dif.point(lambda v: 255 if v > tolerancia else 0).getbbox()
    if not caja:
        return im
    # no recortar mas de un 20 % por lado: eso ya no es borde, es un error
    x0, y0, x1, y1 = caja
    if x0 > w * 0.2 or y0 > h * 0.2 or x1 < w * 0.8 or y1 < h * 0.8:
        return im
    return im.crop(caja)


def cuadrar(im):
    """Recorte cuadrado centrado sobre el lado corto."""
    w, h = im.size
    lado = min(w, h)
    return im.crop(((w - lado) // 2, (h - lado) // 2, (w - lado) // 2 + lado, (h - lado) // 2 + lado))


def achicar(im, lado=LADO):
    w, h = im.size
    if max(w, h) <= lado:
        return im
    k = lado / float(max(w, h))
    return im.resize((max(1, int(w * k)), max(1, int(h * k))), Image.LANCZOS)


def guardar(im, ruta):
    im.convert('RGB').save(ruta, quality=90, optimize=True)
    return os.path.basename(ruta)


def tiene_marca_de_agua(im):
    """Descarta escaneos con una marca de agua grande y pareja en el centro.

    No hay forma barata de detectar una marca de agua de verdad. Lo que si se puede
    detectar es el caso que importa: una franja central con MUY poca variacion
    encima de una imagen que si la tiene, que es como se ve un logo semitransparente
    estirado sobre la obra. Es una red gruesa a proposito: preferimos dejar pasar una
    marca chica antes que tirar una tapa buena.
    """
    g = im.convert('L')
    w, h = g.size
    centro = g.crop((int(w * 0.25), int(h * 0.42), int(w * 0.75), int(h * 0.58)))
    todo = ImageStat.Stat(g).stddev[0]
    med = ImageStat.Stat(centro).stddev[0]
    return todo > 40 and med < todo * 0.18


def paleta_de(im):
    """Tres colores sacados de la tapa de verdad: fondo, tinta y acento.

    Para que sirve: si una edicion no tiene escaneado el LOMO —pasa seguido, es la
    parte que menos gente escanea— el lomo lo dibuja el generador de siempre, con el
    titulo y el artista escritos. Ese generador necesita una paleta, y si se le da una
    inventada el disco queda con un lomo de colores que no tienen nada que ver con su
    tapa. En una fila donde los discos se eligen por el lomo, eso es peor que no tener
    el escaneo: es informacion falsa.

    Sacandola de la tapa, el lomo generado se lee como parte del mismo disco.

    El metodo es tosco y alcanza: se reduce la tapa a ocho colores, se toma el mas
    frecuente como fondo, el mas lejano a ese como tinta, y el mas saturado de los que
    quedan como acento.
    """
    chica = im.convert('RGB').resize((64, 64), Image.LANCZOS)
    q = chica.quantize(colors=8, method=Image.MEDIANCUT)
    pal = q.getpalette()[: 8 * 3]
    colores = [tuple(pal[i * 3 : i * 3 + 3]) for i in range(8)]
    cuenta = q.getcolors() or []
    cuenta.sort(reverse=True)
    orden = [colores[i] for _, i in cuenta if i < len(colores)]
    if not orden:
        return None
    fondo = orden[0]

    def dist(c):
        return sum((a - b) ** 2 for a, b in zip(c, fondo))

    tinta = max(orden, key=dist)

    def sat(c):
        return max(c) - min(c)

    resto = [c for c in orden if c != fondo and c != tinta] or [tinta]
    acento = max(resto, key=sat)
    return ['#%02x%02x%02x' % c for c in (fondo, tinta, acento)]


def preparar(slug):
    dir_ = os.path.join(ALBUMS, slug)
    if not os.path.isdir(dir_):
        return {'error': 'sin carpeta'}
    hecho = {}
    notas = []
    paleta = None

    # ---- tapa
    crudo = os.path.join(dir_, 'crudo-front.jpg')
    if os.path.exists(crudo):
        im = recortar_borde(Image.open(crudo))
        if tiene_marca_de_agua(im):
            notas.append('front: parece tener marca de agua, descartada')
        else:
            tapa = achicar(cuadrar(im), LADOS['front'])
            hecho['front'] = guardar(tapa, os.path.join(dir_, 'front.jpg'))
            paleta = paleta_de(tapa)
    else:
        notas.append('front: no se bajo')

    # ---- contratapa y lomo
    crudo = os.path.join(dir_, 'crudo-back.jpg')
    if os.path.exists(crudo):
        im = recortar_borde(Image.open(crudo))
        w, h = im.size
        prop = w / float(h)
        if CON_LOMOS <= prop <= INLAY_MAX:
            corte = int(round(w * (LOMO_MM / INLAY_ANCHO_MM)))
            lomo = im.crop((0, 0, corte, h))
            centro = im.crop((corte, 0, w - corte, h))
            hecho['spine'] = guardar(achicar(lomo, LADOS['spine']), os.path.join(dir_, 'spine.jpg'))
            hecho['back'] = guardar(achicar(centro, LADOS['back']), os.path.join(dir_, 'back.jpg'))
            notas.append('back: proporcion %.3f, trae los dos lomos' % prop)
        elif prop <= INLAY_MAX:
            hecho['back'] = guardar(achicar(im, LADOS['back']), os.path.join(dir_, 'back.jpg'))
            notas.append(
                'back: proporcion %.3f, no trae los dos lomos; el lomo lo pone el '
                'generador con los colores de la tapa' % prop
            )
        else:
            # Un escaneo de 2,3 de ancho sobre alto NO es una contratapa: es un
            # desplegable, o la tapa y la contratapa juntas en una sola pasada del
            # escaner. Estirarlo sobre el plano de atras, que tiene proporcion 1,09,
            # lo deja al doble de ancho: las letras quedan aplastadas y se lee a error.
            #
            # Recortarle "la mitad de la derecha" seria adivinar, y adivinar mal una
            # vez de cada dos. Preferimos no usarlo y que la contratapa la dibuje el
            # generador, que al menos dice la verdad: titulo, artista y temas.
            notas.append(
                'back: proporcion %.3f, demasiado ancho para ser un inlay (es un '
                'desplegable o dos caras juntas); se descarta y la dibuja el generador'
                % prop
            )
    else:
        notas.append('back: no se bajo')

    # ---- el disco
    crudo = os.path.join(dir_, 'crudo-disc.jpg')
    if os.path.exists(crudo):
        im = recortar_borde(Image.open(crudo))
        hecho['disc'] = guardar(achicar(cuadrar(im), LADOS['disc']), os.path.join(dir_, 'disc.jpg'))
    else:
        notas.append('disc: no se bajo')

    # ---- la bandeja
    crudo = os.path.join(dir_, 'crudo-tray.jpg')
    if os.path.exists(crudo):
        im = recortar_borde(Image.open(crudo))
        hecho['tray'] = guardar(achicar(im, LADOS['tray']), os.path.join(dir_, 'tray.jpg'))
    else:
        notas.append('tray: no se bajo')

    # Lo que no se volvio a generar, se borra.
    #
    # Si una edicion nueva no trae bandeja y la anterior si, el tray.jpg viejo se
    # quedaba en la carpeta. No entra en albums.json —el informe se arma de cero cada
    # vez— asi que no se ve, pero queda ahi: una imagen de OTRA edicion mezclada con
    # las de esta, esperando a que alguien la use por error.
    for salida in ('front', 'back', 'spine', 'disc', 'tray'):
        if salida not in hecho:
            viejo = os.path.join(dir_, salida + '.jpg')
            if os.path.exists(viejo):
                os.remove(viejo)
                notas.append('%s: habia uno de la edicion anterior, borrado' % salida)

    return {'art': hecho, 'palette': paleta, 'notas': notas}


def main():
    solo = [a for a in sys.argv[1:] if not a.startswith('-')]
    slugs = solo or sorted(
        d for d in os.listdir(ALBUMS) if os.path.isdir(os.path.join(ALBUMS, d))
    )
    # El informe se ACUMULA, no se reemplaza.
    #
    # Corriendo el script con un slug suelto —para reprobar un recorte— el informe
    # quedaba con ese disco solo y los otros dieciocho desaparecian. El paso
    # siguiente (`discos-armar.mjs`) los daba entonces por "sin tapa preparada" y los
    # dejaba a todos afuera. Un archivo de salida que se vacia segun como lo
    # llamaste es una trampa.
    ruta_informe = os.path.join(AQUI, 'discos-preparados.json')
    informe = {}
    if os.path.exists(ruta_informe):
        with open(ruta_informe) as f:
            try:
                informe = json.load(f)
            except ValueError:
                informe = {}
    for slug in slugs:
        informe[slug] = preparar(slug)
        print('== %s' % slug)
        for k, v in informe[slug].get('art', {}).items():
            print('   %-6s %s' % (k, v))
        for n in informe[slug].get('notas', []):
            print('   . %s' % n)
    with open(ruta_informe, 'w') as f:
        json.dump(informe, f, indent=2)


if __name__ == '__main__':
    main()
