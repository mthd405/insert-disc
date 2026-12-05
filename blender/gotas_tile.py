"""
EL AZULEJO DE GOTAS. Bloque C1 de docs/05-correcciones.md.

    blender -b --factory-startup -P blender/gotas_tile.py -- [--size 2048] [--out public/textures/gotas]

Un azulejo de vidrio de 20 x 20 cm cubierto de gotas de verdad —casquetes de esfera
achatados, con su tamaño real y sin pisarse salvo las que se juntaron— horneado a dos
mapas: la NORMAL de la superficie del agua y el ESPESOR. El shader del parabrisas
(src/shaders/RainGlassEffect.ts) lo repite sobre el vidrio en metros, y encima suma lo
que se mueve: los impactos y los hilos que bajan.

Por que horneado y no calculado en el shader, que es lo que habia: las capas
procedurales son una gota por celda de una grilla, y por mas que se roten y se mezclen
cinco grillas, la gota nunca puede tocar a la vecina ni juntarse con ella, y su forma
es siempre un circulo perfecto. Lo que hace que un vidrio mojado se lea mojado es
justo lo que una grilla no da: gotas que se rozan, que se fusionaron en una forma de
maní, densidades que cambian de un lado a otro.

POR QUE LA DISPERSION SE HACE EN PYTHON Y NO CON GEOMETRY NODES. El documento decia
Geometry Nodes, y lo natural en Geometry Nodes es "Distribute Points on Faces" en modo
Poisson. Pero ese modo usa UNA distancia minima para todos los puntos, y aca los
radios van de 0,3 a 2,5 mm: con la distancia de las grandes, las chicas quedan
ralas; con la de las chicas, las grandes se pisan. Lo que hace falta es un Poisson de
radio VARIABLE —cada gota respeta su propio tamaño—, y eso es un bucle de veinte
lineas. Ademas tiene que ser periodico (lo que sale por un borde entra por el
opuesto) para que el azulejo no tenga costura al repetirse.

UNIDADES: milimetros, como el resto de los scripts (ver lib/common.py).
"""

import math
import os
import random
import sys

import bmesh
import bpy

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lib'))
import common as C  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

TILE = 200.0          # mm
ALTURA = 0.42         # alto del casquete sobre su radio: un angulo de contacto de ~45 grados
HMAX = 1.2            # mm, el espesor que corresponde a blanco en el mapa
SEPARACION = 0.12     # mm de aire minimo entre dos gotas que no se juntaron

rng = random.Random(1994)


# --------------------------------------------------------------------- reparto

def radios():
    """
    Los tamaños, en milimetros de radio.

    El documento pide "la mayoria de 0,3 a 1 mm, pocas hasta 2, alguna grande
    juntada" Y "en una captura a 1920x1080 la mayoria entre 2 y 6 px". Las dos cosas
    no son compatibles al pie de la letra: el parabrisas esta a 1,34 m del ojo y
    sobre el vidrio hay 1,18 px por milimetro, asi que una gota de 0,3 mm de radio
    mide 0,7 px — no es una gota, es grano. Manda el criterio que se puede medir, que
    es el segundo: la mayoria va de 0,85 a 1,6 mm (2 a 4 px), y las de 0,3 a 0,85
    existen pero en menor numero, y lo que hacen en pantalla es lo que hacen de
    verdad: una textura fina entre las gotas que se ven.
    """
    rs = []
    rs += [rng.uniform(1.6, 2.5) for _ in range(70)]                       # gordas
    rs += [0.85 + (1.6 - 0.85) * rng.random() ** 1.6 for _ in range(1000)]  # la mayoria
    rs += [rng.uniform(0.3, 0.85) for _ in range(1300)]                     # las finas
    rs.sort(reverse=True)
    return rs


