"""
EL AZULEJO DE GOTAS, VERSION 2. Doc 12, C4.

    python scripts/gotas_tile.py [--size 2048] [--out public/textures/gotas.png]

Reemplaza a blender/gotas_tile.py, que horneaba casquetes de esfera: todas las gotas
eran circulos, de la chica a la gorda, y las gordas ademas iguales entre si. El doc 12
pide lo que hace una gota de verdad sobre un vidrio parado:

  - las CHICAS casi redondas: la tension superficial manda y el peso no se nota;
  - las GRANDES achatadas y deformadas por el peso: mas anchas que altas, con el agua
    juntada abajo (la panza) y el contorno irregular, porque el borde se engancha en
    la suciedad del vidrio y no avanza parejo.

No hace falta Blender para esto: lo que se hornea es un campo de alturas, y un campo
de alturas se calcula directo. Mismo formato que la version 1, asi el shader no cambia
de lectura: R y G la normal en espacio tangente (x a la derecha, y hacia ARRIBA del
vidrio), B el espesor sobre HMAX. Periodico: lo que sale por un borde entra por el
opuesto.

"Abajo" es abajo en el vidrio: la textura se lee con flipY, asi que la fila 0 de la
imagen es la de ARRIBA del vidrio.

UNIDADES: milimetros.
"""

import argparse
import math
import random

import numpy as np
from PIL import Image

TILE = 200.0        # mm
HMAX = 1.2          # mm de agua que corresponden a blanco en B
SEPARACION = 0.12   # mm de aire minimo entre dos gotas que no se juntaron

rng = random.Random(1994)


def radios():
    """Los mismos tamanos que la version 1 (ver ahi el porque de cada rango)."""
    rs = []
    rs += [rng.uniform(1.6, 2.5) for _ in range(70)]
    rs += [0.85 + (1.6 - 0.85) * rng.random() ** 1.6 for _ in range(1000)]
    rs += [rng.uniform(0.3, 0.85) for _ in range(1300)]
    rs.sort(reverse=True)
    return rs


def dist_periodica(ax, ay, bx, by):
    dx = abs(ax - bx)
    dy = abs(ay - by)
    return math.hypot(min(dx, TILE - dx), min(dy, TILE - dy))


