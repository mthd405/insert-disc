"""
Una radio de MENTIRA que cumple el contrato, para probar el enchufe.

    blender -b -P blender/radio_prueba.py

Escribe `public/models/radio.glb` con las ocho piezas y los cuatro materiales que
`src/cd/RadioModelo.tsx` espera, armadas con cajas. No es un modelo: es un patrón de
prueba, como la carta de ajuste de la tele.

PARA QUÉ EXISTE. El enchufe de la radio (punto D3) se escribió sin tener nunca un
archivo para cargarle, y un cargador que nunca cargó nada no es código que anda: es
código que todavía no falló. Esto le da algo que cargar, así que los errores aparecen
ahora y no cuando Santi termine de modelar, que es el peor momento posible.

Y sirve de ida y vuelta: cuando el archivo de verdad exista, se puede comparar contra
este para ver si le falta una pieza o si un origen quedó en otro lado. El contrato es
ejecutable en vez de ser un párrafo.

LAS CONVENCIONES, que son las que importan de verdad:

  * La escena está en el espacio de la web: Y ARRIBA, X a la derecha del conductor,
    -Z hacia adelante. Lo mismo que `blender/radio_base.blend`.
  * El origen de cada BOTÓN va en el centro de su cara TRASERA, para que hundirlo sea
    moverlo sobre su propio +Z.
  * El origen de la PERILLA va en su eje de giro.
  * El frente mira al conductor, o sea hacia +Z.
  * Todo se exporta con el origen del equipo en (0, 0, 0): la escena lo ubica. Ver
    UNIT_X / UNIT_Y / UNIT_Z en `src/cd/HeadUnit.tsx`.
"""
import os
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, 'lib'))

import common as C  # noqa: E402

SALIDA = os.path.abspath(os.path.join(HERE, '..', 'public', 'models', 'radio.glb'))

# el frente, en metros. Son las medidas del hueco del tablero mas un par de milimetros
# por lado, como un equipo aftermarket de verdad: se come el borde.
ANCHO = 0.206
ALTO = 0.058
FONDO = 0.016


def limpiar():
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete()
    for bloque in (bpy.data.meshes, bpy.data.materials):
        for d in list(bloque):
            if d.users == 0:
                bloque.remove(d)


def pieza(nombre, tam, loc, mat):
    o = C.box(nombre, tam, loc)
    C.assign(o, mat)
    return o


def mover_origen(obj, destino):
    """
    Lleva el origen del objeto a un punto del mundo sin mover la geometria.

    Es lo que pide el contrato para los botones (centro de la cara trasera) y para la
    perilla (su eje de giro), y es la parte que mas facil se olvida al modelar: si el
    origen queda en el centro de la caja, el boton al hundirse se mete medio cuerpo
    para adentro y la perilla gira alrededor de la nada.
    """
    delta = [destino[i] - obj.location[i] for i in range(3)]
    for v in obj.data.vertices:
        v.co.x += delta[0]
        v.co.y += delta[1]
        v.co.z += delta[2]
    obj.location = destino


def main():
    limpiar()

    mats = {
        'body': C.material('body', color=(0.05, 0.05, 0.06, 1.0), roughness=0.42),
        'display': C.material('display', color=(0.04, 0.09, 0.06, 1.0), roughness=0.2),
        'button': C.material('button', color=(0.08, 0.08, 0.1, 1.0), roughness=0.55),
        'knob': C.material('knob', color=(0.09, 0.09, 0.11, 1.0), roughness=0.38,
                           metallic=0.45),
    }

    piezas = []

    # la carcasa: el frente mira a +Z, o sea al conductor
    piezas.append(pieza('radio_body', (ANCHO, ALTO, FONDO), (0, 0, -FONDO / 2 + 0.0143),
                        mats['body']))

    # el display, un plano fino pegado al frente
    piezas.append(pieza('radio_display', (0.100, 0.021, 0.0006), (-0.028, 0.009, 0.0146),
                        mats['display']))

    # la ranura: el plano negro de adentro, que es el destino del disco
    piezas.append(pieza('radio_slot', (0.112, 0.004, 0.0004), (-0.028, -0.015, 0.0138),
                        mats['body']))

    # la perilla, con el origen en su EJE DE GIRO
    perilla = pieza('radio_knob_vol', (0.024, 0.024, 0.009), (0.062, 0.006, 0.0165),
                    mats['knob'])
    mover_origen(perilla, (0.062, 0.006, 0.0143))
    piezas.append(perilla)

    # los botones, con el origen en el centro de su cara TRASERA
    for nombre, x, y, w, h in (
        ('radio_btn_prev', 0.0255, -0.0145, 0.014, 0.009),
        ('radio_btn_play', 0.0445, -0.0145, 0.014, 0.009),
        ('radio_btn_next', 0.0635, -0.0145, 0.014, 0.009),
        ('radio_btn_eject', 0.0445, 0.019, 0.012, 0.007),
    ):
        b = pieza(nombre, (w, h, 0.005), (x, y, 0.0146), mats['button'])
        # la cara trasera esta 2,5 mm detras del centro
        mover_origen(b, (x, y, 0.0146 - 0.0025))
        piezas.append(b)

    for o in piezas:
        o.data.calc_loop_triangles()

    os.makedirs(os.path.dirname(SALIDA), exist_ok=True)
    C.export_gltf(piezas, SALIDA, scale=1.0)
    print()
    print('GUARDADO: %s' % SALIDA)
    print('piezas: %s' % ', '.join(o.name for o in piezas))


if __name__ == '__main__':
    main()
