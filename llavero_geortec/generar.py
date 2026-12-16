"""Llavero GEORTEC para impresión 3D en 3 colores: base blanca, aro y letras azules, logo amarillo.

Medidas: óvalo de 70 x 50 mm, argolla arriba. Alturas (mm):
  blanco   0,0 - 2,0   base dentro del aro
  azul     0,0 - 3,6   aro y argolla;  2,0 - 3,2 letras GEORTEC sobre la base
  amarillo 2,0 - 3,2   sol y cinco barras sobre la base
Las tres piezas comparten coordenadas: al cargarlas juntas en el slicer quedan en su lugar.
"""
import math, pathlib
import trimesh
from shapely.geometry import Point, Polygon, box
from shapely.ops import unary_union
from shapely import affinity
from fontTools.ttLib import TTFont
from fontTools.pens.recordingPen import DecomposingRecordingPen

AQUI = pathlib.Path(__file__).resolve().parent
SAL = AQUI / 'salida'
FUENTE = '/usr/share/fonts/opentype/inter/InterDisplay-Black.otf'

A, B = 35.0, 25.0                 # semiejes del óvalo exterior (70 x 50)
ARO = 3.0                         # ancho del aro azul
H_BASE, H_RELIEVE, H_ARO = 2.0, 1.2, 3.6
MARGEN_TEXTO = 1.6                # aire entre las letras y el aro


def elipse(a, b, n=240):
    return Polygon([(a * math.cos(2 * math.pi * i / n), b * math.sin(2 * math.pi * i / n)) for i in range(n)])


def texto(cadena, ruta=FUENTE):
    """Contornos de la cadena (unidades de la fuente) como un polígono de shapely, con y hacia arriba."""
    f = TTFont(ruta)
    gs, cmap = f.getGlyphSet(), f.getBestCmap()
    x, partes = 0.0, []
    for ch in cadena:
        nombre = cmap[ord(ch)]
        pen = DecomposingRecordingPen(gs)
        gs[nombre].draw(pen)
        anillos, actual = [], []
        for op, pts in pen.value:
            if op == 'moveTo':
                actual = [pts[0]]
            elif op == 'lineTo':
                actual.append(pts[0])
            elif op == 'qCurveTo' or op == 'curveTo':
                p0 = actual[-1]
                ctrl = list(pts)
                if op == 'curveTo':                       # cúbica
                    c1, c2, p3 = ctrl
                    for t in [i / 8 for i in range(1, 9)]:
                        actual.append(tuple((1 - t) ** 3 * p0[k] + 3 * (1 - t) ** 2 * t * c1[k] + 3 * (1 - t) * t * t * c2[k] + t ** 3 * p3[k] for k in (0, 1)))
                else:                                     # cuadrática (posibles puntos implícitos)
                    *cs, fin = ctrl
                    pts_q = [p0]
                    for i, c in enumerate(cs):
                        pts_q.append(c)
                        if i < len(cs) - 1:
                            n = cs[i + 1]
                            pts_q.append(((c[0] + n[0]) / 2, (c[1] + n[1]) / 2))
                    pts_q.append(fin)
                    for j in range(0, len(pts_q) - 2, 2):
                        a0, a1, a2 = pts_q[j], pts_q[j + 1], pts_q[j + 2]
                        for t in [i / 6 for i in range(1, 7)]:
                            actual.append(tuple((1 - t) ** 2 * a0[k] + 2 * (1 - t) * t * a1[k] + t * t * a2[k] for k in (0, 1)))
            elif op in ('closePath', 'endPath'):
                if len(actual) > 2:
                    anillos.append(Polygon(actual).buffer(0))
                actual = []
        # regla par-impar: los contornos internos (agujeros de la O, la R...) se restan
        g = Polygon()
        for an in anillos:
            g = g.symmetric_difference(an)
        partes.append(affinity.translate(g, x, 0))
        x += f['hmtx'][nombre][0]
    return unary_union(partes)


