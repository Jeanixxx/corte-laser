"""Mecanismo del reloj de dos aros: posiciones, fases de los dientes, simulación del tren y piezas para imprimir.

Pila de capas (mm, desde el frente de la placa L1, z crece hacia atrás):
  L1 0-3 | S1 3-6 (aro del minutero) | S2 6-9 (montante del horario, engranes B y C) | S3 9-12 (aro del horario) | L3 12-15
Planos de dientes: z1 3,1-4,6; z2 6,1-7,6; z3 9,1-10,6. Cada aro tiene además una brida lisa de 1,3 mm detrás de los dientes.
Giro del minutero: horario visto de frente.
"""
import math
from fractions import Fraction
import numpy as np
import trimesh
from shapely.geometry import Point, LineString, box
from shapely.ops import unary_union
from shapely import affinity
from engranes import engranaje

Z = dict(AR=104, A=36, B=12, C=48, D=12, E=24, P=12)       # dientes (módulo 1)
RP = Z['AR'] / 2                                            # 52 mm, radio primitivo de los aros
R_INT, R_BRIDA = 45.0, 53.5                                 # radio interior de los aros y de su brida
R_BOLSILLO = 54.0                                           # bolsillo en el MDF alrededor de cada aro
R_MONTANTE = 50.5                                           # el montante del horario recorre r = 45 a 50,5 en z2
GROSOR_DIENTES, GROSOR_BRIDA = 1.5, 1.3
ENTRE_CAPAS = 3.0
EJE, TALADRO = 3.0, 3.4                                     # eje M3 y agujero de los engranes (ajuste deslizante)
R_CUBO = 4.0


def pol(grados, d):
    """0° = hacia abajo, + = a la derecha. Coordenadas con y hacia abajo (las del MDF)."""
    return (d * math.sin(math.radians(grados)), d * math.cos(math.radians(grados)))


def posiciones(t_a=-16, t_e=-2, t_p=26, signo=1):
    A = pol(t_a, RP + Z['A'] / 2)
    E = pol(t_e, RP + Z['E'] / 2)
    P = pol(t_p, RP + Z['P'] / 2)
    dAC, dCE = (Z['B'] + Z['C']) / 2, (Z['D'] + Z['E']) / 2
    dAE = math.dist(A, E)
    a = (dAC ** 2 - dCE ** 2 + dAE ** 2) / (2 * dAE)
    h = math.sqrt(dAC ** 2 - a ** 2)
    ux, uy = (E[0] - A[0]) / dAE, (E[1] - A[1]) / dAE
    C = (A[0] + a * ux - signo * h * uy, A[1] + a * uy + signo * h * ux)
    return dict(A=A, E=E, C=C, P=P)


def razon():
    r = Fraction(Z['AR'], Z['A']) * Fraction(Z['B'], Z['C']) * Fraction(Z['D'], Z['E']) * Fraction(Z['E'], Z['AR'])
    assert r == Fraction(1, 12), r
    return r


def fase_engrane(p1, z1, phi1, p2, z2):
    """Ángulo con que hay que poner el engrane 2 para que engrane con el 1 (un diente del 1 frente a un hueco del 2)."""
    psi1 = math.atan2(p2[1] - p1[1], p2[0] - p1[0])
    t1 = (z1 * (psi1 - phi1)) % (2 * math.pi)
    return (psi1 + math.pi) - (math.pi - t1) / z2


