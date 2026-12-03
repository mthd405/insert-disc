"""
El interior del auto: importar, encuadrar y separar por zonas.

Creditos: "Car interior" de Gerhald, CC BY 4.0. Ver CREDITS.md.

Fuente: el glTF que exporta Sketchfab (public/models/source/gltf/scene.gltf). El FBX
original es version 6100, de 2009, y Blender lo rechaza antes de mirarlo; queda
lib/fbx6100.py, escrito para este proyecto, que lo lee igual. Sirvio para verificar
que el glTF trae la malla completa: 20.954 triangulos por los dos caminos.

Tres cosas hay que arreglarle al modelo antes de poder usarlo:

1. ESTA INFLADO. Viene a 5.2 x 4.4 x 2.5 m, que no es un auto. Se escala midiendo
   contra algo conocido: el ancho entre los dos paneles de puerta.
2. TIENE OTROS EJES. El auto apunta a -X y el ancho va en Y. La escena web usa el
   auto mirando a -Z, el ancho en X y la altura en Y.
3. ES UNA SOLA MALLA de 18.595 triangulos, asi que no se le puede dar un material al
   tablero y otro a los asientos. Se separa por partes sueltas y se agrupa por zona.

Modos:
    --inspect            medidas y vistas en orbita
    --preview ruta.png   render clay desde el ojo del conductor, lente de 35 mm
    --scale 0.43         fuerza una escala en vez de la calculada
"""

import math
import os
import sys

import bpy
import mathutils

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, 'lib'))
import common as C  # noqa: E402

ROOT = os.path.dirname(HERE)
SRC = os.path.join(ROOT, 'public', 'models', 'source', 'gltf', 'scene.gltf')

# ---------------------------------------------------------------- la cabina web
# Cotas de la escena, en metros. El auto mira a -Z, +X es la derecha del conductor,
# Y=0 es el piso. Son las mismas que usa DriverCamera.tsx.
EYE = (-0.36, 1.12, 0.17)
LOOK = (-0.30, 0.94, -3.0)
LENS_MM = 35.0

# Ancho interior entre las caras internas de los dos paneles de puerta, en metros.
# Es la medida mas confiable para escalar: el modelo no trae unidades que signifiquen
# nada, y el bbox entero no sirve porque incluye zocalos y chapa de afuera (daba 1.90).
CABIN_WIDTH = 1.45
# Separacion de esas dos caras en unidades del modelo. NO es una estimacion: sale de
# separar por partes sueltas, quedarse con los dos paneles grandes y alargados de los
# costados (576 y 491 triangulos, 1.24 m de largo) y medir su cara interior.
DOOR_SPAN_MODEL = 3.775

# Donde tiene que quedar el centro del volante en la escena.
WHEEL_AT = (-0.38, 0.76, -0.26)


def basis_matrix():
    """
    Permutacion de ejes, sin espejo.

    El modelo tiene el auto a lo largo de X apuntando a -X, el ancho en Y y la altura
    en Z. La escena lo quiere apuntando a -Z, el ancho en X y la altura en Y. O sea
    (x, y, z) pasa a (y, z, x). Se escribe como matriz en vez de encadenar rotaciones
    de Euler y marearse con los signos.

    NO lleva espejo, y conviene dejar escrito por que, porque es contraintuitivo: el
    modelo es un Jaguar y uno asume volante a la derecha, como todo auto ingles. Pero
    no lo es. Con el auto mirando a -X y el arriba en +Z, la derecha del conductor cae
    en +Y (derecha = adelante x arriba), y el volante esta en Y = -0.93. O sea a la
    IZQUIERDA. La camara que posiciono el cliente en CAR_MODEL_SANTI.blend esta en
    Y = -0.89, del mismo lado, y lo confirma.

    El determinante es +1: es un giro, no un espejo, asi que las normales quedan como
    estan.
    """
    return mathutils.Matrix((
        (0, 1, 0, 0),
        (0, 0, 1, 0),
        (1, 0, 0, 0),
        (0, 0, 0, 1),
    ))


