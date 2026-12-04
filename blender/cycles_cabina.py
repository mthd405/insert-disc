"""
La vara objetiva: la toma de cabina renderizada en Cycles.

    blender -b -P blender/cycles_cabina.py -- --out docs/capturas/R0-cycles-cabina.png

Para qué sirve. Comparar la escena web contra una foto de referencia dice poco: la foto
tiene otro auto, otra calle y otro lente, así que cuando algo no se parece no se sabe
si es la luz, el material o que simplemente es otra cosa. Este render tiene EL MISMO
modelo, LA MISMA cámara y LAS MISMAS luces que la escena web. Lo único distinto es el
motor: acá hay trazado de rayos con rebotes de verdad, sombras de contacto y
reflexiones especulares completas. Entonces toda diferencia que quede entre esta imagen
y `?raw=1` es, por descarte, algo que la escena web no está haciendo. Eso es lo que se
puede arreglar.

Los materiales son los mismos sets PBR que usa el navegador (public/textures/, ver
scripts/bajar_texturas.py), mapeados en metros por proyección de caja. No se usan las
UV del modelo: son las de un modelo de Sketchfab de 2009, hechas para una textura
pintada a mano, y estiran el grano de formas distintas en cada pieza.

Qué NO es: no es el objetivo artístico final. Es el techo técnico del motor — hasta
dónde da esta geometría con estas luces. La escena web no va a igualarlo nunca del
todo (no tiene rebotes), pero la distancia que queda es la medida de cuánto falta.
"""
import math
import os
import sys

import bpy
import mathutils

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, 'lib'))

import common as C          # noqa: E402
import car_interior as CI   # noqa: E402

ROOT = os.path.dirname(HERE)
TEX = os.path.join(ROOT, 'public', 'textures')

# --------------------------------------------------------------- la cámara web
#
# Copiada de POSES.cabin en src/scene/DriverCamera.tsx. El fov de three es VERTICAL;
# en Blender eso se consigue con sensor_fit vertical y alto de sensor 24 mm, que es
# el alto de un cuadro de 35 mm. Con eso, 35 mm de lente dan el mismo encuadre de los
# dos lados y la comparación es válida píxel a píxel.
CAM_POS = (-0.3657, 0.782, 0.887)
CAM_LOOK = (-0.3657, 0.2684, -1.9987)
CAM_LENS = 35.0
CAM_NEAR = 0.05           # el near de la cámara web, en src/App.tsx

# Las zonas que la escena web no dibuja. Es una sola y la razón es simple: estás
# sentado en el asiento. Ver HIDDEN en src/scene/Interior.tsx.
OCULTAS = {'asientos'}

# ----------------------------------------------------------------- las luces
#
# Las mismas que src/scene/Lighting.tsx. Las potencias NO son las de three (una está
# en candelas y la otra en watts, y la conversión depende del espectro): están
# calibradas para que la exposición resultante sea la misma. Lo que se copia exacto, y
# es lo que importa para la forma, son las POSICIONES, los TAMAÑOS y los COLORES.
#
# El farol de sodio y el rebote del asfalto ya estaban en car_interior.BAKE_LIGHTS y
# se reusan desde ahí: si mañana se mueve el farol, se mueve en un solo lado.

# (posición, rotación euler XYZ, ancho, alto, color, potencia)
#
# Las dos luces de área son la pieza central. Una fuente puntual deja un punto de
# brillo sobre una superficie curva; una fuente alargada deja una FRANJA, y la franja
# estirándose sobre la curva es literalmente lo que cuenta la curva. Por eso un
# fotógrafo de autos usa paneles de dos metros y no flashes.
#
# Las potencias. Una luz de área de 1,45 × 0,4 m a treinta centímetros del tablero
# abarca unos 6 estereorradianes vistos desde ahí: casi la mitad del cielo de esa
# superficie. Con 26 W eso da una irradiancia de 90 W/m², veinte veces la de un farol
# de calle a seis metros, y la cabina sale blanca. 1,6 W deja el tablero en torno a
# 0,1 en lineal, que después de AgX es el gris apenas legible de la referencia.
AREAS = [
    # la calle iluminada entrando por el parabrisas: ancha, baja y cálida
    ((0, 0.74, -0.47), (-0.72, 0, 0), 1.45, 0.4, (1.0, 0.69, 0.4), 1.6),
    # la ventanilla del conductor: angosta, alta y fría. Es la que deja el filo de luz
    # en el canto izquierdo del tablero y en el aro del volante.
    ((-0.7, 0.74, 0.1), (0, math.pi / 2, 0), 0.75, 0.3, (0.62, 0.75, 0.91), 0.9),
]

