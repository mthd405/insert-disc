# blender/assets

Acá va el arte que se modela a mano, que es lo único del pipeline de Blender que **no
se puede regenerar con un script**. Por eso es la única carpeta de `blender/` donde
los `.blend` se versionan (ver `.gitignore`).

- `radio.blend` — la radio del tablero. La modela Santi sobre `blender/radio_base.blend`
  (que sale de `blender -b -P blender/radio_base.py`). Se exporta a
  `public/models/radio.glb` con las piezas separadas que lista
  `docs/05-correcciones.md`, bloque D.
