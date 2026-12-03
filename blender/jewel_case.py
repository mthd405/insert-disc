"""
La caja de CD, modelada de verdad.

Por qué esto no se podía hacer con cajas redondeadas en el navegador:

Una caja de CD es un objeto inyectado con tolerancias de décimas de milímetro, y todo
lo que la hace reconocible está en esas décimas. El marco de 4 mm alrededor de la tapa.
El escalón donde se hunde la portada. Los 24 nervios radiales de la bandeja. Los ocho
dientes del hub que agarran el disco por el agujero. Las dos muescas para sacar el disco
con el dedo. Los dos pernos de la bisagra. Y sobre todo el BISEL: ningún canto de
plástico inyectado es vivo, siempre tiene un radio de desmolde, y es ese radio el que
agarra una línea de luz y te dice de qué material está hecha la pieza.

Nada de eso se puede aproximar con primitivas. Es lo mismo que decía el autor de la
referencia: refinó la forma, los biseles y la bisagra para que la tapa cierre a ras.

Medidas: norma de la caja estándar, 142 x 125 x 10 mm.

    blender -b --factory-startup -noaudio -P blender/jewel_case.py -- --out public/models/jewel-case.glb
"""

import math
import os
import sys

import bpy

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lib'))
import common as C  # noqa: E402


# ------------------------------------------------------------------- medidas

W = 142.0        # ancho
H = 125.0        # alto
HALF = 5.0       # espesor de cada mitad: 10 mm cerrada
WALL = 0.8       # espesor de la pared de plástico
SPINE = 6.0      # ancho del lomo, lo que se lee cuando están paradas
HINGE_X = -W / 2 + 2.0   # eje de la bisagra, contra el borde izquierdo
HINGE_Y = 48.0           # separación de los dos pernos
DISC_R = 60.0
HUB_R = 8.2

BEVEL = 0.35     # radio de desmolde. Chico, pero es TODO lo que hace que se vea real
SEG = 2


# ---------------------------------------------------------------------- base


def build_base():
    """
    La mitad de atrás. Transparente: a través de ella se lee la contratapa.
    Las paredes laterales son más anchas (6 mm) porque son los lomos.
    """
    ob = C.box('case_base', (W, H, HALF), (0, 0, -HALF / 2))

    # el hueco interior, abierto hacia adelante
    cav = C.box('cav', (W - SPINE * 2, H - 6.0, HALF), (0, 0, -HALF / 2 + WALL + 0.2))
    C.boolean(ob, cav)

    # las dos orejas de la bisagra, que suben al territorio de la tapa
    ears = []
    for s in (-1, 1):
        e = C.box(f'ear{s}', (4.0, 10.0, HALF - 0.6), (HINGE_X, s * HINGE_Y, HALF / 2 - 0.3))
        # el alojamiento donde entra el perno
        hole = C.cylinder('h', 1.9, 6.0, (HINGE_X, s * HINGE_Y, HALF / 2 - 0.3), segments=20)
        hole.rotation_euler = (math.pi / 2, 0, 0)
        bpy.context.view_layer.update()
        C.apply_modifiers(hole)
        # el booleano necesita la rotación aplicada en la malla
        C.activate(hole)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
        C.boolean(e, hole)
        ears.append(e)

    ob = C.join([ob] + ears, 'case_base')
    C.bevel(ob, BEVEL, SEG)
    C.smooth_by_angle(ob, 32)
    return ob


# ----------------------------------------------------------------------- tapa


def build_lid():
    """
    La mitad de adelante. El marco del frente y el escalón interior son lo que
    hace que, mirándola de frente, se lea como una tapa y no como un vidrio.
    """
    ob = C.box('case_lid', (W, H, HALF), (0, 0, HALF / 2))

    # hueco interior: acá va el librito
    cav = C.box('cav', (W - 3.0, H - 3.0, HALF - WALL), (0, 0, HALF / 2 - 0.4))
    C.boolean(ob, cav)

    # el escalón del frente: deja un marco de 4 mm todo alrededor
    step = C.box('step', (W - 8.0, H - 8.0, 1.2), (0, 0, HALF + 0.1))
    C.boolean(ob, step)

    # los dos pernos de la bisagra
    pins = []
    for s in (-1, 1):
        p = C.cylinder('pin', 1.7, 9.0, (0, 0, 0), segments=20)
        p.rotation_euler = (math.pi / 2, 0, 0)
        p.location = (HINGE_X, s * HINGE_Y, HALF / 2)
        bpy.context.view_layer.update()
        C.activate(p)
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=False)
        pins.append(p)

    # las dos lengüetas que sujetan el librito
    tabs = []
    for s in (-1, 1):
        tabs.append(C.box('tab', (2.2, 16.0, 2.0), (-W / 2 + 4.5, s * 30.0, 1.4)))

    ob = C.join([ob] + tabs, 'case_lid')
    C.bevel(ob, BEVEL, SEG)
    C.smooth_by_angle(ob, 32)

    pins_ob = C.join(pins, 'lid_pins')
    C.bevel(pins_ob, 0.2, 1)
    C.smooth_by_angle(pins_ob, 40)
    ob = C.join([ob, pins_ob], 'case_lid')

    return ob


