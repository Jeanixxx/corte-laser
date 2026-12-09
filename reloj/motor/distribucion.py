"""Busca dónde poner los engranes en la base para que quepan en la silueta del reloj.

Tren (módulo 1): aro del minutero 104 -> A 48 | B 12 (1/4);  B 12 -> C 36 | D 12 (1/3);  D 12 -> E 12 (loco) -> aro del horario 104.
Horario / minutero = (104/48)(12/36)... se verifica con fracciones exactas más abajo.
Capas (de adelante hacia atrás): z1 aro del minutero, A y piñón; z2 B y C; z3 aro del horario, D y E.
En z2 se mueve el montante del horario por todo el aro (r de 45 a 50,5), así que C debe quedar afuera de r = 51,5.
"""
import math
from fractions import Fraction
from itertools import product
from shapely.geometry import Point
from shapely.ops import unary_union
from shapely.geometry import box

NR = 104                    # dientes de los dos aros
RP = NR / 2                 # radio primitivo del aro: 52 mm
ZA, ZB, ZC, ZD, ZE, ZP = 48, 12, 36, 12, 12, 12
R_MONTANTE = 50.5 + 1.0     # en z2 nada puede estar adentro de este radio
CLARO = 0.8                 # holgura de las cavidades en el MDF alrededor de la punta del engrane


def comprueba_razon():
    # sentido: cada engrane exterior invierte el giro; 4 contactos (aro-A, B-C, D-E, E-aro) => mismo sentido
    razon = Fraction(NR, ZA) * Fraction(ZB, ZC) * Fraction(ZD, ZE) * Fraction(ZE, NR)
    assert razon == Fraction(1, 12), razon
    return razon


def silueta(ancho):
    from shapely.geometry import Point as P
    Rb = ancho / 2
    s = ancho / 140
    yb = 1.829 * Rb
    barra = box(-0.314 * ancho, yb - 20 * s, 0.314 * ancho, yb).buffer(-8 * s, 24).buffer(8 * s, 24)
    return unary_union([P(0, 0).buffer(Rb, 96), barra]).convex_hull


def pol(a, d):
    return (d * math.sin(math.radians(a)), d * math.cos(math.radians(a)))      # 0° = hacia abajo, + = hacia la derecha


def circulo(c, r):
    return Point(*c).buffer(r, 48)


def resuelve(ancho=140.0, paso=3, zs=None):
    ZA, ZB, ZC, ZD, ZE, ZP = zs or (48, 12, 36, 12, 12, 12)
    sil = silueta(ancho)
    ra = lambda z: z / 2 + 1.0
    mejor = None
    for tA in range(-40, 41, paso):
        A = pol(tA, RP + ZA / 2)
        for tE in range(-70, 71, paso):
            E = pol(tE, RP + ZE / 2)
            dAE = math.dist(A, E)
            dAC, dCE = (ZB + ZC) / 2, (ZD + ZE) / 2
            if not abs(dAC - dCE) <= dAE <= dAC + dCE:
                continue
            # C a dAC de A y a dCE de E (dos soluciones)
            a = (dAC ** 2 - dCE ** 2 + dAE ** 2) / (2 * dAE)
            h2 = dAC ** 2 - a ** 2
            if h2 < 0:
                continue
            h = math.sqrt(h2)
            ux, uy = (E[0] - A[0]) / dAE, (E[1] - A[1]) / dAE
            for sg in (-1, 1):
                C = (A[0] + a * ux - sg * h * uy, A[1] + a * uy + sg * h * ux)
                if math.hypot(*C) - ra(ZC) < R_MONTANTE + 0.8:
                    continue
                for tP in range(-70, 71, paso):
                    P = pol(tP, RP + ZP / 2)
                    # sin choques en la misma capa
                    if math.dist(A, P) < ra(ZA) + ra(ZP) + 2.0:
                        continue
                    if math.dist(P, C) < ra(ZC) + 4.5 + 1.5 or math.dist(P, E) < ra(ZE) + 4.5 + 1.5:
                        continue
                    if math.dist(E, C) < 1:   # D (en C) y E engranan; ya está resuelto por dCE
                        continue
                    z1 = unary_union([circulo((0, 0), RP + 1 + CLARO), circulo(A, ra(ZA) + CLARO), circulo(P, ra(ZP) + CLARO)])
                    z2 = unary_union([circulo((0, 0), R_MONTANTE + 0.3), circulo(A, ra(ZB) + CLARO), circulo(C, ra(ZC) + CLARO), circulo(P, 6.6)])
                    z3 = unary_union([circulo((0, 0), RP + 1 + CLARO), circulo(C, ra(ZD) + CLARO), circulo(E, ra(ZE) + CLARO), circulo(P, 4.5)])
                    capas = (z1, z2, z3)
                    if not all(sil.contains(z) for z in capas):
                        continue
                    pared = min(sil.exterior.distance(z) for z in capas)
                    # paredes entre bolsillos separados de una misma capa
                    for z in capas:
                        partes = list(z.geoms) if z.geom_type == 'MultiPolygon' else [z]
                        for i, p in enumerate(partes):
                            for q in partes[i + 1:]:
                                pared = min(pared, p.distance(q))
                    if mejor is None or pared > mejor[0]:
                        mejor = (pared, dict(A=A, E=E, C=C, P=P, tA=tA, tE=tE, tP=tP, signo=sg))
    return mejor


if __name__ == '__main__':
    print('razón horario/minutero =', comprueba_razon())
    combos = []
    for ZA, ZB, ZC, ZD in product((36, 42, 48, 54), (12, 14), (30, 36, 42, 48), (12, 14)):
        if Fraction(ZB, ZA) * Fraction(ZD, ZC) == Fraction(1, 12):
            for ZE in (16, 20, 24, 30):
                combos.append((ZA, ZB, ZC, ZD, ZE, 12))
    print(len(combos), 'combinaciones con razón exacta 1/12')
    for ancho in (140,):
        res = []
        for zs in combos:
            m = resuelve(ancho, 4, zs)
            if m:
                res.append((m[0], zs, m[1]))
        res.sort(key=lambda t: -t[0])
        print(f'ancho {ancho}: {len(res)} distribuciones posibles')
        for pared, zs, pos in res[:3]:
            print(f'  pared mínima {pared:.2f} mm, dientes A,B,C,D,E,P = {zs}', {k: (tuple(round(v, 1) for v in x) if isinstance(x, tuple) else x) for k, x in pos.items()})
