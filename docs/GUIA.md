# Guía del jugador

Esta guía cuenta lo que necesitas saber para jugar a **Muro de Boxes**. Si quieres los números exactos que hay detrás de cada decisión, están en [LOGICA.md](LOGICA.md).

## 1. Empezar una partida

1. En el inicio pulsa **Nueva partida** (o **Continuar** si tienes una temporada guardada). Solo se guarda la temporada: puedes correr carreras sueltas cuando quieras sin perderla, pero una carrera suelta no se guarda (si recargas o sales, se pierde). Al terminar la temporada deja de estar guardada.
2. Elige qué correr:
   - **Temporada completa**: el calendario real de un año entre 2020 y 2026, con sus fechas (de 17 a 24 grandes premios), o la **Clásica** de 10 carreras. Al terminar puedes seguir con el año siguiente.
   - **Carrera suelta**: un solo fin de semana en cualquiera de los 32 circuitos. No hay directiva ni presupuesto que gestionar.
     - Pulsando un **año** de la tarjeta corres ese gran premio concreto con sus datos reales: nombre, fecha, vueltas y el tiempo que hizo ese día.
     - Pulsando el circuito, el tiempo sale al azar.
3. Elige escudería. Los equipos de arriba tienen mejor coche y más dinero, pero la directiva les exige más. Debajo del nombre ves el objetivo de la directiva (posición en el campeonato de constructores).

Solo hay una temporada guardada. Si ya tienes una y eliges equipo para otra temporada, aparece una ventana que no se puede cerrar sin elegir: **Empezar y borrar la anterior**, **Cancelar** o **Continuar la guardada**.

En cualquier momento puedes abrir **⌂ Menú ▾** (arriba): es un pequeño desplegable con las casillas de sonido y el botón **Ir al inicio**, que vuelve al inicio con la partida guardada. En plena carrera ese botón pasa a ser **Cancelar carrera**, en rojo, porque esa carrera se pierde (al continuar vuelves a la pantalla de estrategia). Se cierra con un clic fuera o con Escape.

## 2. La sede (entre carreras)

- **Próxima carrera**: circuito, fecha y sus características: qué pesa más (aerodinámica, motor o chasis), desgaste, facilidad para adelantar, probabilidad de Safety Car y de lluvia, y lo que cuesta una parada.
- **Objetivo del patrocinador**: si lo cumples en la carrera cobras un extra.
- **Correr el número de vueltas real**: casilla para que la carrera dure lo mismo que la real. La estrategia no cambia, solo la duración.
- **Tiempo real de ese día** (temporadas por año, desmarcada por defecto): la lluvia y la temperatura de la pista son las del día real del gran premio (2020–2026). La previsión sigue teniendo su margen de error, así que no lo sabrás todo de antemano. Con la pista caliente los slicks se gastan algo más, y con la pista fría algo menos.
- **Desarrollo del coche**: en cada área (aerodinámica, motor, chasis, fiabilidad) puedes encargar:
  - **Evolución**: barata, mejora poco (+1 a +3) y se monta en este mismo gran premio.
  - **Paquete mayor**: caro, mejora más (+3 a +7) pero tarda dos carreras y tiene un 15 % de riesgo de no funcionar.
  - Solo un proyecto por área a la vez. Cuanto mejor es un área, más caro mejorarla.
  - La **fiabilidad** no da velocidad: reduce las averías.
- **Mecánicos**: entrenarlos (1,5 M€, una vez por ronda) hace las paradas más rápidas y con menos errores.
- **Pilotos**: ritmo, regularidad (menos errores), gestión de neumáticos y moral (influye un poco en el ritmo).
- **Directiva**: la barra de confianza de arriba. Sube si sumas los puntos que esperan y cumples los objetivos; baja si no. Si llega a 0 te despiden, y al acabar la temporada también si queda por debajo de 20.
- **Campeonato**: botón de arriba que abre, en cualquier momento, clasificaciones, resultados carrera a carrera, datos de todos los equipos, tu equipo y el calendario.

## 3. Libres

- Ajusta la **carga aerodinámica de cada piloto** (1 = poca carga, mucha velocidad punta; 10 = mucha carga, mucho paso por curva) y sal a pista. Tienes **3 tandas**.
- Cada piloto te dirá si le **falta** o le **sobra** carga y cuánto. Cada uno tiene su estilo: a unos les gusta más carga que a otros, así que el mejor reglaje de uno puede no valerle al otro.
- Los pilotos poco regulares a veces se equivocan al describir el coche. Fíate más de varias tandas que de una.
- Cada punto lejos del reglaje ideal cuesta 0,09 s por vuelta en clasificación y carrera.
- Cada tanda afina la **vida estimada de los neumáticos** (vueltas que aguanta cada compuesto). Sin tandas, la estimación puede equivocarse varias vueltas.

