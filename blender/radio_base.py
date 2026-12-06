"""
Arma blender/radio_base.blend: el interior como está, para modelar la radio encima.

    blender -b -P blender/radio_base.py

Es el punto D1 de docs/05-correcciones.md. Lo que entrega:

  * El interior completo, separado por zonas, igual que el que se exporta al
    navegador (misma escala, mismos ejes, mismas normales del techo corregidas).
  * `radio_original`, que son las caras de la radio dibujada en el tablero, separadas
    del resto y OCULTAS. Están separadas y no borradas a propósito: si algo sale mal
    se vuelven a encender, y de paso sirven de guía de cómo era.
  * `REF_radio_volumen`, una caja exactamente en el volumen que midió
    `medir_radio.py`. Es el hueco donde tiene que encastrar la radio nueva.
  * `CAMARA_cabina`, la cámara del conductor con el mismo lente y encuadre que la
    escena web, para poder mirar el modelo desde donde se va a ver de verdad.
  * Un texto `LEEME` en el archivo con las convenciones, porque la más importante no
    es evidente y se paga caro: ESTA ESCENA TIENE LA Y PARA ARRIBA.

El .blend no se versiona (pesa y se regenera con este script en diez segundos). Lo
que se versiona es el script.
"""
import os
import sys

import bmesh
import bpy
import mathutils

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, 'lib'))

import common as C          # noqa: E402
import car_interior as CI   # noqa: E402
import cycles_cabina as CC  # noqa: E402
import medir_radio as MR    # noqa: E402

SALIDA = os.path.join(HERE, 'radio_base.blend')

NOTA = """\
LEEME - blender/radio_base.blend

================================================================================
ESTA ESCENA TIENE LA Y PARA ARRIBA, NO LA Z.
================================================================================

No es un error ni un capricho: todo el pipeline de este proyecto trabaja en el
espacio de la escena web (three.js), que es Y arriba, X a la derecha del conductor
y -Z hacia adelante. El interior se importa, se escala y se reorienta a ese espacio
antes de cualquier otra cosa, y se exporta desde ahi. Si esto estuviera en Z arriba
habria que dar vuelta las coordenadas dos veces y a la larga alguien se equivoca.

Para modelar: la vista "Front" de Blender te va a mostrar el auto de costado. Conviene
usar la camara CAMARA_cabina, que es exactamente la del conductor en la escena.

--------------------------------------------------------------------------------
QUE HAY EN EL ARCHIVO

  zona_*              el interior, agrupado por zona. No tocar.
  weel_default_0      el volante.
  consola_hueco       el compartimento de CDs.
  consola_tapa        la tapa apoyabrazos (su origen esta sobre la bisagra).
  radio_original      las caras de la radio que trae el modelo, separadas y OCULTAS.
                      Estan por si hacen falta de guia; no se exportan.
  REF_radio_volumen   el hueco medido donde va la radio nueva. Ver abajo.
  CAMARA_cabina       la camara del conductor (35 mm, el mismo encuadre que la web).

--------------------------------------------------------------------------------
EL HUECO (REF_radio_volumen)

  X  -0.0093 .. 0.1922    ancho  20,15 cm
  Y   0.4404 .. 0.4946    alto    5,42 cm
  Z  -0.4354 .. -0.4278   fondo    0,76 cm

Todo en metros. Ese fondo de 7,6 mm NO es el espacio disponible: es el espesor de la
chapa del tablero, que es lo unico que se pudo medir. Hacia adentro (Z mas negativo)
no hay nada modelado, asi que la carcasa puede ser tan profunda como quieras.

LO QUE SI TIENE QUE RESPETAR ES LA CARA, y va el numero en vez de la palabra:

    la cara del frente va en Z = -0.4296

o sea DOS MILIMETROS HACIA EL CONDUCTOR desde la chapa, que esta en -0.4316. Hacia el
conductor es Z MAYOR, menos negativa. No es un detalle de redaccion: el equipo que
habia en la escena tenia esos dos milimetros restados en vez de sumados, quedaba cuatro
milimetros adentro del tablero y el tablero lo tapaba entero. Nadie lo vio durante
rondas, porque algo tapado se ve exactamente igual que algo que no existe.

El frente actual del navegador es un poco mas grande que el hueco (20,6 x 5,8) para
taparle el borde a la radio dibujada en el modelo. Si la tuya va justa al hueco, se va
a ver el dibujo viejo alrededor: conviene pasarse unos milimetros, igual que un frente
aftermarket de verdad.

--------------------------------------------------------------------------------
QUE DEVOLVER

  blender/assets/radio.blend  y su export  public/models/radio.glb

con estas piezas separadas. LO UNICO QUE IMPORTA SON LOS NOMBRES:

  radio_body        carcasa y frente, con el hueco de la ranura modelado.
  radio_display     plano de la pantalla, UV de 0 a 1 llenando el display.
  radio_slot        plano negro dentro de la ranura (es el destino del disco).
  radio_knob_vol    perilla de volumen.
  radio_btn_prev    \
  radio_btn_next     |  un objeto por boton.
  radio_btn_play     |
  radio_btn_eject   /

NO HACE FALTA QUE PONGAS LOS ORIGENES EN NINGUN LADO. La version anterior de esta nota
pedia el origen de cada boton en su cara trasera y el de la perilla en su eje de giro,
y era pedir algo imposible: el exportador hace transform_apply(location=True) sobre
cada objeto, asi que hornea la geometria en su lugar y manda todos los origenes a cero
antes de que el archivo salga de Blender.

El navegador calcula lo que necesita: hundir un boton es una traslacion, que no precisa
pivote, y la perilla se re-centra sola sobre el medio de su propia caja.

Los materiales van solo nombrados: body, display, button, knob. Los reemplazo yo del
lado del navegador.

ACTUALIZACION (doc 08, C): la radio ya no se modela a mano. La arma por script
blender/radio_modelo.py, que CONSERVA los origenes (exporta sin aplicar la posicion) y
agrega piezas: radio_bisel, radio_cortina_sup / _inf, radio_icono_*, radio_btn_vol_*.
Lo de arriba sobre los origenes queda como historia; el contrato vigente esta en el
encabezado de ese script. La radio de prueba (radio_prueba.py) se borro: escribia el
mismo archivo y lo pisaba.
"""


