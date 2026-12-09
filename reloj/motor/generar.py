"""Regenera todo: hojas de MDF, piezas 3D y vista previa. Uso: python generar.py (desde reloj/motor)."""
import runpy, pathlib
aqui = pathlib.Path(__file__).resolve().parent
for nombre in ('generar_mdf.py', 'exporta3d.py', 'generar_vista_previa_motor.py'):
    print('==', nombre)
    runpy.run_path(str(aqui / nombre), run_name='__main__')
