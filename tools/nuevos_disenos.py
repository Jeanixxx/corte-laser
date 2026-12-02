"""Genera los diseños D25-D28 (Familia y Mamá) a partir de la hoja de esferas.

Qué toma de la hoja: el contorno exterior con la argolla y su agujero, normalizados a 10 cm de cuerpo.
Qué rehace: estrellas, copos y corazón con geometría propia que cumple las reglas del láser
(paredes y huecos de al menos 2 mm, nombre a 2,4 mm o más de cualquier corte).
El texto de ejemplo de la hoja se sustituye por el nombre del cliente (caja de nombre).

Uso: python tools/nuevos_disenos.py ruta/a/hoja.svg app/data.js
"""
import json, math, re, sys
from shapely.geometry import Point, Polygon, box
from shapely.ops import unary_union
from shapely import affinity

MIN_PARED, MIN_HUECO, MARGEN_NOMBRE = 2.4, 2.2, 2.6


# ---------- lectura de la hoja ----------
def flattened_rings(svg_path):
    s = open(svg_path, encoding='utf-8').read()
    tok = re.compile(r'([MLCZmlcz])|(-?\d*\.?\d+(?:[eE][-+]?\d+)?)')
    rings = []
    for m in re.finditer(r'<path transform="matrix\(([^)]*)\)"[^>]*? d="([^"]+)"', s):
        a, b, c, d, e, f = [float(x) for x in m.group(1).split(',')]
        seq = []
        for cmd, num in tok.findall(m.group(2)):
            if cmd:
                seq.append([cmd.upper(), []])
            else:
                seq[-1][1].append(float(num))
        cur, pos = [], (0, 0)
        for cmd, v in seq:
            if cmd == 'Z':
                if len(cur) > 2:
                    rings.append([(a * x + c * y + e, b * x + d * y + f) for x, y in cur])
                cur = []
            elif cmd == 'M':
                pos = (v[0], v[1]); cur = [pos]
            elif cmd == 'L':
                for k in range(0, len(v), 2):
                    pos = (v[k], v[k + 1]); cur.append(pos)
            elif cmd == 'C':
                for k in range(0, len(v), 6):
                    p0, p1, p2, p3 = pos, (v[k], v[k + 1]), (v[k + 2], v[k + 3]), (v[k + 4], v[k + 5])
                    for i in range(1, 11):
                        t = i / 10
                        cur.append(((1 - t) ** 3 * p0[0] + 3 * (1 - t) ** 2 * t * p1[0] + 3 * (1 - t) * t * t * p2[0] + t ** 3 * p3[0],
                                    (1 - t) ** 3 * p0[1] + 3 * (1 - t) ** 2 * t * p1[1] + 3 * (1 - t) * t * t * p2[1] + t ** 3 * p3[1]))
                    pos = p3
    return rings


def cuerpo(rings, ancho_aprox, x_aprox, y_aprox):
    """Contorno exterior + agujero de la argolla de la pieza cuyo ancho y posición se indican."""
    polys = [Polygon(r).buffer(0) for r in rings]
    cand = [p for p in polys if abs((p.bounds[2] - p.bounds[0]) - ancho_aprox) < .6 and abs(p.bounds[0] - x_aprox) < 1.5 and abs(p.bounds[1] - y_aprox) < 1.5]
    ext = max(cand, key=lambda p: p.area)
    x0, y0, x1, y1 = ext.bounds
    diam = x1 - x0
    xc, yc = (x0 + x1) / 2, y1 - diam / 2
    k = 100.0 / diam
    f = lambda g: affinity.scale(affinity.translate(g, -xc, -yc), k, k, origin=(0, 0))
    hole = [p for p in polys if p is not ext and 3 < p.bounds[2] - p.bounds[0] < 5.5 and 3 < p.bounds[3] - p.bounds[1] < 5.5
            and abs((p.bounds[0] + p.bounds[2]) / 2 - xc) < 1.5 and p.bounds[3] < y1 - diam * .8 and ext.contains(p)]
    return f(ext).simplify(.03), f(hole[0]), k


# ---------- adornos propios ----------
def estrella(cx, cy, R, razon=.5):
    pts = []
    for i in range(10):
        r = R if i % 2 == 0 else R * razon
        a = math.radians(-90 + 36 * i)
        pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return Polygon(pts)


