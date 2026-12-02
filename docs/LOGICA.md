# Lógica de la simulación

Describe cómo funciona el juego **tal como está ahora** en el código (`js/`). Las cifras son las del código. `w` es el desgaste del neumático (0 = nuevo, 1 = 100 %) y `humedad` la de la pista (0 = seca, 1 = empapada).

## 1. Calendario y duración de las carreras

- Cada gran premio dura **el 62 % de las vueltas reales**: `vueltas = max(18, round(vueltas_reales × 0,62))`.
- **Vueltas reales** (opción): se corren todas, y se escalan con `k = vueltas_cortas / vueltas_reales` las cosas que dependen del número de vueltas, para que la estrategia sea la misma:
  - vida de los neumáticos × `1/k`;
  - probabilidad por vuelta de errores, accidentes, averías, pinchazos y Safety Car aleatorio × `k`;
  - efecto del combustible × `k`;
  - duración de la lluvia × `1/k`.
- **Pérdida en el carril de boxes**: `pérdida_real × vueltas / vueltas_reales` (en vueltas reales, la pérdida real sin recortar).

## 2. Tiempo por vuelta

```
t = base_circuito
  + (95 − rendimiento_coche) × 0,065
  + (95 − ritmo_piloto) × 0,035 × (1 + humedad × 0,6)
  − (moral − 70) × 0,004
  + reglaje (0,09 s por punto fuera del ideal; rivales: 0,07 s por punto de error)
  + ritmo del compuesto (blando −0,6 · medio 0 · duro +0,5; los de agua 0)
  + degradación(w) + penalización por agua + humedad × 5
  + 0,03 × vueltas_restantes × k      (combustible)
  + modo (atacar −0,32 · conservar +0,38)
  + ruido normal × (0,16 + (100 − regularidad) × 0,006)
```

- `rendimiento_coche = aero × peso_aero + motor × peso_motor + chasis × peso_chasis` (pesos propios de cada circuito).
- **Gomas frías**: tras una parada, +0,5 / 0,8 / 1,3 s (blando / medio / duro; 0,4 los de agua) en la primera vuelta y el 30 % de eso en la segunda.
- **Vuelta 1**: `+2,5 + posición_de_salida × 0,05 + ruido(0,5)`.
- **DRS** (desde la vuelta 3, a menos de 1,0 s del de delante y con humedad < 30 %): `−0,28 × factor_DRS_circuito`.
- **Aire sucio** (a menos de 1,6 s): +0,18 s.
- **Con Safety Car**: `base × 1,4` + hasta 0,3 s, igual para todos.

### Degradación

`degradación(w) = 0,5·w + 0,9·w² + (w > 0,9 ? (w − 0,9) × 12 : 0)` → 0,18 / 0,48 / 0,88 / 2,6 s al 25 / 50 / 75 / 100 %.

### Desgaste por vuelta

```
desgaste = 1 / (vida_base × multiplicador_vueltas) × (desgaste_circuito, solo slicks)
         × modo (atacar 1,35 · conservar 0,68)
         × (1,15 − gestión_neumáticos / 100 × 0,3)
```

- Vida base: blando 16, medio 26, duro 38, intermedio 30, lluvia 34 vueltas.
- Neumáticos de agua con humedad < 25 %: × `1 + (0,25 − humedad) × 7` (se destruyen).
- Slicks con humedad > 25 %: × 0,6.
- Con Safety Car: × 0,3.

### Agua

| Neumático | Pérdida por vuelta según la humedad `h` |
|---|---|
| Slicks | `18 × (h − 0,05)^1,3 × factor` (blando ×1, medio ×1,25, duro ×1,55) |
| Intermedio | `3,5 × ((0,45 − h)/0,45)^1,2` si `h < 0,45` + `10 × (h − 0,6)^1,2` si `h > 0,6` |
| Lluvia | `4 × ((0,75 − h)/0,75)^1,1` si `h < 0,75`, + 0,6 siempre |

