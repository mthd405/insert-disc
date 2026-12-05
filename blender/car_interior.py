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

import bmesh
import bpy
import mathutils

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, 'lib'))
import common as C  # noqa: E402
import luces as L  # noqa: E402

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


ZONES = ('techo', 'piso', 'puertas', 'tablero', 'consola', 'asientos', 'pilares',
         'espejo', 'resto')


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
    # El retrovisor. Tiene zona propia porque su centroide caia justo del lado de
    # 'asientos' (cz = -0.29, contra el corte en -0.30) y los asientos NO se dibujan:
    # estas sentado en ellos. Asi que el espejo del modelo existia pero no se veia.
    # Ademas necesita material propio, que es lo unico que no es plastico negro en
    # toda la cabina.
    if cy > 0.70 and abs(cx) < 0.25 and cz < -0.20 and (y1 - y0) < 0.14 and (z1 - z0) < 0.14:
        return 'espejo'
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


def techo_hacia_adentro(obj):
    """
    Da vuelta las caras del techo que miran al cielo.

    El modelo se hizo para verse DESDE AFUERA, asi que el techo tiene las normales
    apuntando hacia la calle. Para el navegador eso se venia tapando con DoubleSide
    —three da vuelta la normal sola en las caras traseras—, pero para el HORNEADO no
    hay parche posible: Cycles hornea la luz que recibe la cara segun SU normal, asi
    que lo que quedaba guardado en el lightmap del techo era la luz que le llega por
    arriba, del cielo. Adentro del auto eso es, literalmente, el lightmap equivocado.

    El criterio es el unico que sirve para una chapa de techo y no se puede equivocar:
    una cara del techo que apunta para arriba esta al reves. No se tocan las que ya
    apuntan hacia abajo, que son las que estan bien.
    """
    me = obj.data
    bm = bmesh.new()
    bm.from_mesh(me)
    dadas = [f for f in bm.faces if f.normal.y > 0.0]
    for f in dadas:
        f.normal_flip()
    bm.to_mesh(me)
    bm.free()
    me.update()
    print('  techo: %d de %d caras dadas vuelta' % (len(dadas), len(me.polygons)))
    return obj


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

    bake = C.arg('bake')
    if bake:
        parts = separate_parts(body)
        zones = group_by_zone(parts)
        if 'techo' in zones:
            techo_hacia_adentro(zones['techo'])
        well, lid = build_console()
        objs = list(zones.values()) + [wheel, well, lid]

        os.makedirs(bake, exist_ok=True)
        setup_cycles(samples=int(C.arg('samples', '96')))
        """
        CON las luces de area. Antes iba sin ellas y ese era el agujero del bloque B.

        El razonamiento viejo tenia sentido a medias: las de area se quedan vivas en el
        navegador porque son las unicas que pueden dar ESPECULAR, y lo que esta vivo no
        se hornea para no contarlo dos veces. La parte que faltaba es que una luz de
        area no da solo especular: da DIFUSA y da REBOTES, y en esta escena da casi
        todos. Son los rectangulos de calle iluminada que se ven por el parabrisas y
        por las ventanillas, o sea la unica luz grande que entra a la cabina.

        Sacarlas del horneado dejaba el lightmap con lo poco que el farol mete por las
        aberturas, y se nota medido: comparada con R0 zona por zona, la puerta quedaba
        once pasos abajo y la consola diez, mientras el volante —que si recibe directo—
        quedaba a medio paso. No era una escena oscura, era una escena SIN FUENTE de un
        lado.

        Lo que se paga es que la componente difusa de las tres areas queda contada dos
        veces: una horneada y otra viva. Por eso las de `src/scene/Lighting.tsx` bajan a
        la cuarta parte: su trabajo pasa a ser el brillo especular que dibuja la curva
        del tablero, y el relleno lo pone el horneado, que ademas trae los rebotes.
        """
        L.montar(bpy, C, con_areas=True)

        '''
        EL MARGEN ENTRE ISLAS, QUE SE PUEDE TOCAR SIN EDITAR ESTE ARCHIVO.

        La cuenta que conviene tener a mano: el horneado desborda 16 px por fuera de
        cada isla (`bake.margin`), y a 1024 px un `island_margin` de 0.012 deja las
        islas a unos 12 px. Dos desbordes de 16 contra una separacion de 12 quiere
        decir que el desborde de una isla pisa el de la vecina, y despues el filtro
        bilineal del navegador puede traer luz de una isla al borde de la otra.

        Se probo subirlo a 0.05 —unos 51 px, mas del doble del desborde— buscando la
        costura de un pixel que cruza el parabrisas arriba del cuadro. NO era eso: la
        costura queda igual. Queda el argumento porque la cuenta sigue siendo cierta
        y porque probar otro valor no tiene que costar editar el archivo.

        La costura al final no tenia nada que ver con el horneado: era la mascara de
        vidrios del efecto de lluvia, leida con filtro lineal en un borde escondido
        detras del techo (ver src/shaders/RainGlassEffect.ts, "LA COSTURA DEL
        PARABRISAS ERA ESTO"). Apagar el lightmap la hacia desaparecer solo porque
        dejaba esa zona a oscuras: la raya era luz SUMADA, y sin luz debajo no hay
        nada que sumar. Vale como advertencia sobre lo que prueba un "si lo apago, se
        va".
        '''
        margen = float(C.arg('margen', '0.012'))
        for o in objs:
            C.assign(o, material_de_horneado(o.name))
            lightmap_uv(o, margin=margen)

        size = int(C.arg('size', '2048'))
        for o in objs:
            bake_object(o, os.path.join(bake, o.name + '.png'), size)

        # Se conecta la textura horneada al color base SOLO para el export: el
        # exportador de glTF escribe un segundo juego de UV unicamente si algun
        # material lo usa. Del otro lado el material se arma en React y la textura
        # se carga aparte; esto es el pasaporte de las UV, no el look.
        for o in objs:
            mat = o.data.materials[0]
            nt = mat.node_tree
            img = bpy.data.images.get('bake_' + o.name)
            if not img:
                continue
            tex = nt.nodes.new('ShaderNodeTexImage')
            tex.image = img
            uvn = nt.nodes.new('ShaderNodeUVMap')
            uvn.uv_map = 'lightmap'
            nt.links.new(uvn.outputs['UV'], tex.inputs['Vector'])
            bsdf = nt.nodes.get('Principled BSDF')
            if bsdf:
                nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])

        glb = C.arg('out', 'public/models/interior.glb')
        total = sum(len(o.data.loop_triangles) for o in objs
                    if o.type == 'MESH' and (o.data.calc_loop_triangles() or True))
        print('exportando %d objetos, %d tris, con lightmap' % (len(objs), total))
        """
        AUTO (o sea PNG) y no JPEG, y es la otra mitad de los triangulos.

        Lo que viaja en este glb no son fotos: son LIGHTMAPS, o sea mediciones. JPEG
        trabaja por bloques de 8x8 y ademas submuestrea el color, asi que sobre un mapa
        de luz mete escalones donde no los habia y arrastra el valor de un pedazo de
        superficie al de al lado. En una textura normal eso se disimula debajo del
        detalle; en un lightmap, el detalle ES el valor.

        Pesa mas y vale la pena: se baja una sola vez.

        Va 'AUTO' y no 'PNG' porque el exportador de glTF no tiene esa opcion — acepta
        AUTO, JPEG, WEBP o NONE— y AUTO quiere decir "dejala como esta". Como el
        horneado crea las imagenes con file_format='PNG', salen PNG.
        """
        C.export_gltf(objs, glb, scale=1.0, image_format='AUTO')
        return

    out = C.arg('out')
    if out:
        parts = separate_parts(body)
        print('%d partes sueltas -> zonas:' % len(parts))
        zones = group_by_zone(parts)
        if 'techo' in zones:
            techo_hacia_adentro(zones['techo'])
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
#
# RONDA 9: se corre 14 cm HACIA ATRAS, sobre el mismo eje del auto.
#
# Estaba de Z -0.012 a 0.186, o sea con el borde trasero 70 cm por delante del ojo del
# conductor. Un apoyabrazos no va ahi: va al lado del CODO, y el codo de alguien
# sentado queda bastante mas atras que eso. Con la consola adelantada, mirar los discos
# obligaba a estirar el brazo y la camara tenia que bajar MUCHO el angulo, que es lo
# que hacia que la pose de consola se sintiera a menu en vez de a gesto.
#
# En X no se mueve: -0.022 es practicamente el eje del auto (la cabina va de -0.725 a
# 0.725) y es la posicion que dejo marcada el cliente.
CONSOLE = {
    'cx': -0.022,          # centro en X, el eje del auto
    'top': 0.378,          # altura de la boca del hueco
    'z0': 0.128,           # extremo delantero
    'z1': 0.326,           # extremo trasero (ahi va la bisagra)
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




# ------------------------------------------------------------------ horneado
#
# Las luces fijas salen de blender/lib/luces.py, que es el MISMO archivo que usa el
# render de Cycles (blender/cycles_cabina.py). Si el farol se moviera en un lado y no
# en el otro, la comparacion entre el render y la escena web dejaria de medir nada.
#
# Lo que NO se hornea son las dinamicas: los faros que pasan, el display del equipo,
# el plafon y la luz de la consola. Esas siguen siendo luces de verdad en el
# navegador, porque son las que se mueven y las que hacen que la escena este viva.
#
# ---------------------------------------------------------------------------------
# QUE GUARDA UN LIGHTMAP, Y POR QUE EL ALBEDO DE ESTOS MATERIALES IMPORTA
#
# El horneado DIFFUSE sin pasada de color guarda irradiancia dividida por pi, o sea
# la luz que LLEGA a cada punto, sin el color de la superficie. Del otro lado three
# hace color por eso, asi que el material lo pone el navegador. Hasta aca, el albedo
# que tengan los materiales en Blender parece no importar.
#
# Importa, y mucho, por los REBOTES. La luz que llega al techo es en buena parte luz
# que antes pego en el tablero y volvio, y cuanta vuelve depende del albedo del
# tablero. Hasta la ronda 9 el horneado usaba un gris de 0.8 para todo: un interior
# de auto que refleja el 80 % de la luz, dieciseis veces mas que uno de verdad. El
# resultado era un lightmap con muchisima mas luz indirecta de la que corresponde, y
# ademas neutra, cuando el rebote real de una cabina negra es practicamente nulo.
ALBEDO = {
    'techo': 0.075, 'piso': 0.030, 'puertas': 0.045, 'tablero': 0.052,
    'consola': 0.052, 'asientos': 0.042, 'pilares': 0.052, 'espejo': 0.55,
    'resto': 0.052, 'weel_default_0': 0.036, 'consola_hueco': 0.052,
    'consola_tapa': 0.044,
}


def material_de_horneado(nombre):
    """Un difuso del albedo que de verdad tiene esa pieza. Ver el comentario de arriba."""
    clave = nombre.replace('zona_', '')
    a = ALBEDO.get(clave, ALBEDO.get(nombre, 0.05))
    mat = C.material('m_' + nombre, color=(a, a, a, 1.0), roughness=0.75)
    return mat
def setup_cycles(samples=96):
    import addon_utils
    addon_utils.enable('cycles', default_set=True, persistent=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        prefs.compute_device_type = 'OPTIX'
        prefs.get_devices()
        for dv in prefs.devices:
            dv.use = dv.type in ('OPTIX', 'CUDA')
        sc.cycles.device = 'GPU'
        print('bake en GPU (OptiX)')
    except Exception as e:
        print('bake en CPU:', e)
    sc.cycles.samples = samples
    # Denoise con OpenImageDenoise sobre el horneado. Sin esto, a pocas muestras el
    # lightmap queda con ruido de alta frecuencia que en el navegador se lee como
    # suciedad: manchas que aparecen y desaparecen segun donde mires.
    sc.cycles.use_denoising = True
    try:
        sc.cycles.denoiser = 'OPENIMAGEDENOISE'
        sc.cycles.denoising_use_gpu = True
    except Exception as e:
        print('denoiser por defecto:', e)
    try:
        sc.render.bake.use_pass_direct = True
    except Exception:
        pass
    return sc


def lightmap_uv(obj, margin=0.012):
    """
    Segundo juego de UV, sin solapes.

    El primero viene del modelo y sirve para el grano del material: se repite, se
    superpone y no importa. Un lightmap necesita lo contrario — cada pedazo de
    superficie tiene que tener su propio lugar en la textura, porque ahi se guarda
    cuanta luz le llega a ESE pedazo. Si dos caras comparten pixeles, una hereda la
    sombra de la otra.

    ===========================================================================
    POR QUE NO `lightmap_pack`, QUE ES LO QUE DECIA EL NOMBRE QUE HABIA QUE USAR
    ===========================================================================

    Esto es "se ven triangulos por todos lados" del informe, y la causa estaba aca.

    `uv.lightmap_pack` con PREF_CONTEXT='ALL_FACES' hace exactamente lo que dice:
    empaqueta UNA ISLA POR CARA. La puerta tiene 7.497 triangulos, asi que el mapa
    terminaba siendo un mosaico de 7.497 islitas sueltas. En 2048 px eso da unos
    veinte pixeles por isla EN EL MEJOR CASO, y con el margen que necesita cada una
    para no sangrar sobre la vecina, bastante menos. Resultado: cada triangulo recibe
    un valor casi plano y distinto del de al lado, o sea que el lightmap DIBUJA la
    malla. Se puede ver abriendo cualquiera de las texturas horneadas: es un mosaico
    de rombos.

    El razonamiento viejo —"cada triangulo tiene que tener su propio lugar"— es
    correcto en lo que pide (que no haya solapes) y equivocado en lo que concluye.
    `smart_project` tampoco solapa: corta por angulo, asi que agrupa las caras que
    forman una misma superficie en UNA isla y las separa recien donde hay un quiebre.
    Entonces la luz varia de forma CONTINUA a lo largo de un panel, que es lo que hace
    la luz, en vez de escalonarse triangulo a triangulo.

    El margen baja de 0.08 a 0.012 porque ahora las islas son pocas y grandes: con
    0.08 (un 8 % del tamano de la isla) se desperdiciaba casi todo el mapa en
    separacion.
    """
    me = obj.data
    if 'lightmap' in me.uv_layers:
        me.uv_layers.remove(me.uv_layers['lightmap'])
    me.uv_layers.new(name='lightmap')
    me.uv_layers.active = me.uv_layers['lightmap']
    C.activate(obj)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(
        # 66 grados: separa una cara de otra cuando hay un canto de verdad y las deja
        # juntas cuando la superficie sigue, aunque este curvada
        angle_limit=math.radians(66),
        island_margin=margin,
        area_weight=0.0,
        correct_aspect=True,
        scale_to_bounds=True,
    )
    bpy.ops.object.mode_set(mode='OBJECT')
    return obj


def bake_object(obj, path, size=1024):
    """Hornea la luz que recibe el objeto en una textura."""
    img = bpy.data.images.new('bake_' + obj.name, size, size, float_buffer=False)
    mat = obj.data.materials[0]
    nt = mat.node_tree
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = img
    # el nodo activo es el destino del horneado
    nt.nodes.active = tex
    uvn = nt.nodes.new('ShaderNodeUVMap')
    uvn.uv_map = 'lightmap'
    nt.links.new(uvn.outputs['UV'], tex.inputs['Vector'])

    C.activate(obj)
    sc = bpy.context.scene
    # El margen sube de 6 a 16 px. Es cuanto se desborda el horneado por fuera del
    # borde de cada isla. Con islas chicas y el filtro bilineal del navegador, 6 px
    # dejaban entrar el fondo negro en los bordes: eso era la mitad del "AO
    # manchado". A 2048 px hay lugar de sobra para 16.
    sc.render.bake.margin = 16
    sc.render.bake.use_selected_to_active = False
    sc.render.bake.use_pass_direct = True
    sc.render.bake.use_pass_indirect = True
    # sin color: lo que se guarda es la LUZ, no el material. El color lo pone el
    # material del navegador; si se horneara junto, cambiar un material obligaria
    # a rehornear todo.
    sc.render.bake.use_pass_color = False
    bpy.ops.object.bake(type='DIFFUSE')

    """
    La ruta va ABSOLUTA, y esto costo una tarde.

    `img.save()` con una ruta relativa la resuelve contra el archivo .blend, y aca no
    hay .blend: la escena se armo importando un modelo. Asi que el PNG se guardaba en
    cualquier lado y el de `public/models/lightmaps/` se quedaba como estaba.

    Eso no se noto mientras el export iba en JPEG, porque forzar un formato obliga al
    exportador de glTF a RECODIFICAR, y para eso usa el buffer en memoria, que si era
    el horneado nuevo. Al pasar a AUTO el exportador hace lo correcto y mas barato:
    empaqueta el ARCHIVO tal cual, y el archivo era el viejo. El glb se llevaba
    lightmaps de otra semana, de 512 px, horneados con el rig de luces anterior.

    La pista que lo delato: de los once mapas, el unico que salia a 2048 era
    `zona_espejo`, que es justamente el unico que no tenia un archivo viejo en disco.
    """
    path = os.path.abspath(path)
    img.filepath_raw = path
    img.file_format = 'PNG'
    img.save()
    if not os.path.exists(path):
        raise RuntimeError('el horneado no se guardo en %s' % path)
    print('  horneado %s (%d px)' % (path, size))
    nt.nodes.remove(tex)
    nt.nodes.remove(uvn)


if __name__ == '__main__':
    main()
