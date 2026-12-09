"""Genera reloj/motor/vista_previa_motor.html: el mecanismo animado con la misma geometría que se imprime y se corta."""
import json, math, pathlib, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
from shapely import affinity
from geometria import d
from mecanismo import posiciones, fases, simula, Z, R_INT, circ, mano_minutero, mano_horario, R_BOLSILLO
from engranes import engranaje
from distribucion import silueta
from carcasa import construir

pos = posiciones()
ph, w, zk = fases(pos)
peor, holgura = simula(pos)
PZ, meta = construir()
datos = dict(
    silueta=d(silueta(140)),
    ventana=50.0, r_int=R_INT,
    gear={str(z): d(engranaje(z)) for z in (36, 12, 48, 24)},
    aro=d(engranaje(104).difference(circ(R_INT))),
    mano_min=d(affinity.scale(mano_minutero(), 1, -1, origin=(0, 0))),
    mano_hor=d(affinity.scale(mano_horario(), 1, -1, origin=(0, 0))),
    piezas=[
        dict(id='AR', z=104, x=0, y=0, capa=1, ph=math.degrees(ph['AR']), w=w['AR'], aro=True),
        dict(id='A', z=36, x=pos['A'][0], y=pos['A'][1], capa=1, ph=math.degrees(ph['A']), w=w['A']),
        dict(id='P', z=12, x=pos['P'][0], y=pos['P'][1], capa=1, ph=math.degrees(ph['P']), w=w['P']),
        dict(id='B', z=12, x=pos['A'][0], y=pos['A'][1], capa=2, ph=math.degrees(ph['B']), w=w['B']),
        dict(id='C', z=48, x=pos['C'][0], y=pos['C'][1], capa=2, ph=math.degrees(ph['C']), w=w['C']),
        dict(id='D', z=12, x=pos['C'][0], y=pos['C'][1], capa=3, ph=math.degrees(ph['D']), w=w['D']),
        dict(id='E', z=24, x=pos['E'][0], y=pos['E'][1], capa=3, ph=math.degrees(ph['E']), w=w['E']),
        dict(id='AH', z=104, x=0, y=0, capa=3, ph=math.degrees(ph['AH']), w=w['AH'], aro=True),
    ],
    verificacion=dict(choque=round(peor, 4), holgura=round(holgura, 3)),
)
base = pathlib.Path(__file__).with_name('plantilla_motor.html').read_text(encoding='utf-8')
out = base.replace('/*DATOS*/', 'const DATOS=' + json.dumps(datos, separators=(',', ':')) + ';')
pathlib.Path(__file__).with_name('vista_previa_motor.html').write_text(out, encoding='utf-8')
print('listo', len(out) // 1024, 'KB')
