"""
La radio, modelada por script. Doc 08, bloque C.

    blender -b -P blender/radio_modelo.py                       # exporta public/models/radio.glb
    blender -b -P blender/radio_modelo.py -- --clay salida.png  # render clay desde la pose de radio
    blender -b blender/radio_base.blend -P blender/radio_modelo.py -- --bake
                                                               # hornea su luz dentro de la cabina
                                                               # y exporta con lightmap

QUE ES

Un estereo single DIN de los 90 con CD de ranura, encastrado en el hueco que midio
`medir_radio.py` (20,15 x 5,42 cm en la chapa del tablero). Las medidas son las de
un equipo de verdad:

  * Chasis DIN 178 x 50 mm (no se ve: esta adentro del tablero, no se modela).
  * Marco (trim ring) 206 x 58 mm: tapa el borde del hueco, como el aro de plastico
    que trae cualquier equipo aftermarket.
  * Frente desmontable ("nariz") 200 x 53 mm, 4,3 mm de espesor, con el canto del
    frente redondeado. Es la pieza que tiene todo.
  * Ranura de 125 x 2,2 mm (un CD mide 120 x 1,2), con LABIO biselado plateado
    alrededor, una CAVIDAD negra de 3,5 cm hacia adentro y dos CORTINAS de fieltro
    que se abren cuando pasa el disco.
  * Ventana del display rehundida 1,2 mm con chaflan.
  * Perilla moleteada de 26 mm con collar plateado, en su pozo.
  * Botones con relieve de almohadilla, cada uno en su pozo de 0,6 mm de luz, con el
    icono impreso.

LA DISPOSICION NO ES LIBRE. La ranura, el display y la perilla quedan exactamente
donde estaban en la radio procedural (`src/cd/HeadUnit.tsx`), multiplicados por K:
la ranura es el destino del disco (RANURA) y el disco que entra (DiscoRanura) ya
sabe donde esta. Lo que se movio son los botones de transporte —1,5 cm a la derecha,
porque el labio de una ranura de 125 mm de verdad les pasaba por encima— y el volumen,
que paso de abajo de la ranura (no entraba en el frente) a una columna al lado de la
perilla. HeadUnit toma esas posiciones del glb, no de constantes: el modelo manda.

ESPACIO: el de la escena web. Y ARRIBA, X a la derecha del conductor, el frente mira
a +Z. El origen del equipo es (0, 0, 0); la escena lo pone en UNIT_X/Y/Z.

ORIGENES: SE CONSERVAN, a diferencia de `common.export_gltf`. Cada pieza llega al
navegador con su pivote: los botones en el centro de su cara TRASERA, la perilla en
su eje, cada cortina en su bisagra. El exportador de aca aplica solo rotacion y
escala, asi que la posicion del nodo glTF ES el pivote.
"""
import math
import os
import sys

import bmesh
import bpy
import mathutils

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, 'lib'))

import common as C  # noqa: E402

SALIDA = os.path.abspath(os.path.join(HERE, '..', 'public', 'models', 'radio.glb'))
LIGHTMAPS = os.path.abspath(os.path.join(HERE, '..', 'public', 'models', 'lightmaps'))

# --------------------------------------------------------------------------- medidas

K = 0.206 / 0.178
# 4,5 mm mas adelante que la radio procedural: la radio VIEJA, la que viene dibujada en
# el tablero del modelo, sobresale hasta -0.4262 en el mundo (su perilla) y -0.4276 (sus
# botones y esquinas). Con la cara en -0.4296 esas piezas atravesaban el frente nuevo:
# era el "partes que se pierden" del punto C4, medido en el navegador vertice por vertice.
ADELANTE = 0.0045
UNIT = (0.0915, 0.4675, -0.4316 + 0.002 - 0.0143 + ADELANTE)
FRENTE = 0.0143          # la cara de la nariz, en z local (-0.4251 en el mundo)

