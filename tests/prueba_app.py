"""Prueba la app de punta a punta en un navegador y mide los SVG de corte que genera."""
import functools, http.server, json, math, pathlib, sys, tempfile, threading
import xml.etree.ElementTree as ET
from playwright.sync_api import sync_playwright
from shapely.geometry import LinearRing, Polygon

APP = pathlib.Path(__file__).resolve().parent.parent / 'app'
MIN_PARED, MIN_SEPARACION, MIN_NOMBRE, MIN_HUECO = 2.3, 4.0, 2.4, 2.0


def revisa(ok, mensaje):
    if not ok:
        sys.exit('FALLA: ' + mensaje)


def anillos(d):
    return [[tuple(map(float, c.split(','))) for c in s.rstrip('Z').split('L')] for s in d.split('M') if s]


def mide_svg(texto, piezas_esperadas, ancho=300, alto=300, margen=5.0, sep=MIN_SEPARACION):
    raiz = ET.fromstring(texto.encode())
    revisa((raiz.get('width'), raiz.get('height'), raiz.get('viewBox')) == (f'{ancho}mm', f'{alto}mm', f'0 0 {ancho} {alto}'), 'tamaño del SVG')
    rutas = list(raiz)
    revisa(all(r.tag.endswith('path') and not r.get('transform') for r in rutas), 'el SVG de corte solo debe tener trazos sin transformaciones')
    cortes = [Polygon(anillos(r.get('d'))[0]) for r in rutas if r.get('stroke') == '#FF0000']
    nombres = [anillos(r.get('d')) for r in rutas if r.get('fill') == '#000000']
    revisa(len(cortes) + len(nombres) == len(rutas), 'color no esperado en el SVG')
    revisa(all(c.is_valid for c in cortes), 'contorno de corte inválido')
    exteriores = [c for c in cortes if not any(o is not c and o.contains(c) for o in cortes)]
    revisa(len(exteriores) == len(nombres) == piezas_esperadas, f'piezas {len(exteriores)}, nombres {len(nombres)}, esperadas {piezas_esperadas}')
    materiales = []
    for e in exteriores:
        huecos = [c for c in cortes if c is not e and e.contains(c)]
        for i, h in enumerate(huecos):
            pared = min([h.exterior.distance(e.exterior)] + [h.distance(k) for k in huecos[i + 1:]])
            revisa(pared >= MIN_PARED, f'pared de {pared:.2f} mm')
            revisa(not h.buffer(-MIN_HUECO / 2 + .02).is_empty, 'hueco menor de 2 mm')
        materiales.append(Polygon(e.exterior.coords, [h.exterior.coords for h in huecos]))
        x0, y0, x1, y1 = e.bounds
        revisa(x0 >= margen - .01 and y0 >= margen - .01 and x1 <= ancho - margen + .01 and y1 <= alto - margen + .01, f'pieza fuera del área útil ({x0:.2f},{y0:.2f},{x1:.2f},{y1:.2f})')
    separacion = float('inf')
    for i, a in enumerate(exteriores):
        for b in exteriores[i + 1:]:
            separacion = min(separacion, a.distance(b))
            revisa(a.distance(b) >= sep, f'piezas a {a.distance(b):.2f} mm (mínimo {sep})')
    for contornos in nombres:
        letras = Polygon()
        for r in contornos:  # regla par-impar, la misma del SVG
            letras = letras.symmetric_difference(Polygon(r).buffer(0))
        base = [m for m in materiales if m.buffer(.01).contains(letras)]
        revisa(base and letras.distance(base[0].boundary) >= MIN_NOMBRE, 'nombre fuera del material o muy cerca de un corte')
    borde = min(min(e.bounds[0], e.bounds[1], ancho - e.bounds[2], alto - e.bounds[3]) for e in exteriores)
    return separacion, borde


