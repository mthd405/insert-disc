"""
Dónde está la radio ORIGINAL del modelo.

    blender -b -P blender/medir_radio.py

Por qué hace falta medirla. El equipo que se dibuja en la escena está puesto en
(0.15, 0.502, -0.341) y el documento dice que está corrido: tiene que ir exactamente
donde está la radio del modelo, que es la que Santi marcó en celeste en
`docs/capturas/03-radio-a-reemplazar.png` — a la derecha de las rejillas centrales y
debajo de los tres relojes. Poner "más o menos ahí" es lo que lo dejó corrido la
primera vez.

El modelo viene como una sola malla, así que la radio no es un objeto con nombre: es
un puñado de las 4.660 islas de geometría sueltas que caen en ese lugar. Lo que hace
este script es separar las islas, quedarse con las que están en la zona central del
tablero, y agruparlas por cercanía en X. El grupo ancho y bajo que queda a la derecha
del centro es la radio, y su caja es el volumen donde tiene que encastrar la nueva.
"""
import os
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, 'lib'))

import car_interior as CI   # noqa: E402
import cycles_cabina as CC  # noqa: E402
import mathutils           # noqa: E402

# La zona central del tablero, generosa. El criterio para los límites:
#   X   desde el eje del auto hasta el borde de la guantera
#   Y   entre la rodilla y el tope del tablero (que está en 0.632)
#   Z   la cara del tablero que mira al conductor
ZONA = {'x': (-0.12, 0.45), 'y': (0.38, 0.64), 'z': (-0.80, -0.26)}


# -------------------------------------------------------------- por la imagen
#
# El agrupado por cercania no alcanza: las 811 islas de la zona central estan todas
# pegadas entre si, asi que cualquier criterio de distancia las junta en dos bloques.
# El camino que si funciona es al reves — partir de la IMAGEN, que es donde la radio
# se ve, y preguntarle a la geometria que hay detras de esos pixeles.
#
# Se usa el render R0 porque su camara esta definida exactamente en cycles_cabina.py:
# misma posicion, mismo lente, misma resolucion. Asi un rectangulo de pixeles se
# convierte en un rectangulo de rayos sin tener que adivinar nada.

# El rectangulo de la radio, leido sobre docs/capturas/R0-cycles-cabina.png (1280x800)
CAJA_PX = (947, 444, 1120, 490)

#
# EL RESULTADO DE LA MEDICION, para que lo use quien lo necesite.
#
# Esta escrito aca y no copiado a mano en cada lado porque ya paso una vez que la
# posicion de la radio viviera en dos archivos y se desincronizara. Lo devolvio
# por_la_imagen() tirando nueve rayos por el rectangulo de pixeles de arriba.
#
# (minimo, maximo) por eje, en metros y en coordenadas de la escena web.
VOLUMEN = {
    'x': (-0.0093, 0.1922),
    'y': (0.4404, 0.4946),
    'z': (-0.4354, -0.4278),
}
RES = (1280, 800)


def rayo(cam, px, py):
    """Direccion de mundo del rayo que sale por ese pixel."""
    ndc_x = (px + 0.5) / RES[0] * 2.0 - 1.0
    ndc_y = 1.0 - (py + 0.5) / RES[1] * 2.0
    # sensor_fit vertical con alto 24 mm, que es como esta armada la camara
    th = (24.0 / 2.0) / CC.CAM_LENS
    d = mathutils.Vector((ndc_x * th * (RES[0] / RES[1]), ndc_y * th, -1.0))
    return (cam.matrix_world.to_3x3() @ d).normalized()