# ---------------------------------------------------------------------------
# LA DISPOSICION, corregida contra las referencias (C6)
#
# El primer clay copiaba la radio procedural: ranura ABAJO del display y los
# botones apretados en una columna al lado de la perilla. Comparado con equipos de
# CD de ranura de la epoca (p. ej. la foto de dominio publico "Kenwood KDC-W4527"
# en Wikimedia Commons, y la familia Pioneer DEH / Sony CDX de mediados de los 90),
# lo que se repite es otra cosa:
#
#   * la RANURA ARRIBA, larga, casi de lado a lado de la nariz;
#   * el DISPLAY grande en el medio, con un marco plateado;
#   * la PERILLA de volumen a un costado, a la altura del display;
#   * una FILA DE TECLAS anchas a lo largo del borde de abajo;
#   * el EJECT chico, al lado de la ranura.
#
# Asi queda. La ranura sigue siendo el destino del disco: HeadUnit toma su lugar de
# aca (SLOT_X / SLOT_Y alla tienen que ser estos numeros).
# ---------------------------------------------------------------------------
SX, SY = -0.010, 0.0195
SW, SH = 0.125, 0.0022
# el display (mismo tamano que antes: la textura del LCD esta hecha para 4,76:1)
DX, DY, DW, DH = -0.0250, 0.0010, 0.1 * K, 0.021 * K
# la perilla
KX, KY, KR = 0.0700, 0.0, 0.0130
KZ = 0.014               # su eje, en z: el grupo de la perilla en HeadUnit esta ahi

# los botones: centro x, centro y, ancho, alto (metros reales)
_FILA_Y, _TECLA_W, _TECLA_H = -0.0198, 0.031, 0.0085
BOTONES = {
    'vol_menos': (-0.0765, _FILA_Y, _TECLA_W, _TECLA_H),
    'vol_mas': (-0.0383, _FILA_Y, _TECLA_W, _TECLA_H),
    'prev': (0.0000, _FILA_Y, _TECLA_W, _TECLA_H),
    'play': (0.0383, _FILA_Y, _TECLA_W, _TECLA_H),
    'next': (0.0765, _FILA_Y, _TECLA_W, _TECLA_H),
    'eject': (0.0775, SY, 0.0170, 0.0062),
}
BOTON_FONDO = 0.0121     # la cara trasera de cada boton
BOTON_ESPESOR = 0.005
POZO = 0.0012            # cuanto se hunden los pozos de los botones en la nariz
LUZ = 0.0006             # la luz entre boton y pozo


# ------------------------------------------------------------------------ geometria