**Riesgo con slicks en mojado** (humedad ≥ 12 %): `1 + (h − 0,1) × 16 × factor` (mismo factor por compuesto). Multiplica el riesgo de accidente; los errores, por su raíz cuadrada.

## 3. Libres y clasificación

- **Carga ideal del circuito**: valor del circuito ±1 al azar. **Ideal de cada piloto** = ideal del circuito + su preferencia (−2 a +2, fija para toda la partida).
- **Tanda de libres**: `base + 0,8 + coche + piloto + 0,09 × puntos_fuera + ruido(0,12)`.
- **Comentario del piloto** según la diferencia con su ideal: 0 = clavado; 1 = un punto; 2–3 = falta o sobra; 4 o más = mucho. Los pilotos con regularidad < 86 se equivocan en un punto el 15 % de las veces.
- **Vida estimada de los neumáticos**: la real ± un error (blando ±4, medio ±5, duro ±6 vueltas) que se reduce con las tandas: ×1 / 0,55 / 0,3 / 0,12 con 0 / 1 / 2 / 3 tandas.
- **Clasificación**: `base − 1,6 + coche + piloto − moral + reglaje − 0,6 (blando) + ruido × (0,08 + (100 − regularidad) × 0,004) + riesgo`. Riesgo: segura +0,12 s y 2 % de error; normal 6 %; al límite −0,15 s y 16 %. El error añade 0,5–2,2 s.
- **Reglaje de los rivales**: error de 0–1 puntos (los 3 mejores coches) o 0–2 (el resto).

## 4. Estrategias

**Estimación** de una estrategia: suma, vuelta a vuelta, del ritmo del compuesto + `degradación((vuelta − 0,5) / vida)`, más `pérdida_boxes + 2,4 s` por parada.

**Propuestas al jugador**: se buscan la mejor vuelta de parada para estas combinaciones:
- 1 parada: M-D, D-M, D-B, B-D, B-M, M-B;
- 2 paradas: B-M-B, B-D-B, M-D-B, D-M-B, B-B-M.

Se muestran la más rápida, la mejor que empieza con cada compuesto y la mejor de 1 y de 2 paradas. Con lluvia en la salida, las propuestas son de agua → seco en la vuelta estimada de secado.

**Regla de los dos compuestos**: si la humedad nunca llegó al 15 %, quien no haya usado dos compuestos de seco (ni uno de agua) recibe 20 s al final.

## 5. Paradas en boxes

- **Parada**: `1,9 + (100 − mecánicos) × 0,035 + |ruido| × 0,25` s.
- **Parada lenta**: probabilidad `5 % × (1,6 − mecánicos/100)`, +2 a 6 s.
- **Tiempo total**: `pérdida_carril (× 0,55 con Safety Car) + parada + espera`.
- **Espera por el compañero**: se calcula cuándo llega cada coche a su garaje; si el box sigue ocupado, espera hasta que quede libre + 0,4 s.
- **Paradas del jugador**:
  - Pulsar un neumático antes de la entrada de boxes para en esa vuelta; si no, en la siguiente.
  - Una parada forzada sustituye a la siguiente planificada.
  - Se puede cancelar hasta la entrada de boxes; si sustituía a una planificada, esta se recupera.

## 6. Adelantamientos

Al calcular cada vuelta se recorren los coches en el orden de salida de esa vuelta. Si un coche habría terminado por delante de otros, tiene que **pasarlos uno a uno**, empezando por el que lleva justo delante:

```
probabilidad = 0,08 + (ventaja + 0,1) × facilidad_circuito × (1,7 en la vuelta 1) × (1,25 si humedad > 30 %)
```

Limitada entre 3 % y 92 %. `ventaja` es cuánto antes habría acabado la vuelta. Si falla, queda entre 0,15 y 0,5 s detrás de ese coche, pero conserva a los que ya había pasado. Además siempre hay al menos 0,15 s entre coches.