# Las luces puntuales de BAKE_LIGHTS están en la escala del horneado, que se normaliza
# aparte. Para un render directo hay que bajarlas.
PUNTUALES = 0.25
# Los colores de los carteles vienen de three, donde un emisivo es solo un color
# brillante y no ilumina nada. En Cycles sí ilumina, así que hay que traducirlos.
EMISIVOS = 0.45

# Los carteles cercanos de src/scene/City.tsx, como geometría emisiva. No son luces:
# son lo que la cabina REFLEJA. Sin ellos el interior refleja negro y un plástico que
# refleja negro no se lee como plástico, se lee como cartón pintado.
# (posición, tamaño, color, rotación en Y)
CARTELES = [
    ((2.35, 1.95, -3.2), (0.5, 2.3), (7.5, 0.8, 1.0), 0.0),
    ((-2.6, 2.35, -5.6), (0.45, 1.9), (7.2, 3.4, 0.9), 0.0),
    ((1.15, 1.22, -10.2), (2.4, 0.62), (7.0, 1.9, 0.5), 0.0),
    ((-2.3, 1.05, -13.5), (1.8, 0.5), (6.2, 0.7, 0.9), 0.0),
    # las vidrieras de la vereda de enfrente: grandes, tibias y bajas
    ((-4.5, 2.1, -11.0), (3.8, 2.6), (1.75, 1.22, 0.7), math.pi / 2),
    ((4.4, 1.35, -7.5), (3.0, 2.2), (1.1, 0.8, 0.55), -math.pi / 2),
]


# ------------------------------------------------------------------ materiales

def img(path, no_color=False):
    im = bpy.data.images.load(path, check_existing=True)
    if no_color:
        im.colorspace_settings.name = 'Non-Color'
    return im


def voltear(nt, geom, normal_out):
    """
    Da vuelta la normal cuando se mira una cara por detrás.

    Hace falta porque este modelo se hizo para verse DESDE AFUERA: buena parte del
    techo y de los paneles tiene las normales apuntando hacia la calle. El navegador
    resuelve eso descartando las caras traseras —y por eso el auto parecía
    descapotable hasta la ronda pasada—, pero Cycles las dibuja igual, y una cara
    cuya normal apunta al otro lado no recibe luz: sale negra.

    Backfacing vale 0 o 1, así que (1 - 2·b) vale +1 o -1 y multiplicar por eso es
    todo lo que hace falta. Sin nodos de mezcla, que cambian de nombre entre versiones.
    """
    sign = nt.nodes.new('ShaderNodeMath')
    sign.operation = 'MULTIPLY_ADD'
    sign.inputs[1].default_value = -2.0
    sign.inputs[2].default_value = 1.0
    nt.links.new(geom.outputs['Backfacing'], sign.inputs[0])
    esc = nt.nodes.new('ShaderNodeVectorMath')
    esc.operation = 'SCALE'
    nt.links.new(normal_out, esc.inputs[0])
    nt.links.new(sign.outputs['Value'], esc.inputs['Scale'])
    return esc.outputs['Vector']


