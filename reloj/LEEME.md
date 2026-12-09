# Reloj de aro hueco (MDF 3 mm + manecillas impresas en 3D)

> Esta es la primera versión, con mecanismo de cuarzo. La versión con ESP32 y motor a pasos, que no necesita puente en el centro, está en `motor/LEEME.md`.

Versión: solo MDF con puente, cuerpo de 140 mm de ancho × 198 mm de alto, sin grabado.

## Archivos (carpeta `salida/`)
- `hoja_0_pruebas.svg`: córtala primero. Trae un cuadrado con el orificio del eje, una placa con una ranura de 3 × 16 mm y una pieza de 16 × 16 mm.
- `hoja_1.svg`: frente con ventana, aro recesado, frente bajo y pie trasero.
- `hoja_2.svg`: trasera con puente.
- `manecilla_minutero.stl`, `manecilla_horario.stl`, `tapa_eje.stl`: para imprimir (1,6 mm las manecillas y 2 mm la tapa).

Todo el corte va en rojo (#FF0000), en mm, hojas de 300 × 300 mm, piezas a 4 mm o más entre sí y a 5 mm del borde. No lleva grabado.

## Antes de cortar las hojas definitivas
1. Corta `hoja_0_pruebas.svg`. La pieza de 16 × 16 mm debe entrar justa en la ranura de 3 × 16 mm de la placa; si queda floja o no entra, ajusta el ancho de quemado y repite.
2. Prueba tu eje en el orificio del cuadrado. Está en 9,5 mm de diámetro; ajústalo al eje de tu mecanismo.
3. Los orificios de las manecillas (minutero 3,5 mm y horario 5,5 mm) son de prueba. Con tu mecanismo en mano, regenera: `python generar_archivos.py --eje 9.5 --minutero 3.5 --horario 5.5`.

## Orden de armado (de adelante hacia atrás)
1. Frente bajo sobre la parte baja del frente con ventana.
2. Frente con ventana, aro recesado y trasera con puente, pegados en ese orden.
3. Pie trasero por detrás: sus dos lengüetas entran en las ranuras de la trasera.
4. El mecanismo va detrás del centro de la trasera; el eje pasa por el orificio del cubo del puente. Después, horario, minutero y tapa.

## Regenerar
`python generar_vista_previa.py` actualiza la vista previa y `python generar_archivos.py` los archivos de corte e impresión. Requieren `shapely`, `trimesh` y `mapbox-earcut`.