- Los coches que paran en esa vuelta ni bloquean ni son bloqueados.
- Con Safety Car no se adelanta.

## 7. Incidentes (probabilidad por vuelta)

| Incidente | Probabilidad |
|---|---|
| Error (pierde 0,8–3,5 s) | `1 % × (1 + (90 − regularidad)/15) × modo × (1 + humedad × 3) × √riesgo_slicks` |
| Accidente (abandono) | `0,06 % × (1 + max(0, 90 − regularidad)/10) × modo × (1 + humedad × 7) × riesgo_slicks × (×4 en la vuelta 1)` |
| Avería (abandono) | `(100 − fiabilidad)/100 × 0,4 % × modo_fiabilidad` |
| Pinchazo (desgaste > 105 %) | `(w − 1) × 35 %`; pierde 9–15 s y para obligatoriamente |

`modo`: atacar ×1,7, conservar ×0,6. `modo_fiabilidad`: ×1,8 / ×0,6.

- Con Safety Car no hay errores, accidentes ni pinchazos; las averías sí.
- Un accidente saca el Safety Car con un 75 % de probabilidad.

## 8. Safety Car

- **Cuándo sale**: aleatorio con `prob_circuito × k × (1 + humedad × 2)` por vuelta (no en las 2 últimas), o por accidente (75 %).
- **Duración**: 1, 2 o 3 vueltas, al azar.
- **Durante el Safety Car**:
  - no se adelanta;
  - cada vuelta, cada hueco entre coches se reduce al 12 % de lo que sobra por encima de 0,45 s;
  - el carril de boxes cuesta el 55 %.
- **Retirada**: en su última vuelta se muestra «SC in this lap»; al cruzar la meta, bandera verde.

## 9. Clima

- **Probabilidad de lluvia** en el fin de semana: la del circuito.
- **Lluvia en la salida**: el 40 % de esas veces. Humedad inicial = 85–105 % de la intensidad.
- **Lluvia durante la carrera**: empieza entre la vuelta 5 y 10 vueltas antes del final, dura 5–18 vueltas (× `1/k`), con intensidad 30–100 %. El radar avisa 2–4 vueltas antes.
- **Evolución de la humedad**: sube 0,10–0,20 por vuelta hacia la intensidad y baja 0,04–0,08 por vuelta al parar de llover.
- **Previsión**: 50–90 % si va a llover (100 % si ya llueve), con una ventana aproximada; si no, hasta el 55 % de la probabilidad del circuito.

### Tiempo real de ese día (opcional)

- **Cuándo se aplica:** en las temporadas por año, con la casilla «Tiempo real de ese día» de la sede marcada (desmarcada por defecto), y siempre en una carrera suelta elegida por año. Si no hay datos de ese GP, en la Clásica o en una carrera suelta sin año, el tiempo sale al azar como arriba.
- **De dónde sale cada GP** (constante `REAL_WX`):
  - `w0`: humedad al salir;
  - `seg`: hasta 3 tramos de lluvia `[desde, hasta, humedad máxima]`, en fracción de carrera;
  - `track`: temperatura media de la pista.
- **Conversión al juego:** las fracciones se multiplican por las vueltas de esa carrera, así que funciona igual con vueltas cortas y reales. El primer tramo ocupa el lugar de la lluvia al azar; los demás van en `rain.more`. Con cada tramo:
  - la humedad sube y baja con las mismas reglas de siempre;
  - el radar avisa 2–4 vueltas antes;
  - la previsión mantiene su margen de error.
- **Datos de 2020–2022** (recopilados a mano):
  - las vueltas de lluvia, que son vueltas reales, se convierten en fracción de carrera;
  - intensidad: ligera → 30 %, moderada → 55 %, intensa → 85 %;
  - salida en mojado («Sí»): humedad 35 / 50 / 70 % según esa intensidad.
