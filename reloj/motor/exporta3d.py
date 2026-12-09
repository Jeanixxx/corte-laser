import pathlib
from mecanismo import PIEZAS_3D
SAL = pathlib.Path(__file__).with_name('salida')
SAL.mkdir(exist_ok=True)
for nombre, f in PIEZAS_3D.items():
    m = f()
    assert m.is_watertight and m.is_winding_consistent, nombre
    assert m.volume > 0, nombre
    ext = m.extents
    m.export(SAL / f'{nombre}.stl')
    print(f'{nombre}.stl: {ext[0]:.1f} x {ext[1]:.1f} x {ext[2]:.1f} mm, {m.volume / 1000:.2f} cm³, {len(m.faces)} caras')
