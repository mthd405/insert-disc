"""
LOS LIGHTMAPS DEL GLB, DE PNG A WEBP. Doc 12, H.

    python scripts/glb_webp.py public/models/interior.glb [--calidad 95]

interior.glb pesaba 11,5 MB y 10,2 eran sus once lightmaps en PNG de 1024. Un PNG
es sin perdida y un lightmap no lo necesita: es luz de baja frecuencia. En WebP con
calidad 95 quedan en 1,5 MB, con un error medio de menos de un nivel sobre 255 (el
percentil 99,9 da entre 6 y 9 niveles, en los bordes de las islas de UV).

Usa la extension EXT_texture_webp sin respaldo PNG (va en extensionsRequired): la
escena es solo para navegadores de escritorio, que leen WebP todos. three la soporta
en GLTFLoader.

Por que no KTX2, que es lo que pide el documento: para codificar KTX2 hace falta
`toktx` (KTX-Software), que no esta instalado en esta maquina. WebP baja la DESCARGA
lo mismo o mas; lo que KTX2 agregaria es memoria de placa y tiempo de subida, y eso
queda anotado como pendiente en el LOG.

Se puede correr dos veces: las imagenes que ya son WebP no se tocan.
"""

import argparse
import io
import json
import struct

from PIL import Image


def leer(ruta):
    f = open(ruta, 'rb').read()
    assert f[:4] == b'glTF'
    largo_json = struct.unpack('<I', f[12:16])[0]
    j = json.loads(f[20 : 20 + largo_json])
    inicio_bin = 20 + largo_json
    largo_bin = struct.unpack('<I', f[inicio_bin : inicio_bin + 4])[0]
    binario = f[inicio_bin + 8 : inicio_bin + 8 + largo_bin]
    return j, binario


def escribir(ruta, j, binario):
    texto = json.dumps(j, separators=(',', ':')).encode()
    texto += b' ' * ((4 - len(texto) % 4) % 4)
    binario += b'\0' * ((4 - len(binario) % 4) % 4)
    total = 12 + 8 + len(texto) + 8 + len(binario)
    with open(ruta, 'wb') as o:
        o.write(struct.pack('<4sII', b'glTF', 2, total))
        o.write(struct.pack('<I4s', len(texto), b'JSON') + texto)
        o.write(struct.pack('<I4s', len(binario), b'BIN\0') + binario)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('glb')
    ap.add_argument('--calidad', type=int, default=95)
    a = ap.parse_args()

    j, binario = leer(a.glb)
    vistas = j['bufferViews']
    reemplazo = {}
    for i, im in enumerate(j.get('images', [])):
        if im.get('mimeType') == 'image/webp' or 'bufferView' not in im:
            continue
        v = vistas[im['bufferView']]
        crudo = binario[v.get('byteOffset', 0) : v.get('byteOffset', 0) + v['byteLength']]
        img = Image.open(io.BytesIO(crudo)).convert('RGB')
        o = io.BytesIO()
        img.save(o, 'WEBP', quality=a.calidad, method=6)
        reemplazo[im['bufferView']] = o.getvalue()
        im['mimeType'] = 'image/webp'
        print(f"{im.get('name', i)}: {len(crudo) // 1024} KB -> {o.tell() // 1024} KB")

    if not reemplazo:
        print('nada que convertir')
        return

    # el binario se rearma vista por vista, alineado a 4, con los offsets nuevos
    nuevo = bytearray()
    for k, v in enumerate(vistas):
        datos = reemplazo.get(k)
        if datos is None:
            datos = binario[v.get('byteOffset', 0) : v.get('byteOffset', 0) + v['byteLength']]
        nuevo += b'\0' * ((4 - len(nuevo) % 4) % 4)
        v['byteOffset'] = len(nuevo)
        v['byteLength'] = len(datos)
        nuevo += datos
    j['buffers'][0]['byteLength'] = len(nuevo)

    # las texturas pasan a leer su imagen por la extension, sin respaldo
    webp = {i for i, im in enumerate(j['images']) if im.get('mimeType') == 'image/webp'}
    for t in j.get('textures', []):
        if t.get('source') in webp:
            t.setdefault('extensions', {})['EXT_texture_webp'] = {'source': t.pop('source')}
    for clave in ('extensionsUsed', 'extensionsRequired'):
        lista = j.setdefault(clave, [])
        if 'EXT_texture_webp' not in lista:
            lista.append('EXT_texture_webp')

    escribir(a.glb, j, bytes(nuevo))
    print('guardado', a.glb, len(nuevo) // 1024, 'KB de binario')


if __name__ == '__main__':
    main()