- **Mínimo de 18 vueltas** también con vueltas reales: Bélgica 2021 se suspendió tras 1 vuelta.
- **Cómo se generan los datos de 2023–2026** (`tools/clima/build.py`):
  - salida en mojado si llovió al menos el 30 % de las 3 h previas o desde el primer minuto, con humedad 35 / 50 / 70 % según los mm previos (< 1 / 1–3 / > 3);
  - tramos con los minutos con lluvia de la estación del circuito: se unen los huecos de menos del 5 % de la carrera, se ignoran los tramos de menos del 3 % y las carreras con lluvia menos del 5 % del tiempo;
  - intensidad según los mm/h de Open-Meteo en esas horas: < 0,3 → 30 %, 0,3–1 → 45 %, 1–2,5 → 65 %, > 2,5 → 85 %; sin dato, 45 %.
- **Temperatura de la pista:** con dato real, el desgaste de los slicks se multiplica por `clamp(1 + (pista − 35) × 0,005, 0,9, 1,15)`. Se aplica a la carrera y a las estimaciones de vida (estrategias, IA y «aguanta hasta»). Sin dato, ×1.

## 10. Inteligencia de los rivales

**Carácter de cada coche** (al azar en cada carrera):
- umbral de parada: 80–97 % de desgaste;
- reacción a la lluvia: +0–12 %;
- agresividad para el undercut y para el overcut: 15–100 %.

**Plan antes de la salida**:
- `Δ` = estimación de la mejor estrategia de 2 paradas menos la mejor de 1 en ese circuito.
- Prob. de planificar 2 paradas = `clamp(0,5 − Δ/6, 5 %, 90 %)`.
- **Neumático de salida**:
  - mojado: lluvia si la humedad > ~68 %; si no, intermedios;
  - con 2 paradas: blando el 75 % de las veces y medio el resto;
  - con 1 parada: medio el 70 % y blando el 30 % si sale en el top 10; si no, al azar entre duro, medio y blando.

**Decisión de parar** (en este orden):
1. Slicks con humedad > 26 % + reacción → intermedios (lluvia si > 70 %).
2. Intermedios con humedad > 78 % → lluvia; lluvia con humedad < 55 % → intermedios.
3. Neumático de agua con humedad < 13 % → slicks.
4. Safety Car, gomas > 35 %, más de 6 vueltas por delante y más de 5 con ese juego → para con un 75 %.
5. Estrategia (abajo).
6. Desgaste ≥ su umbral (si quedan más de 3 vueltas).
7. Quedan ≤ 4 vueltas sin haber usado dos compuestos → parada obligatoria.

**Elección de neumático**: el más blando que aguanta (vida × 0,95) la tanda que le queda. Con plan de 2 paradas, la tanda es «vueltas restantes ÷ tandas restantes». Si no aguanta ninguno, el más duro razonable. Se cambia si incumple la regla de dos compuestos.

**Undercut**: a 0,2–2,2 s del de delante (no compañero), con gomas de edad parecida, más de 8 vueltas restantes y desgaste ≥ max(45 %, umbral − 30 %).
- Ganancia estimada: `degradación(desgaste_rival) − degradación(nuevo) + ritmo compuesto rival − ritmo compuesto nuevo`.
- Lo intenta si `ganancia × 1,4 > hueco + 0,15` y supera una tirada de `30 % + 50 % × agresividad`.

**Respuesta a un undercut** (la vuelta siguiente):
- con gomas < 62 %: overcut de 2–4 vueltas con prob. `35 % + 45 % × agresividad_overcut`;
- si no, y con desgaste ≥ 30 %: cubre parando.

**Overcut propio**: si para el de delante (< 2,5 s) y sus gomas están entre `umbral − 25 %` y 82 %, alarga 2–4 vueltas con prob. `25 % + 45 % × agresividad_overcut`.

**Duelos**: cualquier parada con un rival a < 2,5 s delante que no para se registra como undercut. Se resuelve cuando ambos han parado: funciona si el atacante queda delante.

