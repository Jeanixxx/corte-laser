"""Carcasa de MDF de 3 mm para el reloj de dos aros con motor a pasos (medidas en mm).

Capas de adelante hacia atrás: L0 (frente bajo, relieve) | L1 frente | S1 aro del minutero | S2 montante y engranes B y C |
S3 aro del horario | L3 trasera con la base del motor | 7 capas B (caja de electrónica) | tapa. El pie se pega a la tapa.
Los engranes, aros y manecillas son piezas impresas en 3D (ver mecanismo.py).
"""
import math, sys, pathlib
from shapely.geometry import Point, box
from shapely.ops import unary_union
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
from geometria import valida, d as trazo, MDF, MIN
from mecanismo import posiciones, Z, R_BOLSILLO, R_MONTANTE
from distribucion import silueta

EJE = 3.0                 # agujeros de ejes M3 en MDF
ANCHO = 140.0


def circ(r, c=(0, 0)):
    return Point(*c).buffer(r, 96)


def cierra(g, r=3.0):
    """Cierra huecos angostos entre bolsillos para que no queden tiras de MDF de menos de 2 mm (ni islas)."""
    return g.buffer(r, 24).buffer(-r, 24)


def construir(ancho=ANCHO):
    pin = silueta(ancho)
    s = ancho / 140.0
    Rb = ancho / 2
    yb = 1.829 * Rb
    pos = posiciones()
    A, C, E, P = pos['A'], pos['C'], pos['E'], pos['P']
    cuerpo_motor = (P[0], P[1] + 8.0)                       # 28BYJ-48: el eje está a 8 mm del centro del cuerpo
    orejas = [(cuerpo_motor[0] - 17.5, cuerpo_motor[1]), (cuerpo_motor[0] + 17.5, cuerpo_motor[1])]
    ra = lambda z: z / 2 + 1.0 + 0.8                        # punta del engrane + holgura del bolsillo
    PZ = {}

    # L0: frente bajo en relieve, cubre los agujeros de ejes de L1
    PZ['L0'] = pin.intersection(box(-Rb - 5, 0.643 * Rb, Rb + 5, yb + 5)).difference(circ(51.0))
    # L1: frente con ventana de 100 mm; los agujeros de los ejes quedan detrás de L0
    PZ['L1'] = pin.difference(circ(50.0)).difference(circ(EJE / 2, A)).difference(circ(EJE / 2, C))
    # S1: aro del minutero, engrane A y piñón; el cubo de C pasa por su propio agujero
    c1 = unary_union([circ(R_BOLSILLO), circ(ra(Z['A']), A), circ(ra(Z['P']), P), circ(4.8, C)])
    PZ['S1'] = pin.difference(c1)
    # S2: montante del horario (r hasta 51,8), engranes B y C y el hueco del acoplador; con el canal del cable del sensor
    c2 = cierra(unary_union([circ(R_MONTANTE + 1.3), circ(ra(Z['B']), A), circ(ra(Z['C']), C), circ(6.6, P)]))
    sensor = unary_union([box(-2.2, -56.0, 2.2, -51.0), box(-1.6, -59.5, 1.6, -51.0)])
    PZ['S2'] = pin.difference(unary_union([c2, sensor]))
    # S3: aro del horario, D y E; el cubo de A pasa por su agujero; agujero para los cables del sensor del minutero
    c3 = cierra(unary_union([circ(R_BOLSILLO), circ(4.8, A), circ(ra(Z['D']), C), circ(ra(Z['E']), E), circ(4.5, P)]))
    PZ['S3'] = pin.difference(unary_union([c3, circ(1.6, (0, -58.5))]))
    # L3: trasera con ventana de 93 mm, ejes, base del motor (boquilla Ø9,4 y dos orejas M3) y ranura del sensor del horario
    L3 = pin.difference(circ(46.5))
    for c in (A, C, E):
        L3 = L3.difference(circ(EJE / 2, c))
    L3 = L3.difference(circ(4.7, P))
    for o in orejas:
        L3 = L3.difference(circ(1.6, o))
    L3 = L3.difference(box(-2.2, -60.5, 2.2, -50.2))
    PZ['L3'] = L3

    # Caja de electrónica detrás de L3: la parte baja de la silueta con una cavidad para motor, driver ULN2003 y ESP32
    baja = pin.intersection(box(-Rb - 5, 36 * s, Rb + 5, yb + 5))
    motor = circ(14.9, cuerpo_motor)
    uln = box(-46, 62, -9, 100)                              # módulo ULN2003 (≈ 32 x 35 mm)
    esp = box(8, 88, 38, 112)                                # ESP32 mini (≈ 25 x 20 mm)
    canal1 = box(-12, 66, 24, 84)                            # del motor al driver (se solapa con los dos)
    canal2 = box(-12, 80, 14, 106)                           # del driver al ESP32 (se solapa con los dos)
    cav = cierra(unary_union([motor, uln, esp, canal1, canal2]), 2.0)
    PZ['B'] = baja.difference(cav)
    usb = box(30, 97, 60, 103)                               # salida del cable USB hacia el lado derecho
    PZ['B_usb'] = baja.difference(unary_union([cav, usb]))
    # tapa trasera con ranuras para las lengüetas del pie
    tope = yb - 48 * s
    alto_t = (48 * s - 16) / 2
    ran = [box(-MDF / 2, tope + 4 + k * (alto_t + 8), MDF / 2, tope + 4 + k * (alto_t + 8) + alto_t) for k in (0, 1)]
    PZ['tapa'] = baja.difference(unary_union(ran))
    # pie: trapecio con dos lengüetas
    from shapely.geometry import Polygon
    prof = 0.571 * ancho
    pie = Polygon([(0, tope), (prof, yb - 4.8), (prof, yb), (0, yb)]).buffer(-1.2, 24).buffer(1.2, 24)
    PZ['pie'] = unary_union([pie] + [box(-MDF, r.bounds[1], 0, r.bounds[3]) for r in ran])
    meta = dict(A=A, C=C, E=E, P=P, cuerpo_motor=cuerpo_motor, orejas=orejas, yb=yb, Rb=Rb, tope=tope)
    return PZ, meta


if __name__ == '__main__':
    PZ, meta = construir()
    for k, g in PZ.items():
        mal = valida(k, g)
        x0, y0, x1, y1 = g.bounds
        print(f'{k:6s} {x1 - x0:6.1f} x {y1 - y0:6.1f}  {"OK" if not mal else "; ".join(mal)}')
