"""
Mide las aberturas de los vidrios directamente sobre interior.glb.

Por que medir y no estimar: los planos de vidrio estaban puestos a ojo y por eso
no se sabia donde empieza y termina cada uno. El parabrisas de 1.5 m era mas ancho
que la cabina (1.45) y su borde superior se metia 4 cm dentro del techo, que es de
donde salian las gotas sobre el techo.

Uso: python scripts/medir_aberturas.py
"""
import json
import struct
import sys

GLB = 'public/models/interior.glb'

# nodo -> malla, segun como exporta blender/car_interior.py
def cargar(path):
    d = open(path, 'rb').read()
    assert d[:4] == b'glTF', 'no es un glb'
    off, js, binario = 12, None, None
    while off < len(d):
        ln, ty = struct.unpack_from('<II', d, off)
        chunk = d[off + 8:off + 8 + ln]
        if ty == 0x4E4F534A:
            js = json.loads(chunk.decode('utf-8'))
        else:
            binario = chunk
        off += 8 + ln
    return js, binario


def posiciones(js, binario, accessor_i):
    a = js['accessors'][accessor_i]
    bv = js['bufferViews'][a['bufferView']]
    inicio = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    paso = bv.get('byteStride') or 12
    n = a['count']
    out = []
    for i in range(n):
        o = inicio + i * paso
        out.append(struct.unpack_from('<fff', binario, o))
    return out


def main():
    js, binario = cargar(GLB)
    por_nodo = {}
    for nodo in js['nodes']:
        if 'mesh' not in nodo:
            continue
        m = js['meshes'][nodo['mesh']]
        pts = []
        for pr in m['primitives']:
            pts += posiciones(js, binario, pr['attributes']['POSITION'])
        por_nodo[nodo['name']] = pts

    techo = por_nodo.get('zona_techo', [])
    puertas = por_nodo.get('zona_puertas', [])
    tablero = por_nodo.get('zona_tablero', [])

    def caja(pts):
        xs = [p[0] for p in pts]; ys = [p[1] for p in pts]; zs = [p[2] for p in pts]
        return (min(xs), max(xs)), (min(ys), max(ys)), (min(zs), max(zs))

    print('=== cajas por zona ===')
    for n, pts in por_nodo.items():
        if not pts:
            continue
        (x0, x1), (y0, y1), (z0, z1) = caja(pts)
        print(f'{n:20s} x[{x0:+.3f},{x1:+.3f}] y[{y0:+.3f},{y1:+.3f}] z[{z0:+.3f},{z1:+.3f}]')

    # --- borde delantero del techo: el cabezal del parabrisas ---
    if techo:
        zmin = min(p[2] for p in techo)
        frente = [p for p in techo if p[2] < zmin + 0.03]
        ys = sorted(p[1] for p in frente)
        xs = sorted(p[0] for p in frente)
        print('\n=== cabezal del parabrisas (borde delantero del techo) ===')
        print(f'  z = {zmin:+.3f}')
        print(f'  y = [{ys[0]:+.3f} .. {ys[-1]:+.3f}]  (mediana {ys[len(ys)//2]:+.3f})')
        print(f'  x = [{xs[0]:+.3f} .. {xs[-1]:+.3f}]  ancho {xs[-1]-xs[0]:.3f}')

    # --- tope del tablero: el borde inferior del parabrisas ---
    if tablero:
        ymax = max(p[1] for p in tablero)
        arriba = [p for p in tablero if p[1] > ymax - 0.02]
        zs = sorted(p[2] for p in arriba)
        xs = sorted(p[0] for p in arriba)
        print('\n=== tope del tablero (borde inferior del parabrisas) ===')
        print(f'  y = {ymax:+.3f}')
        print(f'  z = [{zs[0]:+.3f} .. {zs[-1]:+.3f}]')
        print(f'  x = [{xs[0]:+.3f} .. {xs[-1]:+.3f}]  ancho {xs[-1]-xs[0]:.3f}')

    # --- borde superior del panel de puerta: el alfeizar de la ventanilla ---
    if puertas:
        izq = [p for p in puertas if p[0] < 0]
        der = [p for p in puertas if p[0] > 0]
        for nombre, lado in (('izquierda', izq), ('derecha', der)):
            if not lado:
                continue
            ymax = max(p[1] for p in lado)
            borde = [p for p in lado if p[1] > ymax - 0.03]
            zs = sorted(p[2] for p in borde)
            xs = sorted(p[0] for p in borde)
            print(f'\n=== alfeizar de la ventanilla {nombre} ===')
            print(f'  y = {ymax:+.3f}')
            print(f'  z = [{zs[0]:+.3f} .. {zs[-1]:+.3f}]  largo {zs[-1]-zs[0]:.3f}')
            print(f'  x = [{xs[0]:+.3f} .. {xs[-1]:+.3f}]  (mediana {xs[len(xs)//2]:+.3f})')

    # --- borde lateral del techo: el tope de la ventanilla ---
    if techo:
        for nombre, sel in (('izquierdo', lambda p: p[0] < 0), ('derecho', lambda p: p[0] > 0)):
            lado = [p for p in techo if sel(p)]
            if not lado:
                continue
            # el canto exterior del techo, en ese lado
            xext = min(p[0] for p in lado) if nombre == 'izquierdo' else max(p[0] for p in lado)
            borde = [p for p in lado if abs(p[0] - xext) < 0.04]
            ys = sorted(p[1] for p in borde)
            zs = sorted(p[2] for p in borde)
            print(f'\n=== canto {nombre} del techo (tope de la ventanilla) ===')
            print(f'  x = {xext:+.3f}')
            print(f'  y = [{ys[0]:+.3f} .. {ys[-1]:+.3f}]  (mediana {ys[len(ys)//2]:+.3f})')
            print(f'  z = [{zs[0]:+.3f} .. {zs[-1]:+.3f}]')


