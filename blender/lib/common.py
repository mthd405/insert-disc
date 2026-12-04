"""
Helpers compartidos por todos los scripts de Blender del proyecto.

Convención de unidades: se MODELA EN MILÍMETROS (1 unidad de Blender = 1 mm) y se
escala a metros recién al exportar. Modelar a 0.0003 de ancho le da problemas de
precisión al bevel y al solver booleano; a 0.3 mm no.
"""

import math
import os
import sys

import bmesh
import bpy


# --------------------------------------------------------------- escena limpia


def reset_scene():
    """Arranca de cero. Los scripts corren con --factory-startup pero igual
    conviene por si se encadenan."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.unit_settings.system = 'METRIC'
    sc.unit_settings.scale_length = 0.001  # 1 unidad = 1 mm
    sc.unit_settings.length_unit = 'MILLIMETERS'


def argv_after_dashdash():
    """Los argumentos propios van después de `--`, que es donde Blender deja de
    interpretarlos como suyos."""
    if '--' in sys.argv:
        return sys.argv[sys.argv.index('--') + 1:]
    return []


def arg(name, default=None):
    a = argv_after_dashdash()
    key = '--' + name
    if key in a:
        i = a.index(key)
        if i + 1 < len(a):
            return a[i + 1]
    return default


# ------------------------------------------------------------------- selección


def activate(obj):
    """Muchas operaciones de bpy.ops trabajan sobre el objeto activo y la
    selección, no sobre un argumento. Esto evita repetir las tres líneas."""
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    return obj


def apply_modifiers(obj):
    activate(obj)
    for m in list(obj.modifiers):
        try:
            bpy.ops.object.modifier_apply(modifier=m.name)
        except RuntimeError as e:
            print('  ! no pude aplicar', m.name, e)
    return obj


# ------------------------------------------------------------------ primitivas


def new_mesh_obj(name, bm):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    return ob


def box(name, size, loc=(0, 0, 0)):
    """Caja por dimensiones completas (no medio-lado), centrada en `loc`."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    bmesh.ops.translate(bm, vec=loc, verts=bm.verts)
    return new_mesh_obj(name, bm)


def cylinder(name, radius, depth, loc=(0, 0, 0), segments=48, cap=True, smooth=True):
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=cap,
        cap_tris=False,
        segments=segments,
        radius1=radius,
        radius2=radius,
        depth=depth,
    )
    bmesh.ops.translate(bm, vec=loc, verts=bm.verts)
    ob = new_mesh_obj(name, bm)
    if smooth:
        shade_smooth(ob)
    return ob