## 4. Clasificación

Elige el riesgo de la vuelta rápida de cada piloto:

| Riesgo | Tiempo | Probabilidad de error (pierde 0,5–2,2 s) |
|---|---|---|
| Segura | +0,12 s | 2 % |
| Normal | — | 6 % |
| Al límite | −0,15 s | 16 % |

## 5. Estrategia (plan de carrera)

- **Carrera**: cuántas vueltas se corren. Aquí también puedes elegir correr las vueltas reales.
- **Previsión**: probabilidad de lluvia y ventana probable. Si llueve en la parrilla te lo dice, con la pista prevista para volver a slicks.
- **Estrategias propuestas**: el juego calcula las mejores de 1 y 2 paradas, con lo que pierde cada una frente a la más rápida.
- **Plan personalizado**: elige el neumático de salida y edita las paradas (vuelta y compuesto).
- **Regla de los dos compuestos**: en carrera seca hay que usar al menos dos compuestos de seco distintos; si no, **20 s de sanción** al final. Con lluvia no se aplica.

## 6. La carrera

### Controles

- **Barra de arriba (siempre visible)**: vuelta actual, estado de la pista, aviso de Safety Car, pausa / seguir y velocidad.
- **Velocidad**: la carrera empieza a 4×. 1× es tiempo real (cada vuelta dura lo que dura de verdad); 16× y 60× para acelerar más.
- **Teclado**: barra espaciadora = pausa / seguir; `+` / `−` = más o menos velocidad.
- **Sonido**: el semáforo de salida pita con cada luz que se apaga, suena un «fiuu» cada vez que un coche cruza la meta y un aviso con cada mensaje de radio (un chasquido de radio con un pitido para los normales y el mismo chasquido con dos pitidos para los que pausan la carrera). Se activan y desactivan por separado desde **⌂ Menú ▾**, con tres casillas: *Notificaciones importantes*, *Notificaciones de radio* y *Sonido ambiente* (los coches). La tecla `M` silencia o activa los tres a la vez.
- **Pausar en momentos clave** (casilla de la radio): el juego se para solo al empezar a llover, al secarse la pista, con un Safety Car, un pinchazo o un abandono tuyo, cuando tus gomas están acabadas o cuando un rival te hace un undercut.

### Tabla de tiempos

- Posición, flecha de puestos ganados (▲ verde) o perdidos (▼ rojo) respecto a la salida, diferencia con el coche de delante.
- **Última vuelta**: en **morado** la vuelta rápida de la carrera, en **verde** la mejor del piloto, en gris el resto.
- **Neumático**: el aro de color es la vida que le queda y se vacía como un reloj; si se vacía y sale borde rojo, está acabado. Al lado, las vueltas que lleva.
- **BOX**: el coche está en el carril de boxes.

### El mapa

Coches de colores sobre el trazado real; los tuyos más grandes y con su código. El carril de boxes y los garajes de cada equipo están junto a la recta principal: verás a los coches entrar, pararse en su garaje y salir. El Safety Car es un punto ámbar delante del líder. Un coche retirado queda en la cuneta marcado con ✕.

### Tus pilotos (una ficha por piloto)

- **Posición, última vuelta y diferencias** con el de delante (↑) y el de detrás (↓).
- **Neumático**: compuesto, vueltas, desgaste y **hasta qué vuelta aguanta** al ritmo actual («aguanta hasta la V31», «llega a meta» o «al límite»).
- **Ritmo**:

  | Modo | Tiempo por vuelta | Desgaste | Errores y accidentes | Averías |
  |---|---|---|---|---|
  | Atacar | −0,32 s | ×1,35 | ×1,7 | ×1,8 |
  | Normal | — | ×1 | ×1 | ×1 |
  | Conservar | +0,38 s | ×0,68 | ×0,6 | ×0,6 |

  Atacar ayuda a adelantar porque ganas tiempo en la vuelta (no hay un bonus aparte). Con Safety Car el modo casi no cuenta: conviene Conservar.
- **Paradas planificadas**: mover una vuelta antes o después, cambiar compuesto, quitar o añadir paradas.
- **Parar en boxes**: pulsa el neumático. Si el coche aún no ha llegado a la entrada de boxes, para en esta misma vuelta; si ya la pasó, en la siguiente. Una parada forzada sustituye a la siguiente parada planificada.
- **Cancelar**: puedes anular una parada hasta justo antes de la entrada de boxes.