def pbr(name, carpeta, escala, tinte=None, rough_mul=1.0, rough_add=0.0,
        normal=0.5, desgaste=0.0, specular=0.5, doble=False):
    """
    Un material PBR con proyección de caja, en metros.

    `escala` es cuántas veces se repite la textura por metro. No es un número de
    gusto: el poro de un cuero mide medio milímetro, así que una textura de 1 K que
    cubre 25 cm da 4 repeticiones por metro y el poro cae donde tiene que caer. Si se
    ve el patrón repetirse, está mal; si no se ve el grano de cerca, también.

    `desgaste` mezcla el mapa de uso sobre la rugosidad: 0 es una pieza de museo, 1 es
    una pieza con veinte años de manos encima.
    """
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes['Principled BSDF']

    # La coordenada es la POSICIÓN EN EL MUNDO, en metros, no las UV del modelo.
    # Las UV vienen de un modelo de Sketchfab de 2009, hechas para una textura
    # pintada a mano: estiran el grano distinto en cada pieza, y un grano que cambia
    # de tamaño de una pieza a la de al lado es de las cosas que más delatan un
    # render. En metros, el poro mide lo que mide en todos lados.
    coord = nt.nodes.new('ShaderNodeNewGeometry')
    mapn = nt.nodes.new('ShaderNodeMapping')
    mapn.inputs['Scale'].default_value = (escala, escala, escala)
    nt.links.new(coord.outputs['Position'], mapn.inputs['Vector'])

    def tex(archivo, no_color):
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = img(os.path.join(TEX, carpeta, archivo), no_color)
        t.projection = 'BOX'
        # la mezcla entre las tres caras de la proyección. 0.3 es suficiente para que
        # no se vea la costura y poco para que el grano no se vuelva papilla
        t.projection_blend = 0.3
        nt.links.new(mapn.outputs['Vector'], t.inputs['Vector'])
        return t

    color = tex('color.jpg', False)
    if tinte:
        # multiplicación de color con VectorMath y no con un nodo Mix: los nodos de
        # mezcla cambiaron de nombre y de sockets entre versiones de Blender, y un
        # producto de tres canales es exactamente eso
        mul = nt.nodes.new('ShaderNodeVectorMath')
        mul.operation = 'MULTIPLY'
        mul.inputs[1].default_value = tinte
        nt.links.new(color.outputs['Color'], mul.inputs[0])
        nt.links.new(mul.outputs['Vector'], bsdf.inputs['Base Color'])
    else:
        nt.links.new(color.outputs['Color'], bsdf.inputs['Base Color'])

    rough = tex('rough.jpg', True)

    # el rango útil del mapa de rugosidad: `rough_add` es el piso (lo más pulido que
    # llega a estar esta superficie) y `rough_mul` cuánto recorrido tiene por encima
    ramp = nt.nodes.new('ShaderNodeMapRange')
    ramp.inputs['To Min'].default_value = max(0.03, rough_add)
    ramp.inputs['To Max'].default_value = min(1.0, rough_mul + rough_add)
    nt.links.new(rough.outputs['Color'], ramp.inputs['Value'])
    rsrc = ramp.outputs['Result']

    if desgaste > 0:
        # El mapa de uso va a una escala MUCHO más grande que el grano: el desgaste
        # son manchones de diez centímetros, no textura. Es lo que hace que el aro
        # del volante brille donde se agarra y no en el resto.
        d = nt.nodes.new('ShaderNodeTexImage')
        d.image = img(os.path.join(TEX, 'desgaste', 'rough.jpg'), True)
        d.projection = 'BOX'
        d.projection_blend = 0.3
        md = nt.nodes.new('ShaderNodeMapping')
        md.inputs['Scale'].default_value = (escala * 0.09,) * 3
        nt.links.new(coord.outputs['Position'], md.inputs['Vector'])
        nt.links.new(md.outputs['Vector'], d.inputs['Vector'])
        # el mapa de uso no reemplaza la rugosidad: la multiplica, en una banda
        # angosta alrededor de 1, para que la superficie siga siendo la misma
        esc = nt.nodes.new('ShaderNodeMapRange')
        esc.inputs['To Min'].default_value = 1.0 - desgaste * 0.75
        esc.inputs['To Max'].default_value = 1.0 + desgaste * 0.3
        nt.links.new(d.outputs['Color'], esc.inputs['Value'])
        prod = nt.nodes.new('ShaderNodeMath')
        prod.operation = 'MULTIPLY'
        nt.links.new(rsrc, prod.inputs[0])
        nt.links.new(esc.outputs['Result'], prod.inputs[1])
        rsrc = prod.outputs['Value']

    nt.links.new(rsrc, bsdf.inputs['Roughness'])

    nm = tex('normal.jpg', True)
    nmap = nt.nodes.new('ShaderNodeNormalMap')
    nmap.inputs['Strength'].default_value = normal
    nt.links.new(nm.outputs['Color'], nmap.inputs['Color'])
    nt.links.new(voltear(nt, coord, nmap.outputs['Normal']), bsdf.inputs['Normal'])

    for clave in ('Specular IOR Level', 'Specular'):
        if clave in bsdf.inputs:
            bsdf.inputs[clave].default_value = specular
            break

    if not doble:
        # Descarte de caras traseras, para que la comparación sea válida.
        #
        # El navegador no dibuja las caras que le dan la espalda, y eso no es un
        # detalle: es lo que saca de en medio la chapa exterior de la puerta, que en
        # el modelo está entre vos y la ventanilla. Cycles las dibuja todas, así que
        # sin esto el render tendría un panel negro a la izquierda que la escena web
        # no tiene, y la mitad de la comparación sería ruido.
        #
        # No hay una casilla para esto en Cycles —`use_backface_culling` es solo de
        # EEVEE—, así que se hace con un transparente: la cara trasera deja pasar la
        # luz tal cual, que es exactamente "no estar".
        transp = nt.nodes.new('ShaderNodeBsdfTransparent')
        mix = nt.nodes.new('ShaderNodeMixShader')
        nt.links.new(coord.outputs['Backfacing'], mix.inputs['Fac'])
        nt.links.new(bsdf.outputs['BSDF'], mix.inputs[1])
        nt.links.new(transp.outputs['BSDF'], mix.inputs[2])
        nt.links.new(mix.outputs['Shader'], nt.nodes['Material Output'].inputs['Surface'])
    return mat