**Ritmo**: atacan en las 5 últimas vueltas si sus gomas están < 85 %, sin Safety Car y con humedad < 30 %; si no, Normal.

## 11. Puntos, dinero y directiva

- **Puntos**: 25-18-15-12-10-8-6-4-2-1 (no hay punto por vuelta rápida).
- **Dinero por carrera**: patrocinio del equipo + 0,2 M€ por punto + bonus del objetivo − 2,2 M€ − 1,5 M€ por accidente − 0,6 M€ por avería.
- **Objetivo del patrocinador**: según el puesto de tu coche (ganar, podio, ambos en puntos, batir a un rival…), con un bonus de 1,5 a 3,5 M€.
- **Directiva**:
  - Empieza en 60 y el objetivo es P1–P5 para los 5 primeros equipos y P5–P9 para el resto.
  - Puntos esperados por carrera según el objetivo: 33, 25, 17, 12, 7, 4, 2, 1, 0,5, 0,2.
  - Cambio por carrera: `round(clamp((puntos − esperados)/max(4, esperados) × 5, −6, 8) + (objetivo ✓ +3 / ✗ −1) + (posición ≤ objetivo +2 / > objetivo + 2 −2))`.
  - Despido si llega a 0. Al acabar la temporada suma `(objetivo − posición) × 8` y despide si queda por debajo de 20.
- **Moral de tus pilotos tras cada carrera**:
  - abandono: −4 (accidente) o −3;
  - si acaba: `clamp((posición_esperada − posición) × 0,8, −5, 6)`, con posición esperada = puesto del coche × 2 + 3;
  - ±2 por ganar o perder contra el compañero;
  - límites 40–100. Ceder posición por orden de equipo: −5;
  - motivación del jefe de equipo (solo campeonato, en la pantalla de resultados): 1 punto pasa a un piloto desde su compañero si el compañero ha ganado ≥ 1 en esa carrera y el motivado no pasa de 100. Como mucho 1 punto y hacia uno de los dos; pulsar el botón del compañero del motivado deshace la motivación (y pulsarlo otra vez lo motiva a él); pulsar el del ya motivado no hace nada. La suma no cambia (`last.morale[].base` guarda la moral antes de motivar).
- **Desarrollo**:
  - Evolución: `3,4 × f` M€, +1–3 (fiabilidad +2–5), se monta en este GP.
  - Paquete mayor: `8,6 × f` M€, +3–7 (fiabilidad +5–10), llega 2 carreras después; 15 % de fallo (+0–1).
  - `f = 1 + max(0, valor − 70)/35`.
  - Mecánicos: 1,5 M€ = +3 (máx. 97), una vez por ronda.
- **Rivales**: tras cada carrera cada área sube al azar entre 0 y `(0,6 + presupuesto_base/62 × 0,7) × min(1,5; 10 / nº_carreras)`.

## 12. Cambio de temporada

- **Coches**: aero, motor y chasis pasan a `78 + (valor − 78) × 0,7 ± 2 + (presupuesto_base − 40)/12`; la fiabilidad conserva el 60 % de su diferencia con 78. Los mecánicos se mantienen.
- **Presupuesto**: se suma la mitad del presupuesto base del equipo + `(11 − posición) × 1,6` M€.
- **Objetivo**: la mejor entre la posición conseguida y el objetivo anterior.
- **Pilotos**: puntos a cero; la moral se acerca a 72.
- **Proyectos en fábrica**: se mantienen y llegan en las primeras rondas.
- **Calendario**: en modo por años se pasa al año siguiente (2026 se repite).

## 13. Mensajes y registro

- Los mensajes de radio salen cuando ocurre el hecho en pista (por ejemplo, al salir de boxes).
- Los avisos sobre neumáticos se vuelven a comprobar antes de mostrarse y se descartan si ya no son ciertos.
- El **registro de decisiones** guarda hasta 5000 entradas por carrera. Se calcula cuando el líder empieza cada vuelta, así que puede ir algo por delante de lo que se ve en pista.
