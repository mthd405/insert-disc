"""
Las luces de la escena, en un solo lugar.

Las usan los dos lados del pipeline:

  * `blender/cycles_cabina.py`, que renderiza la vara objetiva (R0).
  * el horneado de `blender/car_interior.py`, que guarda la luz rebotada en un
    lightmap para que el navegador la tenga sin calcular nada.

Que sea un solo archivo no es prolijidad: si el farol se mueve en un lado y no en el
otro, la comparación entre el render y la escena web deja de medir nada, que es
exactamente para lo que existe el render.

Las coordenadas son las de la ESCENA WEB —auto mirando a -Z, ancho en X, altura en Y—
aunque Blender sea Z arriba. Todo el pipeline trabaja así desde el principio; lo único
que hay que recordar es que la cámara necesita que le pasen el "arriba" a mano, porque
`to_track_quat` busca el eje Z.

SOBRE LAS POTENCIAS. No se pueden copiar de three. three mide una luz puntual en
candelas y Blender en watts, y la conversión depende del espectro; peor todavía con
las de área, donde three usa radiancia y Blender potencia total. Lo que se copia
exacto, y es lo único que importa para la forma, son las POSICIONES, los TAMAÑOS y los
COLORES. Las potencias están calibradas para que la irradiancia sobre el tablero ronde
los 2 W/m², que es el presupuesto que fija `src/scene/Lighting.tsx` desde que el
albedo del interior pasó a valores reales.
"""
import math

# ---------------------------------------------------------------- puntuales
#
# (posición, color, potencia en watts, radio de la fuente)
#
# El radio importa más de lo que parece: es lo que decide si la sombra tiene el borde
# duro o blando. Un farol de sodio es un tubo de medio metro a seis metros de altura,
# así que sus sombras adentro del auto son suaves; ponerlo con radio cero da sombras
# de recorte que delatan el render al instante.
PUNTUALES = [
    ((-1.6, 6.4, -9.0), (1.0, 0.59, 0.25), 650.0, 1.2),    # farol de sodio
    ((3.4, 4.2, -11.0), (1.0, 0.14, 0.25), 225.0, 0.9),    # cartel rojo del hotel
    ((-2.2, 0.4, -3.0), (0.18, 0.35, 0.53), 65.0, 1.5),    # rebote frío del asfalto
]

# ------------------------------------------------------------------- áreas
#
# (posición, rotación euler XYZ, ancho, alto, color, potencia)
#
# Son la pieza central y la razón es geométrica: una fuente puntual deja sobre una
# superficie curva un PUNTO de brillo, y un punto no cuenta nada de la curva; una
# fuente alargada deja una FRANJA, y la franja estirándose a lo largo de la curva es
# literalmente lo que dibuja la curva. Es por lo que un fotógrafo de autos trabaja con
# paneles de dos metros y no con flashes.
#
# Y es lo que de verdad pasa adentro de un auto: por el parabrisas no entra una
# lamparita, entra un rectángulo de calle iluminada de metro y medio por medio metro.
#
# OJO CON LAS ROTACIONES: una luz de área emite hacia su -Z LOCAL, tanto en three como
# en Blender. Las tres estaban al revés —apuntando a la calle y al capó en vez de a la
# cabina— y se descubrió recién en el pulido de la ronda 9, mirando por qué la cara
# frontal del tablero quedaba negra. Ver la nota larga en src/scene/Lighting.tsx.
AREAS = [
    # la calle entrando por el parabrisas: ancha, baja y cálida, hacia abajo y atrás
    ((0, 0.74, -0.47), (-2.42, 0, 0), 1.45, 0.4, (1.0, 0.69, 0.4), 1.6),
    # la ventanilla del conductor: angosta, alta y fría. La que deja el filo de luz en
    # el canto izquierdo del tablero y en el aro del volante. Está a la izquierda, así
    # que emite hacia +X.
    ((-0.7, 0.74, 0.1), (0, -math.pi / 2, 0), 0.75, 0.3, (0.62, 0.75, 0.91), 0.9),
    # la del acompañante: más lejos y más tenue, del color del hotel
    ((0.72, 0.74, 0.05), (0, math.pi / 2, 0), 0.75, 0.3, (1.0, 0.76, 0.66), 0.45),
]

