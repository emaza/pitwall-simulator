/* ---------- tipos (solo documentación JSDoc; este archivo no tiene código) ---------- */
// El editor (VS Code y similares, con jsconfig.json) usa estos tipos para autocompletar y avisar de errores.
// Se referencian así: /** @type {import('./types.js').Partida} */

/**
 * @typedef {'S'|'M'|'H'|'I'|'W'} Neumatico  blando, medio, duro, intermedio, lluvia
 * @typedef {'push'|'normal'|'save'} Ritmo
 *
 * @typedef {object} Equipo
 * @property {string} name
 * @property {string} short
 * @property {string} color
 * @property {number} aero
 * @property {number} engine
 * @property {number} chassis
 * @property {number} rel      fiabilidad
 * @property {number} money    M€
 * @property {number} sponsor
 * @property {number} crew     mecánicos
 * @property {number} points
 *
 * @typedef {object} Piloto
 * @property {string} name
 * @property {string} code
 * @property {number} pace
 * @property {number} cons     constancia
 * @property {number} tyre     cuidado de neumáticos
 * @property {number} morale
 * @property {number} points
 * @property {number} wins
 * @property {number} podiums
 *
 * @typedef {{type:'classic'} | {type:'year', year:number} | {type:'single', track:string, year?:number, round?:number}} Calendario
 *
 * @typedef {object} Circuito  una carrera del calendario de la partida (ver makeCircuit en calendar.js)
 * @property {string} name
 * @property {string} code
 * @property {string} track    clave en data/tracks.json
 * @property {string} place
 * @property {string} country
 * @property {string|null} date
 * @property {number} laps     vueltas que se corren
 * @property {number} realLaps vueltas de la carrera real
 * @property {number} base     tiempo de vuelta base (s)
 * @property {number} pitLoss  segundos perdidos en el carril de boxes
 *
 * @typedef {object} Partida  estado que se guarda (game)
 * @property {string} phase    pantalla: intro, mode, teams, hq, practice, quali, strategy, race, results, season, singleEnd, fired
 * @property {'season'|'single'} [mode]
 * @property {Calendario} [cal]
 * @property {Calendario} [pending] calendario elegido mientras se escoge equipo
 * @property {number} [season]
 * @property {number} [round]
 * @property {number} [player] índice del equipo del jugador
 * @property {Equipo[]} [teams]
 * @property {Piloto[]} [drivers]
 * @property {number} [money]
 * @property {number} [board]  confianza de la directiva (0–100)
 * @property {number} [target] puesto objetivo en constructores
 * @property {object|null} [weekend]
 * @property {object|null} [last]  resultados de la última carrera
 *
 * @typedef {object} Coche  un coche en la carrera en curso
 * @property {number} di       índice del piloto
 * @property {number} ti       índice del equipo
 * @property {Equipo} team
 * @property {Piloto} driver
 * @property {boolean} player
 * @property {number} grid
 * @property {number} total    tiempo acumulado (s)
 * @property {Neumatico} tyre
 * @property {number} wear     desgaste (1 = gastado)
 * @property {number} stops
 * @property {Ritmo} mode
 * @property {{lap:number, tyre:Neumatico}[]} plan  paradas previstas
 * @property {boolean} dnf
 * @property {Object<number,{start:number, end?:number}>} lapRecords  registro por vuelta: inicio y fin
 * @property {number} drawnLap vuelta que se está dibujando
 * @property {Neumatico|null} requestedTyre  parada pedida desde el muro
 * @property {string} retireReason  motivo del abandono
 * @property {number} retiredLap
 *
 * @typedef {object} Carrera  carrera en curso (race); no se guarda
 * @property {Circuito} circuit
 * @property {number} totalLaps
 * @property {number} lap
 * @property {number} clock    reloj de carrera (s)
 * @property {number} speed    1, 4, 16 o 60
 * @property {boolean} paused
 * @property {boolean} started
 * @property {boolean} finished
 * @property {boolean} done
 * @property {Coche[]} cars
 * @property {number} wetness  humedad de la pista (0–1)
 * @property {{active:boolean, left:number}} safetyCar
 * @property {Coche[]} playerCars  tus dos coches
 * @property {{n:number, cat:string, txt:string, me?:boolean, who?:number[]}[]} decisionLog  registro de decisiones
 */
export {};