# -------------------------------------------------------------------- bandeja


def build_tray():
    """
    La bandeja negra. Es la pieza con más detalle de toda la caja y la que más
    se mira: cuando abrís el estuche, esto es lo que tenés enfrente.
    """
    T = 4.4
    ob = C.box('case_tray', (W - SPINE * 2 - 0.6, H - 6.6, T), (0, 0, -HALF + WALL + T / 2))
    zc = -HALF + WALL + T  # cara de arriba de la bandeja: +0.2

    # El hundido donde queda el disco. Las cotas en Z de esta pieza están todas
    # referidas al PISO del hundido (PIT), no a la cara de arriba: así el disco
    # apoya sobre el reborde y no queda enterrado en el plástico.
    PIT = zc - 3.0
    pit = C.cylinder('pit', DISC_R + 1.5, 4.0, (0, 0, PIT + 2.0), segments=96)
    C.boolean(ob, pit)

    # las dos muescas para sacar el disco con el dedo
    for s in (-1, 1):
        notch = C.cylinder('notch', 15.0, 8.0, (s * (W / 2 - SPINE - 0.3), 0, zc - 1.0), segments=40)
        C.boolean(ob, notch)

    parts = [ob]

    # el reborde sobre el que apoya el disco, para que no roce el fondo
    ring = C.tube('ring', DISC_R - 0.5, DISC_R - 2.5, 0.7, (0, 0, PIT + 0.35), segments=96)
    parts.append(ring)

    # los nervios radiales: refuerzan la bandeja y son lo que se ve por debajo del disco
    for i in range(24):
        a = (i / 24) * math.tau
        rib = C.box('rib', (34.0, 1.4, 0.5), (0, 0, 0))
        rib.location = (math.cos(a) * 40.0, math.sin(a) * 40.0, PIT + 0.25)
        rib.rotation_euler = (0, 0, a)
        bpy.context.view_layer.update()
        C.activate(rib)
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=False)
        parts.append(rib)

    # el hub: el cilindro central con los ocho dientes que agarran el disco
    hub = C.cylinder('hub', HUB_R, 3.2, (0, 0, PIT + 1.6), segments=32)
    parts.append(hub)
    for i in range(8):
        a = (i / 8) * math.tau + 0.2
        tooth = C.box('tooth', (3.4, 1.8, 2.4), (0, 0, 0))
        tooth.location = (math.cos(a) * (HUB_R - 0.6), math.sin(a) * (HUB_R - 0.6), PIT + 1.9)
        tooth.rotation_euler = (0, 0, a)
        bpy.context.view_layer.update()
        C.activate(tooth)
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=False)
        parts.append(tooth)

    ob = C.join(parts, 'case_tray')
    C.bevel(ob, 0.22, SEG)
    C.smooth_by_angle(ob, 34)
    ob['pit_z'] = PIT
    return ob


# ----------------------------------------------------------------------- disco


def build_disc():
    """
    El disco. Plano, porque un CD de verdad es plano: los anillos que se ven
    (la zona de amarre, la banda espejada, el área de datos) son ópticos, no
    geométricos. Eso lo resuelve el material del lado del navegador.
    """
    # apoyado sobre el reborde de la bandeja: piso del hundido + alto del reborde
    PIT = -HALF + WALL + 4.4 - 3.0
    ob = C.tube('case_disc', DISC_R, 7.5, 1.2, (0, 0, PIT + 0.7 + 0.6), segments=160)
    C.bevel(ob, 0.12, 1)
    return ob


# -------------------------------------------------- superficies impresas (papel)