def por_la_imagen():
    """
    De la imagen a la geometria: se tiran rayos por los pixeles de la radio.

    Hay que armar la escena EXACTAMENTE como la del render, no alcanza con cargar el
    modelo. Si los asientos estan puestos, los rayos pegan en el respaldo del asiento
    del conductor —que esta a 37 cm de la camara, con el ojo practicamente adentro— y
    devuelven un punto que no tiene nada que ver con el tablero. En el render esa zona
    no se dibuja, asi que aca tampoco tiene que estar.
    """
    body, _, _ = CI.load(None)
    partes = CI.separate_parts(body)
    zonas = CI.group_by_zone(partes)
    for z in CC.OCULTAS:
        if z in zonas:
            bpy.data.objects.remove(zonas[z], do_unlink=True)
    cam = CC.montar_camara()
    dg = bpy.context.evaluated_depsgraph_get()
    bpy.context.view_layer.update()

    x0, y0, x1, y1 = CAJA_PX
    puntos = []
    for py in (y0, (y0 + y1) // 2, y1):
        for px in (x0, (x0 + x1) // 2, x1):
            d = rayo(cam, px, py)
            ok, loc, _, _, _, _ = bpy.context.scene.ray_cast(dg, cam.location, d)
            if ok:
                puntos.append((px, py, loc.copy()))
                print('  pixel (%4d,%4d) -> (%7.4f, %7.4f, %7.4f)  a %.3f m'
                      % (px, py, loc.x, loc.y, loc.z, (loc - cam.location).length))
            else:
                print('  pixel (%4d,%4d) -> no pega en nada' % (px, py))

    if not puntos:
        print('ningun rayo pego: revisar la caja de pixeles')
        return
    xs = [p[2].x for p in puntos]
    ys = [p[2].y for p in puntos]
    zs = [p[2].z for p in puntos]
    print()
    print('LA RADIO DEL MODELO, en coordenadas de la escena web:')
    print('  X  %7.4f .. %7.4f   ancho %.4f' % (min(xs), max(xs), max(xs) - min(xs)))
    print('  Y  %7.4f .. %7.4f   alto  %.4f' % (min(ys), max(ys), max(ys) - min(ys)))
    print('  Z  %7.4f .. %7.4f   fondo %.4f' % (min(zs), max(zs), max(zs) - min(zs)))
    print('  centro (%.4f, %.4f, %.4f)'
          % ((min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, (min(zs) + max(zs)) / 2))


def main():
    if '--imagen' in sys.argv or True:
        por_la_imagen()
        return
    body, _, _ = CI.load(None)
    partes = CI.separate_parts(body)
    print('%d islas sueltas' % len(partes))

    dentro = []
    for p in partes:
        (x0, x1), (y0, y1), (z0, z1) = CI.bbox(p)
        cx, cy, cz = (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2
        if not (ZONA['x'][0] <= cx <= ZONA['x'][1]):
            continue
        if not (ZONA['y'][0] <= cy <= ZONA['y'][1]):
            continue
        if not (ZONA['z'][0] <= cz <= ZONA['z'][1]):
            continue
        dentro.append((cx, cy, cz, x0, x1, y0, y1, z0, z1, len(p.data.polygons)))

    print('%d islas en la zona central del tablero' % len(dentro))
    dentro.sort(key=lambda d: d[0])

    # agrupar por cercanía en X: las piezas de un mismo aparato están pegadas
    grupos = []
    for d in dentro:
        if grupos and d[0] - grupos[-1][-1][0] < 0.035:
            grupos[-1].append(d)
        else:
            grupos.append([d])

    print()
    print('%-4s %-28s %-24s %-22s %6s %5s' %
          ('n', 'X', 'Y', 'Z', 'caras', 'islas'))
    for i, g in enumerate(grupos):
        x0 = min(d[3] for d in g); x1 = max(d[4] for d in g)
        y0 = min(d[5] for d in g); y1 = max(d[6] for d in g)
        z0 = min(d[7] for d in g); z1 = max(d[8] for d in g)
        caras = sum(d[9] for d in g)
        print('%-4d %7.3f..%7.3f (%5.3f)  %6.3f..%6.3f (%5.3f)  %6.3f..%6.3f (%5.3f) %6d %5d'
              % (i, x0, x1, x1 - x0, y0, y1, y1 - y0, z0, z1, z1 - z0, caras, len(g)))

    print()
    print('La radio es el grupo ANCHO y BAJO (mas de 12 cm en X, menos de 7 en Y)')
    print('que queda a la DERECHA del centro, o sea con X positivo.')
    for i, g in enumerate(grupos):
        x0 = min(d[3] for d in g); x1 = max(d[4] for d in g)
        y0 = min(d[5] for d in g); y1 = max(d[6] for d in g)
        z0 = min(d[7] for d in g); z1 = max(d[8] for d in g)
        if x1 - x0 > 0.12 and y1 - y0 < 0.075 and (x0 + x1) / 2 > 0.0:
            print('  -> candidato: grupo %d' % i)
            print('     centro  (%.4f, %.4f, %.4f)' % ((x0+x1)/2, (y0+y1)/2, (z0+z1)/2))
            print('     tamano  %.4f x %.4f x %.4f' % (x1-x0, y1-y0, z1-z0))
            print('     cara al conductor en Z = %.4f' % z1)


if __name__ == '__main__':
    main()
