"""
Lector mínimo de FBX binario versión 6100.

Por qué existe: el modelo del interior viene en FBX 6100, de 2009, y el importador de
Blender lo rechaza de entrada ("Version 6100 unsupported, must be 7100 or later"). No
es que el archivo esté roto: el CONTENEDOR binario es el mismo que el de las versiones
modernas, lo que cambió es el esquema de adentro. Blender corta por el número de
versión antes de mirar nada.

Las dos diferencias que importan:

1. La geometría cuelga directo del nodo `Model`. Desde 7100 vive en nodos `Geometry`
   separados, conectados por id.
2. Los arrays grandes (vértices, índices, normales) NO están como arrays tipados con
   su cabecera de compresión, sino como miles de propiedades sueltas, una por número.
   Por eso el archivo es tan grande para la cantidad de polígonos que tiene.

Todo lo demás —el recorrido de nodos, los códigos de tipo de propiedad— es igual, así
que leerlo es cuestión de saltear el chequeo de versión y buscar en el lugar correcto.

No pretende ser un importador completo: saca mallas, normales, UV y la transformación
local de cada objeto, que es exactamente lo que hace falta acá. Ignora animación,
materiales, esqueletos y deformadores.
"""

import struct


def _read_props(d, pos, n):
    """Las propiedades de un nodo, con sus códigos de tipo."""
    props = []
    for _ in range(n):
        t = chr(d[pos])
        pos += 1
        if t == 'Y':
            v = struct.unpack_from('<h', d, pos)[0]; pos += 2
        elif t == 'C':
            v = bool(d[pos]); pos += 1
        elif t == 'I':
            v = struct.unpack_from('<i', d, pos)[0]; pos += 4
        elif t == 'F':
            v = struct.unpack_from('<f', d, pos)[0]; pos += 4
        elif t == 'D':
            v = struct.unpack_from('<d', d, pos)[0]; pos += 8
        elif t == 'L':
            v = struct.unpack_from('<q', d, pos)[0]; pos += 8
        elif t in 'fdlib':
            # arrays tipados: en 6100 casi no aparecen, pero por las dudas
            ln, enc, clen = struct.unpack_from('<III', d, pos); pos += 12
            raw = d[pos:pos + clen]; pos += clen
            if enc == 1:
                import zlib
                raw = zlib.decompress(raw)
            fmt = {'f': 'f', 'd': 'd', 'l': 'q', 'i': 'i', 'b': 'b'}[t]
            v = list(struct.unpack_from('<%d%s' % (ln, fmt), raw, 0))
        elif t in 'SR':
            ln = struct.unpack_from('<I', d, pos)[0]; pos += 4
            raw = d[pos:pos + ln]; pos += ln
            v = raw.decode('utf-8', 'replace') if t == 'S' else raw
        else:
            raise ValueError('tipo de propiedad desconocido: %r' % t)
        props.append(v)
    return props, pos


class Node:
    __slots__ = ('name', 'props', 'children')

    def __init__(self, name, props):
        self.name = name
        self.props = props
        self.children = []

    def find(self, name):
        for c in self.children:
            if c.name == name:
                return c
        return None

    def find_all(self, name):
        return [c for c in self.children if c.name == name]

    def __repr__(self):
        return '<%s props=%d hijos=%d>' % (self.name, len(self.props), len(self.children))


def _read_node(d, pos):
    end, nprops, proplen = struct.unpack_from('<III', d, pos)
    pos += 12
    namelen = d[pos]; pos += 1
    name = d[pos:pos + namelen].decode('utf-8', 'replace'); pos += namelen
    if end == 0:
        return None, pos  # nodo nulo: marca el fin de una lista de hijos
    props, _ = _read_props(d, pos, nprops)
    pos += proplen
    node = Node(name, props)
    # Lo que queda hasta `end` son los hijos. El 13 es el tamaño de un nodo nulo:
    # si queda menos que eso, no entra ningún hijo más.
    while pos < end - 13:
        child, pos = _read_node(d, pos)
        if child is None:
            break
        node.children.append(child)
    return node, end


def parse(path):
    """Devuelve la lista de nodos de primer nivel."""
    with open(path, 'rb') as f:
        d = f.read()
    if d[:21] != b'Kaydara FBX Binary  \x00':
        raise ValueError('no es un FBX binario')
    version = struct.unpack_from('<I', d, 23)[0]
    pos = 27
    roots = []
    while pos < len(d) - 20:
        node, newpos = _read_node(d, pos)
        if node is None or newpos <= pos:
            break
        roots.append(node)
        pos = newpos
    return roots, version


