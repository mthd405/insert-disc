# Créditos de assets

## Interior del auto
- Modelo: "Car interior" por Gerhald
- Fuente: https://sketchfab.com/3d-models/car-interior-c5f830a811af4917972de8fa47949de9
- Licencia: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)
- Archivo: public/models/source/Jaguar_XJ220_FBX.fbx
- Cambios: escalado, encuadre, materiales y luz horneada hechos para este proyecto.

## Texturas PBR del interior
- Fuente: ambientCG (https://ambientcg.com), por Lennart Demes
- Licencia: CC0 1.0 (https://creativecommons.org/publicdomain/zero/1.0/) — sin atribución obligatoria; va igual.
- Assets: Leather026 (cuero), Plastic012A (plástico soft-touch), Fabric034 (tela del techo),
  Carpet012 (alfombra), Plastic018A (mapa de desgaste).
- Archivos: public/textures/{cuero,plastico,tela,alfombra,desgaste}/
- Cambios: reencodados a JPEG 86, los mapas de un solo canal pasados a escala de grises.
- Reproducible con `python scripts/bajar_texturas.py`.

## Sonido de lluvia (doc 12, G)
- Fuente: Freesound (https://freesound.org). Todas CC0 1.0
  (https://creativecommons.org/publicdomain/zero/1.0/) — sin atribución obligatoria; va igual.
- Techo: "Heavy rain from inside car" por richwise — https://freesound.org/people/richwise/sounds/522901/
- Vidrio: "Car Rain Interior" por nick121087 — https://freesound.org/people/nick121087/sounds/342461/
- Calle de fondo: "Urban street in rainy weather" por eaglechopper — https://freesound.org/people/eaglechopper/sounds/238019/
- Auto que pasa (los grandes y la mitad de los chicos): por Garuda1982 — https://freesound.org/people/Garuda1982/sounds/613963/
- Auto que pasa (la otra mitad): por TSP-Talk — https://freesound.org/people/TSP-Talk/sounds/846301/
- Archivos: public/audio/{techo,vidrio,calle,paso_a,paso_b}.{ogg,mp3}
- Cambios: recortados (fondos de 126 s, pasadas de 11 s), ecualizados, nivelados y
  reencodados a Vorbis q3 y MP3 V4; las pasadas en mono. Reproducible con
  `python scripts/lluvia_audio.py CARPETA` a partir de las vistas previas HQ de cada una.