def rrect(w, h, r, seg=6):
    """Rectangulo de esquinas redondeadas, en sentido antihorario."""
    r = max(0.0, min(r, w / 2 - 1e-6, h / 2 - 1e-6))
    pts = []
    for cx, cy, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90),
                       (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        for i in range(seg + 1):
            a = math.radians(a0 + 90 * i / seg)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts


def loft(nombre, anillos, tapa_atras=True, tapa_adelante=True, centro=(0, 0, 0)):
    """
    Une anillos de igual cantidad de puntos: [(z, [(x, y)...]), ...] de atras hacia
    adelante. Es como se arman todas las piezas: un perfil que se barre, sin
    modificadores de bisel ni booleanos donde no hacen falta.
    """
    bm = bmesh.new()
    loops = []
    for z, pts in anillos:
        loops.append([bm.verts.new((x + centro[0], y + centro[1], z + centro[2])) for x, y in pts])
    n = len(loops[0])
    for a, b in zip(loops, loops[1:]):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((a[i], a[j], b[j], b[i]))
    if tapa_atras:
        bm.faces.new(list(reversed(loops[0])))
    if tapa_adelante:
        bm.faces.new(loops[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return C.new_mesh_obj(nombre, bm)


def losa(nombre, w, h, r_esq, z0, z1, r_canto, seg_canto=4, centro=(0, 0, 0), seg_esq=6):
    """Placa con esquinas redondeadas y el canto del FRENTE redondeado (almohadilla)."""
    anillos = [(z0, rrect(w, h, r_esq, seg_esq))]
    for i in range(seg_canto + 1):
        a = math.radians(90 * i / seg_canto)
        inset = r_canto * (1 - math.cos(a))
        z = z1 - r_canto + r_canto * math.sin(a)
        anillos.append((z, rrect(w - 2 * inset, h - 2 * inset, max(0.0002, r_esq - inset),
                                 seg_esq)))
    return loft(nombre, anillos, centro=centro)


def tronco(nombre, w0, h0, z0, w1, h1, z1, r=0.0, centro=(0, 0, 0), seg=4):
    """Prisma de rectangulos distintos atras y adelante: cortadores con chaflan."""
    return loft(nombre, [(z0, rrect(w0, h0, r, seg)), (z1, rrect(w1, h1, r, seg))],
                centro=centro)


def disco_tronco(nombre, r0, z0, r1, z1, centro=(0, 0, 0), seg=64):
    pts0 = [(r0 * math.cos(math.tau * i / seg), r0 * math.sin(math.tau * i / seg))
            for i in range(seg)]
    pts1 = [(r1 * math.cos(math.tau * i / seg), r1 * math.sin(math.tau * i / seg))
            for i in range(seg)]
    return loft(nombre, [(z0, pts0), (z1, pts1)], centro=centro)


def restar(obj, *cortadores):
    for c in cortadores:
        C.boolean(obj, c, 'DIFFERENCE')
    return obj


def mover_origen(obj, punto):
    """El origen al pivote, sin mover la geometria."""
    return C.set_origin(obj, punto)


def mat(nombre, color, rough=0.5, metal=0.0):
    return C.material(nombre, color=color, roughness=rough, metallic=metal)


# --------------------------------------------------------------------------- piezas

def cuerpo(m):
    """Marco + nariz, con los pozos, la ventana del display y el paso de la ranura."""
    # el marco llega a 0.0128 (-0.4266 en el mundo): tapa las esquinas de la radio vieja
    marco = losa('marco', 0.206, 0.058, 0.0035, -0.008, 0.0128, 0.0010, 3)
    nariz = losa('nariz', 0.200, 0.053, 0.0030, 0.0100, FRENTE, 0.0015, 5)

    cortes = []
    # ventana del display: 1,2 mm de hondo, con un chaflan de 1 mm que agarra el reflejo
    cortes.append(tronco('c_display', DW, DH, FRENTE - 0.0012, DW + 0.002, DH + 0.002,
                         FRENTE + 0.001, r=0.0012, centro=(DX, DY, 0)))
    # pozos de los botones
    for x, y, w, h in BOTONES.values():
        cortes.append(tronco('c_pozo', w + LUZ, h + LUZ, FRENTE - POZO,
                             w + 2 * LUZ, h + 2 * LUZ, FRENTE + 0.001, r=0.0018,
                             centro=(x, y, 0)))
    # el pozo de la perilla
    cortes.append(disco_tronco('c_perilla', KR + 0.0012, FRENTE - 0.001, KR + 0.0016,
                               FRENTE + 0.001, centro=(KX, KY, 0)))
    restar(nariz, *cortes)

    # la ranura atraviesa todo: un poco mas grande que la cavidad, que va por dentro
    c1 = C.box('c_ranura', (SW + 0.0004, SH + 0.0004, 0.08), (SX, SY, 0))
    c2 = C.box('c_ranura2', (SW + 0.0004, SH + 0.0004, 0.08), (SX, SY, 0))
    restar(nariz, c1)
    restar(marco, c2)

    for o in (marco, nariz):
        C.smooth_by_angle(o, 40)
    body = C.join([marco, nariz], 'radio_body')
    C.assign(body, m['body'])
    return body


def bisel(m):
    """Lo plateado: el labio de la ranura, el marco del display y el collar de la perilla."""
    labio = losa('labio', SW + 0.004, SH + 0.004, 0.0015, FRENTE - 0.0005, FRENTE + 0.0008,
                 0.0005, 3, centro=(SX, SY, 0))
    # el chaflan hacia adentro: es la cara que agarra el filo de luz
    restar(labio, tronco('c_labio', SW, SH, FRENTE - 0.0008, SW + 0.002, SH + 0.002,
                         FRENTE + 0.0010, centro=(SX, SY, 0)))
    collar = C.tube('collar', KR + 0.0019, KR + 0.0007, 0.0008, loc=(KX, KY, FRENTE + 0.0002))
    # el marco del display: la franja plateada de los equipos de la epoca
    marco = losa('marco_display', DW + 0.0056, DH + 0.0056, 0.0016, FRENTE - 0.0003,
                 FRENTE + 0.0004, 0.0003, 2, centro=(DX, DY, 0))
    restar(marco, tronco('c_marco', DW + 0.0006, DH + 0.0006, FRENTE - 0.0008,
                         DW + 0.0030, DH + 0.0030, FRENTE + 0.0010, r=0.0012,
                         centro=(DX, DY, 0)))
    for o in (labio, marco):
        C.smooth_by_angle(o, 40)
    b = C.join([labio, marco, collar], 'radio_bisel')
    C.assign(b, m['bisel'])
    return b


def cavidad(m):
    """
    La cavidad de la ranura: 3,5 cm hacia adentro, negra, con las normales HACIA
    ADENTRO (se la mira desde afuera, a traves de la abertura). Va abierta adelante.
    """
    bm = bmesh.new()
    z0, z1 = FRENTE - 0.0007, FRENTE - 0.0007 - 0.035
    x0, x1 = SX - SW / 2, SX + SW / 2
    y0, y1 = SY - SH / 2, SY + SH / 2
    v = {}
    for nombre, (x, y, z) in {
        'a0': (x0, y0, z0), 'b0': (x1, y0, z0), 'c0': (x1, y1, z0), 'd0': (x0, y1, z0),
        'a1': (x0, y0, z1), 'b1': (x1, y0, z1), 'c1': (x1, y1, z1), 'd1': (x0, y1, z1),
    }.items():
        v[nombre] = bm.verts.new((x, y, z))
    # piso, techo, costados y fondo, mirando hacia adentro
    caras = [
        (v['a0'], v['a1'], v['b1'], v['b0']),   # piso (normal +y)
        (v['d0'], v['c0'], v['c1'], v['d1']),   # techo (normal -y)
        (v['a0'], v['d0'], v['d1'], v['a1']),   # izquierda (normal +x)
        (v['b0'], v['b1'], v['c1'], v['c0']),   # derecha (normal -x)
        (v['a1'], v['d1'], v['c1'], v['b1']),   # fondo (normal +z)
    ]
    for c in caras:
        bm.faces.new(c)
    bm.normal_update()
    o = C.new_mesh_obj('radio_slot', bm)
    # verificacion: cada normal apunta al centro de la cavidad
    centro = mathutils.Vector(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2))
    for p in o.data.polygons:
        if (centro - p.center).dot(p.normal) <= 0:
            p.flip()
    C.assign(o, m['ranura'])
    return o


def cortinas(m):
    """
    Dos cortinas de fieltro, una colgando del borde de arriba y otra parada desde el
    de abajo, solapadas en el medio y a distinta profundidad (no se pisan). Cada una
    con el origen en su bisagra: el navegador las abre girandolas sobre X.
    """
    sup = C.box('radio_cortina_sup', (SW - 0.0006, 0.0013, 0.0004),
                (SX, SY + SH / 2 - 0.00065, FRENTE - 0.0013))
    inf = C.box('radio_cortina_inf', (SW - 0.0006, 0.0013, 0.0004),
                (SX, SY - SH / 2 + 0.00065, FRENTE - 0.0018))
    mover_origen(sup, (SX, SY + SH / 2, FRENTE - 0.0013))
    mover_origen(inf, (SX, SY - SH / 2, FRENTE - 0.0018))
    for o in (sup, inf):
        C.assign(o, m['fieltro'])
    return [sup, inf]


def display(m):
    """El plano del LCD en el fondo de la ventana, con UV de 0 a 1."""
    o = C.plane('radio_display', DW, DH, loc=(DX, DY, FRENTE - 0.0011))
    C.assign(o, m['display'])
    return o


def perilla(m):
    """
    Moleteada: 72 estrias en la pollera, un chaflan y la cara apenas cóncava.
    Origen en el eje de giro.
    """
    n = 144
    def anillo(r, z, estria=0.0):
        pts = []
        for i in range(n):
            a = math.tau * i / n
            rr = r - (estria if i % 2 else 0.0)
            pts.append((rr * math.cos(a), rr * math.sin(a)))
        return (z, pts)
    e = 0.00035
    anillos = [
        anillo(KR - 0.0003, -0.0010),
        anillo(KR, -0.0008, e),
        anillo(KR, 0.0028, e),
        anillo(KR - 0.0008, 0.0038),
        anillo(KR - 0.0014, 0.0045),
        anillo(KR - 0.0030, 0.0043),
        anillo(KR * 0.45, 0.0041),
    ]
    o = loft('radio_knob_vol', anillos, centro=(KX, KY, KZ))
    C.smooth_by_angle(o, 50)
    o.location = (0, 0, 0)
    mover_origen(o, (KX, KY, KZ))
    C.assign(o, m['knob'])
    return o


def iconos_de(nombre, w, h):
    """Los iconos impresos, como poligonos planos en coordenadas del boton."""
    s = h * 0.22
    tri_der = lambda cx: [(cx - s * 0.8, -s), (cx + s * 0.8, 0), (cx - s * 0.8, s)]
    # antihorario, como todos: al reves la normal mira hacia adentro y el navegador lo
    # descarta (backface culling). Asi se perdian los triangulos del "anterior"
    tri_izq = lambda cx: [(cx + s * 0.8, s), (cx - s * 0.8, 0), (cx + s * 0.8, -s)]
    barra = lambda cx, ancho=s * 0.35, alto=s: [(cx - ancho / 2, -alto), (cx + ancho / 2, -alto),
                                               (cx + ancho / 2, alto), (cx - ancho / 2, alto)]
    if nombre == 'play':
        return [tri_der(-s * 0.9), barra(s * 0.9), barra(s * 1.6)]
    if nombre == 'prev':
        return [barra(-s * 1.95), tri_izq(-s * 0.75), tri_izq(s * 0.85)]
    if nombre == 'next':
        return [tri_der(-s * 0.85), tri_der(s * 0.75), barra(s * 1.95)]
    if nombre == 'eject':
        return [[(-s * 1.1, -s * 0.1), (s * 1.1, -s * 0.1), (0, s * 1.0)],
                [(-s * 1.1, -s * 0.95), (s * 1.1, -s * 0.95), (s * 1.1, -s * 0.55),
                 (-s * 1.1, -s * 0.55)]]
    g = s * 0.22   # medio grosor del trazo
    if nombre == 'vol_menos':
        return [barra(0, s * 2.0, g)]
    if nombre == 'vol_mas':
        # una sola cruz de 12 vertices: dos barras superpuestas en el mismo plano
        # se pisan entre si y el render dibujaba un punto en vez de un "+"
        return [[(-g, -s), (g, -s), (g, -g), (s, -g), (s, g), (g, g), (g, s), (-g, s),
                 (-g, g), (-s, g), (-s, -g), (-g, -g)]]
    return []


def botones(m):
    piezas = []
    for nombre, (x, y, w, h) in BOTONES.items():
        b = losa('radio_btn_' + nombre, w, h, 0.0018, BOTON_FONDO, BOTON_FONDO + BOTON_ESPESOR,
                 0.0012, 4, centro=(x, y, 0))
        C.smooth_by_angle(b, 40)
        mover_origen(b, (x, y, BOTON_FONDO))
        C.assign(b, m['button'])
        piezas.append(b)

        bm = bmesh.new()
        z = BOTON_FONDO + BOTON_ESPESOR + 0.00008
        for poli in iconos_de(nombre, w, h):
            vs = [bm.verts.new((x + px, y + py, z)) for px, py in poli]
            bm.faces.new(vs)
        if len(bm.faces):
            ic = C.new_mesh_obj('radio_icono_' + nombre, bm)
            mover_origen(ic, (x, y, BOTON_FONDO))
            C.assign(ic, m['icono'])
            piezas.append(ic)
        else:
            bm.free()
    return piezas


def materiales():
    return {
        'body': mat('body', (0.035, 0.035, 0.04, 1), 0.45, 0.1),
        'bisel': mat('bisel', (0.55, 0.55, 0.58, 1), 0.28, 0.85),
        'ranura': mat('ranura', (0.004, 0.004, 0.005, 1), 1.0),
        'fieltro': mat('fieltro', (0.03, 0.03, 0.032, 1), 1.0),
        'display': mat('display', (0.02, 0.05, 0.035, 1), 0.2),
        'button': mat('button', (0.05, 0.05, 0.06, 1), 0.55),
        'knob': mat('knob', (0.06, 0.06, 0.07, 1), 0.38, 0.45),
        'icono': mat('icono', (0.5, 0.52, 0.5, 1), 0.6),
    }


def construir():
    m = materiales()
    piezas = [cuerpo(m), bisel(m), cavidad(m), display(m), perilla(m)]
    piezas += cortinas(m)
    piezas += botones(m)
    for o in piezas:
        o.data.calc_loop_triangles()
    return piezas


# ------------------------------------------------------------------- verificaciones

def revisar(piezas):
    """
    "Partes que se pierden" (C4): normales, caras sin espesor y triangulos degenerados.
    Lo que se pueda medir, se mide aca y se imprime; no se confia en mirarlo.
    """
    problemas = 0
    for o in piezas:
        me = o.data
        bm = bmesh.new()
        bm.from_mesh(me)
        # el suavizado por angulo PARTE las aristas vivas: se sueldan para contar
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-7)
        degenerados = [f for f in bm.faces if f.calc_area() < 1e-11]
        abiertos = [e for e in bm.edges if not e.is_manifold]
        bm.free()
        cerrada = o.name not in ('radio_slot', 'radio_display') and not o.name.startswith('radio_icono')
        nota = ''
        if degenerados:
            nota += ' %d caras sin area' % len(degenerados)
        if cerrada and abiertos:
            nota += ' %d aristas abiertas' % len(abiertos)
        if nota:
            problemas += 1
        print('  %-20s %6d tris%s' % (o.name, len(me.loop_triangles), nota))
    return problemas


# --------------------------------------------------------------------------- export

def exportar(piezas, ruta, con_imagenes=False):
    """Como common.export_gltf pero SIN aplicar la posicion: el origen viaja."""
    for o in piezas:
        C.activate(o)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    bpy.ops.object.select_all(action='DESELECT')
    for o in piezas:
        o.select_set(True)
    bpy.context.view_layer.objects.active = piezas[0]
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=ruta,
        export_format='GLB',
        use_selection=True,
        export_apply=True,
        export_yup=False,
        export_normals=True,
        export_tangents=False,
        export_texcoords=True,
        export_materials='EXPORT',
        export_image_format='AUTO' if con_imagenes else 'NONE',
        export_cameras=False,
        export_lights=False,
    )
    print('EXPORTADO %s (%.0f KB)' % (ruta, os.path.getsize(ruta) / 1024))