def materiales():
    """
    Un material por zona.

    Los tintes son multiplicadores sobre el albedo de la textura, y los valores
    salen de la física, no del gusto: el plástico negro de un tablero tiene un albedo
    de 0,04 a 0,06 — es gris muy oscuro, no negro. Pintarlo de negro absoluto es
    exactamente lo que hace que un interior no se entienda: una superficie que no
    devuelve nada solo existe donde le pega una luz rasante.
    """
    cuero = pbr('m_cuero', 'cuero', 7.0, tinte=(0.85, 0.82, 0.80), rough_mul=0.5,
                rough_add=0.22, normal=0.45, desgaste=0.55)
    volante = pbr('m_volante', 'cuero', 11.0, tinte=(0.95, 0.92, 0.90), rough_mul=0.42,
                  rough_add=0.16, normal=0.4, desgaste=0.8)
    plastico = pbr('m_plastico', 'plastico', 5.0, tinte=(1.25, 1.2, 1.15), rough_mul=0.4,
                   rough_add=0.34, normal=0.35, desgaste=0.35)
    puerta = pbr('m_puerta', 'plastico', 4.0, tinte=(1.1, 1.06, 1.0), rough_mul=0.4,
                 rough_add=0.46, normal=0.4, desgaste=0.5)
    # El techo va a doble cara, como en la escena web: sus normales apuntan hacia
    # AFUERA (el modelo se hizo para verse por fuera) y desde el asiento se mira su
    # cara trasera. Es la única excepción al descarte.
    tela = pbr('m_tela', 'tela', 9.0, tinte=(0.16, 0.155, 0.15), rough_mul=0.25,
               rough_add=0.72, normal=0.6, specular=0.25, doble=True)
    alfombra = pbr('m_alfombra', 'alfombra', 6.0, tinte=(0.42, 0.42, 0.45), rough_mul=0.2,
                   rough_add=0.78, normal=0.7, specular=0.2)

    espejo = bpy.data.materials.new('m_espejo')
    espejo.use_nodes = True
    b = espejo.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (0.58, 0.6, 0.63, 1)
    b.inputs['Metallic'].default_value = 1.0
    b.inputs['Roughness'].default_value = 0.08

    return {
        'techo': tela, 'piso': alfombra, 'puertas': puerta, 'tablero': plastico,
        'consola': plastico, 'asientos': cuero, 'pilares': tela, 'espejo': espejo,
        'resto': plastico, 'volante': volante, 'well': plastico, 'lid': plastico,
    }


# --------------------------------------------------------------------- escena

def panel_emisivo(nombre, pos, size, color, rot=(0, 0, 0)):
    """Un rectángulo que emite. Es lo que la cabina refleja, no lo que la ilumina."""
    ob = C.plane(nombre, size[0], size[1], loc=pos, rot=rot)
    mat = bpy.data.materials.new('e_' + nombre)
    mat.use_nodes = True
    nt = mat.node_tree
    for n in list(nt.nodes):
        if n.type != 'OUTPUT_MATERIAL':
            nt.nodes.remove(n)
    em = nt.nodes.new('ShaderNodeEmission')
    em.inputs['Color'].default_value = (*[min(1.0, c / max(color)) for c in color], 1)
    em.inputs['Strength'].default_value = max(color) * EMISIVOS
    nt.links.new(em.outputs['Emission'], nt.nodes['Material Output'].inputs['Surface'])
    C.assign(ob, mat)
    return ob