# ------------------------------------------------------- la camara del cliente
#
# Posicion exacta que dejo Santi en CAR_MODEL_SANTI.blend, en coordenadas DEL MODELO
# (sin escalar ni reorientar). Se guarda asi, cruda, y se la pasa por la misma cadena
# de transformacion que al auto: si manana cambia la escala, la camara lo sigue sola.
CAM_MODEL = {
    'loc': (1.8636, -0.8947, 2.0052),
    'rot_deg': (80.139, 0.0, 90.0),
    'lens': 35.0,
    'clip_start': 1.44,
}

MODEL_TO_SCENE = None
MODEL_SCALE = 1.0


def client_camera():
    """
    La camara del cliente, en el espacio de la escena.

    La posicion se transforma con la matriz completa. La ORIENTACION no: se sacan los
    vectores adelante y arriba de su rotacion de Euler y se transforman solo con el
    giro, sin escala ni traslacion. Pasar una direccion por una matriz que incluye
    traslacion la convierte en un punto y deja de ser una direccion.
    """
    R = mathutils.Euler([math.radians(a) for a in CAM_MODEL['rot_deg']], 'XYZ').to_matrix()
    B = basis_matrix().to_3x3()
    fwd = (B @ (R @ mathutils.Vector((0, 0, -1)))).normalized()
    up = (B @ (R @ mathutils.Vector((0, 1, 0)))).normalized()
    loc = MODEL_TO_SCENE @ mathutils.Vector(CAM_MODEL['loc'])
    clip = CAM_MODEL['clip_start'] * MODEL_SCALE
    return loc, loc + fwd, up, clip


def bbox(obs):
    """
    Caja contenedora medida sobre los VERTICES, no sobre ob.bound_box.

    bound_box esta cacheado y no se entera de un mesh.transform() hasta que Blender
    refresca la dependencia. Leerlo despues de transformar devuelve las coordenadas
    viejas y uno termina persiguiendo un fantasma: la geometria ya se movio y los
    numeros dicen que no.
    """
    xs, ys, zs = [], [], []
    for ob in (obs if isinstance(obs, (list, tuple)) else [obs]):
        mw = ob.matrix_world
        for v in ob.data.vertices:
            p = mw @ v.co
            xs.append(p.x)
            ys.append(p.y)
            zs.append(p.z)
    return (min(xs), max(xs)), (min(ys), max(ys)), (min(zs), max(zs))


def load(scale=None):
    """Importa el glTF y lo deja en el espacio y la escala de la escena web."""
    C.reset_scene()
    bpy.context.scene.unit_settings.scale_length = 1.0
    bpy.ops.import_scene.gltf(filepath=SRC)

    meshes = [o for o in bpy.data.objects if o.type == 'MESH']

    # La matriz de mundo se guarda ANTES de despadrar. Sketchfab cuelga la malla de
    # una cadena de vacios con escala 0.01, y la malla lleva un 100 adentro para
    # compensar: soltarla del padre sin quedarse con la matriz la deja cien veces
    # mas grande.
    world = {o.name: o.matrix_world.copy() for o in meshes}
    for o in meshes:
        o.parent = None
    for o in [o for o in bpy.data.objects if o.type == 'EMPTY']:
        bpy.data.objects.remove(o, do_unlink=True)

    s = scale if scale else CABIN_WIDTH / DOOR_SPAN_MODEL
    M = basis_matrix() @ mathutils.Matrix.Scale(s, 4)

    for o in meshes:
        o.data.transform(M @ world[o.name])
        o.matrix_world = mathutils.Matrix.Identity(4)

    body = next((o for o in meshes if o.name.startswith('XJ220')), None)
    wheel = next((o for o in meshes if o.name.startswith('weel')), None)

    # Anclaje: el piso a Y=0 y el centro del volante donde lo espera la escena.
    # El volante es la mejor referencia que hay, porque la camara esta definida en
    # relacion a el: lo que importa no es donde cae el auto sino donde cae el ojo
    # del conductor respecto del volante.
    (_, _), (fy0, _), (_, _) = bbox(meshes)
    dy = -fy0
    if wheel:
        (wx0, wx1), (_, _), (wz0, wz1) = bbox(wheel)
        dx = WHEEL_AT[0] - (wx0 + wx1) / 2
        dz = WHEEL_AT[2] - (wz0 + wz1) / 2
    else:
        dx = dz = 0.0

    T = mathutils.Matrix.Translation((dx, dy, dz))
    for o in meshes:
        o.data.transform(T)

    # la cadena completa del modelo a la escena, para poder traer la camara
    # y cualquier otro objeto del .blend del cliente por el mismo camino
    global MODEL_TO_SCENE, MODEL_SCALE
    MODEL_TO_SCENE = T @ M
    MODEL_SCALE = s

    print('escala aplicada: %.4f' % s)
    for o in meshes:
        (x0, x1), (y0, y1), (z0, z1) = bbox(o)
        print('  %-20s X %6.2f..%6.2f  Y %6.2f..%6.2f  Z %6.2f..%6.2f  (%.2f x %.2f x %.2f)'
              % (o.name, x0, x1, y0, y1, z0, z1, x1 - x0, y1 - y0, z1 - z0))
    return body, wheel, meshes