class Grilla:
    """Busqueda de vecinas en un dominio periodico, para que el reparto no sea O(n^2)."""

    def __init__(self, celda):
        self.c = celda
        self.n = int(math.ceil(TILE / celda))
        self.cubos = {}

    def _clave(self, x, y):
        return (int(x // self.c) % self.n, int(y // self.c) % self.n)

    def poner(self, g):
        self.cubos.setdefault(self._clave(g[0], g[1]), []).append(g)

    def cerca(self, x, y, alcance):
        k = int(math.ceil(alcance / self.c))
        cx, cy = self._clave(x, y)
        for i in range(-k, k + 1):
            for j in range(-k, k + 1):
                yield from self.cubos.get(((cx + i) % self.n, (cy + j) % self.n), ())


def dist_periodica(ax, ay, bx, by):
    dx = abs(ax - bx)
    dy = abs(ay - by)
    dx = min(dx, TILE - dx)
    dy = min(dy, TILE - dy)
    return math.hypot(dx, dy)


def repartir():
    gotas = []
    g = Grilla(5.0)

    def libre(x, y, r):
        for (ox, oy, orr) in g.cerca(x, y, r + 2.5 + SEPARACION):
            if dist_periodica(x, y, ox, oy) < r + orr + SEPARACION:
                return False
        return True

    """
    LAS JUNTADAS, primero y a proposito superpuestas.

    Una gota que se formo juntando otras no es un circulo mas grande: es dos o tres
    casquetes que se tocaron y quedaron unidos por un cuello, con forma de mani o de
    trebol. Al hornear, el rayo pega en el casquete mas alto de cada punto, asi que
    la union sale sola: no hace falta modelar el cuello.
    """
    for _ in range(26):
        for _intento in range(200):
            x, y = rng.uniform(0, TILE), rng.uniform(0, TILE)
            r0 = rng.uniform(1.4, 2.2)
            if not libre(x, y, r0 * 2.2):
                continue
            partes = [(x, y, r0)]
            for _k in range(rng.choice((1, 1, 2))):
                bx, by, br = partes[-1]
                ang = rng.uniform(0, 2 * math.pi)
                r1 = rng.uniform(0.9, 1.7)
                d = (br + r1) * rng.uniform(0.55, 0.8)
                partes.append(((bx + math.cos(ang) * d) % TILE, (by + math.sin(ang) * d) % TILE, r1))
            for p in partes:
                gotas.append(p)
                g.poner(p)
            break

    for r in radios():
        for _intento in range(60):
            x, y = rng.uniform(0, TILE), rng.uniform(0, TILE)
            if libre(x, y, r):
                gotas.append((x, y, r))
                g.poner((x, y, r))
                break
    return gotas


# ------------------------------------------------------------------- geometria

def casquete(bm, x, y, r, anillos=10, gajos=22):
    """Un casquete de esfera de radio de base r y alto r*ALTURA, apoyado en z = 0."""
    h = r * ALTURA
    R = (r * r + h * h) / (2 * h)       # radio de la esfera de la que sale el casquete
    z0 = h - R                          # centro de esa esfera
    tope = bm.verts.new((x, y, h))
    previo = None
    for i in range(1, anillos + 1):
        # se reparte por angulo y no por altura: asi el borde, que es donde la
        # pendiente cambia mas, tiene mas anillos
        a = math.asin(r / R) * i / anillos
        rr = R * math.sin(a)
        zz = z0 + R * math.cos(a)
        anillo = [bm.verts.new((x + rr * math.cos(2 * math.pi * k / gajos),
                                y + rr * math.sin(2 * math.pi * k / gajos), zz))
                  for k in range(gajos)]
        if previo is None:
            for k in range(gajos):
                bm.faces.new((tope, anillo[k], anillo[(k + 1) % gajos]))
        else:
            for k in range(gajos):
                bm.faces.new((previo[k], anillo[k], anillo[(k + 1) % gajos], previo[(k + 1) % gajos]))
        previo = anillo


def construir(gotas):
    bm = bmesh.new()
    for (x, y, r) in gotas:
        # las que cruzan un borde se repiten del otro lado: el azulejo no tiene costura
        for dx in (-TILE, 0, TILE):
            for dy in (-TILE, 0, TILE):
                cx, cy = x + dx, y + dy
                if -r - 1 < cx < TILE + r + 1 and -r - 1 < cy < TILE + r + 1:
                    casquete(bm, cx - TILE / 2, cy - TILE / 2, r)
    me = bpy.data.meshes.new('gotas')
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    ob = bpy.data.objects.new('gotas', me)
    bpy.context.collection.objects.link(ob)
    return ob


def plano(nombre, lado, z):
    me = bpy.data.meshes.new(nombre)
    h = lado / 2
    me.from_pydata([(-h, -h, z), (h, -h, z), (h, h, z), (-h, h, z)], [], [(0, 1, 2, 3)])
    me.uv_layers.new(name='UVMap')
    uv = me.uv_layers['UVMap'].data
    for i, (u, v) in enumerate(((0, 0), (1, 0), (1, 1), (0, 1))):
        uv[i].uv = (u, v)
    ob = bpy.data.objects.new(nombre, me)
    bpy.context.collection.objects.link(ob)
    return ob


# --------------------------------------------------------------------- horneado

def material_espesor():
    """Emision = altura sobre el vidrio / HMAX. Es el espesor de agua en ese punto."""
    m = bpy.data.materials.new('espesor')
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    geo = nt.nodes.new('ShaderNodeNewGeometry')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    div = nt.nodes.new('ShaderNodeMath')
    div.operation = 'DIVIDE'
    div.inputs[1].default_value = HMAX
    cl = nt.nodes.new('ShaderNodeClamp')
    em = nt.nodes.new('ShaderNodeEmission')
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(geo.outputs['Position'], sep.inputs[0])
    nt.links.new(sep.outputs['Z'], div.inputs[0])
    nt.links.new(div.outputs[0], cl.inputs['Value'])
    nt.links.new(cl.outputs[0], em.inputs['Color'])
    nt.links.new(em.outputs[0], out.inputs['Surface'])
    return m


def hornear(size, out):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        for tipo in ('OPTIX', 'CUDA', 'HIP', 'ONEAPI'):
            try:
                prefs.compute_device_type = tipo
                prefs.get_devices()
                if any(d.type == tipo for d in prefs.devices):
                    for d in prefs.devices:
                        d.use = True
                    sc.cycles.device = 'GPU'
                    print('horneado en GPU', tipo)
                    break
            except TypeError:
                continue
    except Exception as e:  # noqa: BLE001
        print('horneado en CPU:', e)

    gotas_ob = bpy.data.objects['gotas']
    piso = bpy.data.objects['piso']
    azulejo = bpy.data.objects['azulejo']

    mat_e = material_espesor()
    for o in (gotas_ob, piso):
        o.data.materials.append(mat_e)

    mat_a = bpy.data.materials.new('azulejo')
    mat_a.use_nodes = True
    azulejo.data.materials.append(mat_a)
    nodo = mat_a.node_tree.nodes.new('ShaderNodeTexImage')
    mat_a.node_tree.nodes.active = nodo

    bpy.ops.object.select_all(action='DESELECT')
    gotas_ob.select_set(True)
    piso.select_set(True)
    azulejo.select_set(True)
    bpy.context.view_layer.objects.active = azulejo

    bk = sc.render.bake
    bk.use_selected_to_active = True
    # el rayo sale 3 mm por encima del vidrio y baja: las gotas mas gordas miden 1,05
    bk.cage_extrusion = 3.0
    bk.max_ray_distance = 3.5
    bk.margin = 0  # el azulejo se repite: no hay borde que desbordar

    img_n = bpy.data.images.new('normal', size, size, float_buffer=False)
    img_n.colorspace_settings.name = 'Non-Color'
    nodo.image = img_n
    sc.cycles.samples = 4
    bk.normal_space = 'TANGENT'
    bpy.ops.object.bake(type='NORMAL')

    img_h = bpy.data.images.new('espesor', size, size, float_buffer=True)
    img_h.colorspace_settings.name = 'Non-Color'
    nodo.image = img_h
    # el espesor si necesita muestras: es lo que suaviza el borde de cada gota
    sc.cycles.samples = 16
    bpy.ops.object.bake(type='EMIT')

    """
    UNA SOLA TEXTURA, tres canales: R y G la normal (x e y; z se reconstruye en el
    shader, porque una normal de agua sobre vidrio siempre mira hacia afuera), B el
    espesor. Bajar una imagen en vez de dos, y una sola lectura de textura por pixel.
    """
    import numpy as np
    n = np.array(img_n.pixels[:], dtype=np.float32).reshape(size, size, 4)
    h = np.array(img_h.pixels[:], dtype=np.float32).reshape(size, size, 4)
    o = np.ones((size, size, 4), dtype=np.float32)
    o[..., 0] = n[..., 0]
    o[..., 1] = n[..., 1]
    o[..., 2] = np.clip(h[..., 0], 0, 1)
    img = bpy.data.images.new('gotas', size, size, alpha=False, float_buffer=False)
    img.colorspace_settings.name = 'Non-Color'
    img.pixels[:] = o.ravel()
    img.filepath_raw = out + '.png'
    img.file_format = 'PNG'
    img.save()
    print('GUARDADO', out + '.png')
    print('cobertura (espesor > 0):', float((h[..., 0] > 0.01).mean()))


def main():
    C.reset_scene()
    size = int(C.arg('size', '2048'))
    out = os.path.join(ROOT, C.arg('out', os.path.join('public', 'textures', 'gotas')))
    gotas = repartir()
    print('gotas:', len(gotas))
    construir(gotas)
    plano('piso', TILE * 1.1, -0.001)
    plano('azulejo', TILE, 0.0)
    hornear(size, out)


main()