def montar_luces():
    # el farol de sodio y el rebote frío del asfalto, los mismos del horneado
    for loc, col, power, radius in CI.BAKE_LIGHTS:
        ld = bpy.data.lights.new('luz', 'POINT')
        ld.energy = power * PUNTUALES
        ld.color = col
        ld.shadow_soft_size = radius
        ob = bpy.data.objects.new('luz', ld)
        bpy.context.collection.objects.link(ob)
        ob.location = loc

    for pos, rot, w, h, col, power in AREAS:
        ld = bpy.data.lights.new('area', 'AREA')
        ld.shape = 'RECTANGLE'
        ld.size, ld.size_y = w, h
        ld.energy = power
        ld.color = col
        ob = bpy.data.objects.new('area', ld)
        bpy.context.collection.objects.link(ob)
        ob.location = pos
        ob.rotation_euler = rot

    for i, (pos, size, col, rotY) in enumerate(CARTELES):
        panel_emisivo('cartel%d' % i, pos, size, col, rot=(0, rotY, 0))

    # el cielo: naranja sucio de ciudad nublada, nunca negro
    w = bpy.data.worlds.new('cielo')
    bpy.context.scene.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes['Background']
    bg.inputs[0].default_value = (0.09, 0.068, 0.05, 1)
    bg.inputs[1].default_value = 0.12


def montar_camara():
    cam_data = bpy.data.cameras.new('cam')
    cam_data.lens = CAM_LENS
    cam_data.sensor_fit = 'VERTICAL'
    cam_data.sensor_height = 24.0
    cam_data.clip_start = CAM_NEAR
    cam = bpy.data.objects.new('cam', cam_data)
    bpy.context.collection.objects.link(cam)
    cam.location = CAM_POS
    d = (mathutils.Vector(CAM_LOOK) - mathutils.Vector(CAM_POS)).normalized()
    # La orientación se arma a mano a partir de adelante y arriba, y no con
    # to_track_quat. Ese método busca el "arriba" más parecido al eje Z DEL MUNDO,
    # porque Blender es Z arriba; esta escena está construida en el espacio de la web,
    # que es Y arriba. El resultado es una toma dada vuelta: el tablero arriba y el
    # retrovisor abajo. Con los dos vectores en la mano no hay nada que adivinar.
    uz = -d                                      # la cámara mira por su -Z
    ux = mathutils.Vector((0, 1, 0)).cross(uz).normalized()
    uy = uz.cross(ux).normalized()
    cam.rotation_euler = mathutils.Matrix((
        (ux.x, uy.x, uz.x),
        (ux.y, uy.y, uz.y),
        (ux.z, uy.z, uz.z),
    )).to_euler()
    bpy.context.scene.camera = cam
    return cam


def main():
    C.argv_after_dashdash()
    out = C.arg('out', 'docs/capturas/R0-cycles-cabina.png')
    if not os.path.isabs(out):
        out = os.path.join(ROOT, out)
    samples = int(C.arg('samples', '400'))
    res = (int(C.arg('w', '1280')), int(C.arg('h', '800')))

    body, wheel, _ = CI.load(None)
    partes = CI.separate_parts(body)
    zonas = CI.group_by_zone(partes)
    well, lid = CI.build_console()

    mats = materiales()
    for z, ob in zonas.items():
        C.assign(ob, mats[z])
        # El asiento del conductor no se dibuja, igual que en la escena web: estás
        # sentado en él, y la cámara queda literalmente dentro de la malla. Sin esto
        # el cuadro es una mancha negra con el tablero asomando por el costado.
        if z in OCULTAS:
            ob.hide_render = True
    C.assign(wheel, mats['volante'])
    C.assign(well, mats['well'])
    C.assign(lid, mats['lid'])

    montar_luces()
    montar_camara()

    sc = CI.setup_cycles(samples=samples)
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = False
    # AgX y no Standard: es el mismo revelado que usa una cámara de verdad para no
    # quemar las luces. Sin él, los carteles se van a blanco puro y la cabina queda
    # negra, que es justo el problema que este render tiene que ayudar a diagnosticar.
    try:
        sc.view_settings.view_transform = 'AgX'
    except Exception:
        sc.view_settings.view_transform = 'Filmic'
    sc.view_settings.look = 'None'
    sc.view_settings.exposure = float(C.arg('exposure', '0'))
    # los rebotes importan: la mitad de la luz que ve el tablero rebotó antes en el
    # techo o en la puerta. Es lo que un lightmap guarda y el navegador no sabe hacer.
    sc.cycles.max_bounces = 8
    sc.cycles.diffuse_bounces = 6
    sc.cycles.glossy_bounces = 6

    os.makedirs(os.path.dirname(out), exist_ok=True)
    sc.render.image_settings.file_format = 'PNG'
    sc.render.filepath = out
    print('render %dx%d, %d muestras -> %s' % (res[0], res[1], samples, out))
    bpy.ops.render.render(write_still=True)
    print('listo')


if __name__ == '__main__':
    main()
