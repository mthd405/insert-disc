"""
EL SONIDO DE LA LLUVIA, DE LAS GRABACIONES A LOS ARCHIVOS DE LA ESCENA. Doc 12, G.

    python scripts/lluvia_audio.py CARPETA_CON_LAS_DESCARGAS

Las grabaciones son de Freesound, todas CC0 (ver CREDITS.md). Se bajan las vistas
previas en MP3 de alta calidad, que son publicas:

    https://cdn.freesound.org/previews/522/522901_1481531-hq.mp3   techo
    https://cdn.freesound.org/previews/342/342461_3840537-hq.mp3   vidrio
    https://cdn.freesound.org/previews/238/238019_3948615-hq.mp3   calle
    https://cdn.freesound.org/previews/613/613963_2061858-hq.mp3   un auto que pasa
    https://cdn.freesound.org/previews/846/846301_14079354-hq.mp3  otro

Que se hace con cada una:

- LOS TRES FONDOS (techo, vidrio, calle) se recortan a 126 s: 120 de loop y 6 de
  sobra, que son los que usa el fundido cruzado en la escena (ver Fondo en
  src/audio/AudioEngine.ts). El tramo se eligio mirando el volumen cada 2 s: el mas
  parejo, sin golpes ni bocinas sueltas, y que empiece y termine parecido.
- El techo pierde agudos (es el golpeteo grave y cercano), al vidrio se le sacan los
  graves (quedan las gotas) y la calle pasa por un pasabajos de 2,5 kHz: se oye a
  traves de los vidrios cerrados.
- LAS PASADAS se recortan alrededor del momento en que el auto pasa al lado y se
  bajan a mono, porque el lado lo pone la escena con un paneo. Se anota a que
  segundo cae el pico: es lo que la escena usa para sincronizarlo con el auto.

Salen en .ogg (Vorbis q3) y .mp3 (V4), en public/audio/.
"""

import json
import os
import subprocess
import sys

import numpy as np

SR = 48000
SALIDA = os.path.join(os.path.dirname(__file__), '..', 'public', 'audio')

FONDOS = {
    # nombre: (archivo, desde, filtros, rms objetivo en dB)
    'techo': ('522901_1481531.mp3', 195, 'highpass=f=45,lowshelf=f=220:g=3,lowpass=f=3800', -20),
    'vidrio': ('342461_3840537.mp3', 0, 'highpass=f=1100:poles=2', -22),
    'calle': ('238019_3948615.mp3', 390, 'highpass=f=70,lowpass=f=2500,acompressor=threshold=-30dB:ratio=2.5:attack=200:release=1500', -24),
}
LARGO = 126

PASADAS = {
    # nombre: (archivo, desde, hasta, fundido de entrada, de salida)
    'paso_a': ('613963_2061858.mp3', 8.0, 19.0, 0.4, 2.0),
    'paso_b': ('846301_14079354.mp3', 1.0, 11.6, 1.5, 1.2),
}


def decodificar(ruta, desde, largo, filtros, canales):
    cmd = ['ffmpeg', '-v', 'error', '-ss', str(desde), '-t', str(largo), '-i', ruta,
           '-af', filtros, '-ac', str(canales), '-ar', str(SR), '-f', 'f32le', '-']
    x = np.frombuffer(subprocess.run(cmd, capture_output=True, check=True).stdout, np.float32)
    return x.reshape(-1, canales).copy()


def rms_db(x):
    return 20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-12)


def guardar(nombre, x):
    canales = x.shape[1]
    pico = np.abs(x).max()
    if pico > 0.97:
        x *= 0.97 / pico
    crudo = os.path.join(SALIDA, nombre + '.f32')
    x.astype(np.float32).tofile(crudo)
    entrada = ['-f', 'f32le', '-ar', str(SR), '-ac', str(canales), '-i', crudo]
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *entrada, '-c:a', 'libvorbis', '-q:a', '3',
                    os.path.join(SALIDA, nombre + '.ogg')], check=True)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *entrada, '-c:a', 'libmp3lame', '-q:a', '4',
                    os.path.join(SALIDA, nombre + '.mp3')], check=True)
    os.remove(crudo)
    kb = os.path.getsize(os.path.join(SALIDA, nombre + '.ogg')) // 1024
    print(f'{nombre}: {len(x) / SR:.1f} s, {canales} canal(es), {kb} KB en ogg')


def main():
    origen = sys.argv[1]
    os.makedirs(SALIDA, exist_ok=True)

    for nombre, (archivo, desde, filtros, objetivo) in FONDOS.items():
        x = decodificar(os.path.join(origen, archivo), desde, LARGO, filtros, 2)
        x *= 10 ** ((objetivo - rms_db(x)) / 20)
        guardar(nombre, x)

    picos = {}
    for nombre, (archivo, desde, hasta, fin, fout) in PASADAS.items():
        x = decodificar(os.path.join(origen, archivo), desde, hasta - desde, 'lowpass=f=5000', 1)
        n = len(x)
        # el pico: el bloque de 50 ms mas fuerte
        b = int(SR * 0.05)
        e = (x[: n // b * b, 0].reshape(-1, b) ** 2).mean(1)
        pico = (int(np.argmax(e)) + 0.5) * b / SR
        x *= 10 ** ((-12 - 10 * np.log10(e.max() + 1e-12)) / 20)
        rampa_in = np.linspace(0, 1, int(SR * fin)) ** 2
        rampa_out = np.linspace(1, 0, int(SR * fout)) ** 2
        x[: len(rampa_in), 0] *= rampa_in
        x[n - len(rampa_out):, 0] *= rampa_out
        guardar(nombre, x)
        picos[nombre] = round(pico, 2)
    print('picos de las pasadas (s):', json.dumps(picos))


if __name__ == '__main__':
    main()
