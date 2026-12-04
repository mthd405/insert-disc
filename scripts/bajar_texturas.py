"""
Baja y arma los sets PBR del interior. CC0, de ambientCG.

Qué resuelve: hasta la ronda 3 los materiales del interior eran procedurales — un
grano tipo cáscara de naranja y un solo marrón para todo. Eso es lo que hacía que la
cabina se leyera a videojuego de 2005. Un material real no es "ruido con color": es un
albedo con manchas, una rugosidad que varía por dónde se toca, y un relieve que tiene
una escala física. Nada de eso se improvisa con ruido.

    python scripts/bajar_texturas.py

Se guarda en public/textures/<destino>/<mapa>.jpg. Los zips crudos quedan en
public/textures/_dl, que está en .gitignore: lo que se versiona es el set ya armado,
que pesa 3 MB contra los 50 de los originales.

Por qué estos cinco:
  cuero     Leather026   negro con poro fino. Butacas, apoyabrazos, aro del volante.
  plastico  Plastic012A  casi liso, con huellas en la rugosidad. Es exactamente un
                         soft-touch de tablero: el albedo no dice nada y todo lo
                         cuenta cómo refleja.
  tela      Fabric034    fieltro de fibra fina. El techo.
  alfombra  Carpet012    pelo denso y parejo. El piso. Las alfombras "con dibujo"
                         (Carpet004 y compañía) se leen al instante como un patrón
                         que se repite, que es justo lo que no queremos.
  desgaste  Plastic018A  solo la rugosidad: rayones, roces y zonas pulidas. No es un
                         material, es un MAPA DE USO que se multiplica sobre
                         cualquiera de los otros para que el aro del volante brille
                         donde se agarra y el resto no.

La convención de normales es NormalGL (+Y hacia arriba), que es la que esperan
three.js y Blender. El set DX, que viene en el mismo zip, tiene la Y invertida y deja
el relieve hundido donde debería sobresalir.
"""
import os
import sys
import urllib.request
import zipfile

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, 'public', 'textures')
DL = os.path.join(OUT, '_dl')

# destino -> (asset de ambientCG, {nombre final: sufijo del asset})
SETS = {
    'cuero': ('Leather026', {'color': 'Color', 'normal': 'NormalGL', 'rough': 'Roughness'}),
    'plastico': ('Plastic012A', {'color': 'Color', 'normal': 'NormalGL', 'rough': 'Roughness'}),
    'tela': ('Fabric034', {'color': 'Color', 'normal': 'NormalGL', 'rough': 'Roughness'}),
    'alfombra': ('Carpet012', {'color': 'Color', 'normal': 'NormalGL', 'rough': 'Roughness',
                               'ao': 'AmbientOcclusion'}),
    'desgaste': ('Plastic018A', {'rough': 'Roughness'}),
}

# los mapas que son un solo número por píxel se guardan en gris: en RGB costarían el
# triple por la misma información
GRIS = ('rough', 'ao')
BARRA = chr(92)


def bajar(asset):
    z = os.path.join(DL, asset + '.zip')
    if os.path.exists(z) and os.path.getsize(z) > 1000:
        return z
    url = 'https://ambientcg.com/get?file=%s_1K-JPG.zip' % asset
    print('bajando', asset)
    urllib.request.urlretrieve(url, z)
    return z


def extraer(asset, z):
    d = os.path.join(DL, asset + '_x')
    os.makedirs(d, exist_ok=True)
    with zipfile.ZipFile(z) as f:
        for n in f.namelist():
            # nada de rutas: el zip es material bajado de internet y lo único que
            # queremos de él son los jpg que están en la raíz
            if '/' in n or BARRA in n or not n.lower().endswith('.jpg'):
                continue
            with f.open(n) as src, open(os.path.join(d, n), 'wb') as dst:
                dst.write(src.read())
    return d


def main():
    os.makedirs(DL, exist_ok=True)
    total = 0
    for dest, (asset, maps) in SETS.items():
        d = extraer(asset, bajar(asset))
        destino = os.path.join(OUT, dest)
        os.makedirs(destino, exist_ok=True)
        for name, suf in maps.items():
            src = os.path.join(d, '%s_1K-JPG_%s.jpg' % (asset, suf))
            if not os.path.exists(src):
                print('  FALTA', src)
                continue
            im = Image.open(src).convert('L' if name in GRIS else 'RGB')
            p = os.path.join(destino, name + '.jpg')
            im.save(p, quality=86, optimize=True)
            n = os.path.getsize(p)
            total += n
            print('  %-10s %-7s %7.0f kB  %s' % (dest, name, n / 1024, im.size))
    print('total %.2f MB' % (total / 1024 / 1024))
    return 0


if __name__ == '__main__':
    sys.exit(main())