def main():
    TOTAL = 0
    class Silencioso(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass

    servidor = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Silencioso, directory=str(APP)))
    threading.Thread(target=servidor.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{servidor.server_port}/'
    with sync_playwright() as p, tempfile.TemporaryDirectory() as tmp:
        navegador = p.chromium.launch()
        contexto = navegador.new_context(viewport={'width': 1100, 'height': 900}, accept_downloads=True)
        pg = contexto.new_page()
        errores, externas = [], []
        pg.on('pageerror', lambda e: errores.append(str(e)))
        pg.on('console', lambda m: m.type == 'error' and errores.append(m.text))
        pg.on('request', lambda r: None if r.url.startswith((base, 'blob:', 'data:')) else externas.append(r.url))
        pg.goto(base)

        def a_paso(paso):
            pg.click(f'.progress [data-a=step][data-v={paso}]')

        def agrega(diseno, nombre, letra='fredoka'):
            if pg.locator('#cat').count() == 0:  # fuera del paso de diseños
                a_paso('diseno')
            pg.click(f'[data-a=design][data-v={diseno}]')  # elegir un diseño avanza a Nombre
            pg.click(f'[data-a=font][data-v={letra}]')
            pg.fill('#nm', nombre)
            revisa(pg.is_disabled('#add'), 'debe pedir confirmación del nombre')
            pg.check('#okk')
            if pg.is_disabled('#add'):
                return pg.inner_text('#prev')
            pg.click('#add')  # agregar lleva al resumen

        def pedido(cliente, piezas):
            pg.fill('#cl', cliente)
            revisa(not pg.is_disabled('#next1'), 'con cliente debe dejar seguir')
            pg.click('#next1')
            for pieza in piezas:
                revisa(not agrega(*pieza), f'no dejó agregar {pieza}')
            revisa(pg.locator('.lines.big li').count() == len(piezas), 'el resumen no muestra todas las piezas')
            pg.click('#topay')
            revisa(pg.locator('[data-a=pay]').count() == 2, 'solo debe haber efectivo y transferencia')
            revisa(pg.is_disabled('#confirm'), 'dio turno sin elegir forma de pago')
            pg.click('[data-a=pay][data-v=efectivo]')
            pg.click('#confirm')
            revisa('T-0' in pg.inner_text('#dlg'), 'no mostró el turno')
            revisa('Listo en aprox.' in pg.inner_text('#dlg'), 'no mostró la espera estimada')
            acepta()

        def descarga(selector):
            with pg.expect_download() as d:
                pg.click(selector)
            ruta = pathlib.Path(tmp) / d.value.suggested_filename
            d.value.save_as(ruta)
            return ruta

        def pestana(nombre):
            if pg.locator('.exit').count():
                pg.click('.exit')
            pg.click(f'#nav [data-a=tab][data-v={nombre}]')

        def acepta():
            pg.click('#dlgok')
            revisa_cerrado()

        def revisa_cerrado():
            revisa(not pg.evaluate("document.getElementById('dlg').open"), 'el diálogo quedó abierto')

        pedido('Ana', [('D15', 'Darien'), ('D16', 'Jean', 'pacifico')])
        pedido('Luis', [('D01', 'Sofía', 'lobster'), ('D19', 'Mateo')])
        pedido('María José', [('D23', 'Ángel'), ('D11', 'María José', 'pacifico')])
        pedido('Pedro', [('D04', 'Peña')])
        # sin cliente no se puede seguir
        revisa(pg.is_disabled('#next1'), 'dejó seguir sin cliente')
        pg.fill('#cl', 'Pedro')
        pg.click('#next1')
        revisa('muy pequeño' in (agrega('D23', 'Maximiliano', 'pacifico') or ''), 'nombre largo sin bloqueo')
        revisa('no están disponibles' in (agrega('D15', 'Ana❤') or ''), 'carácter no disponible sin bloqueo')

        # no deja dar turno con un nombre sin agregar, y avisa de un pedido repetido
        agrega('D04', 'Peña')
        a_paso('diseno')
        pg.click('[data-a=design][data-v=D04]')
        pg.fill('#nm', 'Olvidado')
        a_paso('resumen')
        revisa(pg.is_disabled('#topay'), 'pasó al pago con un nombre sin agregar')
        pg.click('[data-a=dropname]')
        revisa(not pg.is_disabled('#topay'), 'descartar el nombre debía liberar el pago')
        pg.click('#topay')
        pg.click('[data-a=pay][data-v=efectivo]')
        pg.click('#confirm')
        revisa('repetido' in pg.inner_text('#dlg'), 'sin aviso de pedido repetido')
        pg.click('#dlg [data-a=close]')
        a_paso('resumen')
        pg.click('[data-a=rm][data-v="0"]')
        revisa(pg.locator('#cat').count() == 1, 'al quitar la última pieza debía volver a elegir diseño')
        a_paso('cliente')
        pg.fill('#cl', '')

        pestana('placas')
        pg.click('[data-a=mkplate]')
        svg = descarga('[data-a=svg]')
        revisa(svg.name == 'PLACA-001_T-001_T-002_T-003_CORTE.svg', svg.name)
        mide_svg(svg.read_text(encoding='utf-8'), 6)
        ET.parse(descarga('[data-a=mapdl]'))

        # repetir una pieza y meterla a otra placa antes de cerrar la primera
        pg.click('[data-a=askstart]')
        acepta()
        pg.click('[data-a=done]')
        pg.click('[data-a=askrep][data-v="T-001-1"]')
        pg.click('#dlg [data-a=rep][data-v="T-001-1|rota"]')
        pg.click('[data-a=mkplate]')
        revisa('Va a repetirse' in pg.inner_text('#view'), 'la pieza repetida aparece como aprobada')
        pg.locator('[data-a=ok]').first.click()
        pg.click('[data-a=askall]')
        acepta()
        pg.reload()
        pestana('turnos')
        publico = pg.inner_text('#view')
        revisa('T-002' in publico and 'Ana' not in publico and 'Luis' not in publico, 'pantalla pública de turnos')
        pestana('ajustes')
        respaldo = descarga('[data-a=backup]')
        estados = {o['folio']: [i['st'] for i in o['items']] for o in json.loads(respaldo.read_text(encoding='utf-8'))['orders']}
        revisa(estados == {'T-001': ['prep', 'ok'], 'T-002': ['ok', 'ok'], 'T-003': ['ok', 'ok'], 'T-004': ['prep']}, str(estados))

        # modo sin internet
        pg.evaluate('() => navigator.serviceWorker.ready.then(() => true)')
        pg.wait_for_function('() => !!navigator.serviceWorker.controller')
        contexto.set_offline(True)
        pg.reload()
        pestana('cola')
        revisa('María José' in pg.inner_text('#view'), 'sin internet no abre o pierde pedidos')

        # buscar sin acentos y entregar
        pg.fill('#q', 'maria jose')
        revisa(pg.locator('.ordercard').count() == 1, 'la búsqueda no encontró el pedido')
        pg.click('[data-a=askdeliver]')
        acepta()
        pg.click('[data-a=filter][data-v=entregados]')
        revisa('T-003' in pg.inner_text('#view'), 'no quedó como entregado')

        # restaurar respaldo
        pg.evaluate('() => { S = blank(); save(); }')
        pg.reload()
        pestana('cola')
        pestana('ajustes')
        pg.set_input_files('#restore', str(respaldo))
        pg.wait_for_selector('#dlgok')
        acepta()
        pestana('cola')
        pg.click('[data-a=filter][data-v=todos]')
        pg.wait_for_function("() => document.getElementById('view').innerText.includes('María José')")

        # pantalla de celular
        pg.set_viewport_size({'width': 390, 'height': 800})
        for nombre in ('pedido', 'placas', 'cola', 'ajustes', 'turnos'):
            pestana(nombre)
            ancho = pg.evaluate('document.documentElement.scrollWidth')
            revisa(ancho <= 390, f'{nombre} se desborda en celular: {ancho}px')

        # cada paso del pedido cabe en el celular
        def cabe(paso):
            ancho = pg.evaluate('document.documentElement.scrollWidth')
            revisa(ancho <= 390, f'el paso {paso} se desborda en celular: {ancho}px')
        pestana('pedido')
        pg.fill('#cl', 'Zeta')
        cabe('cliente')
        pg.click('#next1')
        cabe('diseño')
        pg.click('[data-a=design][data-v=D01]')
        pg.fill('#nm', 'Zeta')
        cabe('nombre')
        pg.check('#okk')
        pg.click('#add')
        cabe('resumen')

        # los 24 diseños, en placas llenas
        placas = pg.evaluate('''() => {
          const salida = []; let ids = DATA.designs.map(d => d.id), k = 0;
          while (ids.length) {
            S = blank(); pc.key = '';
            const items = ids.slice(0, 8).map(design => ({design, name: 'Leo', font: 'fredoka', uid: 'u' + (k++), st: 'pend'}));
            S.orders = [{n: 1, folio: 'T-001', client: 'x', items}];
            const r = pack(items.map(it => ({o: S.orders[0], it})));
            if (!r.placed.length) throw new Error('no cabe ' + ids[0]);
            salida.push([prodSVG({w: 300, h: 300, placed: r.placed}), r.placed.length]);
            const puestos = new Set(r.placed.map(p => items.find(i => i.uid === p.uid).design));
            ids = ids.filter(d => !puestos.has(d));
          }
          return salida;
        }''')
        for texto, n in placas:
            mide_svg(texto, n)
        TOTAL = pg.evaluate('() => DATA.designs.length')
        revisa(TOTAL >= 28, 'faltan los diseños nuevos')
        revisa(sum(n for _, n in placas) == TOTAL, f'no se probaron los {TOTAL} diseños')

        # tamaños: todos los diseños, escalados, siguen cumpliendo las medidas del láser
        for cm in (12, 15):
            escaladas = pg.evaluate('''(cm) => {
              const salida = []; let ids = DATA.designs.map(d => d.id), k = 0;
              while (ids.length) {
                S = blank(); pc.key = '';
                const items = ids.slice(0, 8).map(design => ({design, name: 'Leo', font: 'fredoka', size: cm, uid: 'u' + (k++), st: 'pend'}));
                S.orders = [{n: 1, folio: 'T-001', client: 'x', items}];
                const r = pack(items.map(it => ({o: S.orders[0], it})));
                if (!r.placed.length) throw new Error('no cabe ' + ids[0] + ' a ' + cm + ' cm');
                salida.push([prodSVG({w: 300, h: 300, placed: r.placed}), r.placed.length]);
                const puestos = new Set(r.placed.map(p => items.find(i => i.uid === p.uid).design));
                ids = ids.filter(d => !puestos.has(d));
              }
              return salida;
            }''', cm)
            for texto, n in escaladas:
                mide_svg(texto, n)
            revisa(sum(n for _, n in escaladas) == TOTAL, f'no se probaron los {TOTAL} diseños a {cm} cm')

        # nombres calados: la pieza es el nombre; en todas las letras y tamaños mide bien y nada queda delgado
        def firme(texto):
            raiz = ET.fromstring(texto.encode())
            aros = [Polygon(a[0]) for r in raiz if r.get('stroke') == '#FF0000' for a in [anillos(r.get('d'))]]
            for e in [a for a in aros if not any(o is not a and o.contains(a) for o in aros)]:
                pieza = Polygon(e.exterior.coords, [h.exterior.coords for h in aros if h is not e and e.contains(h)])
                fino = pieza.difference(pieza.buffer(-1.12, 16).buffer(1.12, 16))
                aire = pieza.buffer(1.12, 16).buffer(-1.12, 16).difference(pieza)
                revisa(fino.area < 1.5, f'nombre calado con partes más finas que 2,3 mm ({fino.area:.2f} mm²)')
                revisa(aire.area < 2.5, f'nombre calado con huecos de aire más angostos que 2,3 mm ({aire.area:.2f} mm²)')
        NOMBRES = ['Alessa', 'Jan', 'Hugo', 'Ana María', 'Maximiliano', 'Sofía', 'Leo']
        for fuente in ('pacifico', 'lobster', 'fredoka'):
            for cm in (10, 12, 15):
                r = pg.evaluate('''([nombres, fuente, cm]) => {
                  S = blank(); pc.key = '';
                  const items = nombres.map((name, i) => ({design: 'D29', font: fuente, name, size: cm, uid: 'n' + i, st: 'pend'})).filter(it => fitsPlate(itk(it)));
                  S.orders = [{n: 1, folio: 'T-001', client: 'x', items}];
                  const salida = []; let hechas = 0;
                  while (hechas < items.length) {
                    const resto = items.filter(it => it.st === 'pend');
                    const r = pack(resto.map(it => ({o: S.orders[0], it})));
                    if (!r.placed.length) throw new Error('no cabe ' + resto[0].name);
                    for (const p of r.placed) { items.find(i => i.uid === p.uid).st = 'ok'; hechas++; }
                    salida.push([prodSVG({w: 300, h: 300, placed: r.placed}), r.placed.length]);
                  }
                  return {salida, total: items.length};
                }''', [NOMBRES, fuente, cm])
                revisa(sum(n for _, n in r['salida']) == r['total'] >= 5, f'nombres calados perdidos ({fuente}, {cm} cm)')
                for texto, n in r['salida']:
                    mide_svg(texto, n)
                    firme(texto)

        # varios pedidos mezclados en áreas de trabajo distintas: el acomodo es fiable y lo que muestra la app es cierto
        ACOMODO = '''(cfg) => {
          S = blank(); Object.assign(S.cfg, cfg); pc.key = '';
          let semilla = 7; const azar = () => (semilla = (semilla * 1664525 + 1013904223) % 4294967296) / 4294967296;
          const ids = DATA.designs.map(d => d.id), nombres = ['Leo', 'Ana', 'Darien', 'Mía', 'Sofía'];
          S.orders = [];
          for (let n = 1; n <= 10; n++) {
            const items = []; const cuantas = 2 + Math.floor(azar() * 4);
            while (items.length < cuantas) {
              const design = ids[Math.floor(azar() * ids.length)], size = [10, 12, 15][Math.floor(azar() * 3)];
              if (!fitsPlate(dk(design, size))) continue;  // la app no deja agregar piezas que no caben
              items.push({design, font: 'fredoka', name: nombres[Math.floor(azar() * nombres.length)], size, uid: 'T-' + n + '-' + (items.length + 1), st: 'pend'});
            }
            S.orders.push({n, folio: 'T-' + String(n).padStart(3, '0'), client: 'c' + n, items});
          }
          const total = items().length, placas = [], uids = []; let vueltas = 0;
          while (pending().length && vueltas++ < 300) {
            const folios = [...new Set(pending().map(x => x.o.folio))].slice(0, 3);
            const r = pack(pending().filter(x => folios.includes(x.o.folio)));
            if (!r.placed.length) break;
            const st = plateStats(r.placed, S.cfg.w, S.cfg.h, S.cfg.margin);
            const pl = {n: S.plateNext++, state: 'armada', w: S.cfg.w, h: S.cfg.h, placed: r.placed};
            S.plates.push(pl);
            for (const p of r.placed) { const it = find(p.uid).it; it.st = 'prep'; it.plate = pl.n; uids.push(p.uid); }
            placas.push({svg: prodSVG(pl), n: r.placed.length, st, ok: plateOK(st, S.cfg.gap, S.cfg.margin)});
          }
          return {total, placas, uids, quedan: pending().length};
        }'''
        for cfg in ({'w': 300, 'h': 300, 'margin': 5, 'gap': 4}, {'w': 250, 'h': 180, 'margin': 8, 'gap': 5}, {'w': 300, 'h': 200, 'margin': 5, 'gap': 4}):
            r = pg.evaluate(ACOMODO, cfg)
            revisa(r['quedan'] == 0, f'quedaron {r["quedan"]} piezas sin acomodar con {cfg}')
            revisa(len(r['uids']) == r['total'] == len(set(r['uids'])), f'piezas perdidas o repetidas con {cfg}')
            for placa in r['placas']:
                sep, borde = mide_svg(placa['svg'], placa['n'], cfg['w'], cfg['h'], cfg['margin'], cfg['gap'])
                revisa(placa['ok'], f'la verificación de la app rechazó una placa {cfg}')
                revisa(abs(sep - placa['st']['gap']) < .06 or placa['n'] == 1, f'la app dice separación {placa["st"]["gap"]:.2f} y el archivo mide {sep:.2f}')
                revisa(abs(borde - placa['st']['edge']) < .06, f'la app dice margen {placa["st"]["edge"]:.2f} y el archivo mide {borde:.2f}')
            print(f'  acomodo {cfg["w"]}x{cfg["h"]}: {r["total"]} piezas en {len(r["placas"])} placas, todo verificado')

        # precio: sale del mismo archivo que se corta (largo de corte y área grabada)
        AJUSTES = '{perMin: 4, cutSpeed: 10, cutPasses: 2, engSpeed: 100, engStep: 0.1, material: 8, margin: 20, round: 5}'
        res = pg.evaluate('''() => {
          S = blank(); S.cfg.price = %s; pc.key = '';
          const it = {design: 'D15', font: 'fredoka', name: 'Darien', size: 12, uid: 'u1', st: 'pend'};
          S.orders = [{n: 1, folio: 'T-001', client: 'x', items: [it]}];
          const r = pack([{o: S.orders[0], it}]);
          const t = textGeom('Darien', 'fredoka', itk(it)), L = laserMin(itk(it), t.mp), q = quote('D15', 12, t.mp);
          return {svg: prodSVG({w: 300, h: 300, placed: r.placed}), cut: L.cut, eng: L.eng, price: q.price};
        }''' % AJUSTES)
        raiz = ET.fromstring(res['svg'].encode())
        largo, letras = 0.0, Polygon()
        for r in raiz:
            if r.get('stroke') == '#FF0000':
                largo += sum(LinearRing(a).length for a in anillos(r.get('d')))
            elif r.get('fill') == '#000000':
                for a in anillos(r.get('d')):
                    letras = letras.symmetric_difference(Polygon(a).buffer(0))
        corte, grabado = largo * 2 / 10 / 60, letras.area / 0.1 / 100 / 60
        revisa(abs(corte - res['cut']) / corte < 0.01, f'minutos de corte {res["cut"]:.3f}, el archivo da {corte:.3f}')
        revisa(abs(grabado - res['eng']) / grabado < 0.02, f'minutos de grabado {res["eng"]:.3f}, el archivo da {grabado:.3f}')
        costo = ((corte + grabado) * 4 + 8 * 1.2 ** 2) * 1.2
        revisa(res['price'] == math.ceil(costo / 5 - 1e-9) * 5, f'precio {res["price"]}, esperado {costo:.2f} redondeado a 5')

        # precio en pantalla: cambia con el tamaño, suma el pedido y se ve en el turno
        pg.set_viewport_size({'width': 1100, 'height': 900})
        pg.evaluate("() => { S = blank(); S.cfg.price = %s; save(); }" % AJUSTES)
        pg.reload()
        pestana('pedido')
        dinero = lambda sel: int(''.join(c for c in pg.inner_text(sel) if c.isdigit()))
        pg.fill('#cl', 'Rita')
        pg.click('#next1')
        pg.click('[data-a=design][data-v=D15]')
        revisa('desde' in pg.inner_text('#pricebox'), 'sin nombre debía decir "desde"')
        pg.fill('#nm', 'Darien')
        revisa(pg.locator('#prev .slide').count() == 4 and pg.locator('.dots button').count() == 4, 'el carrusel debe tener 4 vistas')
        revisa('url(#wood)' in pg.inner_html('#prev') and 'b51f2a' not in pg.inner_html('#prev').lower(), 'las vistas deben ser color madera')
        revisa('mide' in pg.inner_text('#prev'), 'falta la medida real de la pieza')
        p10 = dinero('#pricebox b')
        pg.click('[data-a=size][data-v="15"]')
        p15 = dinero('#pricebox b')
        revisa(p15 > p10 > 0, f'el tamaño no cambia el precio: {p10} -> {p15}')
        pg.check('#okk')
        pg.click('#add')
        revisa(dinero('.lines.big .lp') == p15 and dinero('.pricebox.total b') == p15, 'el resumen no muestra el precio de la pieza y el total')
        pg.click('#topay')
        revisa(dinero('.pricebox.total b') == p15, 'el paso de pago no muestra el total')
        pg.click('[data-a=pay][data-v=transferencia]')
        revisa('Falta la cuenta' in pg.inner_text('.transfer'), 'sin cuenta debía avisar')
        pg.evaluate("() => { S.cfg.pay = {bank: 'BBVA', holder: 'Filament Studio', account: '012180001234567897'}; save(); render(); }")
        revisa('012180001234567897' in pg.inner_text('.transfer') and 'BBVA' in pg.inner_text('.transfer'), 'no mostró los datos de la cuenta')
        revisa(pg.inner_text('#concept') == 'FS T001 RITA', f'concepto inesperado: {pg.inner_text("#concept")}')
        pg.click('[data-a=pay][data-v=efectivo]')
        revisa('.transfer' and pg.locator('.transfer').count() == 0, 'con efectivo no debe mostrar la cuenta')
        pg.click('[data-a=pay][data-v=transferencia]')
        pg.click('#confirm')
        revisa('Total' in pg.inner_text('#dlg') and str(p15) in pg.inner_text('#dlg'), 'el turno no muestra el total')
        revisa('FS T001 RITA' in pg.inner_text('#dlg'), 'el turno no muestra el concepto')
        acepta()
        estado = pg.evaluate('() => S.orders[0]')
        revisa(estado['items'][0]['size'] == 15 and estado['items'][0]['price'] == p15, f'el pedido no guardó tamaño y precio: {estado}')
        revisa(estado['pay'] == {'method': 'transferencia', 'concept': 'FS T001 RITA'}, f'el pedido no guardó el pago: {estado["pay"]}')

        # un tamaño que no cabe en la placa no se puede agregar
        pg.evaluate("() => { S.cfg.sizes = [{n: 'Enorme', cm: 35}]; save(); render(); }")
        pg.fill('#cl', 'Sara')
        pg.click('#next1')
        pg.click('[data-a=design][data-v=D15]')
        pg.fill('#nm', 'Ana')
        pg.check('#okk')
        revisa(pg.is_disabled('#add') and 'no cabe' in pg.inner_text('#prev'), 'dejó agregar una pieza que no cabe en la placa')

        revisa(not errores, f'errores en la página: {errores}')
        revisa(not externas, f'la app pidió recursos externos: {externas}')
        navegador.close()
    servidor.shutdown()
    print(f'Todo bien: flujo completo, modo sin internet, celular y {len(placas)} placas con los {TOTAL} diseños.')


if __name__ == '__main__':
    main()