def construir():
    exterior = elipse(A, B)
    interior = exterior.buffer(-ARO, 64)
    # argolla: lengüeta redonda arriba con agujero de 4,4 mm
    c_arg = (0.0, B + 2.8)
    argolla = unary_union([Point(*c_arg).buffer(4.6, 64), box(-4.6, B - 2.0, 4.6, c_arg[1])]).difference(Point(*c_arg).buffer(2.2, 64))
    azul_aro = unary_union([exterior.difference(interior), argolla])

    # logo amarillo: sol y cinco barras escalonadas (centrado un poco a la derecha, como el original)
    dx = 0.6
    barras = [(24.6, 13.1), (26.2, 10.7), (33.8, 8.3), (35.0, 5.9), (35.0, 3.5)]   # (ancho, borde de arriba)
    alto_barra = 1.6
    piezas = [box(dx - w / 2, top - alto_barra, dx + w / 2, top) for w, top in barras]
    sol = Point(dx + 0.4, 13.1 + 3.6 - 0.3).buffer(3.6, 64)
    amarillo = unary_union(piezas + [sol])

    # texto azul: el más grande que cabe dentro del aro con margen, justo debajo de las barras
    t = texto('GEORTEC')
    x0, y0, x1, y1 = t.bounds
    t = affinity.translate(t, -(x0 + x1) / 2, -y1)                 # arriba en y = 0, centrado
    zona = interior.buffer(-MARGEN_TEXTO, 64)
    tope = 3.5 - alto_barra - 1.4                                  # 1,4 mm debajo de la última barra
    s_lo, s_hi = 0.001, 0.05
    for _ in range(40):
        s = (s_lo + s_hi) / 2
        g = affinity.translate(affinity.scale(t, s, s, origin=(0, 0)), 0, tope)
        if zona.contains(g):
            s_lo = s
        else:
            s_hi = s
    letras = affinity.translate(affinity.scale(t, s_lo, s_lo, origin=(0, 0)), 0, tope)
    assert zona.contains(letras) and interior.contains(amarillo)
    assert letras.distance(amarillo) > 0.5
    blanco = interior
    return dict(blanco=blanco, azul_aro=azul_aro, letras=letras, amarillo=amarillo)


def extruye(g, z0, z1):
    g = g.simplify(0.01)
    partes = [g] if g.geom_type == 'Polygon' else list(g.geoms)
    mallas = []
    for p in partes:
        m = trimesh.creation.extrude_polygon(p, z1 - z0)
        m.apply_translation([0, 0, z0])
        mallas.append(m)
    return trimesh.util.concatenate(mallas)


if __name__ == '__main__':
    SAL.mkdir(exist_ok=True)
    G = construir()
    blanco = extruye(G['blanco'], 0.0, H_BASE)
    azul = trimesh.util.concatenate([extruye(G['azul_aro'], 0.0, H_ARO), extruye(G['letras'], H_BASE, H_BASE + H_RELIEVE)])
    amarillo = extruye(G['amarillo'], H_BASE, H_BASE + H_RELIEVE)
    for nombre, m, color in (('llavero_geortec_blanco', blanco, (245, 245, 245)), ('llavero_geortec_azul', azul, (30, 60, 150)), ('llavero_geortec_amarillo', amarillo, (240, 170, 30))):
        partes_ok = all(p.is_watertight for p in m.split(only_watertight=False))
        m.export(SAL / f'{nombre}.stl')
        x0, y0, z0 = m.bounds[0]; x1, y1, z1 = m.bounds[1]
        print(f'{nombre}.stl: {x1 - x0:.1f} x {y1 - y0:.1f} x {z1 - z0:.1f} mm, z {z0:.1f}-{z1:.1f}, cerrado: {partes_ok}')
    # que ninguna pieza se encime con otra (en planta y altura)
    pares = [('blanco', 'azul_aro', (0, H_BASE), (0, H_ARO)), ('blanco', 'amarillo', (0, H_BASE), (H_BASE, H_BASE + H_RELIEVE)), ('letras', 'amarillo', (H_BASE, 3.2), (H_BASE, 3.2))]
    for a, b, za, zb in pares:
        solapa_z = min(za[1], zb[1]) - max(za[0], zb[0]) > 1e-6
        area = G[a].intersection(G[b]).area if solapa_z else 0.0
        print(f'  choque {a}/{b}: {area:.4f} mm²')
    x0, y0, x1, y1 = G['letras'].bounds
    print(f'texto GEORTEC: {x1 - x0:.1f} x {y1 - y0:.1f} mm')
