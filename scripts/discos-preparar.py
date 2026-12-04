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

#: el lado mas largo que se guarda. 1400 px sobre una tapa de 120 mm son 296 ppp, que
#: es mas de lo que se llega a ver nunca: la caja en la mano ocupa 1200 px de alto.
LADO = 1400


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


def preparar(slug):
    dir_ = os.path.join(ALBUMS, slug)
    if not os.path.isdir(dir_):
        return {'error': 'sin carpeta'}
    hecho = {}
    notas = []

    # ---- tapa
    crudo = os.path.join(dir_, 'crudo-front.jpg')
    if os.path.exists(crudo):
        im = recortar_borde(Image.open(crudo))
        if tiene_marca_de_agua(im):
            notas.append('front: parece tener marca de agua, descartada')
        else:
            hecho['front'] = guardar(achicar(cuadrar(im)), os.path.join(dir_, 'front.jpg'))
    else:
        notas.append('front: no se bajo')

    # ---- contratapa y lomo
    crudo = os.path.join(dir_, 'crudo-back.jpg')
    if os.path.exists(crudo):
        im = recortar_borde(Image.open(crudo))
        w, h = im.size
        prop = w / float(h)
        if prop >= CON_LOMOS:
            corte = int(round(w * (LOMO_MM / INLAY_ANCHO_MM)))
            lomo = im.crop((0, 0, corte, h))
            centro = im.crop((corte, 0, w - corte, h))
            hecho['spine'] = guardar(achicar(lomo, 900), os.path.join(dir_, 'spine.jpg'))
            hecho['back'] = guardar(achicar(centro), os.path.join(dir_, 'back.jpg'))
            notas.append('back: proporcion %.3f, trae los dos lomos' % prop)
        else:
            hecho['back'] = guardar(achicar(im), os.path.join(dir_, 'back.jpg'))
            notas.append('back: proporcion %.3f, sin lomos (el lomo lo pone el generador)' % prop)
    else:
        notas.append('back: no se bajo')

    # ---- el disco
    crudo = os.path.join(dir_, 'crudo-disc.jpg')
    if os.path.exists(crudo):
        im = recortar_borde(Image.open(crudo))
        hecho['disc'] = guardar(achicar(cuadrar(im), 1000), os.path.join(dir_, 'disc.jpg'))
    else:
        notas.append('disc: no se bajo')

    # ---- la bandeja
    crudo = os.path.join(dir_, 'crudo-tray.jpg')
    if os.path.exists(crudo):
        im = recortar_borde(Image.open(crudo))
        hecho['tray'] = guardar(achicar(im), os.path.join(dir_, 'tray.jpg'))
    else:
        notas.append('tray: no se bajo')

    return {'art': hecho, 'notas': notas}


def main():
    solo = [a for a in sys.argv[1:] if not a.startswith('-')]
    slugs = solo or sorted(
        d for d in os.listdir(ALBUMS) if os.path.isdir(os.path.join(ALBUMS, d))
    )
    informe = {}
    for slug in slugs:
        informe[slug] = preparar(slug)
        print('== %s' % slug)
        for k, v in informe[slug].get('art', {}).items():
            print('   %-6s %s' % (k, v))
        for n in informe[slug].get('notas', []):
            print('   . %s' % n)
    with open(os.path.join(AQUI, 'discos-preparados.json'), 'w') as f:
        json.dump(informe, f, indent=2)


if __name__ == '__main__':
    main()
