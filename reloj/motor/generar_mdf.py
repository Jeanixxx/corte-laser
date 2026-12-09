"""Hojas SVG de corte (LightBurn) de la carcasa de MDF: rojo = cortar, mm, 300 x 300 mm, sin grabado."""
import pathlib, re, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
from shapely.geometry import Polygon, box
from geometria import valida, acomoda, comprueba_hoja, AREA, MARGEN, SEP, MDF
from carcasa import construir, circ, EJE

SAL = pathlib.Path(__file__).with_name('salida')
SAL.mkdir(exist_ok=True)

PZ, meta = construir()
P = {'L0': PZ['L0'], 'L1': PZ['L1'], 'S1': PZ['S1'], 'S2': PZ['S2'], 'S3': PZ['S3'], 'L3': PZ['L3'], 'tapa': PZ['tapa'], 'pie': PZ['pie']}
for i in range(1, 6):
    P[f'B{i}'] = PZ['B']
for i in range(1, 3):
    P[f'Bu{i}'] = PZ['B_usb']
# piezas de prueba: se cortan primero
P['prueba_ejes'] = box(0, 0, 40, 22).difference(circ(EJE / 2, (10, 11))).difference(circ(4.7, (28, 11)))
P['prueba_ranura'] = box(0, 0, 36, 24).difference(box(18 - MDF / 2, 4, 18 + MDF / 2, 20))
P['prueba_lengueta'] = box(0, 0, 16, 16)
for k, g in P.items():
    mal = valida(k, g)
    assert not mal, mal

NOMBRE = {'L0': 'frente bajo', 'L1': 'frente con ventana', 'S1': 'capa del aro del minutero', 'S2': 'capa del medio', 'S3': 'capa del aro del horario',
          'L3': 'trasera con base del motor', 'tapa': 'tapa trasera', 'pie': 'pie trasero',
          'prueba_ejes': 'prueba de ejes M3 y boquilla del motor', 'prueba_ranura': 'prueba de ranura', 'prueba_lengueta': 'prueba de lengüeta'}
nombre = lambda i: NOMBRE.get(i) or ('capa de caja' if i.startswith('B') and not i.startswith('Bu') else 'capa de caja con salida USB')


def anillo(r):
    c = list(r.coords)
    return 'M' + 'L'.join(f'{x:.3f},{y:.3f}' for x, y in c[:-1]) + 'Z'


def svg(lista):
    s = ['<?xml version="1.0" encoding="UTF-8"?>',
         f'<svg xmlns="http://www.w3.org/2000/svg" width="{AREA:g}mm" height="{AREA:g}mm" viewBox="0 0 {AREA:g} {AREA:g}">',
         '<!-- Rojo (#FF0000) = cortar. Medidas en mm. Sin grabado. -->']
    for pid, _, g in lista:
        s.append(f'<g id="{pid}">')
        for h in g.interiors:
            s.append(f'<path fill="none" stroke="#FF0000" stroke-width="0.1" d="{anillo(h)}"/>')
        s.append(f'<path fill="none" stroke="#FF0000" stroke-width="0.1" d="{anillo(g.exterior)}"/>')
        s.append('</g>')
    s.append('</svg>')
    return '\n'.join(s) + '\n'


def lee(texto, esperadas):
    """Relee el SVG escrito y lo mide: tamaño, margen de 5 mm y separación de 4 mm."""
    assert f'width="{AREA:g}mm"' in texto and f'viewBox="0 0 {AREA:g} {AREA:g}"' in texto
    grupos = re.findall(r'<g id="([^"]+)">(.*?)</g>', texto, re.S)
    assert [g[0] for g in grupos] == esperadas, (grupos, esperadas)
    piezas = []
    for pid, cuerpo in grupos:
        rs = [[tuple(map(float, q.split(','))) for q in d.rstrip('Z').split('L')] for d in re.findall(r' d="M([^"]+)"', cuerpo)]
        piezas.append((pid, Polygon(rs[-1], rs[:-1])))
    for i, (a, ga) in enumerate(piezas):
        x0, y0, x1, y1 = ga.bounds
        assert x0 >= MARGEN - .01 and y0 >= MARGEN - .01 and x1 <= AREA - MARGEN + .01 and y1 <= AREA - MARGEN + .01, (a, ga.bounds)
        for b, gb in piezas[i + 1:]:
            assert ga.distance(gb) >= SEP - .01, (a, b, ga.distance(gb))


def escribe(prefijo, ids):
    hojas = acomoda(ids, P)
    salida = []
    for i, h in enumerate(hojas, 1):
        assert not comprueba_hoja(h)
        ruta = SAL / f'{prefijo}{i}.svg'
        texto = svg(h)
        ruta.write_text(texto, encoding='utf-8')
        lee(texto, [p for p, _, _ in h])
        salida.append((ruta.name, [nombre(p) for p, _, _ in h], round(sum(g.area for _, _, g in h) / AREA ** 2 * 100)))
    return salida


if __name__ == '__main__':
    todo = []
    for viejo in SAL.glob('mdf_*.svg'):
        viejo.unlink()
    todo += escribe('mdf_0_pruebas_', ['prueba_ejes', 'prueba_ranura', 'prueba_lengueta'])
    todo += escribe('mdf_hoja_', ['L0', 'L1', 'S1', 'S2', 'S3', 'L3', 'tapa', 'pie', 'B1', 'B2', 'B3', 'B4', 'B5', 'Bu1', 'Bu2'])
    for r in todo:
        print(f'{r[0]}: {", ".join(r[1])} ({r[2]} % de la hoja)')
