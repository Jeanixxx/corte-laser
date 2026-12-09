"""Geometría del reloj de escritorio de aro hueco (MDF 3 mm, medidas en mm).

La geometría se calcula con shapely y se valida con las reglas del láser: paredes, huecos y puentes de al menos
2,3 mm y cada pieza de un solo polígono, también tras erosionarla 1 mm. La vista previa y los SVG salen de aquí.
"""
import math
from shapely.geometry import Point, Polygon, box, LineString
from shapely.ops import unary_union
from shapely import affinity

MDF = 3.0          # grosor del material
MIN = 2.3          # medida mínima de pared, hueco o puente
AREA, MARGEN, SEP = 300.0, 5.0, 4.0


def circ(r, c=(0, 0)):
    return Point(*c).buffer(r, 96)


def redondea(g, r):
    return g.buffer(-r, 24).buffer(r, 24)


def piezas(ancho=140.0, eje=9.5, hueco_minutero=3.5, hueco_hora=5.5):
    """Devuelve las piezas del reloj para un ancho de cuerpo dado (mm) y los datos del mecanismo."""
    s = ancho / 140.0
    Rb = ancho / 2                       # radio del cuerpo redondo
    # silueta de "pin": círculo arriba y base redondeada abajo, unidos por tangentes
    yb = 1.829 * Rb                      # borde inferior
    barra = redondea(box(-0.314 * ancho, yb - 20 * s, 0.314 * ancho, yb), 8 * s)
    pin = unary_union([circ(Rb), barra]).convex_hull
    R1, R2 = 0.829 * Rb, 0.714 * Rb      # ventana del frente y del aro recesado
    R3 = 0.757 * Rb                      # bolsillo del disco transparente
    P = {}

    # L1: frente, con ventana grande
    P['L1'] = pin.difference(circ(R1))
    # L2: aro recesado (el escalón que se ve dentro de la ventana)
    P['L2'] = pin.difference(circ(R2))
    # separador del disco transparente
    P['S'] = pin.difference(circ(R3))
    # L3 en tres versiones
    ranuras = []
    tope = yb - 48 * s                   # arriba del pie trasero
    alto_t = (48 * s - 16) / 2           # dos lengüetas con 4 mm arriba y abajo y 8 mm entre ellas
    for k in (0, 1):
        y0 = tope + 4 + k * (alto_t + 8)
        ranuras.append(box(-MDF / 2, y0, MDF / 2, y0 + alto_t))
    ran = unary_union(ranuras)
    hub = circ(0.214 * Rb)
    puente = box(-3.0, 0, 3.0, R2 + 2)
    agujero = circ(eje / 2)
    P['L3a'] = pin.difference(circ(R2)).difference(ran)                                   # con disco transparente
    P['L3b'] = pin.difference(circ(R2)).union(hub).union(puente).difference(agujero).difference(ran)  # con puente
    P['L3c'] = pin.difference(agujero).difference(ran)                                    # esfera maciza
    # frente bajo ("mentón") que se pega sobre L1 y da el relieve de dos tonos
    y0 = 0.643 * Rb
    P['L0'] = pin.intersection(box(-Rb - 5, y0, Rb + 5, yb + 5)).difference(circ(0.9 * Rb))
    # pie trasero: trapecio con dos lengüetas que entran en las ranuras de L3
    prof = 0.571 * ancho
    pie = Polygon([(0, tope), (prof, yb - 4.8), (prof, yb), (0, yb)])
    pie = redondea(pie, 1.2)
    lengs = [box(-MDF, r.bounds[1], 0, r.bounds[3]) for r in ranuras]
    P['pie'] = unary_union([pie] + lengs)
    # manecillas (apuntan a las 12; el centro es el eje)
    def mano(largo, ancho_m, radio_cubo, hueco):
        cuerpo = LineString([(0, -largo + ancho_m / 2), (0, 4)]).buffer(ancho_m / 2, 24)
        return unary_union([cuerpo, circ(radio_cubo)]).difference(circ(hueco / 2))
    P['hm'] = mano(0.66 * Rb, 3.5, 5.0, hueco_minutero)
    P['hh'] = mano(0.46 * Rb, 5.0, 7.0, hueco_hora)
    P['tapa'] = circ(8).difference(circ(hueco_minutero / 2))
    P['disco'] = circ(R3 - 0.0).difference(circ(eje / 2))      # acrílico transparente
    meta = dict(ancho=ancho, alto=yb + Rb, Rb=Rb, R1=R1, R2=R2, R3=R3, yb=yb, prof=prof, s=s)
    return P, meta


VARIANTES = {
    'fiel': dict(nombre='Fiel a la foto (disco transparente)', mdf=['L0', 'L1', 'L2', 'S', 'L3a', 'pie', 'hm', 'hh', 'tapa'], l3='L3a', acrilico=True),
    'puente': dict(nombre='Solo MDF con puente', mdf=['L0', 'L1', 'L2', 'L3b', 'pie', 'hm', 'hh', 'tapa'], l3='L3b', acrilico=False),
    'puente3d': dict(nombre='Solo MDF con puente (manecillas impresas en 3D)', mdf=['L0', 'L1', 'L2', 'L3b', 'pie'], l3='L3b', acrilico=False),
    'macizo': dict(nombre='Esfera maciza', mdf=['L0', 'L1', 'L2', 'L3c', 'pie', 'hm', 'hh', 'tapa'], l3='L3c', acrilico=False),
}