# ------------------------------------------------------------------------ clay

POSE_RADIO = ((-0.1252, 0.5973, 0.1118), (0.0915, 0.4675, -0.4316))


def camara(pos, look, lens=35.0):
    cd = bpy.data.cameras.new('cam_radio')
    cd.lens = lens
    cd.sensor_fit = 'VERTICAL'
    cd.sensor_height = 24.0
    cd.clip_start = 0.05
    cam = bpy.data.objects.new('cam_radio', cd)
    bpy.context.collection.objects.link(cam)
    cam.location = pos
    d = (mathutils.Vector(look) - mathutils.Vector(pos)).normalized()
    uz = -d
    ux = mathutils.Vector((0, 1, 0)).cross(uz).normalized()
    uy = uz.cross(ux).normalized()
    cam.rotation_euler = mathutils.Matrix(((ux.x, uy.x, uz.x), (ux.y, uy.y, uz.y),
                                           (ux.z, uy.z, uz.z))).to_euler()
    bpy.context.scene.camera = cam
    return cam


def al_mundo(piezas, signo=1):
    for o in piezas:
        o.location = tuple(o.location[i] + signo * UNIT[i] for i in range(3))


def clay(piezas, ruta, res=(1600, 1000), pos=None, look=None, lens=35.0):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 64
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.resolution_percentage = 100
    sc.view_settings.view_transform = 'Standard'
    w = bpy.data.worlds.new('w')
    sc.world = w
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.2, 0.2, 0.21, 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = 0.5

    gris = mat('clay', (0.5, 0.5, 0.52, 1), 0.42)
    oscuro = mat('clay_hueco', (0.02, 0.02, 0.02, 1), 1.0)
    for o in piezas:
        o.data.materials.clear()
        o.data.materials.append(oscuro if o.name == 'radio_slot' else gris)

    al_mundo(piezas, +1)
    p, l = POSE_RADIO
    camara(pos or p, look or l, lens)
    # tres luces: llave arriba a la izquierda (el farol), relleno del lado del
    # acompanante y un contraluz rasante desde arriba que dibuja el labio
    c = mathutils.Vector(UNIT)
    for off, energia, tam in (((-0.35, 0.45, 0.45), 2.2, 0.35),
                              ((0.5, 0.05, 0.4), 0.8, 0.5),
                              ((0.0, 0.6, -0.1), 1.2, 0.3)):
        ld = bpy.data.lights.new('l', 'AREA')
        ld.energy = energia
        ld.size = tam
        lo = bpy.data.objects.new('l', ld)
        bpy.context.collection.objects.link(lo)
        lo.location = c + mathutils.Vector(off)
        lo.rotation_euler = (c - lo.location).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = os.path.abspath(ruta)
    bpy.ops.render.render(write_still=True)
    print('CLAY %s' % ruta)