def separate_parts(body):
    """
    Parte la malla unica en sus pedazos sueltos.

    El modelo trae todo el interior como un solo objeto, asi que no hay forma de
    darle un material al tablero y otro a los asientos. Pero son pedazos SUELTOS:
    islas de geometria que no comparten un solo vertice. Separarlas las convierte en
    objetos independientes sin cortar nada.
    """
    C.activate(body)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.separate(type='LOOSE')
    bpy.ops.object.mode_set(mode='OBJECT')
    return [o for o in bpy.context.selected_objects if o.type == 'MESH']


# Cuanto mas arriba que el centro del volante van los ojos, y cuanto mas atras.
#
# En un auto comun son unos 36 cm, pero este es un deportivo con el asiento muy
# reclinado y el techo a 95 cm del piso: el conductor va casi acostado y mira el
# camino POR ENCIMA del volante, no desde arriba. Los valores salen de igualar el
# encuadre que pidio el cliente: volante centrado y un poco abajo, tablero cruzando
# el medio, parabrisas ocupando el tercio de arriba.
EYE_OVER_WHEEL = 0.16
EYE_BEHIND_WHEEL = 0.92


ZONES = ('techo', 'piso', 'puertas', 'tablero', 'consola', 'asientos', 'pilares', 'resto')