def valida(nombre, g, minimo=MIN):
    """Lista de problemas de una pieza (vacía si cumple)."""
    mal = []
    if g.geom_type != 'Polygon':
        return [f'{nombre}: no es un solo polígono ({g.geom_type})']
    if not g.is_valid:
        mal.append(f'{nombre}: polígono inválido')
    huecos = [Polygon(r) for r in g.interiors]
    for i, h in enumerate(huecos):
        d = h.distance(Polygon(g.exterior))  # distancia al borde exterior
        pared = h.distance(g.exterior)
        if pared < minimo - .01:
            mal.append(f'{nombre}: pared de {pared:.2f} mm junto a un hueco')
        for j in range(i + 1, len(huecos)):
            if h.distance(huecos[j]) < minimo - .01:
                mal.append(f'{nombre}: puente de {h.distance(huecos[j]):.2f} mm entre huecos')
        if h.buffer(-(minimo - .1) / 2).is_empty:
            mal.append(f'{nombre}: hueco menor de {minimo} mm')
    er = g.buffer(-1.0, 16)
    if er.is_empty or er.geom_type != 'Polygon':
        mal.append(f'{nombre}: al erosionar 1 mm no queda de una sola pieza (hay una parte más fina de 2 mm)')
    return mal


def acomoda(ids, P, area=AREA, margen=MARGEN, sep=SEP):
    """Acomodo por filas (estantes) con giros de 90°; devuelve hojas con [(id, giro, dx, dy)]."""
    items = []
    for i in ids:
        g = P[i]
        x0, y0, x1, y1 = g.bounds
        items.append(dict(id=i, w=x1 - x0, h=y1 - y0, g=g, area=g.area))
    items.sort(key=lambda t: -max(t['w'], t['h']))
    hojas = []
    util = area - 2 * margen
    for it in items:
        puesto = False
        for hoja in hojas:
            for orient in (0, 1):
                w, h = (it['w'], it['h']) if orient == 0 else (it['h'], it['w'])
                for fila in hoja['filas']:
                    if h <= fila['h'] + 1e-6 and fila['x'] + w <= util + 1e-6:
                        hoja['pzs'].append(dict(id=it['id'], giro=orient, x=fila['x'], y=fila['y'], w=w, h=h, g=it['g']))
                        fila['x'] += w + sep
                        puesto = True
                        break
                if puesto:
                    break
                y = hoja['filas'][-1]['y'] + hoja['filas'][-1]['h'] + sep if hoja['filas'] else 0
                if y + h <= util + 1e-6 and w <= util + 1e-6:
                    hoja['filas'].append(dict(y=y, h=h, x=0))
                    fila = hoja['filas'][-1]
                    hoja['pzs'].append(dict(id=it['id'], giro=orient, x=0, y=y, w=w, h=h, g=it['g']))
                    fila['x'] = w + sep
                    puesto = True
                    break
            if puesto:
                break
        if not puesto:
            hojas.append(dict(filas=[], pzs=[]))
            hoja = hojas[-1]
            w, h = it['w'], it['h']
            hoja['filas'].append(dict(y=0, h=h, x=w + sep))
            hoja['pzs'].append(dict(id=it['id'], giro=0, x=0, y=0, w=w, h=h, g=it['g']))
    # colocar con el margen y devolver la geometría ya girada y trasladada
    salida = []
    for hoja in hojas:
        lista = []
        for p in hoja['pzs']:
            g = p['g']
            if p['giro']:
                g = affinity.rotate(g, 90, origin=(0, 0))
            x0, y0, _, _ = g.bounds
            g = affinity.translate(g, margen + p['x'] - x0, margen + p['y'] - y0)
            lista.append((p['id'], p['giro'], g))
        salida.append(lista)
    return salida


def comprueba_hoja(lista, area=AREA, margen=MARGEN, sep=SEP):
    mal = []
    for i, (a, _, ga) in enumerate(lista):
        x0, y0, x1, y1 = ga.bounds
        if x0 < margen - .01 or y0 < margen - .01 or x1 > area - margen + .01 or y1 > area - margen + .01:
            mal.append(f'{a} fuera del área útil')
        for b, _, gb in lista[i + 1:]:
            if ga.distance(gb) < sep - .01:
                mal.append(f'{a} y {b} a {ga.distance(gb):.2f} mm')
    return mal


def d(g):
    """Trazo SVG (par-impar) de un polígono."""
    def anillo(r):
        c = list(r.coords)
        return 'M' + 'L'.join(f'{x:.2f},{y:.2f}' for x, y in c[:-1]) + 'Z'
    ps = [g] if g.geom_type == 'Polygon' else list(g.geoms)
    return ''.join(anillo(p.exterior) + ''.join(anillo(i) for i in p.interiors) for p in ps)


if __name__ == '__main__':
    for ancho in (120, 140, 160):
        P, m = piezas(ancho)
        print(f'--- ancho {ancho} mm, alto {m["alto"]:.0f} mm')
        for k, g in P.items():
            mal = valida(k, g)
            x0, y0, x1, y1 = g.bounds
            print(f'  {k:6s} {x1-x0:6.1f} x {y1-y0:6.1f}  {"OK" if not mal else "; ".join(mal)}')
        for v, info in VARIANTES.items():
            hojas = acomoda(info['mdf'], P)
            errs = [e for h in hojas for e in comprueba_hoja(h)]
            print(f'  variante {v}: {len(hojas)} hojas {"OK" if not errs else errs}')
