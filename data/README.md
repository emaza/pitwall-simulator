# Datos del juego

`js/boot.js` carga estos archivos al arrancar. Son JSON estricto: se pueden editar a mano, pero sin comentarios ni comas finales.

| Archivo | Constante en el código | Contenido |
|---|---|---|
| `tracks.json` | `TRACKS` | Circuitos, por clave de trazado (`"bh-2002"`…). |
| `gps.json` | `GPS` | Nombre y código de cada gran premio, por clave (`"bahrain"`…). |
| `seasons.json` | `SEASONS` | Calendarios reales por año. |
| `classic.json` | `CLASSIC` | Calendario clásico de 10 carreras (el original del juego). |
| `real_wx.json` | `REAL_WX` | Tiempo real de cada gran premio, por `"año-ronda"`. |
| `teams.json` | `TEAM_DEFS` | Equipos ficticios. |
| `drivers.json` | `DRIVER_DEFS` | Pilotos ficticios, dos por equipo y en el mismo orden que `teams.json`. |

## Formato

- **`tracks.json`**:
  - `place` y `country`: lugar y país.
  - `base`: tiempo de vuelta base en segundos.
  - `w`: peso de [aerodinámica, motor, chasis].
  - `wear`: desgaste de neumáticos.
  - `pass`: facilidad para adelantar.
  - `drs`: efecto del DRS.
  - `sc`: probabilidad de Safety Car por vuelta.
  - `rain`: probabilidad de lluvia.
  - `pit`: segundos perdidos en el carril de boxes en la carrera real.
  - `setup`: carga aerodinámica ideal, de 1 a 10.
  - `len`: longitud en km.
  - `pts`: trazado como lista plana `x1, y1, x2, y2…`, normalizada a 0–1000.
- **`seasons.json`**: `{"año": [[fecha, gran premio, trazado, vueltas reales], …]}`.
- **`classic.json`**: `[[gran premio, trazado, vueltas reales], …]`.
- **`real_wx.json`**: `{"año-ronda": {"w0": humedad al salir, "seg": [[desde, hasta, humedad máx.]], "track": °C de la pista}}`.
  - Los tramos de `seg` van en fracción de carrera.
  - Se genera con `tools/clima/build.py`; no hay que editarlo a mano.
- **`teams.json`**: `name`, `short`, `color`, `aero`, `engine`, `chassis`, `rel` (fiabilidad), `money` (M€), `sponsor` y `crew` (mecánicos).
- **`drivers.json`**: `[nombre, código, ritmo, constancia, cuidado de neumáticos]`.

Las características de cada circuito se explican con más detalle en [docs/DATOS.md](../docs/DATOS.md), y cómo influyen en la carrera en [docs/LOGICA.md](../docs/LOGICA.md).

## Fuentes y licencias

- **Trazados:** [f1-circuits](https://github.com/bacinger/f1-circuits), © 2019-2025 Tomislav Bacinger, licencia MIT.
- **Fechas, vueltas y distancias:** [F1DB](https://github.com/f1db/f1db), licencia CC BY 4.0.
- **Tiempo real:**
  - 2023–2026: estación del circuito vía [OpenF1](https://openf1.org) y lluvia por hora de [Open-Meteo.com](https://open-meteo.com/) (CC BY 4.0).
  - 2020–2022: datos recopilados a mano.
- **Características de cada circuito** (desgaste, adelantamientos, lluvia…): estimación propia para el juego.
- **Equipos y pilotos:** ficticios.