def copo(cx, cy, R, ramas=True):
    """Copo de seis puntas. Es un hueco macizo (sin brazos finos de material), así que no deja paredes en punta."""
    pts = []
    for i in range(12):
        r = R if i % 2 == 0 else R * .56
        ang = math.radians(-90 + 30 * i)
        pts.append((cx + r * math.cos(ang), cy + r * math.sin(ang)))
    return Polygon(pts)


def corazon(cx, cy, s=1.0):
    g = unary_union([Point(-4.2, -2).buffer(5, 12), Point(4.2, -2).buffer(5, 12), Polygon([(-8.8, 0), (8.8, 0), (0, 11.5)])])
    return affinity.translate(affinity.scale(g, s, s, origin=(0, 0)), cx, cy)


def punto(cx, cy, d=3.4):
    return Point(cx, cy).buffer(d / 2, 8)


def abierto(g, r=MIN_HUECO / 2):
    """Quita partes del hueco más delgadas que 2r (puntas y brazos finos)."""
    return g.buffer(-r, 6).buffer(r, 6)


def construir(nombre, ext, hole, decor, caja):
    """Aplica las reglas del láser a los adornos y devuelve el diseño con sus medidas."""
    zona_nombre = box(caja[0] - caja[2] / 2, caja[1] - caja[3] / 2, caja[0] + caja[2] / 2, caja[1] + caja[3] / 2).buffer(MARGEN_NOMBRE)
    huecos = []
    for g in decor:
        g = abierto(g)
        if g.is_empty:
            continue
        huecos.append(g)
    # separar de la zona del nombre
    huecos = [h.difference(zona_nombre) for h in huecos]
    huecos = [abierto(h) for h in huecos if not h.is_empty]
    # paredes: al borde, a la argolla y entre huecos
    for _ in range(25):
        cambio = False
        for i, h in enumerate(huecos):
            falta = 0
            d_borde = h.distance(ext.exterior)
            if d_borde < MIN_PARED:
                falta = max(falta, MIN_PARED - d_borde)
            d_arg = h.distance(hole)
            if d_arg < MIN_PARED:
                falta = max(falta, MIN_PARED - d_arg)
            for j, k in enumerate(huecos):
                if j != i:
                    d = h.distance(k)
                    if d < MIN_PARED:
                        falta = max(falta, (MIN_PARED - d) / 2)
            if falta > 0:
                huecos[i] = abierto(h.buffer(-(falta + .05), 6))
                cambio = True
        huecos = [h for h in huecos if not h.is_empty]
        if not cambio:
            break
    return huecos


def anillo(poly):
    pts = [[round(x, 2), round(y, 2)] for x, y in poly.exterior.coords]
    return pts


def exportar(id_, old, nombre, ext, hole, huecos, caja):
    anillos = [anillo(ext), anillo(hole)]
    for h in huecos:
        for p in (h.geoms if h.geom_type == 'MultiPolygon' else [h]):
            anillos.append(anillo(p))
    x0, y0, x1, y1 = ext.bounds
    return {'id': id_, 'old': old, 'name': nombre, 'rings': anillos, 'box': caja, 'b': [round(x0, 2), round(y0, 2), round(x1, 2), round(y1, 2)]}


def revisa(d):
    """Mide el diseño con shapely: devuelve la lista de problemas (vacía si cumple)."""
    r = [Polygon(a) for a in d['rings']]
    ext, huecos = r[0], r[1:]
    mal = []
    for i, h in enumerate(huecos):
        if not ext.contains(h):
            mal.append(f'hueco {i} fuera del contorno')
        if h.distance(ext.exterior) < MIN_PARED - .01:
            mal.append(f'hueco {i}: pared al borde {h.distance(ext.exterior):.2f}')
        if not h.buffer(-MIN_HUECO / 2 + .02).is_empty is True:
            pass
        else:
            mal.append(f'hueco {i} menor de 2 mm')
        resto = h.difference(h.buffer(-(MIN_HUECO / 2 - .05), 6).buffer(MIN_HUECO / 2 - .05, 6))
        for parte in (resto.geoms if resto.geom_type in ('MultiPolygon', 'GeometryCollection') else [resto]):
            if parte.area > .6:  # las esquinas redondeadas dejan restos de ~0,2 mm²; un brazo fino deja mucho más
                mal.append(f'hueco {i}: brazo más fino que 2 mm ({parte.area:.2f} mm²)')
        for j in range(i + 1, len(huecos)):
            if h.distance(huecos[j]) < MIN_PARED - .01:
                mal.append(f'pared entre huecos {i}-{j}: {h.distance(huecos[j]):.2f}')
    cx, cy, w, hh = d['box']
    zona = box(cx - w / 2, cy - hh / 2, cx + w / 2, cy + hh / 2)
    for i, h in enumerate(huecos):
        if h.distance(zona) < 2.4:
            mal.append(f'hueco {i} a {h.distance(zona):.2f} mm de la caja del nombre')
    if not ext.contains(zona):
        mal.append('la caja del nombre sale del contorno')
    return mal