# ------------------------------------------------------------------------ horneado

def hornear(piezas):
    """
    La luz de la cabina sobre la radio, igual que el resto del interior: Cycles, las
    mismas luces (`lib/luces.py`), un segundo juego de UV sin solapes y la textura
    colgada del color base para que el exportador escriba las UV. Se hornea SOLO el
    cuerpo: es lo que tiene superficie para recibir sombras (los pozos, el labio, la
    perilla sobre el frente). Los botones y la perilla son chicos y se mueven.
    """
    import car_interior as CI
    import luces as L
    L.montar(bpy, C, con_areas=True)
    # la cabina con el albedo de verdad de cada zona: los rebotes dependen de eso
    for o in bpy.data.objects:
        if o.type == 'MESH' and (o.name.startswith('zona_') or o.name in (
                'weel_default_0', 'consola_hueco', 'consola_tapa')):
            C.assign(o, CI.material_de_horneado(o.name))
    CI.setup_cycles(samples=int(C.arg('samples', '128')))

    al_mundo(piezas, +1)
    body = next(o for o in piezas if o.name == 'radio_body')
    original = body.data.materials[0]
    horno = mat('m_radio_body', (0.045, 0.045, 0.05, 1), 0.6)
    C.assign(body, horno)
    CI.lightmap_uv(body, margin=0.01)
    os.makedirs(LIGHTMAPS, exist_ok=True)
    ruta = os.path.join(LIGHTMAPS, 'radio_body.png')
    CI.bake_object(body, ruta, int(C.arg('size', '1024')))

    # la textura al color base: el pasaporte de las UV (ver car_interior.py)
    img = bpy.data.images.get('bake_radio_body')
    nt = horno.node_tree
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = img
    uvn = nt.nodes.new('ShaderNodeUVMap')
    uvn.uv_map = 'lightmap'
    nt.links.new(uvn.outputs['UV'], tex.inputs['Vector'])
    nt.links.new(tex.outputs['Color'], nt.nodes['Principled BSDF'].inputs['Base Color'])
    horno.name = 'body'
    al_mundo(piezas, -1)
    return original


# ---------------------------------------------------------------------------- main

def main():
    hay_cabina = 'zona_tablero' in bpy.data.objects or any(
        o.name.startswith('zona_') for o in bpy.data.objects)
    if not hay_cabina:
        C.reset_scene()
        bpy.context.scene.unit_settings.scale_length = 1.0

    piezas = construir()
    print('PIEZAS')
    malos = revisar(piezas)
    print('piezas con problemas: %d' % malos)

    ruta_clay = C.arg('clay')
    if ruta_clay:
        if C.arg('cerca'):
            # de frente y a 35 cm: para juzgar el relieve, no el encuadre
            c = mathutils.Vector(UNIT)
            clay(piezas, ruta_clay, pos=tuple(c + mathutils.Vector((-0.06, 0.05, 0.33))),
                 look=tuple(c), lens=50.0)
        else:
            clay(piezas, ruta_clay)
        return

    if C.arg('bake') is not None or '--bake' in C.argv_after_dashdash():
        hornear(piezas)
        exportar(piezas, C.arg('out', SALIDA), con_imagenes=True)
        return

    exportar(piezas, C.arg('out', SALIDA))


if __name__ == '__main__':
    main()
