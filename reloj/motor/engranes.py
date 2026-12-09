"""Engranes de involuta (módulo en mm) como polígonos de shapely, y comprobación de engrane por simulación.

Todo para impresión 3D en PLA: módulo 1, ángulo de presión 20°, holgura (backlash) de 0,3 mm por par.
"""
import math
from shapely.geometry import Polygon, Point
from shapely import affinity

ALFA = math.radians(20)


def inv(a):
    return math.tan(a) - a


def engranaje(z, m=1.0, holgura=0.3, ha=1.0, hf=1.25, pasos=10):
    """Contorno de un engrane exterior de z dientes, un diente centrado en el ángulo 0 (hacia +x)."""
    r, rb = m * z / 2, m * z / 2 * math.cos(ALFA)
    ra, rf = r + ha * m, r - hf * m
    s = math.pi * m / 2 - holgura / 2                      # espesor del diente en el círculo primitivo
    psi = s / (2 * r)
    def semiangulo(rho):
        return psi + inv(ALFA) - inv(math.acos(min(1.0, rb / rho)))
    rho0 = max(rb, rf)
    ts = semiangulo(ra)
    assert ts * ra > 0.2, f'diente puntiagudo con z={z}: punta de {2 * ts * ra:.2f} mm'
    pts = []
    paso = 2 * math.pi / z
    for k in range(z):
        c = k * paso
        t0 = semiangulo(rho0)
        flanco = [rho0 + (ra - rho0) * i / pasos for i in range(pasos + 1)]
        pts.append((rf * math.cos(c - t0), rf * math.sin(c - t0)))              # raíz, lado izquierdo
        for rho in flanco:
            a = c - semiangulo(rho)
            pts.append((rho * math.cos(a), rho * math.sin(a)))
        for i in range(1, 4):                                                    # punta del diente
            a = c - ts + 2 * ts * i / 4
            pts.append((ra * math.cos(a), ra * math.sin(a)))
        for rho in reversed(flanco):
            a = c + semiangulo(rho)
            pts.append((rho * math.cos(a), rho * math.sin(a)))
        pts.append((rf * math.cos(c + t0), rf * math.sin(c + t0)))              # raíz, lado derecho
        for i in range(1, 3):                                                    # fondo entre dientes
            a = c + t0 + (paso - 2 * t0) * i / 3
            pts.append((rf * math.cos(a), rf * math.sin(a)))
    g = Polygon(pts)
    assert g.is_valid, f'engrane z={z} inválido'
    return g


def dist(z1, z2, m=1.0):
    return m * (z1 + z2) / 2


def engrana(z1, z2, m=1.0, holgura=0.3, muestras=48):
    """Simula el engrane de dos engranes exteriores: devuelve (área máxima de choque en mm², holgura mínima en mm)."""
    g1, g2 = engranaje(z1, m, holgura), engranaje(z2, m, holgura)
    a = dist(z1, z2, m)
    g2 = affinity.rotate(g2, 180 - 180 / z2, origin=(0, 0), use_radians=False)    # un hueco de g2 mirando a g1
    g2 = affinity.translate(g2, a, 0)
    peor, minimo = 0.0, 1e9
    for i in range(muestras):
        d = 360 / z1 * i / muestras
        r1 = affinity.rotate(g1, d, origin=(0, 0))
        r2 = affinity.rotate(g2, -d * z1 / z2, origin=(a, 0))
        peor = max(peor, r1.intersection(r2).area)
        minimo = min(minimo, r1.distance(r2))
    return peor, minimo


if __name__ == '__main__':
    for z in (10, 12, 36, 48, 104):
        g = engranaje(z)
        print(f'z={z}: diámetro exterior {2 * (z / 2 + 1):.1f} mm, raíz {2 * (z / 2 - 1.25):.2f} mm')
    for z1, z2 in ((104, 36), (104, 12), (12, 48), (12, 12), (12, 104)):
        peor, minimo = engrana(z1, z2)
        print(f'{z1}/{z2}: choque máximo {peor:.4f} mm², holgura mínima {minimo:.3f} mm')