class Grilla:
    def __init__(self, celda):
        self.c = celda
        self.n = int(math.ceil(TILE / celda))
        self.celdas = {}

    def poner(self, g):
        k = (int(g[0] // self.c) % self.n, int(g[1] // self.c) % self.n)
        self.celdas.setdefault(k, []).append(g)

    def cerca(self, x, y, alcance):
        k = int(math.ceil(alcance / self.c))
        cx, cy = int(x // self.c), int(y // self.c)
        for i in range(cx - k, cx + k + 1):
            for j in range(cy - k, cy + k + 1):
                yield from self.celdas.get((i % self.n, j % self.n), ())


def repartir():
    """
    Poisson de radio variable, como la version 1. Una gota grande ocupa mas de lo que
    dice su radio (se ensancha con el peso), asi que reserva 1,25 veces su radio.
    """
    gotas = []
    g = Grilla(5.0)

    def ocupa(r):
        return r * (1.0 + 0.25 * peso(r))

    def libre(x, y, r):
        for (ox, oy, orr, *_resto) in g.cerca(x, y, ocupa(r) + 3.2 + SEPARACION):
            if dist_periodica(x, y, ox, oy) < ocupa(r) + ocupa(orr) + SEPARACION:
                return False
        return True

    # las juntadas: dos o tres gotas que se tocaron y quedaron unidas (forma de mani)
    for _ in range(26):
        for _intento in range(200):
            x, y = rng.uniform(0, TILE), rng.uniform(0, TILE)
            r0 = rng.uniform(1.4, 2.2)
            if not libre(x, y, r0 * 2.2):
                continue
            partes = [(x, y, r0)]
            for _k in range(rng.choice((1, 1, 2))):
                bx, by, br = partes[-1]
                ang = rng.uniform(0, 2 * math.pi)
                r1 = rng.uniform(0.9, 1.7)
                d = (br + r1) * rng.uniform(0.55, 0.8)
                partes.append(((bx + math.cos(ang) * d) % TILE, (by + math.sin(ang) * d) % TILE, r1))
            for p in partes:
                gotas.append(p)
                g.poner(p)
            break

    for r in radios():
        for _intento in range(60):
            x, y = rng.uniform(0, TILE), rng.uniform(0, TILE)
            if libre(x, y, r):
                gotas.append((x, y, r))
                g.poner((x, y, r))
                break
    return gotas


def peso(r):
    """Cuanto manda el peso sobre la tension superficial: 0 en las chicas, 1 en las gordas."""
    t = min(1.0, max(0.0, (r - 0.9) / (2.2 - 0.9)))
    return t * t * (3 - 2 * t)


def estampar(h, x, y, r, px):
    """
    Una gota sobre el campo de alturas h (en mm), por maximo: donde dos se pisan, manda
    la mas alta, que es lo que hace el agua al unirse (el cuello sale solo).

    Coordenadas de la imagen: columna = x, fila = y hacia ABAJO del vidrio.
    """
    k = peso(r)
    # achatada: mas ancha que alta, y la panza abajo
    sx = 1.0 + 0.22 * k
    sy = 1.0 - 0.14 * k
    # el contorno, irregular: armonicos bajos con fase al azar. Las chicas casi nada.
    a2, a3, a5 = (0.02 + 0.08 * k) * rng.random(), (0.015 + 0.07 * k) * rng.random(), (0.01 + 0.035 * k) * rng.random()
    f2, f3, f5 = (rng.uniform(0, 2 * math.pi) for _ in range(3))
    # que tan alto es el casquete sobre su radio: las gordas se aplastan contra el vidrio
    altura = (0.42 - 0.12 * k) * r
    # perfil: 0,5 es un casquete de esfera; menos, una gota de techo chato
    perfil = 0.5 - 0.16 * k

    R = int(math.ceil(r * 1.6 / px)) + 2
    cx, cy = x / px, y / px
    i0, j0 = int(cx) - R, int(cy) - R
    jj, ii = np.mgrid[j0 : j0 + 2 * R + 1, i0 : i0 + 2 * R + 1]
    dx = (ii + 0.5 - cx) * px / (r * sx)
    dy = (jj + 0.5 - cy) * px / (r * sy)
    ang = np.arctan2(-dy, dx)  # angulo con y hacia arriba
    borde = 1.0 + a2 * np.cos(2 * ang + f2) + a3 * np.cos(3 * ang + f3) + a5 * np.cos(5 * ang + f5)
    # el agua baja: la mitad de abajo del contorno se estira
    abajo = np.clip(-np.sin(ang), 0, 1)
    borde += 0.16 * k * abajo ** 2
    rho = np.sqrt(dx * dx + dy * dy) / borde
    adentro = rho < 1.0
    z = np.zeros_like(rho)
    z[adentro] = altura * (1.0 - rho[adentro] ** 2) ** perfil
    # y es mas gruesa abajo que arriba
    z *= 1.0 + 0.35 * k * np.clip(dy, -1, 1)
    filas = jj % h.shape[0]
    cols = ii % h.shape[1]
    np.maximum.at(h, (filas, cols), z)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--size', type=int, default=2048)
    ap.add_argument('--out', default='public/textures/gotas.png')
    a = ap.parse_args()
    n = a.size
    px = TILE / n

    gotas = repartir()
    print('gotas:', len(gotas))
    h = np.zeros((n, n), dtype=np.float64)
    for (x, y, r) in gotas:
        estampar(h, x, y, r, px)

    # la normal sale de la pendiente; periodica, igual que el azulejo
    dhdx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * px)
    dhdy_abajo = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / (2 * px)
    nx = -dhdx
    ny = dhdy_abajo  # y hacia arriba: la pendiente hacia abajo cambia de signo dos veces
    nz = np.ones_like(h)
    largo = np.sqrt(nx * nx + ny * ny + nz * nz)
    nx, ny = nx / largo, ny / largo
    # fuera del agua la normal es la del vidrio
    seco = h <= 0
    nx[seco] = 0
    ny[seco] = 0

    o = np.zeros((n, n, 3), dtype=np.float64)
    o[..., 0] = nx * 0.5 + 0.5
    o[..., 1] = ny * 0.5 + 0.5
    o[..., 2] = np.clip(h / HMAX, 0, 1)
    Image.fromarray(np.round(o * 255).astype(np.uint8), 'RGB').save(a.out)
    print('guardado', a.out, '| cobertura', float((h > 0.012).mean()), '| espesor max', float(h.max() / HMAX))


if __name__ == '__main__':
    main()