def tube(name, r_out, r_in, depth, loc=(0, 0, 0), segments=96, smooth=True):
    """Anillo macizo: un cilindro con el agujero ya hecho, sin booleanos.
    Se construye por extrusión de un anillo de caras, que es más barato y no
    deja la topología sucia que dejaría una diferencia booleana."""
    bm = bmesh.new()
    verts_out = []
    verts_in = []
    for i in range(segments):
        a = (i / segments) * math.tau
        verts_out.append(bm.verts.new((math.cos(a) * r_out, math.sin(a) * r_out, -depth / 2)))
        verts_in.append(bm.verts.new((math.cos(a) * r_in, math.sin(a) * r_in, -depth / 2)))
    faces = []
    for i in range(segments):
        j = (i + 1) % segments
        faces.append(bm.faces.new((verts_in[i], verts_out[i], verts_out[j], verts_in[j])))
    r = bmesh.ops.extrude_face_region(bm, geom=faces)
    moved = [e for e in r['geom'] if isinstance(e, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, vec=(0, 0, depth), verts=moved)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.translate(bm, vec=loc, verts=bm.verts)
    ob = new_mesh_obj(name, bm)
    if smooth:
        # solo las paredes curvas van suaves; las tapas planas, planas
        for p in ob.data.polygons:
            p.use_smooth = abs(p.normal.z) < 0.5
    return ob


def plane(name, w, h, loc=(0, 0, 0), rot=(0, 0, 0)):
    """Plano con UV de 0..1, para pegarle arte impreso."""
    bm = bmesh.new()
    v = [
        bm.verts.new((-w / 2, -h / 2, 0)),
        bm.verts.new((w / 2, -h / 2, 0)),
        bm.verts.new((w / 2, h / 2, 0)),
        bm.verts.new((-w / 2, h / 2, 0)),
    ]
    f = bm.faces.new(v)
    uv = bm.loops.layers.uv.new('UVMap')
    coords = [(0, 0), (1, 0), (1, 1), (0, 1)]
    for loop, c in zip(f.loops, coords):
        loop[uv].uv = c
    ob = new_mesh_obj(name, bm)
    ob.location = loc
    ob.rotation_euler = rot
    return ob


# ------------------------------------------------------------------ operaciones


def boolean(target, tool, op='DIFFERENCE'):
    m = target.modifiers.new('bool', 'BOOLEAN')
    m.object = tool
    m.operation = op
    m.solver = 'EXACT'
    apply_modifiers(target)
    bpy.data.objects.remove(tool, do_unlink=True)
    return target


def bevel(obj, width, segments=2, angle=30.0, clamp=True):
    """
    El bisel es LA razón por la que un objeto de plástico se lee como tal.

    Un canto perfectamente vivo no existe en nada inyectado: siempre hay un radio
    de desmolde, y es ese radio el que agarra una línea de luz y te dice de qué
    material está hecho. Sin bisel, el reflejo muere en el canto y la pieza se ve
    a polígono.
    """
    m = obj.modifiers.new('bevel', 'BEVEL')
    m.width = width
    m.segments = segments
    m.limit_method = 'ANGLE'
    m.angle_limit = math.radians(angle)
    m.miter_outer = 'MITER_ARC'
    # el nombre de la propiedad cambió en 5.0; soportamos las dos
    for prop in ('use_clamp_overlap', 'clamp_overlap'):
        if hasattr(m, prop):
            setattr(m, prop, clamp)
            break
    return apply_modifiers(obj)


def shade_smooth(obj):
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


def shade_flat(obj):
    for p in obj.data.polygons:
        p.use_smooth = False
    return obj


def smooth_by_angle(obj, degrees=35.0):
    """
    Suavizado por ángulo hecho a mano.

    Desde 4.1 Blender saca el auto-smooth y lo reemplaza por un modificador de
    geometry nodes de la biblioteca de essentials, que en headless y entre
    versiones es un dolor de cabeza. Marcar el flag de suave cara por cara según
    el ángulo con sus vecinas hace exactamente lo mismo y no depende de nada.
    """
    me = obj.data
    me.calc_loop_triangles()
    thresh = math.cos(math.radians(degrees))
    # mapa arista -> caras
    edge_faces = {}
    for p in me.polygons:
        for ek in p.edge_keys:
            edge_faces.setdefault(ek, []).append(p.index)
    sharp = set()
    for ek, faces in edge_faces.items():
        if len(faces) != 2:
            continue
        n1 = me.polygons[faces[0]].normal
        n2 = me.polygons[faces[1]].normal
        if n1.dot(n2) < thresh:
            sharp.add(ek)
    for e in me.edges:
        e.use_edge_sharp = (e.vertices[0], e.vertices[1]) in sharp or (
            e.vertices[1],
            e.vertices[0],
        ) in sharp
    for p in me.polygons:
        p.use_smooth = True
    m = obj.modifiers.new('split', 'EDGE_SPLIT')
    m.use_edge_angle = False
    m.use_edge_sharp = True
    return apply_modifiers(obj)


def uv_project(obj, island_margin=0.004, angle=66.0):
    activate(obj)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(angle), island_margin=island_margin)
    bpy.ops.object.mode_set(mode='OBJECT')
    return obj


def join(objs, name):
    keep = objs[0]
    activate(keep)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = keep
    bpy.ops.object.join()
    keep.name = name
    return keep


def set_origin(obj, world_point):
    """
    Mueve el origen del objeto a un punto del mundo sin mover la geometría.

    Para la tapa esto no es cosmético: el origen TIENE que estar sobre el eje de
    la bisagra, porque del otro lado la tapa se abre con `rotation.y` y si el
    origen está en el centro de la pieza, la tapa gira flotando en el aire.
    """
    # Se compensa: la geometría se corre MENOS el delta y el objeto se corre MÁS.
    # Sumar en los dos lados (el error fácil) deja la pieza al doble de distancia.
    cur = obj.location.copy()
    delta = [world_point[i] - cur[i] for i in range(3)]
    for v in obj.data.vertices:
        v.co.x -= delta[0]
        v.co.y -= delta[1]
        v.co.z -= delta[2]
    obj.location = world_point
    return obj


# -------------------------------------------------------------------- material


def material(name, color=(0.8, 0.8, 0.8, 1.0), roughness=0.4, metallic=0.0):
    """
    Material mínimo, solo para que el glTF traiga slots nombrados.

    El look NO se define acá: lo define three.js. Blender aporta la forma, las UV
    y los mapas bakeados; el material final (transmisión del plástico, la tapa
    procedural, el reflejo del entorno de la cabina) se arma del lado del navegador,
    donde se puede reaccionar a las luces de la escena.
    """
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    if bsdf:
        bsdf.inputs['Base Color'].default_value = color
        bsdf.inputs['Roughness'].default_value = roughness
        bsdf.inputs['Metallic'].default_value = metallic
    return m


def assign(obj, mat):
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    return obj


# ------------------------------------------------------------------- exportar


