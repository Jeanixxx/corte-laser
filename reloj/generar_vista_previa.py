"""Genera reloj/vista_previa.html: vista previa a escala del reloj (misma geometría que usará el corte)."""
import json, pathlib
from geometria import piezas, VARIANTES, valida, acomoda, comprueba_hoja, d, MDF, AREA, MARGEN

ANCHOS = (120, 140, 160)
datos = {}
for ancho in ANCHOS:
    P, m = piezas(ancho)
    for k, g in P.items():
        assert not valida(k, g), (ancho, k, valida(k, g))
    var = {}
    for v, info in VARIANTES.items():
        hojas = acomoda(info['mdf'], P)
        for h in hojas:
            assert not comprueba_hoja(h), (ancho, v)
        capas = 5 if v == 'fiel' else 4
        var[v] = dict(nombre=info['nombre'], l3=info['l3'], acrilico=info['acrilico'], mdf=info['mdf'],
                      fondo=round(capas * MDF + m['prof'], 1),
                      hojas=[[dict(id=i, giro=gi, d=d(g)) for i, gi, g in h] for h in hojas],
                      usos=[round(sum(g.area for _, _, g in h) / (AREA * AREA) * 100) for h in hojas])
    datos[str(ancho)] = dict(
        meta={k: round(v, 2) for k, v in m.items()},
        piezas={k: dict(d=d(g), b=[round(x, 2) for x in g.bounds]) for k, g in P.items()},
        variantes=var)

html = open(pathlib.Path(__file__).with_name('plantilla.html'), encoding='utf-8').read()
html = html.replace('/*DATOS*/', 'const DATOS=' + json.dumps(datos, ensure_ascii=False, separators=(',', ':')) + ';')
pathlib.Path(__file__).with_name('vista_previa.html').write_text(html, encoding='utf-8')
print('listo:', len(html) // 1024, 'KB')
