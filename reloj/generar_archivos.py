"""Genera los archivos finales del reloj: SVG de corte para LightBurn y STL de las manecillas.

Uso: python generar_archivos.py [--ancho 140] [--eje 9.5] [--minutero 3.5] [--horario 5.5]
Los orificios del eje y de las manecillas dependen del mecanismo: confírmalos y vuelve a generar.
"""
import argparse, pathlib, re, sys
from shapely.geometry import Polygon, box
from shapely.ops import unary_union
from shapely import affinity
import trimesh
from geometria import piezas, valida, acomoda, comprueba_hoja, circ, AREA, MARGEN, SEP, MDF

ap = argparse.ArgumentParser()
ap.add_argument('--ancho', type=float, default=140)
ap.add_argument('--eje', type=float, default=9.5)
ap.add_argument('--minutero', type=float, default=3.5)
ap.add_argument('--horario', type=float, default=5.5)
a = ap.parse_args()
SAL = pathlib.Path(__file__).with_name('salida')
SAL.mkdir(exist_ok=True)

P, m = piezas(a.ancho, a.eje, a.minutero, a.horario)
# piezas de prueba: cortarlas primero para comprobar eje, ranura y ancho de quemado
P['prueba_eje'] = box(0, 0, 30, 30).difference(circ(a.eje / 2, (15, 15)))
P['prueba_ranura'] = box(0, 0, 36, 24).difference(box(18 - MDF / 2, 4, 18 + MDF / 2, 20))
P['prueba_lengueta'] = box(0, 0, 16, 16)
for k, g in P.items():
    mal = valida(k, g)
    assert not mal, mal

REAL = ['L1', 'L2', 'L3b', 'L0', 'pie']
PRUEBAS = ['prueba_eje', 'prueba_ranura', 'prueba_lengueta']
NOMBRE = {'L1': 'frente con ventana', 'L2': 'aro recesado', 'L3b': 'trasera con puente', 'L0': 'frente bajo', 'pie': 'pie trasero',
          'prueba_eje': 'prueba del eje', 'prueba_ranura': 'prueba de ranura', 'prueba_lengueta': 'prueba de lengüeta'}


def anillo(r):
    c = list(r.coords)
    return 'M' + 'L'.join(f'{x:.3f},{y:.3f}' for x, y in c[:-1]) + 'Z'


def svg(lista):
    s = ['<?xml version="1.0" encoding="UTF-8"?>',
         f'<svg xmlns="http://www.w3.org/2000/svg" width="{AREA:g}mm" height="{AREA:g}mm" viewBox="0 0 {AREA:g} {AREA:g}">',
         '<!-- Rojo (#FF0000) = cortar. Medidas en mm. Sin grabado. -->']
    for pid, _, g in lista:
        s.append(f'<g id="{pid}">')
        for h in g.interiors:                                   # primero los huecos, al final el contorno
            s.append(f'<path fill="none" stroke="#FF0000" stroke-width="0.1" d="{anillo(h)}"/>')
        s.append(f'<path fill="none" stroke="#FF0000" stroke-width="0.1" d="{anillo(g.exterior)}"/>')
        s.append('</g>')
    s.append('</svg>')
    return '\n'.join(s) + '\n'


def lee(texto, esperadas):
    """Relee el SVG escrito y lo mide, como hará LightBurn: tamaño, margen, separación y piezas."""
    assert f'width="{AREA:g}mm"' in texto and f'viewBox="0 0 {AREA:g} {AREA:g}"' in texto
    grupos = re.findall(r'<g id="([^"]+)">(.*?)</g>', texto, re.S)
    assert [g[0] for g in grupos] == esperadas, (grupos, esperadas)
    piezas_ = []
    for pid, cuerpo in grupos:
        rs = [[tuple(map(float, q.split(','))) for q in d.rstrip('Z').split('L')] for d in re.findall(r' d="M([^"]+)"', cuerpo)]
        ext = Polygon(rs[-1], rs[:-1])
        piezas_.append((pid, ext))
    for i, (a_, ga) in enumerate(piezas_):
        x0, y0, x1, y1 = ga.bounds
        assert x0 >= MARGEN - .01 and y0 >= MARGEN - .01 and x1 <= AREA - MARGEN + .01 and y1 <= AREA - MARGEN + .01, (a_, ga.bounds)
        for b_, gb in piezas_[i + 1:]:
            assert ga.distance(gb) >= SEP - .01, (a_, b_, ga.distance(gb))
    return piezas_


def escribe(nombre, ids):
    hojas = acomoda(ids, P)
    salida = []
    for i, h in enumerate(hojas, 1):
        assert not comprueba_hoja(h)
        ruta = SAL / f'{nombre}{i if len(hojas) > 1 else ""}.svg'
        texto = svg(h)
        ruta.write_text(texto, encoding='utf-8')
        lee(texto, [p for p, _, _ in h])
        salida.append((ruta.name, [NOMBRE[p] for p, _, _ in h], round(sum(g.area for _, _, g in h) / AREA ** 2 * 100)))
    return salida


for r in escribe('hoja_0_pruebas', PRUEBAS) + escribe('hoja_', REAL):
    print(f'{r[0]}: {", ".join(r[1])} ({r[2]} % de la hoja)')

# manecillas y tapa para imprimir en 3D: giradas para que apunten hacia +Y (vista desde el frente) y 1,6 / 2 mm de grosor
def stl(nombre, g, grosor):
    g = affinity.scale(g, 1, -1, origin=(0, 0))
    mesh = trimesh.creation.extrude_polygon(g, grosor)
    assert mesh.is_watertight
    mesh.export(SAL / nombre)
    x0, y0, x1, y1 = g.bounds
    print(f'{nombre}: {x1 - x0:.1f} x {y1 - y0:.1f} x {grosor} mm')

stl('manecilla_minutero.stl', P['hm'], 1.6)
stl('manecilla_horario.stl', P['hh'], 1.6)
stl('tapa_eje.stl', P['tapa'], 2.0)
print('listo en', SAL)
