"""Modelo 3D ensamblado del reloj (MDF, piezas impresas, tornillos, motor y electrónica) a una hora dada.

Marco de salida: x a la derecha, y hacia arriba, z hacia quien mira el frente; el frente del reloj queda en z = 0 y
hacia atrás es z negativo. Unidades en mm.
"""
import math, pathlib, sys
import numpy as np
import trimesh
from shapely.geometry import box
from mecanismo import (PIEZAS_3D, posiciones, fases, Z, extruye, cilindro, GROSOR_DIENTES, ENTRE_CAPAS, EJE)
from carcasa import construir

SAL = pathlib.Path(__file__).with_name('salida')
SAL.mkdir(exist_ok=True)
GIRO_X180 = np.diag([1.0, -1.0, -1.0, 1.0])        # (x, y_abajo, z_atrás) -> (x, y_arriba, z_adelante): giro de 180° sobre x
REFLEJA_Y = np.diag([1.0, -1.0, 1.0, 1.0])


def rz(grados, centro=(0, 0)):
    c, s = math.cos(math.radians(grados)), math.sin(math.radians(grados))
    m = np.eye(4)
    m[:2, :2] = [[c, -s], [s, c]]
    m[0, 3], m[1, 3] = centro
    return m


def pintada(malla, rgb, nombre):
    malla = malla.copy()
    malla.visual.face_colors = [*rgb, 255]
    malla.metadata['nombre'] = nombre
    return malla