### Orden de equipo

Si tus dos coches van uno detrás del otro aparece el botón para que el de delante deje pasar al de detrás. El que cede pierde moral.

### Radio y registro

- **Radio del equipo**: los mensajes importantes, que también salen como avisos abajo de la pantalla.
- **Registro de decisiones** (al final): cada decisión de la simulación con sus números (por qué para cada rival, cada intento de adelantamiento con su probabilidad, incidentes, clima, Safety Car). Se filtra por categoría y por piloto, y se puede copiar.

## 7. Situaciones de carrera que debes conocer

- **Safety Car (1 a 3 vueltas)**: los coches se agrupan y no se puede adelantar. **Parar con el Safety Car cuesta la mitad** de tiempo. «SC in this lap» indica que se retira al final de esa vuelta.
- **Lluvia**: con los slicks se pierde cada vez más tiempo y el riesgo de accidente se dispara, **peor cuanto más duro el compuesto**. Orientación de qué neumático va mejor según la humedad de la pista:

  | Humedad | Mejor neumático |
  |---|---|
  | menos de ~22 % | Slicks (blando / medio / duro) |
  | ~22 % – ~70 % | Intermedios |
  | más de ~70 % | Lluvia |

  Los neumáticos de agua en seco van lentos y se destruyen.
- **Gomas frías**: tras parar, la primera vuelta se pierde algo de tiempo (más con el duro).
- **Desgaste**: el tiempo perdido crece con el desgaste y se dispara a partir del 90 %. Por encima del 105 % hay riesgo de pinchazo.
- **Undercut**: parar antes que el rival de delante para atacarle con gomas nuevas. **Overcut**: alargar la tanda mientras el rival para. Los rivales usan las dos y la radio te avisa.
- **Parada doble**: si tus dos coches llegan a la vez, el segundo espera a que el box quede libre.

## 8. Después de la carrera

- **Resultados**: clasificación con salida, puestos ganados, paradas y puntos (25-18-15-12-10-8-6-4-2-1).
- **Dinero**: patrocinio, premios por puntos (0,2 M€ por punto) y bonus del objetivo, menos 2,2 M€ de operaciones y las reparaciones (1,5 M€ por accidente, 0,6 M€ por avería).
- **Directiva y moral** de tus pilotos. En campeonato, como jefe de equipo puedes **motivar** a uno de los dos (botón «Motivar»): le das 1 punto de moral que se le quita a su compañero. Solo se puede quitar a un piloto que haya ganado moral en esa carrera, solo se mueve 1 punto y la suma de los dos no cambia. El motivado no pasa de 100, y mientras estés en los resultados puedes cambiar de idea: pulsar «Motivar» en el otro piloto quita la motivación (vuelve al reparto de la carrera) y pulsarlo de nuevo lo motiva a él; pulsar otra vez en el ya motivado no hace nada. Ejemplos:

  | Carrera        | Sin tocar | Motivar a BRE | Motivar a VER |
  | -------------- | --------- | ------------- | ------------- |
  | VER +1, BRE 0  | +1 / 0    | 0 / +1        | no se puede   |
  | VER +2, BRE 0  | +2 / 0    | +1 / +1       | no se puede   |
  | VER +5, BRE +3 | +5 / +3   | +4 / +4       | +6 / +2       |
  | VER +3, BRE −2 | +3 / −2   | +2 / −1       | no se puede   |
  | VER −1, BRE −3 | −1 / −3   | no se puede   | no se puede   |

- Al final de la temporada: veredicto de la directiva, premio según tu posición y paso a la siguiente temporada (los coches se acercan entre sí por cambio de normativa, lo que tengas en fábrica llega igualmente).

## 9. Consejos

- Haz las 3 tandas de libres: un buen reglaje y una buena estimación de neumáticos valen mucho más que el riesgo en clasificación.
- Mira en la pestaña **Calendario** si en ese circuito suele convenir 1 o 2 paradas.
- Ten siempre un ojo en «aguanta hasta la V…» y en el aro de los neumáticos.
- Un Safety Car es casi siempre el momento de parar si te quedan muchas vueltas.
- Con lluvia, no esperes a que la pista esté empapada para poner intermedios; y no vuelvas a slicks antes de que se forme la línea seca.
- Invierte en fiabilidad si te rompes a menudo: un abandono cuesta puntos, dinero y confianza.