def fases(pos=None):
    """Ángulo inicial de cada engrane (rad) para que engranen, y velocidad angular relativa al aro del minutero."""
    pos = pos or posiciones()
    O = (0.0, 0.0)
    ph = {'AR': 0.0}
    ph['A'] = fase_engrane(O, Z['AR'], ph['AR'], pos['A'], Z['A'])
    ph['B'] = ph['A']
    ph['C'] = fase_engrane(pos['A'], Z['B'], ph['B'], pos['C'], Z['C'])
    ph['D'] = ph['C']
    ph['E'] = fase_engrane(pos['C'], Z['D'], ph['D'], pos['E'], Z['E'])
    ph['AH'] = fase_engrane(pos['E'], Z['E'], ph['E'], O, Z['AR'])
    ph['P'] = fase_engrane(O, Z['AR'], ph['AR'], pos['P'], Z['P'])
    zk = {'AR': Z['AR'], 'A': Z['A'], 'B': Z['B'], 'C': Z['C'], 'D': Z['D'], 'E': Z['E'], 'AH': Z['AR'], 'P': Z['P']}
    w = {'AR': 1.0}
    w['A'] = -w['AR'] * zk['AR'] / zk['A']
    w['B'] = w['A']
    w['C'] = -w['B'] * zk['B'] / zk['C']
    w['D'] = w['C']
    w['E'] = -w['D'] * zk['D'] / zk['E']
    w['AH'] = -w['E'] * zk['E'] / zk['AH']
    w['P'] = -w['AR'] * zk['AR'] / zk['P']
    return ph, w, zk


def simula(pos=None, muestras=60, paso_grados=0.25):
    """Gira todo el tren y mide el choque entre los pares que engranan. Devuelve (peor choque en mm², holgura mínima)."""
    pos = pos or posiciones()
    O = (0.0, 0.0)
    ph = {'AR': 0.0}
    ph['A'] = fase_engrane(O, Z['AR'], ph['AR'], pos['A'], Z['A'])
    ph['B'] = ph['A']
    ph['C'] = fase_engrane(pos['A'], Z['B'], ph['B'], pos['C'], Z['C'])
    ph['D'] = ph['C']
    ph['E'] = fase_engrane(pos['C'], Z['D'], ph['D'], pos['E'], Z['E'])
    ph['AH'] = fase_engrane(pos['E'], Z['E'], ph['E'], O, Z['AR'])
    ph['P'] = fase_engrane(O, Z['AR'], ph['AR'], pos['P'], Z['P'])
    G = {k: engranaje(Z[k if k in Z else 'AR']) for k in ('AR', 'A', 'B', 'C', 'D', 'E', 'P')}
    G['AH'] = G['AR']
    donde = {'AR': O, 'A': pos['A'], 'B': pos['A'], 'C': pos['C'], 'D': pos['C'], 'E': pos['E'], 'AH': O, 'P': pos['P']}
    zk = {'AR': Z['AR'], 'A': Z['A'], 'B': Z['B'], 'C': Z['C'], 'D': Z['D'], 'E': Z['E'], 'AH': Z['AR'], 'P': Z['P']}
    # velocidad angular relativa a la del aro del minutero (con signo)
    w = {'AR': 1.0}
    w['A'] = -w['AR'] * zk['AR'] / zk['A']
    w['B'] = w['A']
    w['C'] = -w['B'] * zk['B'] / zk['C']
    w['D'] = w['C']
    w['E'] = -w['D'] * zk['D'] / zk['E']
    w['AH'] = -w['E'] * zk['E'] / zk['AH']
    w['P'] = -w['AR'] * zk['AR'] / zk['P']
    assert abs(w['AH'] - 1 / 12) < 1e-12 and w['AH'] > 0, w['AH']        # mismo sentido y 1/12
    pares = [('AR', 'A'), ('B', 'C'), ('D', 'E'), ('E', 'AH'), ('AR', 'P')]
    peor, holgura = 0.0, 1e9
    for i in range(muestras):
        d = math.radians(i * paso_grados)
        pos_g = {}
        for k in G:
            pos_g[k] = affinity.translate(affinity.rotate(G[k], math.degrees(ph[k] + w[k] * d), origin=(0, 0)), *donde[k])
        for a, b in pares:
            peor = max(peor, pos_g[a].intersection(pos_g[b]).area)
            holgura = min(holgura, pos_g[a].distance(pos_g[b]))
    return peor, holgura


# ------------------------------------------------------------------ piezas para imprimir ----
def circ(r, c=(0, 0), n=96):
    return Point(*c).buffer(r, n)


