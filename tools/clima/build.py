#!/usr/bin/env python3
"""Construye los datos de tiempo real que usa el juego (data/real_wx.json, constante REAL_WX).

Entradas (en esta carpeta):
  fuentes.json              resumen de OpenF1 (estación del circuito, 2023-2026) y Open-Meteo (mm/h), ver descargar.py
  datos-2020-2022.csv       datos de 2020-2022 recopilados a mano (separador «;»; vueltas reales, «Sí»/«No», intensidad)
Salida:
  real_wx.json              {"año-ronda": {"w0": humedad al salir, "seg": [[desde, hasta, humedad], ...], "track": °C}}
  ../../data/real_wx.json   lo mismo, una carrera por línea: es el archivo que carga el juego.

Uso:  python3 tools/clima/build.py
"""
import csv, json, os, re

AQUI = os.path.dirname(os.path.abspath(__file__))

GAP = 0.05        # se unen los tramos de lluvia separados por menos del 5 % de la carrera
MIN_SEG = 0.03    # se ignoran los tramos de menos del 3 % de la carrera
MIN_TOTAL = 0.05  # si llueve menos del 5 % del tiempo de carrera, no cuenta
DEFAULT_PEAK = 0.45


def hum_from_mm(mm):
    """mm de lluvia por hora -> humedad máxima de la pista en el juego."""
    if mm < 0.3:
        return 0.30
    if mm < 1:
        return 0.45
    if mm < 2.5:
        return 0.65
    return 0.85


def w0_from_mm(mm_before):
    """mm caídos en las 3 h previas -> humedad al salir."""
    if mm_before is None or mm_before < 1:
        return 0.35
    if mm_before < 3:
        return 0.50
    return 0.70


def segments(rain_at):
    """Fracciones de carrera con lluvia (muestras de ~1 min) -> tramos [desde, hasta]."""
    segs = []
    for f in sorted(rain_at):
        if segs and f - segs[-1][1] <= GAP:
            segs[-1][1] = f
        else:
            segs.append([f, f])
    segs = [s for s in segs if s[1] - s[0] >= MIN_SEG or s[0] <= 0.02]
    segs.sort(key=lambda s: s[1] - s[0], reverse=True)
    return sorted(segs[:3])


def peak_for(seg, hours):
    """Intensidad de un tramo con los mm/h de Open-Meteo de las horas que cubre (carrera ≈ 2 h)."""
    if not hours:
        return DEFAULT_PEAK
    h0, h1 = min(2, int(seg[0] * 2)), min(2, int(seg[1] * 2))
    return hum_from_mm(max(hours[h0:h1 + 1]))


def from_openf1(e):
    o, om = e['openf1'], e.get('open_meteo') or {}
    hours, before = om.get('rain_hours_mm'), om.get('rain_before_mm')
    frac = len(o['rain_at']) / max(1, o['samples'])
    out = {}
    segs = segments(o['rain_at']) if frac >= MIN_TOTAL else []
    wet_start = o['pre_rain_frac'] >= 0.3 or (segs and segs[0][0] <= 0.02)
    if wet_start:
        out['w0'] = w0_from_mm(before)
    if segs:
        out['seg'] = [[round(s[0], 2), round(max(s[1], s[0] + MIN_SEG), 2), peak_for(s, hours)] for s in segs]
        if wet_start and out['seg'][0][0] <= 0.02:
            out['w0'] = max(out['w0'], out['seg'][0][2])
    if o.get('track_c') is not None:
        out['track'] = round(o['track_c'])
    return out


def parse_pos(txt, laps, end=False):
    """Posición en la carrera -> fracción. Acepta número de vuelta real («25» o «V25»), porcentaje («40 %») o fracción («0,4»)."""
    t = (txt or '').strip().replace(',', '.')
    if not t:
        return None
    if '%' in t:
        return float(t.replace('%', '').strip()) / 100
    m = re.match(r'^[vV]?\s*(\d+)$', t)
    if m and laps:
        n = int(m.group(1))
        return min(1.0, n / laps) if end else min(1.0, (n - 1) / laps)
    return float(t)


INTENS = {'llovizna': 0.30, 'lluvia ligera': 0.30, 'lluvia': 0.55, 'lluvia moderada': 0.55, 'intensa': 0.85, 'lluvia intensa': 0.85}
WET0 = {'húmedo': 0.2, 'humedo': 0.2, 'mojado': 0.45, 'muy mojado': 0.7}
WET0_POR_INTENSIDAD = {0.30: 0.35, 0.55: 0.50, 0.85: 0.70}   # «Sí» en mojado_salida: según la intensidad


def from_template(row, laps):
    out = {}
    inten = INTENS.get((row.get('intensidad') or '').strip().lower())
    ws = (row.get('mojado_salida') or '').strip().lower()
    w0 = WET0_POR_INTENSIDAD.get(inten, 0.45) if ws in ('sí', 'si', 'yes') else WET0.get(ws, 0)
    if w0:
        out['w0'] = w0
    segs = []
    a, b = parse_pos(row.get('lluvia_desde'), laps), parse_pos(row.get('lluvia_hasta'), laps, end=True)
    if a is not None and inten:
        segs.append([round(a, 2), round(b if b is not None else 1.0, 2), inten])
    extra = (row.get('segundo_tramo') or '').strip()
    m = re.match(r'^(\S+)\s*[-–]\s*(\S+)\s*(.*)$', extra)
    if m:
        a2, b2 = parse_pos(m.group(1), laps), parse_pos(m.group(2), laps, end=True)
        if a2 is not None:
            segs.append([round(a2, 2), round(b2 if b2 is not None else 1.0, 2), INTENS.get(m.group(3).strip().lower(), 0.55)])
    if segs:
        out['seg'] = sorted(segs)
    if (row.get('temp_pista') or '').strip():
        out['track'] = round(float(row['temp_pista'].replace(',', '.')))
    return out


def main():
    src = json.load(open(os.path.join(AQUI, 'fuentes.json'), encoding='utf-8'))
    real = {}
    for key, e in src.items():
        if 'openf1' in e:
            real[key] = from_openf1(e)
    datos = os.path.join(AQUI, 'datos-2020-2022.csv')
    laps = {k: e.get('real_laps') for k, e in src.items()}
    if os.path.exists(datos):
        with open(datos, encoding='utf-8-sig') as f:
            texto = f.read()
        rows = list(csv.DictReader(texto.splitlines(), delimiter=';' if texto.split('\n', 1)[0].count(';') > texto.split('\n', 1)[0].count(',') else ','))
        for row in rows:
            key = f"{row['año']}-{row['ronda']}"
            if key in src:
                real[key] = from_template(row, laps.get(key))
    json.dump(real, open(os.path.join(AQUI, 'real_wx.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    juego = os.path.join(AQUI, '..', '..', 'data', 'real_wx.json')
    lineas = ['  ' + json.dumps(k) + ': ' + json.dumps(v, ensure_ascii=False, separators=(',', ':')) for k, v in real.items()]
    with open(juego, 'w', encoding='utf-8') as f:
        f.write('{\n' + ',\n'.join(lineas) + '\n}\n')
    print(f'{len(real)} carreras → data/real_wx.json')


if __name__ == '__main__':
    main()