def separar_la_radio_vieja(tablero):
    """
    Saca las caras de la radio dibujada en el tablero a un objeto aparte y lo apaga.

    Por que no se puede hacer de otra forma: el modelo viene como UNA malla, asi que
    la radio no es un objeto con nombre que uno pueda esconder — es un punado de caras
    adentro de la zona del tablero. Lo unico que las distingue es DONDE ESTAN, y eso
    ya esta medido.

    El margen de 2 mm es para agarrar el borde del dibujo sin comerse el tablero de
    alrededor. Con 0 quedaba una orla de un milimetro encendida alrededor del hueco.
    """
    v = MR.VOLUMEN
    m = 0.002
    me = tablero.data
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.faces.ensure_lookup_table()

    elegidas = []
    for f in bm.faces:
        c = f.calc_center_median()
        if not (v['x'][0] - m <= c.x <= v['x'][1] + m):
            continue
        if not (v['y'][0] - m <= c.y <= v['y'][1] + m):
            continue
        # en Z el margen es mas generoso: la radio dibujada tiene relieve hacia
        # adentro (los botones hundidos) y eso tambien se va
        if not (v['z'][0] - 0.02 <= c.z <= v['z'][1] + m):
            continue
        elegidas.append(f)

    # Los indices se leen ANTES de liberar el bmesh. Una BMFace no sobrevive al
    # free: queda apuntando a memoria que ya no esta, y leerle el indice despues
    # revienta con "BMesh data of type BMFace has been removed".
    indices = {f.index for f in elegidas}
    print('radio original: %d caras de %d' % (len(indices), len(bm.faces)))
    bm.to_mesh(me)
    bm.free()

    if not indices:
        print('  OJO: no se encontro ninguna cara en el volumen medido')
        return None

    C.activate(tablero)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='DESELECT')
    bpy.ops.object.mode_set(mode='OBJECT')
    for i in indices:
        me.polygons[i].select = True
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.separate(type='SELECTED')
    bpy.ops.object.mode_set(mode='OBJECT')

    # separate deja el objeto nuevo seleccionado junto al original
    nuevos = [o for o in bpy.context.selected_objects if o is not tablero]
    if not nuevos:
        print('  OJO: la separacion no produjo un objeto nuevo')
        return None
    vieja = nuevos[0]
    vieja.name = 'radio_original'
    vieja.hide_viewport = True
    vieja.hide_render = True
    return vieja


def caja_de_referencia():
    """La caja del hueco, exactamente en el volumen medido."""
    v = MR.VOLUMEN
    centro = tuple((v[e][0] + v[e][1]) / 2 for e in 'xyz')
    tam = tuple(v[e][1] - v[e][0] for e in 'xyz')
    caja = C.box('REF_radio_volumen', tam, centro)
    # alambre y sin render: es una guia, no geometria
    caja.display_type = 'WIRE'
    caja.hide_render = True
    caja.show_name = True
    mat = C.material('REF', color=(1.0, 0.1, 0.5, 1.0), roughness=1.0)
    C.assign(caja, mat)
    print('REF_radio_volumen  centro (%.4f, %.4f, %.4f)  tamano %.4f x %.4f x %.4f'
          % (centro + tam))
    return caja


def camara_del_conductor():
    """La misma camara que la escena web, para mirar el modelo desde donde se ve."""
    cam_data = bpy.data.cameras.new('CAMARA_cabina')
    cam_data.lens = CC.CAM_LENS
    cam_data.sensor_fit = 'VERTICAL'
    cam_data.sensor_height = 24.0
    cam_data.clip_start = CC.CAM_NEAR
    cam = bpy.data.objects.new('CAMARA_cabina', cam_data)
    bpy.context.collection.objects.link(cam)
    cam.location = CC.CAM_POS
    d = (mathutils.Vector(CC.CAM_LOOK) - mathutils.Vector(CC.CAM_POS)).normalized()
    # a mano, porque to_track_quat busca el eje Z y esta escena es Y arriba
    uz = -d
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
    body, wheel, _ = CI.load(None)
    partes = CI.separate_parts(body)
    zonas = CI.group_by_zone(partes)
    if 'techo' in zonas:
        CI.techo_hacia_adentro(zonas['techo'])
    CI.build_console()

    if 'tablero' in zonas:
        separar_la_radio_vieja(zonas['tablero'])
    else:
        print('OJO: no hay zona tablero')

    caja_de_referencia()
    camara_del_conductor()

    txt = bpy.data.texts.new('LEEME')
    txt.write(NOTA)

    bpy.ops.wm.save_as_mainfile(filepath=SALIDA)
    print()
    print('GUARDADO: %s' % SALIDA)


if __name__ == '__main__':
    main()