def extruye(poligono, z0, z1):
    poligono = poligono.simplify(0.01)       # quita vértices casi repetidos que rompen la triangulación
    geoms = [poligono] if poligono.geom_type == 'Polygon' else list(poligono.geoms)
    mallas = []
    for g in geoms:
        m = trimesh.creation.extrude_polygon(g, z1 - z0)
        m.apply_translation([0, 0, z0])
        mallas.append(m)
    return mallas[0] if len(mallas) == 1 else trimesh.util.concatenate(mallas)


def une(mallas):
    return trimesh.boolean.union(mallas, engine='manifold')


def resta(a, b):
    return trimesh.boolean.difference([a, b], engine='manifold')


def cilindro(radio, z0, z1, centro=(0, 0), n=48):
    m = trimesh.creation.cylinder(radius=radio, height=z1 - z0, sections=n)
    m.apply_translation([centro[0], centro[1], (z0 + z1) / 2])
    return m


def aro(z0_dientes, z_total=GROSOR_DIENTES + GROSOR_BRIDA, imán=True):
    """Aro con dientes (plano z0..z0+1,5) y brida lisa detrás; con el bolsillo del imán a las 12."""
    dientes = engranaje(Z['AR']).difference(circ(R_INT))
    brida = circ(R_BRIDA).difference(circ(R_INT))
    partes = [extruye(dientes, z0_dientes, z0_dientes + GROSOR_DIENTES), extruye(brida, z0_dientes + GROSOR_DIENTES, z0_dientes + z_total)]
    return partes


def mano_minutero():
    """Plano del minutero (a las 12, y hacia arriba): barra de 3,5 mm, punto central y raíz ensanchada contra el aro."""
    barra = LineString([(0, 0), (0, R_INT + 1.5)]).buffer(1.75, cap_style=1, quad_segs=12)
    raiz = box(-4.5, R_INT - 5, 4.5, R_INT + 1.5)
    return unary_union([barra, circ(4.5), raiz])


R_IMAN_HORA = 37.5          # el imán de la punta del horario, a esta distancia del centro
R_PUNTA = 3.2               # radio de la punta redonda del horario (llega a r = 40,7; el aro empieza en 45)
R_IMAN_ARO = 47.9           # imán de arrastre en el aro del horario, escondido bajo la banda del aro del minutero
IMAN_D, IMAN_H = 4.0, 2.0   # imán de neodimio 4 x 2 mm
EJE_HORARIO = 2.9           # eje de Ø2,9 que sale del centro del minutero; el horario gira sobre él


def mano_horario():
    """Horario flotante: cubo central, pala de 4,5 mm y punta redonda. No toca el aro."""
    pala = LineString([(0, 0), (0, R_IMAN_HORA)]).buffer(2.25, cap_style=2)
    return unary_union([pala, circ(5.5), circ(R_PUNTA, (0, R_IMAN_HORA))])


def iman(malla_aro, z_atras, r=51.5):
    """Bolsillo del imán (3 x 1 mm) en la brida, a las 12 y desde la cara de atrás."""
    return resta(malla_aro, cilindro(1.575, z_atras - 1.0, z_atras + 0.5, centro=(0, r)))


def anillo_minutero():
    """Aro con minutero. Del punto central sale un eje de Ø2,9 mm (sobre el que gira el horario) con un separador de 1 mm."""
    d, b = aro(0.0)
    separador = cilindro(4.0, 1.6, 2.6)
    eje = cilindro(EJE_HORARIO / 2, 2.6, 5.8)
    cuerpo = une([d, b, extruye(mano_minutero(), 0.0, 1.6), separador, eje])
    cuerpo = iman(cuerpo, GROSOR_DIENTES + GROSOR_BRIDA)
    return cuerpo


def anillo_horario():
    """Aro liso (sin manecilla). z local 0 = su cara de adelante (abs 9,1). Lleva dos imanes: el de arrastre del horario,
    en la cara de adelante a las 12, y el del sensor, en la brida de atrás."""
    d, b = aro(0.0)
    cuerpo = une([d, b])
    cuerpo = iman(cuerpo, GROSOR_DIENTES + GROSOR_BRIDA)
    cuerpo = resta(cuerpo, cilindro(IMAN_D / 2 + 0.1, -0.5, IMAN_H + 0.1, centro=(0, R_IMAN_ARO)))
    return cuerpo