def _prop60(model, key):
    """Un valor de Properties60. El layout es (nombre, tipo, flags, v0, v1, v2...)."""
    p60 = model.find('Properties60')
    if not p60:
        return None
    for pr in p60.find_all('Property'):
        if pr.props and pr.props[0] == key:
            return pr.props[3:]
    return None


def meshes(path):
    """
    Las mallas del archivo, ya desenredadas.

    Cada una: nombre, vértices (x,y,z), polígonos (listas de índices), normales por
    vértice-de-polígono, UV, y la transformación local del objeto.
    """
    roots, version = parse(path)
    objects = None
    for r in roots:
        if r.name == 'Objects':
            objects = r
            break
    if objects is None:
        raise ValueError('el FBX no tiene nodo Objects')

    out = []
    for model in objects.find_all('Model'):
        if len(model.props) < 2 or model.props[1] != 'Mesh':
            continue
        # el nombre viene como "XJ220_3\x00\x01Model"
        name = str(model.props[0]).split('\x00')[0]

        vnode = model.find('Vertices')
        inode = model.find('PolygonVertexIndex')
        if not vnode or not inode:
            continue

        flat = vnode.props
        if len(flat) == 1 and isinstance(flat[0], list):
            flat = flat[0]
        verts = [(flat[i], flat[i + 1], flat[i + 2]) for i in range(0, len(flat) - 2, 3)]

        idx = inode.props
        if len(idx) == 1 and isinstance(idx[0], list):
            idx = idx[0]

        # El último índice de cada polígono viene negado como ~i (o sea -i-1).
        # Es como FBX marca dónde termina una cara sin guardar el tamaño aparte.
        polys = []
        cur = []
        for v in idx:
            if v < 0:
                cur.append(-v - 1)
                polys.append(cur)
                cur = []
            else:
                cur.append(v)
        if cur:
            polys.append(cur)

        normals = []
        nl = model.find('LayerElementNormal')
        if nl:
            nn = nl.find('Normals')
            if nn:
                nf = nn.props
                if len(nf) == 1 and isinstance(nf[0], list):
                    nf = nf[0]
                normals = [(nf[i], nf[i + 1], nf[i + 2]) for i in range(0, len(nf) - 2, 3)]

        uvs, uv_index = [], []
        ul = model.find('LayerElementUV')
        if ul:
            un = ul.find('UV')
            if un:
                uf = un.props
                if len(uf) == 1 and isinstance(uf[0], list):
                    uf = uf[0]
                uvs = [(uf[i], uf[i + 1]) for i in range(0, len(uf) - 1, 2)]
            ui = ul.find('UVIndex')
            if ui:
                uv_index = ui.props
                if len(uv_index) == 1 and isinstance(uv_index[0], list):
                    uv_index = uv_index[0]

        out.append({
            'name': name,
            'verts': verts,
            'polys': polys,
            'normals': normals,
            'uvs': uvs,
            'uv_index': list(uv_index),
            'translation': _prop60(model, 'Lcl Translation') or [0.0, 0.0, 0.0],
            'rotation': _prop60(model, 'Lcl Rotation') or [0.0, 0.0, 0.0],
            'scaling': _prop60(model, 'Lcl Scaling') or [1.0, 1.0, 1.0],
        })
    return out, version


if __name__ == '__main__':
    import sys
    ms, ver = meshes(sys.argv[1])
    print('version FBX:', ver)
    for m in ms:
        xs = [v[0] for v in m['verts']]
        ys = [v[1] for v in m['verts']]
        zs = [v[2] for v in m['verts']]
        tri = sum(len(p) - 2 for p in m['polys'])
        print(f"{m['name']}: {len(m['verts'])} verts, {len(m['polys'])} caras, {tri} tris")
        print(f"   bbox X {min(xs):8.1f}..{max(xs):8.1f}  Y {min(ys):8.1f}..{max(ys):8.1f}  Z {min(zs):8.1f}..{max(zs):8.1f}")
        print(f"   normales {len(m['normals'])}  uv {len(m['uvs'])}  uvIndex {len(m['uv_index'])}")
        print(f"   T {m['translation']}  R {m['rotation']}  S {m['scaling']}")
