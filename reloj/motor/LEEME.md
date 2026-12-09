# Reloj de aros huecos con motor a pasos (MDF 3 mm + piezas impresas)

Un motor 28BYJ-48 mueve el aro del minutero; los engranes de la base mueven el aro del horario a 1/12. El minutero cuelga de su aro y el horario flota: gira libre sobre un eje que sale del centro del minutero y lo arrastra un imán desde el aro del horario. No hay puente ni eje fijo en el centro. Un ESP32 mini toma la hora por WiFi.

- Vista previa animada: `vista_previa_motor.html`
- Firmware: `firmware/reloj_esp32/reloj_esp32.ino`
- Regenerar todo: `python generar.py` (requiere `shapely`, `trimesh`, `manifold3d`, `mapbox-earcut`, `numpy`)

## Archivos (carpeta `salida/`)
**MDF de 3 mm, hojas de 30 × 30 cm, corte en rojo (#FF0000), sin grabado**
- `mdf_0_pruebas_1.svg`: córtala primero. Ejes M3, boquilla del motor, ranura y lengüeta.
- `mdf_hoja_1.svg` a `mdf_hoja_5.svg`: frente, capas, trasera, caja de electrónica, tapa y pie.

**Impresión 3D en PLA, frente hacia abajo**
`anillo_minutero.stl` (con el eje del horario), `anillo_horario.stl` (aro liso), `manecilla_horario.stl`, `tapa_horario.stl`, `engrane_A_B.stl`, `engrane_C_D.stl`, `loco_E.stl`, `acoplador_motor.stl`. No necesitan soportes.

## Piezas y tornillería
- 28BYJ-48 de 5 V con ULN2003, ESP32 mini, 2 sensores Hall A3144, 2 imanes de neodimio de 3 × 1 mm (sensores) y 2 de 4 × 2 mm (arrastre del horario).
- Tornillos M3: 2 de 14 mm (ejes de A|B y C|D), 1 de 8 mm con tuerca (loco E) y 2 de 10 mm con tuerca (orejas del motor).

## Antes de la pieza definitiva
1. Imprime primero `acoplador_motor` y `engrane_A_B` y gíralos a mano contra el borde de un aro: los dientes deben girar sin trabarse. Si se traban, abre la holgura en `engranes.py` (`holgura`) y vuelve a generar.
2. Corta `mdf_0_pruebas_1.svg`: el tornillo M3 debe entrar justo en el agujero, la boquilla del motor en su hueco y la pieza de 16 × 16 mm en la ranura.
3. Con tu 28BYJ-48, revisa que su eje de 5 mm con dos planos entre en el bolsillo del acoplador.

## Armado (de atrás hacia adelante)
1. Pega la trasera (L3) con una capa del aro del horario (S3) encima. Pasa por L3 los tornillos de los ejes de A|B, C|D y E con la cabeza atrás.
2. En S3 coloca el aro del horario (aro liso; su imán de 4 × 2 mm en el bolsillo de adelante, a las 12), el engrane C|D y el loco E (con su tuerca delante). Engranan: D con E, y E con el aro del horario.
3. Pega la capa del medio (S2). Coloca el engrane A|B: B queda engranado con C. Deja el horario libre dentro del hueco de esta capa (con su imán de 4 × 2 mm en la punta, de modo que se atraiga con el del aro: pruébalo antes de pegar).
4. Coloca el aro del minutero en su bolsillo, metiendo su eje por el agujero del cubo del horario, y pega la capa del aro del minutero (S1). A engrana con el aro del minutero.
5. Antes de cerrar, gira el aro del minutero a mano una vuelta: el horario debe avanzar 1/12 de vuelta y seguir al imán sin quedarse atrás, y nada debe trabarse.
6. Pega el frente (L1) y encima el frente bajo (L0). Por la ventana de atrás de la trasera presiona la tapa del horario en la punta del eje.
7. Atrás: monta el motor en la trasera con sus dos tornillos, inserta el acoplador en su eje, pega los sensores en sus ranuras con el lado plano hacia el aro y los imanes en los bolsillos de las bridas (a las 12). Pega las capas de la caja (las dos con salida USB van en medio, a la altura del ESP32), coloca driver y ESP32 y cierra con la tapa. El pie va en las ranuras de la tapa.

## Electrónica y firmware
Conexiones en la pestaña "Electrónica" de la vista previa. En el firmware cambia la red WiFi, revisa los pines y el sentido del motor, y súbelo con el IDE de Arduino (placa ESP32). Comandos por el puerto serie: `h` busca el cero, `p` muestra el estado, `+` y `-` ajustan el cero de 10 en 10 pasos.

## Lo que está verificado y lo que no
Verificado por cálculo: relación exacta 1/12 en el mismo sentido, el tren girando sin choques (holgura mínima de 0,13 mm), piezas de MDF con paredes y huecos de 2,3 mm o más, hojas con 5 mm de margen y 4 mm entre piezas, STL cerrados y firmware con sintaxis correcta.
Sin verificar sin las piezas en la mano: el ajuste real de lo impreso, la fuerza del motor contra la fricción de los aros, la sensibilidad de los sensores y el ancho de quemado del láser.