def manecilla_horario():
    """Horario libre. z local 0 = su cara de adelante (abs 6,1). Cubo con agujero de 3,2 mm para el eje del minutero y
    bolsillo del imán en la punta, abierto hacia atrás (z = 2,9)."""
    cuerpo = une([extruye(mano_horario(), 0.0, 1.6), extruye(circ(R_PUNTA, (0, R_IMAN_HORA)), 1.6, 2.9)])
    cuerpo = resta(cuerpo, cilindro(IMAN_D / 2 + 0.1, 2.9 - IMAN_H - 0.1, 3.3, centro=(0, R_IMAN_HORA)))
    return resta(cuerpo, cilindro(1.6, -1, 3))


def tapa_horario():
    """Tapa que se presiona en la punta del eje del minutero para que el horario no se salga."""
    return resta(cilindro(3.5, 0.0, 1.0), cilindro(1.4, -1, 2))


def hub(radio, z0, z1):
    return cilindro(radio, z0, z1)


def engrane_ab():
    """A (36 dientes) en z1, B (12) en z2, con un cubo que cruza todas las capas. z local 0 = frente de A (abs 3,1)."""
    partes = [extruye(engranaje(Z['A']), 0.0, GROSOR_DIENTES), extruye(engranaje(Z['B']), 3.0, 3.0 + GROSOR_DIENTES), hub(R_CUBO, 0.0, 8.8)]
    return resta(une(partes), cilindro(TALADRO / 2, -1, 10))


def engrane_cd():
    """C (48) en z2, D (12) en z3, con cubo de punta a punta. z local 0 = abs 3,1: el cubo cruza desde L1 hasta L3."""
    partes = [extruye(engranaje(Z['C']), 3.0, 3.0 + GROSOR_DIENTES), extruye(engranaje(Z['D']), 6.0, 6.0 + GROSOR_DIENTES), hub(R_CUBO, 0.0, 8.8)]
    return resta(une(partes), cilindro(TALADRO / 2, -1, 10))


def loco_e():
    """Loco de 24 dientes en z3 con cubo corto contra L3. z local 0 = su cara de adelante (abs 9,1)."""
    partes = [extruye(engranaje(Z['E']), 0.0, GROSOR_DIENTES), hub(R_CUBO, 0.0, 2.8)]
    return resta(une(partes), cilindro(TALADRO / 2, -1, 4))


def acoplador_motor(long_eje=6.0):
    """Piñón de 12 dientes en z1 y un cuerpo de Ø7 hasta el eje del motor 28BYJ-48 (Ø5 con dos planos de 3 mm)."""
    largo = 10.4
    cuerpo = hub(3.5, 0.0, largo)
    pinon = extruye(engranaje(Z['P']), 0.0, GROSOR_DIENTES)
    dbore = circ(2.55, n=48).intersection(box(-2.6, -1.55, 2.6, 1.55))                 # eje en D con holgura
    agujero = extruye(dbore, largo - long_eje - 0.2, largo + 0.5)
    return resta(une([cuerpo, pinon]), agujero)


PIEZAS_3D = {
    'anillo_minutero': anillo_minutero,
    'anillo_horario': anillo_horario,
    'manecilla_horario': manecilla_horario,
    'tapa_horario': tapa_horario,
    'engrane_A_B': engrane_ab,
    'engrane_C_D': engrane_cd,
    'loco_E': loco_e,
    'acoplador_motor': acoplador_motor,
}

if __name__ == '__main__':
    print('razón horario/minutero:', razon())
    pos = posiciones()
    print({k: tuple(round(v, 2) for v in p) for k, p in pos.items()})
    peor, holgura = simula(pos)
    print(f'simulación del tren: choque máximo {peor:.4f} mm², holgura mínima {holgura:.3f} mm')
