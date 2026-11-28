# Muro de Boxes

Juego de estrategia en el navegador en el que diriges una escudería de monoplazas: desarrollas el coche, preparas cada fin de semana y decides desde el muro de boxes cuándo parar, qué neumático poner y cuándo atacar.



Es una web estática, sin dependencias ni compilación: HTML, CSS (`css/`), JavaScript (`js/`) y datos en JSON (`data/`). Se publica tal cual con GitHub Pages.

Juega online: [https://emaza.github.io/pitwall-simulator/](https://emaza.github.io/pitwall-simulator/)

Para jugar en local hay que servir la carpeta, porque los datos se cargan con `fetch` y el navegador no lo permite abriendo `index.html` desde el disco:

```sh
python3 -m http.server
```

y abre `http://localhost:8000`.

Tests de la lógica, sin dependencias (Node 20 o posterior):

```sh
npm test
```

El código se formatea con Prettier: `npm run format` (ver [docs/DATOS.md](docs/DATOS.md#formato-del-código)).

## Documentación

- [Guía del jugador](docs/GUIA.md): todo lo que necesitas saber para jugar.
- [Lógica de la simulación](docs/LOGICA.md): fórmulas y reglas de la carrera, la IA, la economía y la directiva.
- [Datos y estado](docs/DATOS.md): estructura del código, qué se guarda, fuentes de datos y características de circuitos y equipos.
- [Formato de los datos](data/README.md): qué hay en cada archivo de `data/`.

## Modos de juego

- **Temporada completa**: calendarios reales de 2020 a 2026 (17–24 grandes premios, con sus fechas) o la temporada clásica de 10 carreras. Al terminar se puede seguir con el año siguiente.
- **Carrera suelta**: un fin de semana en cualquiera de los 32 circuitos.

## Qué incluye

- **Sede**: desarrollo de aerodinámica, motor, chasis y fiabilidad; entrenamiento de mecánicos; presupuesto, patrocinadores y confianza de la directiva.
- **Libres**: reglaje de carga aerodinámica para cada piloto (cada uno tiene su estilo) y estimación de la vida de los neumáticos.
- **Clasificación**: riesgo de la vuelta rápida de cada piloto.
- **Estrategia**: planes de paradas propuestos y editor de plan propio; opción de correr el número de vueltas real.
- **Carrera** en tiempo real (1×, 4×, 16×, 60×) sobre el trazado real, con carril de boxes, desgaste en directo, lluvia, Safety Car, averías, undercut y overcut de los rivales, órdenes de equipo y radio del equipo.
- **Campeonato**: clasificaciones, resultados carrera a carrera, datos de todos los equipos y calendario.
- **Registro de decisiones**: cada decisión de la simulación con sus probabilidades, para revisar la lógica.

Atajos de teclado en carrera: barra espaciadora (pausa / seguir), `+` y `−` (velocidad), `M` (silenciar o activar todo el sonido).

La partida se guarda en el almacenamiento local del navegador.

## Créditos y licencias de los datos

- Trazados de los circuitos: [f1-circuits](https://github.com/bacinger/f1-circuits), © 2019-2025 Tomislav Bacinger, licencia MIT.
- Calendarios, fechas y número de vueltas: [F1DB](https://github.com/f1db/f1db), licencia [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- Tiempo real de cada gran premio (opcional): estación meteorológica del circuito vía [OpenF1](https://openf1.org) y lluvia por hora de [Open-Meteo.com](https://open-meteo.com/) (CC BY 4.0). Ver `tools/clima/`.
- Las características de cada circuito en el juego (desgaste, facilidad para adelantar, lluvia, Safety Car…) son una estimación propia.
- Los equipos y los pilotos son ficticios. Proyecto no oficial, sin relación con la Fórmula 1 ni con sus marcas.
