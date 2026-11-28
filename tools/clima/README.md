# Tiempo real de cada gran premio

Datos de la opción «Tiempo real de ese día» del juego (`data/real_wx.json`, constante `REAL_WX`).

| Fichero | Qué es |
|---|---|
| `fuentes.json` | Resumen de lo descargado por carrera (clave `año-ronda`): minutos con lluvia, lluvia en las 3 h previas y temperatura de la pista de la estación del circuito ([OpenF1](https://openf1.org), 2023–2026), y lluvia por hora de [Open-Meteo.com](https://open-meteo.com/) (CC BY 4.0). |
| `datos-2020-2022.csv` | Datos de 2020–2022 recopilados a mano (separador `;`): salida en mojado («Sí»/«No»), vueltas reales de inicio y fin de la lluvia, intensidad (ligera / moderada / intensa), un segundo tramo opcional y temperatura de la pista. |
| `build.py` | Convierte las fuentes en el formato del juego. |
| `real_wx.json` | Resultado: `{"año-ronda": {"w0": humedad al salir, "seg": [[desde, hasta, humedad]], "track": °C}}`. El mismo contenido se escribe en `data/real_wx.json`, que es el que carga el juego. |

## Regenerar

```sh
python3 tools/clima/build.py
```

Escribe `tools/clima/real_wx.json` y `data/real_wx.json`; no hay que tocar el código del juego.

## Cómo se obtuvieron las fuentes

- **OpenF1:**
  - `GET https://api.openf1.org/v1/sessions?year=AAAA&session_name=Race` para cada temporada;
  - `GET https://api.openf1.org/v1/weather?meeting_key=K&date>=SALIDA-3h&date<=FIN` para cada carrera.
- **Open-Meteo:** `GET https://archive-api.open-meteo.com/v1/archive` con las coordenadas del circuito (F1DB), `hourly=precipitation,...` y `timezone=auto`. Ventana: desde 30 min antes de la salida hasta 2 h 30 min después, más las 3 h previas.
- **Hora de salida:** la de F1DB (2024–2026) o la habitual de cada gran premio (2020–2023).

## Limitaciones

- OpenF1 solo dice si llueve, no cuánto; la intensidad es una estimación de Open-Meteo (resolución de varios km). Sin ese dato se usa el 45 %.
- La ventana de OpenF1 es el horario previsto de la carrera. Si la salida se retrasó, como en Bélgica 2025, los tramos pueden ir algo adelantados.
- El archivo oficial de tiempos de la F1 (el que usa FastF1) tendría datos de 2018–2022, pero respondía «no autorizado» al descargarlo; por eso 2020–2022 se recopiló a mano.
- Las carreras suspendidas o acortadas (Bélgica 2021, Japón 2022) tienen la lluvia en toda la distancia disputada.