if __name__ == '__main__':
    sys.exit(main())


def detalle():
    """Perfil del cabezal por franjas de X, y el alfeizar real de las puertas."""
    js, binario = cargar(GLB)
    por_nodo = {}
    for nodo in js['nodes']:
        if 'mesh' not in nodo:
            continue
        m = js['meshes'][nodo['mesh']]
        pts = []
        for pr in m['primitives']:
            pts += posiciones(js, binario, pr['attributes']['POSITION'])
        por_nodo[nodo['name']] = pts

    techo = por_nodo['zona_techo']
    print('\n=== perfil del cabezal, por franja de X ===')
    print('   x        z_frente    y_en_ese_z')
    for i in range(-7, 8):
        x = i * 0.1
        franja = [p for p in techo if abs(p[0] - x) < 0.05]
        if not franja:
            continue
        zf = min(p[2] for p in franja)
        ys = [p[1] for p in franja if p[2] < zf + 0.02]
        print(f' {x:+.2f}     {zf:+.3f}      {sum(ys)/len(ys):+.3f}')

    print('\n=== tope del tablero, por franja de X ===')
    tab = por_nodo['zona_tablero']
    print('   x        y_tope     z_en_ese_y')
    for i in range(-7, 8):
        x = i * 0.1
        franja = [p for p in tab if abs(p[0] - x) < 0.05]
        if not franja:
            continue
        ym = max(p[1] for p in franja)
        zs = [p[2] for p in franja if p[1] > ym - 0.015]
        print(f' {x:+.2f}     {ym:+.3f}      {sum(zs)/len(zs):+.3f}')

    print('\n=== panel de puerta (|x| > 0.60): donde termina arriba ===')
    pu = por_nodo['zona_puertas']
    for nombre, sel in (('izquierda', lambda p: p[0] < -0.60), ('derecha', lambda p: p[0] > 0.60)):
        lado = [p for p in pu if sel(p)]
        if not lado:
            continue
        ym = max(p[1] for p in lado)
        borde = [p for p in lado if p[1] > ym - 0.02]
        zs = sorted(p[2] for p in borde)
        xs = sorted(p[0] for p in borde)
        print(f'  {nombre}: y_tope={ym:+.3f}  z=[{zs[0]:+.3f}..{zs[-1]:+.3f}]  x=[{xs[0]:+.3f}..{xs[-1]:+.3f}]')
        # el perfil del tope a lo largo de Z
        print('     z        y_tope     x')
        for j in range(-9, 10):
            z = j * 0.1
            fr = [p for p in lado if abs(p[2] - z) < 0.05]
            if not fr:
                continue
            ymz = max(p[1] for p in fr)
            xx = [p[0] for p in fr if p[1] > ymz - 0.02]
            print(f'   {z:+.2f}     {ymz:+.3f}     {sum(xx)/len(xx):+.3f}')
