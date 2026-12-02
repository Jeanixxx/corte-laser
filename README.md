# corte-laser

Esferas de navidad personalizadas para corte láser (MDF 3 mm) y **LaserQueue**, la app para tomar pedidos y armar placas de 30 × 30 cm.

App publicada: https://jeanixxx.github.io/corte-laser/ (disponible cuando GitHub Pages esté activado).

## Cómo se usa

- **Pedido:** elige el diseño, escribe el nombre, confírmalo con el cliente y da el turno (24 diseños, 3 letras, una o varias piezas).
- **Cortar:** junta hasta 3 clientes en una placa y sigue los pasos Preparar, Cortar y Revisar. El mapa muestra de quién es cada pieza. En el SVG, rojo = cortar y negro = grabar.
- **Entregar:** busca por turno, cliente o nombre y confirma la entrega.
- **Turnos:** pantalla para el público, sin nombres.
- **Ajustes:** respaldo, área de la máquina y borrar todo.

## Activar la publicación (una sola vez)

1. GitHub Pages en un repositorio privado necesita un plan de pago. Con GitHub Free, el repositorio debe ser público: **Settings → General → Change repository visibility**.
2. **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Une la rama `app-web` a `main`. Si ya la uniste antes de los pasos 1 y 2: **Actions → Probar y publicar la app → Run workflow**.

Después, cada cambio que llegue a `main` se prueba y, si pasa, se publica solo.

## En la feria

1. Abre la app en la laptop **con internet** y espera el aviso "App guardada: ya puede abrirse sin internet".
2. Instálala desde el menú de Chrome o Edge (opcional) y prueba abrirla con el Wi-Fi apagado.
3. Usa **un solo dispositivo y navegador**. Los pedidos no se sincronizan entre equipos.
4. En **Ajustes → Respaldo**, descarga una copia seguido. Un punto naranja avisa cuando conviene hacerlo. Borrar los datos del navegador borra los pedidos.

La página publicada es visible para cualquiera que tenga el enlace. Los pedidos se guardan solo en el navegador de cada equipo y no se envían a GitHub. No subas respaldos ni placas con nombres de clientes.

## Antes de cortar

- Importa un SVG en LightBurn y confirma que mida lo correcto.
- Configura la capa negra como relleno (grabado) y la roja como línea (corte). Graba antes de cortar.
- Corta primero una muestra. Las medidas se probaron en computadora, no en MDF.
- El láser nunca se queda sin vigilancia.

## Pruebas

```bash
pip install -r tests/requirements.txt
python -m playwright install chromium
python tests/prueba_app.py
```

## Licencias

Los contornos de letras vienen de Fredoka, Lobster y Pacifico (SIL OFL 1.1). El acomodo del texto usa polygon-clipping (MIT). Las licencias están en `app/licencias/`.

## Diseños nuevos (D25 a D29)

- `tools/nuevos_disenos.py` genera D25 a D28 (Familia y Mamá) a partir de la hoja de esferas: toma el contorno con la argolla, rehace estrellas y copos con paredes y huecos de al menos 2 mm y deja una caja para el nombre. Se ejecuta con `python tools/nuevos_disenos.py hoja.svg app/data.js` y no duplica diseños si se repite.
- D29 (nombre calado) no está en `data.js`: la app construye el contorno de corte alrededor del nombre del cliente (margen de 3 mm, raya inferior y argolla) y graba el nombre dentro.
- Las pruebas (`python tests/prueba_app.py`) miden todos los diseños, sus tamaños escalados, los nombres calados y el acomodo de varios pedidos en áreas de trabajo distintas.