def zone_of(x0, x1, y0, y1, z0, z1):
    """
    A que zona pertenece una pieza, por donde esta.

    Separar por partes sueltas da 4.660 pedazos: no son piezas de diseno, son islas
    de geometria. Nombrarlas una por una no tiene sentido, pero agruparlas por donde
    estan en la cabina si: alcanza para darle un material a cada zona, que es lo que
    hace falta, y de paso baja de 4.660 objetos a ocho.
    """
    cx, cy, cz = (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2
    if cy > 0.78:
        return 'techo'
    if cy < 0.12:
        return 'piso'
    if abs(cx) > 0.55:
        return 'puertas'
    # el tablero y la capota del instrumental: adelante y por encima de las rodillas
    if cz < -0.38 and cy > 0.30:
        return 'tablero'
    # el tunel central, entre los dos asientos y por debajo del codo
    if abs(cx) < 0.24 and cy < 0.58:
        return 'consola'
    if cz > -0.30:
        return 'asientos'
    if cy > 0.60:
        return 'pilares'
    return 'resto'


def group_by_zone(parts):
    """Junta las piezas sueltas en un objeto por zona."""
    buckets = {z: [] for z in ZONES}
    for p in parts:
        (x0, x1), (y0, y1), (z0, z1) = bbox(p)
        buckets[zone_of(x0, x1, y0, y1, z0, z1)].append(p)

    out = {}
    for z, items in buckets.items():
        if not items:
            continue
        tris = sum(len(o.data.polygons) for o in items)
        ob = C.join(items, 'zona_' + z) if len(items) > 1 else items[0]
        ob.name = 'zona_' + z
        out[z] = ob
        print('  zona %-10s %5d piezas  %6d tris' % (z, len(items), tris))
    return out


def driver_preview(path, wheel, eye_y=None, pitch=0.0, lens=None):
    """
    Render clay desde el ojo del conductor, con el mismo lente que la escena web.

    La altura del ojo NO es la de la escena vieja. Aquella estaba calculada para un
    auto de gama media de los 90, con el techo a 1.35 m. Este modelo es un deportivo:
    el techo esta a 1.06 m y a 1.12 la camara quedaba literalmente afuera del auto,
    mirando la chapa desde arriba. La altura se deduce del propio modelo, midiendo
    desde el centro del volante.
    """
    (wx0, wx1), (wy0, wy1), (wz0, wz1) = bbox(wheel)
    wcx, wcy, wcz = (wx0 + wx1) / 2, (wy0 + wy1) / 2, (wz0 + wz1) / 2
    if eye_y is None:
        eye_y = wcy + EYE_OVER_WHEEL
    # el ojo se ubica RESPECTO DEL VOLANTE, no en coordenadas absolutas: asi el
    # encuadre sobrevive a cualquier cambio de escala del modelo
    side = -1.0 if C.arg('front') else 1.0
    eye = (wcx, eye_y, wcz + EYE_BEHIND_WHEEL * side)
    look = (wcx, eye_y - 0.06 + pitch, wcz - 3.0 * side)
    print('ojo en Y = %.3f' % eye_y)
    C.render_clay(path, cam_loc=eye, cam_look=look, lens=lens or LENS_MM,
                  res=(1100, 760), light_at=2.6, exposure=-0.6, clip_start=float(C.arg("clip", "0.45")))


def main():
    args = C.argv_after_dashdash()
    scale = float(C.arg('scale')) if C.arg('scale') else None
    body, wheel, meshes = load(scale)

    if '--inspect' in args:
        shots = C.arg('shots', 'C:/temp/int')
        (x0, x1), (y0, y1), (z0, z1) = bbox(meshes)
        cx, cy, cz = (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2
        R = max(x1 - x0, z1 - z0) * 1.1
        for label, loc in (
            ('arriba', (cx, cy + R, cz)),
            ('desde_atras', (cx, cy + R * 0.25, cz + R * 0.75)),
            ('desde_el_lado', (cx + R * 0.85, cy + R * 0.22, cz)),
        ):
            C.render_clay('%s-%s.png' % (shots, label), cam_loc=loc, cam_look=(cx, cy, cz),
                          lens=40, light_at=R, exposure=-1.4)
            print('vista', label)
        return

    out = C.arg('out')
    if out:
        parts = separate_parts(body)
        print('%d partes sueltas -> zonas:' % len(parts))
        zones = group_by_zone(parts)
        well, lid = build_console()

        objs = list(zones.values()) + [wheel, well, lid]
        for o in objs:
            # un material con nombre por pieza: el glTF se lo lleva como slot y del
            # otro lado React arma el material de verdad. Blender aporta la forma.
            C.assign(o, C.material('m_' + o.name, roughness=0.7))
            try:
                o.data.calc_loop_triangles()
            except Exception:
                pass
        total = sum(len(o.data.loop_triangles) for o in objs if o.type == 'MESH')
        print('exportando %d objetos, %d tris' % (len(objs), total))
        C.export_gltf(objs, out, scale=1.0)
        return

    preview = C.arg('preview')
    if preview:
        if '--santi' in args:
            loc, look, up, clip = client_camera()
            print('camara del cliente -> escena')
            print('  posicion (%.4f, %.4f, %.4f)' % (loc.x, loc.y, loc.z))
            print('  mira a   (%.4f, %.4f, %.4f)' % (look.x, look.y, look.z))
            print('  arriba   (%.3f, %.3f, %.3f)   clip %.3f m' % (up.x, up.y, up.z, clip))
            parts = separate_parts(body)
            group_by_zone(parts)
            C.render_clay(preview, cam_loc=tuple(loc), cam_look=tuple(look),
                          lens=CAM_MODEL['lens'], res=(1280, 800),
                          light_at=2.6, exposure=-0.6, clip_start=clip, up=up)
            return
        if '--raw' not in args:
            parts = separate_parts(body)
            print('%d partes sueltas -> zonas:' % len(parts))
            group_by_zone(parts)
        ey = float(C.arg('eye')) if C.arg('eye') else None
        driver_preview(preview, wheel, eye_y=ey, pitch=float(C.arg('pitch', '0')),
                       lens=float(C.arg('lens')) if C.arg('lens') else None)
        return




# ------------------------------------------------------------------ la consola
#
# El compartimento de CDs. Posicion tomada de la pieza que modelo el cliente en
# CAR_MODEL_SANTI.blend; el ancho sale del documento: 15 cm.
#
# Por que 15 y no los 9.9 que tenia su pieza: los CDs van con el LOMO HACIA ARRIBA,
# para leerlos de arriba abajo. El lomo de una caja es la cara de 10 x 125 mm, asi
# que para que esa cara mire al techo la caja tiene que estar parada sobre su canto
# largo: 125 mm en horizontal y 142 mm en vertical, hundidos. Hacen falta 125 mm de
# luz mas tolerancia. Con 9.9 cm no entraba una caja a escala real, y una caja de CD
# mas chica que una caja de CD se nota al instante cuando la tenes en la mano.
CONSOLE = {
    'cx': -0.022,          # centro en X, el del cliente
    'top': 0.378,          # altura de la boca del hueco
    'z0': -0.012,          # extremo delantero
    'z1': 0.186,           # extremo trasero (ahi va la bisagra)
    'inner_w': 0.150,      # 15 cm de ancho, lo que pide el documento
    'depth': 0.128,        # hondo: la caja asoma solo 18 mm
    'wall': 0.009,
}


def build_console():
    """
    El hueco de los CDs y su tapa apoyabrazos.

    Se modela por script y no se reusa la malla del cliente por dos razones: su pieza
    es un bloque de 76 triangulos sin biselar y con el origen enredado en la cadena de
    vacios que deja Sketchfab, y ademas hay que ensancharla. Lo que se conserva es lo
    que importa: donde esta.

    La tapa sale como objeto aparte con el origen EXACTAMENTE sobre la bisagra, que es
    lo unico que permite abrirla del otro lado con una sola rotacion.
    """
    K = CONSOLE
    w = K['inner_w'] + K['wall'] * 2
    length = K['z1'] - K['z0']
    cz = (K['z0'] + K['z1']) / 2
    depth = K['depth']

    # el cajon: una caja a la que se le vacia el interior por arriba
    well = C.box('consola_hueco', (w, depth + K['wall'], length + K['wall'] * 2),
                 (K['cx'], K['top'] - (depth + K['wall']) / 2, cz))
    cav = C.box('cav', (K['inner_w'], depth, length),
                (K['cx'], K['top'] - depth / 2 + 0.02, cz))
    C.boolean(well, cav)
    C.bevel(well, 0.0015, 2)
    C.smooth_by_angle(well, 34)

    # la tapa: apoyabrazos con el canto redondeado
    lid = C.box('consola_tapa', (w + 0.012, 0.018, length + 0.014),
                (K['cx'], K['top'] + 0.009, cz))
    C.bevel(lid, 0.005, 3)
    C.smooth_by_angle(lid, 36)
    # la bisagra va en el borde TRASERO: la tapa se levanta hacia el conductor,
    # que es como abre un apoyabrazos de verdad
    C.set_origin(lid, (K['cx'], K['top'], K['z1'] + 0.007))

    return well, lid


if __name__ == '__main__':
    main()
