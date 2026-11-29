# corte-laser

Esferas de navidad personalizadas para corte láser (MDF 3 mm) y **LaserQueue**, la app para tomar pedidos y armar placas de 30 × 30 cm.

App publicada: https://jeanixxx.github.io/corte-laser/ (disponible cuando GitHub Pages esté activado).

## Qué hace

- **Pedido del cliente:** una o varias piezas por turno, con 24 diseños (D01–D24) y 3 letras.
- **Placas de corte:** junta hasta 3 clientes, acomoda por silueta y muestra un mapa de colores con el dueño de cada pieza.
- **SVG de corte:** rojo = cortar, negro = grabar. El mapa se descarga aparte y no se corta.
- **Pedidos y turnos:** revisión antes de "Listo", repeticiones, respaldo y pantalla pública sin nombres.

## Activar la publicación (una sola vez)

1. GitHub Pages en un repositorio privado necesita un plan de pago. Con GitHub Free, el repositorio debe ser público: **Settings → General → Change repository visibility**.
2. **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Une la rama `app-web` a `main`. Si ya la uniste antes de los pasos 1 y 2: **Actions → Probar y publicar la app → Run workflow**.

Después, cada cambio que llegue a `main` se prueba y, si pasa, se publica solo.

## En la feria

1. Abre la app en la laptop **con internet** y espera el aviso "App guardada: ya puede abrirse sin internet".
2. Instálala desde el menú de Chrome o Edge (opcional) y prueba abrirla con el Wi-Fi apagado.
3. Usa **un solo dispositivo y navegador**. Los pedidos no se sincronizan entre equipos.
4. En **Pedidos → Respaldo**, descarga una copia seguido. Borrar los datos del navegador borra los pedidos.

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