def build_art():
    """
    Portada, contratapa y los dos lomos. Son planos con UV de 0 a 1 para que del
    otro lado se les pegue el arte generado por código (o los JPG reales cuando
    lleguen) sin tener que tocar el modelo.
    """
    out = []

    # portada: adentro de la tapa, mirando hacia afuera
    cover = C.plane('art_cover', W - 4.0, H - 4.0, (0, 0, HALF - WALL - 0.15))
    out.append(cover)

    # contratapa: contra el fondo de la base, se lee desde atrás
    inlay = C.plane('art_inlay', W - SPINE * 2 - 1.0, H - 7.0, (0, 0, -HALF + WALL - 0.15),
                    (0, math.pi, 0))
    out.append(inlay)

    # los dos lomos
    for s, name in ((-1, 'art_spine_l'), (1, 'art_spine_r')):
        sp = C.plane(name, HALF * 2 - 1.2, H - 7.0, (0, 0, 0), (0, 0, 0))
        # El plano nace en XY. Un giro de 90° sobre Y pasa su ancho al eje Z (el espesor
        # de la caja) y su normal al eje X, que es hacia donde mira el lomo. El alto
        # queda en Y, así que el texto corre a lo largo del canto, como corresponde.
        sp.rotation_euler = (0, s * math.pi / 2, 0)
        sp.location = (s * (W / 2 - 0.9), 0, 0)
        out.append(sp)
    return out


# ------------------------------------------------------------------- bake de AO


def bake_ao(obj, path, size=1024, samples=64):
    """
    Oclusión ambiental horneada.

    El AO es lo que te dice que dos superficies se tocan. En la bandeja es donde
    más se nota: la base de cada nervio, el pie del hub, el fondo del hundido del
    disco. En tiempo real eso no existe (no hay GI), así que se calcula una vez
    en Cycles y se guarda en una textura.
    """
    import addon_utils
    addon_utils.enable('cycles', default_set=True, persistent=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        prefs.get_devices()
        for d in prefs.devices:
            d.use = d.type in ('OPTIX', 'CUDA')
        prefs.compute_device_type = 'OPTIX'
        sc.cycles.device = 'GPU'
    except Exception as e:
        print('  (bake en CPU:', e, ')')
    sc.cycles.samples = samples

    img = bpy.data.images.new('ao', size, size)
    mat = obj.data.materials[0]
    nt = mat.node_tree
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = img
    nt.nodes.active = tex

    C.activate(obj)
    sc.render.bake.use_selected_to_active = False
    sc.render.bake.margin = 8
    bpy.ops.object.bake(type='AO')

    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.filepath_raw = path
    img.file_format = 'PNG'
    img.save()
    print('BAKED', path)
    nt.nodes.remove(tex)


# ----------------------------------------------------------------------- main


def main():
    C.reset_scene()

    out = C.arg('out', 'public/models/jewel-case.glb')
    do_bake = '--bake' in C.argv_after_dashdash()

    clear = C.material('plastic_clear', (0.92, 0.95, 0.97, 1.0), roughness=0.06)
    black = C.material('tray_black', (0.02, 0.02, 0.025, 1.0), roughness=0.55)
    silver = C.material('disc_metal', (0.85, 0.87, 0.9, 1.0), roughness=0.12, metallic=1.0)
    paper = C.material('paper', (0.6, 0.6, 0.6, 1.0), roughness=0.85)

    print('--- base'); base = build_base(); C.assign(base, clear)
    print('--- tapa'); lid = build_lid(); C.assign(lid, clear)
    print('--- bandeja'); tray = build_tray(); C.assign(tray, black)
    disc = None
    print('--- arte'); art = build_art()
    for a in art:
        C.assign(a, paper)

    cover, inlay, spine_l, spine_r = art

    for o in (base, lid, tray):
        try:
            C.uv_project(o)
        except RuntimeError as e:
            print('  ! sin UV para', o.name, e)

    if do_bake:
        root = os.path.dirname(out) or 'public/models'
        bake_ao(tray, os.path.join(root, 'jewel-case-tray-ao.png'))

    # Solo salen de Blender las piezas INYECTADAS, que son las que tienen forma de
    # verdad. Los planos impresos (portada, contratapa, lomos) y el disco los arma
    # React: son planos y anillos donde el control de las UV importa más que la malla,
    # y el arte se genera por código del otro lado.
    objs = [base, lid, tray]
    for o in objs:
        if o.type == 'MESH':
            o.data.calc_loop_triangles()
            print(f'  {o.name:16s} {len(o.data.loop_triangles):6d} tris')

    preview = C.arg('preview')
    if preview:
        # Solo para el render: se le pone el origen a la tapa sobre la bisagra y se le
        # cuelga la portada, para poder abrirla. En el export esto NO va: ahí todo sale
        # en espacio de la caja y la bisagra la arma React con un grupo pivote.
        C.set_origin(lid, (HINGE_X, 0, 0))
        cover.parent = lid
        cover.matrix_parent_inverse = lid.matrix_world.inverted()
        C.render_clay(preview, cam_loc=(205, -345, 250), cam_look=(0, 0, -2),
                      lid_open=float(C.arg('open', '0')))
        return

    C.export_gltf(objs, out)
    print(f'HINGE_X_METROS {HINGE_X * 0.001:.5f}')


if __name__ == '__main__':
    main()