def export_gltf(objects, path, scale=0.001, image_format='AUTO'):
    """
    Exporta a .glb plano: sin jerarquía, sin conversión de ejes y ya en metros.

    Las tres cosas son a propósito. Del otro lado se usan las GEOMETRÍAS sueltas
    para armar la escena a mano en React, y para eso conviene que cada vértice ya
    esté en su lugar definitivo:

    - Se aplican las transformaciones de objeto, así la geometría viene en espacio
      de la caja y no hace falta leer la posición de cada nodo.
    - Se escalan los vértices (no el objeto) porque un `scale` en el nodo padre
      dejaría las geometrías en milímetros y todo entraría mil veces más grande.
    - export_yup=False mantiene los ejes de Blender tal cual. Suena raro, pero la
      pieza se modeló acostada en XY con el espesor en Z, que es exactamente la
      convención que ya usaba la escena: convertir a Y-up sería dar dos vueltas
      para volver al mismo lugar.
    """
    os.makedirs(os.path.dirname(path) or '.', exist_ok=True)

    for o in objects:
        if o.type != 'MESH':
            continue
        activate(o)
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        for v in o.data.vertices:
            v.co *= scale

    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]

    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format='GLB',
        use_selection=True,
        export_apply=True,
        export_yup=False,
        export_normals=True,
        export_tangents=False,
        export_texcoords=True,
        export_materials='EXPORT',
        # los lightmaps son datos de baja frecuencia: en JPEG pesan una decima parte
        # y la diferencia no se ve. En PNG el glb se iba a 13 MB.
        export_image_format=image_format,
        export_jpeg_quality=82,
        export_cameras=False,
        export_lights=False,
    )
    size = os.path.getsize(path)
    print(f'EXPORTED {path} ({size/1024:.0f} KB)')
    return path


# -------------------------------------------------------------------- preview


def render_clay(path, cam_loc, cam_look=(0, 0, 0), res=(1000, 780), lid_open=0.0, lens=60,
                light_at=320.0, exposure=0.0, clip_start=None, up=None):
    """
    Render clay: todo gris mate, tres luces.

    Es la forma honesta de juzgar una forma. Con plástico transparente, reflejos y
    bokeh, cualquier cosa parece bien; en gris mate se ve exactamente dónde falta un
    bisel, dónde un escalón quedó al ras y dónde la pieza se lee a caja. Es el mismo
    paso de clay → render de las referencias.
    """
    import mathutils

    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_EEVEE'
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = False
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.exposure = exposure

    # fondo gris medio
    world = bpy.data.worlds.new('w')
    sc.world = world
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (0.22, 0.22, 0.24, 1)
    world.node_tree.nodes['Background'].inputs[1].default_value = 0.6

    clay = bpy.data.materials.new('clay')
    clay.use_nodes = True
    b = clay.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = (0.52, 0.52, 0.54, 1)
    b.inputs['Roughness'].default_value = 0.42
    for o in bpy.data.objects:
        if o.type == 'MESH':
            o.data.materials.clear()
            o.data.materials.append(clay)
            if lid_open and o.name == 'case_lid':
                o.rotation_euler = (0, 0, 0)
                o.rotation_mode = 'XYZ'
                o.rotation_euler.y = -math.radians(lid_open)

    cam_data = bpy.data.cameras.new('cam')
    cam_data.lens = lens
    if clip_start:
        # recorta lo que esta pegado a la camara: el respaldo del asiento, que si no
        # tapa toda la toma. Es el mismo truco que se usa en el viewport para poder
        # mirar un interior desde el lugar donde de verdad va la cabeza.
        cam_data.clip_start = clip_start
    cam = bpy.data.objects.new('cam', cam_data)
    bpy.context.collection.objects.link(cam)
    cam.location = cam_loc
    d = (mathutils.Vector(cam_look) - mathutils.Vector(cam_loc)).normalized()
    if up is None:
        cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    else:
        # Orientacion armada a mano a partir de adelante y arriba.
        #
        # to_track_quat elige el "arriba" que mas se parezca al eje que uno le nombra,
        # y cuando la direccion de vista se acerca a ese eje la eleccion se vuelve
        # inestable: la toma puede salir rotada o directamente dada vuelta. Con los dos
        # vectores en la mano no hay nada que adivinar.
        uz = -d                                   # la camara mira por su -Z
        ux = mathutils.Vector(up).cross(uz).normalized()
        uy = uz.cross(ux).normalized()
        cam.rotation_euler = mathutils.Matrix((
            (ux.x, uy.x, uz.x),
            (ux.y, uy.y, uz.y),
            (ux.z, uy.z, uz.z),
        )).to_euler()
    sc.camera = cam

    # Las luces se colocan en proporción al tamaño del objeto. Una potencia fija
    # sirve para una caja de 14 cm y quema por completo un interior de 5 m.
    k = light_at / 320.0
    for loc, energy, size in (
        ((-260 * k, -180 * k, 320 * k), 2.4e6 * k * k, 220 * k),
        ((300 * k, -120 * k, 90 * k), 6e5 * k * k, 300 * k),
        ((40 * k, 260 * k, 160 * k), 4e5 * k * k, 260 * k),
    ):
        ld = bpy.data.lights.new('l', 'AREA')
        ld.energy = energy
        ld.size = size
        lo = bpy.data.objects.new('l', ld)
        bpy.context.collection.objects.link(lo)
        lo.location = loc
        dd = mathutils.Vector((0, 0, 0)) - mathutils.Vector(loc)
        lo.rotation_euler = dd.to_track_quat('-Z', 'Y').to_euler()

    os.makedirs(os.path.dirname(path), exist_ok=True)
    sc.render.filepath = path
    sc.render.image_settings.file_format = 'PNG'
    bpy.ops.render.render(write_still=True)
    print('RENDERED', path)