# ----------------------------------------------------------------- emisivos
#
# Los carteles cercanos de src/scene/City.tsx. No son luces: son lo que la cabina
# REFLEJA. Sin ellos el interior refleja negro, y un plástico que refleja negro no se
# lee como plástico sino como cartón pintado.
#
# Ojo: en three un emisivo es nada más un color brillante y no ilumina nada; en Cycles
# ilumina de verdad. Por eso los colores HDR de allá (7.5, 0.8, 1.0) hay que
# traducirlos, y de eso se encarga EMISIVOS.
#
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
EMISIVOS = 0.45

# el cielo: naranja sucio de ciudad nublada. Nunca negro, nunca azul.
CIELO = (0.09, 0.068, 0.05)
CIELO_FUERZA = 0.12


def montar(bpy, C, con_carteles=True, con_areas=True):
    """
    Pone las luces en la escena activa. `C` es blender/lib/common.py.

    `con_areas=False` es para el HORNEADO, y la razón es que lo horneado no se puede
    repetir en vivo. Las dos luces de área —la calle entrando por el parabrisas y por
    la ventanilla— se quedan en el navegador, porque son las únicas que pueden dar
    BRILLO ESPECULAR, que es lo que dibuja la curva del tablero y ningún lightmap
    guarda. Si además estuvieran horneadas, su parte difusa entraría dos veces y el
    interior volvería a lavarse: es el mismo error que el farol de sodio de la ronda
    anterior, que estaba en el lightmap y encima era una luz puntual con 26 m de
    alcance.

    Lo que sí se hornea es todo lo que no se mueve y no necesita especular: el farol,
    el rebote del asfalto, los carteles y el cielo. Ahí está el valor del horneado,
    que son los REBOTES: la luz que entra, pega en el tablero y vuelve a aclarar el
    techo. Eso el navegador no lo sabe hacer a ningún precio.
    """
    for loc, col, power, radius in PUNTUALES:
        ld = bpy.data.lights.new('luz', 'POINT')
        ld.energy = power
        ld.color = col
        ld.shadow_soft_size = radius
        ob = bpy.data.objects.new('luz', ld)
        bpy.context.collection.objects.link(ob)
        ob.location = loc

    for pos, rot, w, h, col, power in (AREAS if con_areas else []):
        ld = bpy.data.lights.new('area', 'AREA')
        ld.shape = 'RECTANGLE'
        ld.size, ld.size_y = w, h
        ld.energy = power
        ld.color = col
        ob = bpy.data.objects.new('area', ld)
        bpy.context.collection.objects.link(ob)
        ob.location = pos
        ob.rotation_euler = rot

    if con_carteles:
        for i, (pos, size, col, rotY) in enumerate(CARTELES):
            panel_emisivo(bpy, C, 'cartel%d' % i, pos, size, col, rot=(0, rotY, 0))

    w = bpy.data.worlds.new('cielo')
    bpy.context.scene.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes['Background']
    bg.inputs[0].default_value = (*CIELO, 1)
    bg.inputs[1].default_value = CIELO_FUERZA


def panel_emisivo(bpy, C, nombre, pos, size, color, rot=(0, 0, 0)):
    """Un rectángulo que emite. Es lo que la cabina refleja, no lo que la ilumina."""
    ob = C.plane(nombre, size[0], size[1], loc=pos, rot=rot)
    mat = bpy.data.materials.new('e_' + nombre)
    mat.use_nodes = True
    nt = mat.node_tree
    for n in list(nt.nodes):
        if n.type != 'OUTPUT_MATERIAL':
            nt.nodes.remove(n)
    em = nt.nodes.new('ShaderNodeEmission')
    pico = max(color)
    em.inputs['Color'].default_value = (*[min(1.0, c / pico) for c in color], 1)
    em.inputs['Strength'].default_value = pico * EMISIVOS
    nt.links.new(em.outputs['Emission'], nt.nodes['Material Output'].inputs['Surface'])
    C.assign(ob, mat)
    return ob