def construye(hora=10, minuto=9):
    PZ, meta = construir()
    pos = posiciones()
    ph, w, zk = fases(pos)
    delta = ((hora % 12) * 60 + minuto) * 6.0                 # grados que lleva girado el aro del minutero
    partes = []
    mdf = (222, 184, 135)

    def placa(nombre, poligono, z0, color=mdf):
        partes.append((nombre, pintada(extruye(poligono, z0, z0 + ENTRE_CAPAS), color, nombre), True))

    # --- carcasa de MDF (z crece hacia atrás) ---
    placa('MDF_L0_frente_bajo', PZ['L0'], -3.0)
    for nombre, z0 in (('MDF_L1_frente', 0.0), ('MDF_S1_aro_minutero', 3.0), ('MDF_S2_medio', 6.0), ('MDF_S3_aro_horario', 9.0), ('MDF_L3_trasera', 12.0)):
        placa(nombre, PZ[nombre.split('_')[1]], z0)
    orden = ['B', 'B', 'B_usb', 'B_usb', 'B', 'B', 'B']
    for i, k in enumerate(orden):
        placa(f'MDF_caja_{i + 1}', PZ[k], 15.0 + 3.0 * i)
    placa('MDF_tapa_trasera', PZ['tapa'], 36.0)
    # pie: su polígono está en el plano (profundidad, y); las lengüetas entran en las ranuras de la tapa
    pie = extruye(PZ['pie'], 0.0, 3.0)
    v = pie.vertices.copy()
    pie.vertices = np.column_stack([v[:, 2] - 1.5, v[:, 1], 39.0 + v[:, 0]])
    pie.invert() if pie.volume < 0 else None
    partes.append(('MDF_pie', pintada(pie, mdf, 'MDF_pie'), True))

    # --- piezas impresas ---
    def impresa(nombre, archivo, z_abs, angulo, centro=(0, 0), color=(245, 245, 245)):
        m = PIEZAS_3D[archivo]()
        m.apply_transform(REFLEJA_Y)                          # las piezas se modelaron con y hacia arriba
        if m.volume < 0:
            m.invert()
        m.apply_translation([0, 0, z_abs])
        m.apply_transform(rz(angulo, centro))
        partes.append((nombre, pintada(m, color, nombre), False))

    azul, naranja, blanco = (60, 120, 210), (230, 130, 50), (245, 245, 245)
    impresa('anillo_minutero', 'anillo_minutero', 3.1, delta, color=blanco)
    imp_ar = ph['AH'] + delta / 12.0
    k = round(-math.degrees(ph['AH']) / (360 / 104)) if False else None
    ph_h = math.degrees(ph['AH'])
    paso = 360.0 / 104
    ajuste = -round(ph_h / paso) * paso + ph_h                 # el diente que deja el imán más cerca de la hora exacta
    giro_horario = delta / 12.0 + ajuste
    impresa('anillo_horario', 'anillo_horario', 9.1, giro_horario, color=(235, 215, 190))
    impresa('manecilla_horario', 'manecilla_horario', 6.1, giro_horario, color=naranja)
    impresa('tapa_horario', 'tapa_horario', 7.9, 0.0, color=naranja)
    impresa('engrane_A_B', 'engrane_A_B', 3.1, math.degrees(ph['A']) + w['A'] * delta, pos['A'], azul)
    impresa('engrane_C_D', 'engrane_C_D', 3.1, math.degrees(ph['C']) + w['C'] * delta, pos['C'], (80, 170, 110))
    impresa('loco_E', 'loco_E', 9.1, math.degrees(ph['E']) + w['E'] * delta, pos['E'], naranja)
    impresa('acoplador_motor', 'acoplador_motor', 3.1, math.degrees(ph['P']) + w['P'] * delta, pos['P'], azul)
    # las piezas se movieron en el marco y hacia abajo: trasladar al lugar de cada eje ya lo hizo rz(centro)

    # --- tornillos M3, motor y electrónica ---
    gris, plata, verde, negro = (150, 150, 155), (200, 200, 205), (30, 120, 70), (35, 35, 35)

    def cil(nombre, r, z0, z1, centro, color, parte_impresa=False):
        partes.append((nombre, pintada(cilindro(r, z0, z1, centro=centro), color, nombre), False))

    for nombre, c, z_punta in (('tornillo_eje_A_B', pos['A'], 1.0), ('tornillo_eje_C_D', pos['C'], 1.0), ('tornillo_loco_E', pos['E'], 7.0)):
        cil(nombre, EJE / 2, z_punta, 15.0, c, gris)
        cil(nombre + '_cabeza', 2.75, 15.0, 17.0, c, gris)
    cm = meta['cuerpo_motor']
    cil('motor_28BYJ48', 14.0, 15.0, 34.0, cm, plata)
    cil('motor_boquilla', 4.5, 13.5, 15.0, pos['P'], plata)
    cil('motor_eje', 2.5, 7.5, 13.5, pos['P'], plata)
    orejas = trimesh.creation.box(extents=[42.0, 7.0, 0.8])
    orejas.apply_translation([cm[0], cm[1], 15.4])
    partes.append(('motor_orejas', pintada(orejas, plata, 'motor_orejas'), False))
    for i, (cx, cy) in enumerate(meta['orejas']):
        cil(f'tornillo_oreja_{i + 1}', 1.5, 15.0, 25.0, (cx, cy), gris)
    for nombre, (x0, y0, x1, y1), z0, z1, col in (('driver_ULN2003', (-44, 64, -11, 98), 18.0, 30.0, verde), ('ESP32_mini', (10, 90, 36, 110), 18.0, 24.0, verde)):
        b = trimesh.creation.box(extents=[x1 - x0, y1 - y0, z1 - z0])
        b.apply_translation([(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2])
        partes.append((nombre, pintada(b, col, nombre), False))
    for nombre, r_mm, z_mm, h in (('iman_arrastre_aro', 47.9, 9.1, 2.0),):
        pass
    # imanes de arrastre: en el aro del horario (cara de adelante) y en la punta del horario (cara de atrás)
    ang = math.radians(giro_horario)
    for nombre, r, z0, z1 in (('iman_aro_horario', 47.9, 9.1, 11.1), ('iman_punta_horario', 37.5, 6.9, 8.9)):
        cx, cy = r * math.sin(ang), -r * math.cos(ang)         # a las 12 en el marco y hacia abajo, girado el ángulo del horario
        cil(nombre, 2.0, z0, z1, (cx, cy), negro)

    escena = trimesh.Scene()
    for nombre, m, _ in partes:
        m.apply_transform(GIRO_X180)
        escena.add_geometry(m, node_name=nombre, geom_name=nombre)
    return escena, partes


if __name__ == '__main__':
    hora, minuto = (int(x) for x in (sys.argv[1] if len(sys.argv) > 1 else '10:09').split(':'))
    escena, partes = construye(hora, minuto)
    ext = escena.extents
    print(f'{len(partes)} piezas; medidas totales {ext[0]:.0f} x {ext[1]:.0f} x {ext[2]:.0f} mm')
    escena.export(SAL / 'reloj_ensamblado.glb')
    union = trimesh.util.concatenate([m for _, m, _ in partes])
    union.export(SAL / 'reloj_ensamblado.stl')
    print('listo:', [p.name for p in SAL.glob('reloj_ensamblado.*')])