def main(svg, data_js):
    rings = flattened_rings(svg)
    # (ancho, x, y) de cada pieza elegida en la hoja
    fuentes = {'D25': (93.4, 467.3, -550.0), 'D26': (88.9, None, None), 'D27': (100.5, -211.2, -112.0), 'D28': (80.5, None, None)}
    polys = [Polygon(r).buffer(0) for r in rings]

    def busca(ancho):
        cs = [p for p in polys if abs((p.bounds[2] - p.bounds[0]) - ancho) < .3 and p.area > 3000]
        p = max(cs, key=lambda q: q.area)
        return ancho, p.bounds[0], p.bounds[1]

    diseños = []
    # D25 Familia con estrellas (pieza 3 de la hoja)
    ext, hole, k = cuerpo(rings, *busca(93.4))
    caja = [0, 1, 52, 32]
    decor = [estrella(0, -33, 9.5), estrella(0, 36, 8.5), copo(-37, 2, 8), copo(37, 2, 8)]
    diseños.append(exportar('D25', 'FAM1', 'Familia con estrellas', ext, hole, construir('', ext, hole, decor, caja), caja))
    # D26 Familia nevada (pieza 35 de la hoja)
    ext, hole, k = cuerpo(rings, *busca(88.9))
    caja = [0, 0, 56, 34]
    decor = [estrella(0, -33, 11), estrella(0, 35, 10), copo(-35, -12, 7), copo(35, 12, 7),
             punto(-33, 18), punto(-26, 25), punto(33, -18), punto(26, -25)]
    diseños.append(exportar('D26', 'FAM2', 'Familia nevada', ext, hole, construir('', ext, hole, decor, caja), caja))
    # D27 Mamá con copos (pieza 27)
    ext, hole, k = cuerpo(rings, *busca(100.5))
    caja = [0, 6, 50, 34]
    decor = [estrella(0, -37, 9), estrella(6, 41, 8), copo(27, -27, 8), copo(-37, 4, 7), copo(34, 22, 6)]
    diseños.append(exportar('D27', 'MAM1', 'Mamá con copos', ext, hole, construir('', ext, hole, decor, caja), caja))
    # D28 Mamá corazón (pieza 31)
    ext, hole, k = cuerpo(rings, *busca(80.5))
    caja = [3, 10, 48, 34]
    decor = [corazon(-26, -24, 1.0), estrella(6, -38, 8), estrella(6, 39, 7), copo(-37, 8, 7), copo(33, -22, 7)]
    diseños.append(exportar('D28', 'MAM2', 'Mamá corazón', ext, hole, construir('', ext, hole, decor, caja), caja))

    for d in diseños:
        print(d['id'], d['name'], 'anillos', len(d['rings']), 'b', d['b'], 'problemas:', revisa(d) or 'ninguno')
    if data_js:
        inyectar(data_js, diseños)
    return diseños


def inyectar(data_js, diseños):
    """Agrega (o reemplaza) los diseños en app/data.js sin tocar los demás ni las letras."""
    texto = open(data_js, encoding='utf-8').read()
    ini = texto.index('const DATA=') + len('const DATA=')
    datos = json.loads(texto[ini:texto.rstrip().rstrip(';').__len__() + 0 if False else len(texto.rstrip().rstrip(';'))])
    ids = {d['id'] for d in diseños}
    datos['designs'] = [d for d in datos['designs'] if d['id'] not in ids] + diseños
    cabecera = texto[:texto.index('const DATA=')]
    cabecera = re.sub(r'Contornos de los \d+ diseños', f"Contornos de los {len(datos['designs'])} diseños", cabecera)
    open(data_js, 'w', encoding='utf-8').write(cabecera + 'const DATA=' + json.dumps(datos, ensure_ascii=False, separators=(',', ':')) + ';\n')
    print('data.js ahora tiene', len(datos['designs']), 'diseños')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None)
