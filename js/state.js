/* =========================================================
   M11 · state.js
   -----------------------------------------------------------
   Estado central del Centro de Operaciones: los 6 estados
   oficiales (EST-01..EST-06), su relación con el calendario de
   partidos (calendar.js) y el motor de reglas (m11-engine.js), y
   la persistencia local de todo eso.

   Nomenclatura: "EST-01".."EST-06" son los estados de esta máquina
   y son intencionalmente distintos de los requisitos funcionales
   "EF-001".."EF-015" de 03_ESPECIFICACION_FUNCIONAL.md.
   ========================================================= */
window.M11 = window.M11 || {};

(function (M11) {
  'use strict';

  M11.ESTADOS = {
    LISTO: 'EST-01',
    PROXIMO: 'EST-02',
    APOSTAR: 'EST-03',
    ESPERANDO_CONFIRMACION: 'EST-04',
    ESPERANDO_RESULTADO: 'EST-05',
    FINALIZADO: 'EST-06'
  };

  M11.ESTADO_META = {
    'EST-01': { titulo: 'Todo está listo', desc: 'No hay una operación inmediata. El Asistente M11 está preparando el próximo partido.', color: 'ok' },
    'EST-02': { titulo: 'Próximo partido', desc: 'Todavía no es momento de apostar.', color: 'info' },
    'EST-03': { titulo: 'Es momento de apostar', desc: 'El Centro de Decisiones M11 tiene una recomendación lista.', color: 'attention' },
    'EST-04': { titulo: 'Confirmación', desc: '¿Realizó la apuesta?', color: 'info' },
    'EST-05': { titulo: 'Operación pendiente de resultado', desc: 'Quedó guardada. Puede cerrar el Asistente y volver cuando termine el partido: seguirá aquí exactamente igual.', color: 'attention' },
    'EST-06': { titulo: 'Resultado y cierre', desc: 'Registre el resultado del partido para cerrar el ciclo.', color: 'ok' }
  };

  // Variables configurables (no son reglas del Modelo M11, solo de
  // esta demostración: cuándo el motor por tiempo cambia de estado).
  M11.CONFIG = {
    UMBRAL_PROXIMO_MIN_DEFAULT: 90,
    UMBRAL_APOSTAR_MIN_DEFAULT: 15,
    DEFAULT_ADELANTO_MIN: 100, // a cuántos minutos se reprograma el partido semilla
    // Punto de partida de la demo (dato de ejemplo, no una regla del
    // modelo): General en nivel 8 ($128.000) y Pares en nivel 6
    // ($32.000), tal como pidió el Director. Impares arranca en 1.
    SEED_NIVELES: { general: 8, pares: 6, impares: 1 }
  };

  const LS_KEYS = {
    MODO: 'm11Modo',                       // 'auto' (por tiempo) | 'flujo' (fijado manualmente)
    ESTADO: 'm11EstadoActual',             // último EST-0X manual, aplica si modo = 'flujo'
    UMBRAL_PROXIMO: 'm11UmbralProximoMin',
    UMBRAL_APOSTAR: 'm11UmbralApostarMin',
    DECISION: 'm11DecisionPartido',        // JSON: {matchId, tipo, casaDeApuestas, estrategias}
    ESTRATEGIAS: 'm11EstrategiasEngine',   // JSON: {general:{nivel,disponible,comprometido}, ...}
    ALERTAS_VISUALES: 'm11AlertasVisuales' // 'on' | 'off'
  };

  function leerNumero(key, def) {
    const v = localStorage.getItem(key);
    const n = v !== null ? Number(v) : NaN;
    return Number.isFinite(n) ? n : def;
  }

  function estadoInicialEstrategias() {
    const s = M11.CONFIG.SEED_NIVELES;
    const conNivel = (n) => { const e = M11.Engine.nuevoEstadoEstrategia(); e.nivel = n; return e; };
    return { general: conNivel(s.general), pares: conNivel(s.pares), impares: conNivel(s.impares) };
  }

  function cargarEstrategias() {
    try {
      const raw = localStorage.getItem(LS_KEYS.ESTRATEGIAS);
      if (raw) return JSON.parse(raw);
    } catch (e) { /* datos corruptos: usar semilla */ }
    const semilla = estadoInicialEstrategias();
    localStorage.setItem(LS_KEYS.ESTRATEGIAS, JSON.stringify(semilla));
    return semilla;
  }
  let estrategias = cargarEstrategias();
  function persistirEstrategias() { localStorage.setItem(LS_KEYS.ESTRATEGIAS, JSON.stringify(estrategias)); }

  function cargarDecision() {
    try {
      const raw = localStorage.getItem(LS_KEYS.DECISION);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }
  let decisionActual = cargarDecision();
  function persistirDecision() {
    if (decisionActual) localStorage.setItem(LS_KEYS.DECISION, JSON.stringify(decisionActual));
    else localStorage.removeItem(LS_KEYS.DECISION);
  }

  const store = {
    modo: localStorage.getItem(LS_KEYS.MODO) || 'auto',
    estado: localStorage.getItem(LS_KEYS.ESTADO) || M11.ESTADOS.LISTO
  };

  M11.Store = {
    getModo() { return store.modo; },
    setModo(m) { store.modo = m; localStorage.setItem(LS_KEYS.MODO, m); },
    getEstadoManual() { return store.estado; },
    setEstadoManual(e) { store.estado = e; localStorage.setItem(LS_KEYS.ESTADO, e); },

    getUmbralProximoMin() { return leerNumero(LS_KEYS.UMBRAL_PROXIMO, M11.CONFIG.UMBRAL_PROXIMO_MIN_DEFAULT); },
    setUmbralProximoMin(n) { localStorage.setItem(LS_KEYS.UMBRAL_PROXIMO, String(n)); },
    getUmbralApostarMin() { return leerNumero(LS_KEYS.UMBRAL_APOSTAR, M11.CONFIG.UMBRAL_APOSTAR_MIN_DEFAULT); },
    setUmbralApostarMin(n) { localStorage.setItem(LS_KEYS.UMBRAL_APOSTAR, String(n)); },

    getEstrategias() { return estrategias; },
    setEstrategia(nombre, nuevoEstado) { estrategias[nombre] = nuevoEstado; persistirEstrategias(); },
    reiniciarEstrategias() { estrategias = estadoInicialEstrategias(); persistirEstrategias(); },

    getDecision() { return decisionActual; },
    setDecision(d) { decisionActual = d; persistirDecision(); },
    limpiarDecision() { decisionActual = null; persistirDecision(); },

    getAlertasVisuales() { return (localStorage.getItem(LS_KEYS.ALERTAS_VISUALES) || 'on') === 'on'; },
    setAlertasVisuales(on) { localStorage.setItem(LS_KEYS.ALERTAS_VISUALES, on ? 'on' : 'off'); },

    // Centro de Pruebas M11: efecto inmediato (no pasa por "Guardar
    // cambios", es un interruptor de uso, no una preferencia a confirmar).
    // Sección 5 (Primer ingreso — configuración guiada). Se guarda una
    // sola vez y no se vuelve a mostrar el asistente salvo reinicio
    // autorizado. capitalDeclarado queda null si el operador no registró
    // más que el mínimo — así el Libro sigue derivando capitalInicial del
    // motor como siempre, sin un valor redundante que pueda desalinearse.
    getConfiguracionInicial() {
      const raw = localStorage.getItem('m11ConfiguracionInicial');
      return raw ? JSON.parse(raw) : null;
    },
    guardarConfiguracionInicial({ base, capitalDeclarado, pais, casaApuestas, torneo }) {
      localStorage.setItem('m11ConfiguracionInicial', JSON.stringify({
        base, capitalDeclarado: capitalDeclarado || null, pais: pais || null,
        casaApuestas: casaApuestas || null, torneo: torneo || 'Liga demostrativa',
        fecha: new Date().toISOString()
      }));
    },
    getCapitalInicialDeclarado() {
      const c = M11.Store.getConfiguracionInicial();
      return c && c.capitalDeclarado ? c.capitalDeclarado : null;
    },
    // Reinicio autorizado del asistente de bienvenida (Configuración ->
    // Datos de demostración). No toca historial ni estrategias por sí
    // solo — eso lo hace reiniciarTorneoDemo(), que el operador dispara
    // aparte con su propia confirmación.
    reiniciarConfiguracionInicial() { localStorage.removeItem('m11ConfiguracionInicial'); },

    getCentroPruebas() { return localStorage.getItem('m11CentroPruebas') === 'on'; },
    setCentroPruebas(on) { localStorage.setItem('m11CentroPruebas', on ? 'on' : 'off'); },

    // Sección 14 (Salud de la operación): el operador puede decidir dar
    // por finalizada la operación (por ejemplo, tras asegurar utilidades
    // en un objetivo alcanzado). Es una decisión explícita del operador,
    // no algo que el sistema infiera — por eso queda persistida aparte y
    // nunca se activa sola.
    getOperacionFinalizadaPorOperador() { return localStorage.getItem('m11OperacionFinalizada') === 'on'; },
    finalizarOperacionPorOperador() { localStorage.setItem('m11OperacionFinalizada', 'on'); },
    reanudarOperacion() { localStorage.removeItem('m11OperacionFinalizada'); },

    // Estado de presentación del panel (independiente de si está
    // activado): minimizado a barra, oculto por completo (pero sigue
    // activado), y la posición si el operador lo arrastró.
    getCentroPruebasMinimizado() { return localStorage.getItem('m11CentroPruebasMin') === 'on'; },
    setCentroPruebasMinimizado(on) { localStorage.setItem('m11CentroPruebasMin', on ? 'on' : 'off'); },
    getCentroPruebasOculto() { return localStorage.getItem('m11CentroPruebasOculto') === 'on'; },
    setCentroPruebasOculto(on) { localStorage.setItem('m11CentroPruebasOculto', on ? 'on' : 'off'); },
    getCentroPruebasPosicion() {
      try { return JSON.parse(localStorage.getItem('m11CentroPruebasPos')); }
      catch (e) { return null; }
    },
    setCentroPruebasPosicion(pos) { localStorage.setItem('m11CentroPruebasPos', JSON.stringify(pos)); },

    // Ayuda del Centro de Pruebas M11 (Sprint 007): se muestra cada vez
    // que se activa, salvo que el operador haya marcado "No volver a
    // mostrar este mensaje" — nunca cambia el comportamiento del panel,
    // solo evita confusión entre modo demostración y uso normal.
    getCentroPruebasAyudaOcultar() { return localStorage.getItem('m11CentroPruebasAyudaOcultar') === 'on'; },
    setCentroPruebasAyudaOcultar(on) { localStorage.setItem('m11CentroPruebasAyudaOcultar', on ? 'on' : 'off'); }
  };

  // ---- Partido actual: el primer 'programado' del calendario -----------
  // Se mantiene estable durante todo el ciclo EST-02..EST-06 porque su
  // estado no cambia a 'finalizado'/'cancelado'/'suspendido' hasta que
  // se registra el resultado en EST-06.
  M11.getPartidoActual = function () {
    return M11.Calendario.proximoPartido();
  };

  // Estrategias que aplican a este partido por la regla de paridad,
  // SIN importar si están bloqueadas. Es la única función que decide
  // paridad (General siempre; Pares en cronológico par; Impares en
  // impar) — de aquí se derivan todas las demás.
  M11.getEstrategiasPorParidad = function () {
    const p = M11.getPartidoActual();
    if (!p) return ['general'];
    return M11.Engine.estrategiasParticipantes(p.numeroCronologico);
  };

  // Estrategias realmente operables para este partido: las que aplican
  // por paridad Y no están bloqueadas por haber cerrado su secuencia en
  // nivel 11. Esta es la lista que debe usarse para TODO lo que mueve
  // dinero o niveles: mostrar la recomendación, guardar la apuesta,
  // registrar el resultado, actualizar niveles y capital, e historial.
  // Nunca se recalcula distinto en cada pantalla — todas llaman aquí.
  M11.getEstrategiasParticipantesActual = function () {
    const porParidad = M11.getEstrategiasPorParidad();
    const est = M11.Store.getEstrategias();
    return porParidad.filter(nombre => !est[nombre].bloqueada);
  };

  // ---- Estado calculado por tiempo (modo 'auto') ------------------------
  M11.calcularEstadoPorTiempo = function () {
    const p = M11.getPartidoActual();
    if (!p) return M11.ESTADOS.LISTO;
    const minsLeft = (new Date(`${p.fecha}T${p.hora}:00`).getTime() - Date.now()) / 60000;
    if (minsLeft > M11.Store.getUmbralProximoMin()) return M11.ESTADOS.LISTO;
    if (minsLeft > M11.Store.getUmbralApostarMin()) return M11.ESTADOS.PROXIMO;
    return M11.ESTADOS.APOSTAR;
  };

  M11.getEstadoActivo = function () {
    return store.modo === 'auto' ? M11.calcularEstadoPorTiempo() : store.estado;
  };

  // ---- Transiciones ------------------------------------------------------
  M11.Transiciones = {
    irACasaDeApuestas() {
      M11.Store.setModo('flujo');
      M11.Store.setEstadoManual(M11.ESTADOS.ESPERANDO_CONFIRMACION);
    },

    // datos: { montoApostado, cuota, casaDeApuestas }
    // El usuario confirma UNA apuesta real (un solo monto, una sola
    // cuota — así se apuesta de verdad en una casa de apuestas). Cada
    // estrategia participante se compromete igual por su propio monto
    // recomendado (montoPorNivel de su nivel actual: eso es lo que
    // prescribe el modelo), usando la cuota real confirmada — la misma
    // para todas porque es la misma apuesta. "montoApostado" queda
    // guardado como el registro real de lo apostado, aunque difiera del
    // recomendado.
    // datos: { montoApostado, cuota, casaDeApuestas }
    // El usuario confirma UNA apuesta real (un solo monto, una sola
    // cuota — así se apuesta de verdad en una casa de apuestas). El
    // monto RECOMENDADO por el modelo se calcula para mostrarlo y para
    // auditoría, pero el capital que se compromete de verdad es el que
    // el operador escribió — nunca el recomendado, aunque difieran.
    // Como el formulario pide un solo total para varias estrategias
    // independientes, ese total real se reparte proporcionalmente al
    // peso que cada una tenía en la recomendación (no se inventa otra
    // regla de reparto; solo se escala la misma distribución del modelo
    // al monto que realmente se apostó).
    confirmarApostada(datos) {
      const p = M11.getPartidoActual();
      const activas = M11.getEstrategiasParticipantesActual();
      const estAntes = M11.Store.getEstrategias();
      // Instantánea "antes" para el Libro de Operaciones: se guarda en el
      // momento real, nunca se reconstruye después con datos actuales.
      const snapshotAntes = {};
      let capitalTotalAntes = 0;
      ['general', 'pares', 'impares'].forEach(n => {
        snapshotAntes[n] = { nivelAntes: estAntes[n].nivel, saldoAntes: estAntes[n].disponible, bloqueadaAntes: !!estAntes[n].bloqueada };
        capitalTotalAntes += estAntes[n].disponible;
      });

      const recomendadoPorEstrategia = {};
      let montoRecomendadoTotal = 0;
      activas.forEach(nombre => {
        const recomendado = M11.Engine.montoPorNivel(estAntes[nombre].nivel);
        recomendadoPorEstrategia[nombre] = recomendado;
        montoRecomendadoTotal += recomendado;
      });

      // Monto real a comprometer: el confirmado por el operador. Si no
      // escribió un número válido, se usa el recomendado como única
      // alternativa razonable (nunca se inventa otra cifra distinta).
      const montoRealTotal = (typeof datos.montoApostado === 'number' && !Number.isNaN(datos.montoApostado) && datos.montoApostado >= 0)
        ? datos.montoApostado
        : montoRecomendadoTotal;

      activas.forEach(nombre => {
        const peso = montoRecomendadoTotal > 0 ? recomendadoPorEstrategia[nombre] / montoRecomendadoTotal : 1 / activas.length;
        const montoReal = Math.round(montoRealTotal * peso);
        M11.Store.setEstrategia(nombre, M11.Engine.comprometer(estAntes[nombre], montoReal));
      });

      M11.Store.setDecision({
        id: 'op-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
        partidoId: p ? p.id : null,
        montoRecomendado: montoRecomendadoTotal,
        montoApostado: montoRealTotal,
        cuota: typeof datos.cuota === 'number' ? datos.cuota : null,
        casaApuestas: datos.casaDeApuestas || null,
        estrategias: activas,
        estado: 'PENDIENTE_RESULTADO',
        fechaRegistroApuesta: new Date().toISOString(),
        resultado: null,
        capitalTotalAntes,
        snapshotAntes
      });
      M11.Store.setModo('flujo');
      M11.Store.setEstadoManual(M11.ESTADOS.ESPERANDO_RESULTADO);
    },

    // "No apostada" cierra la decisión de este partido (no vuelve al
    // motor automático, que podría recomendar de nuevo la misma
    // apuesta). No compromete ni modifica ninguna estrategia: sin monto,
    // sin cuota.
    declararNoApostada() {
      const p = M11.getPartidoActual();
      const estAntes = M11.Store.getEstrategias();
      const snapshotAntes = {};
      let capitalTotalAntes = 0;
      ['general', 'pares', 'impares'].forEach(n => {
        snapshotAntes[n] = { nivelAntes: estAntes[n].nivel, saldoAntes: estAntes[n].disponible, bloqueadaAntes: !!estAntes[n].bloqueada };
        capitalTotalAntes += estAntes[n].disponible;
      });
      M11.Store.setDecision({
        id: 'op-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
        partidoId: p ? p.id : null,
        montoRecomendado: null,
        montoApostado: null,
        cuota: null,
        casaApuestas: null,
        estrategias: M11.getEstrategiasParticipantesActual(),
        estado: 'NO_APOSTADA',
        fechaRegistroApuesta: new Date().toISOString(),
        resultado: null,
        capitalTotalAntes,
        snapshotAntes
      });
      M11.Store.setModo('flujo');
      M11.Store.setEstadoManual(M11.ESTADOS.ESPERANDO_RESULTADO);
    },

    // Abre EST-06 (muestra el selector de resultado) sin resolver
    // todavía ninguna estrategia. La resolución real ocurre en
    // registrarResultado, cuando el usuario elige el resultado.
    abrirCierre() {
      M11.Store.setModo('flujo');
      M11.Store.setEstadoManual(M11.ESTADOS.FINALIZADO);
    },

    // resultado: 'empate' | 'no_empate' | 'cancelado' | 'suspendido'.
    // Devuelve el detalle contable por estrategia para mostrarlo y
    // auditarlo. Si no hubo apuesta pendiente para este partido, no
    // toca ninguna estrategia — nunca inventa un compromiso que no
    // existió. También construye y guarda el registro completo del
    // Libro de Operaciones M11 (única fuente de verdad por partido).
    registrarResultado(resultado) {
      const op = M11.Store.getDecision();
      const p = M11.getPartidoActual();
      const detallePorEstrategia = {};

      const huboApuestaVálida = op && op.estado === 'PENDIENTE_RESULTADO' && op.partidoId === (p ? p.id : null);
      if (huboApuestaVálida) {
        op.estrategias.forEach(nombre => {
          const actual = M11.Store.getEstrategias()[nombre];
          let r;
          if (resultado === 'empate') {
            r = M11.Engine.resolver(actual, true, op.cuota);
          } else if (resultado === 'no_empate') {
            r = M11.Engine.resolver(actual, false, null);
          } else {
            r = M11.Engine.liberarSinCambios(actual); // cancelado o suspendido
          }
          detallePorEstrategia[nombre] = r.detalle;
          M11.Store.setEstrategia(nombre, r.estado);
        });
      }

      if (p) {
        const estadoPartido = (resultado === 'empate' || resultado === 'no_empate') ? 'finalizado' : resultado;
        M11.Calendario.marcarEstado(p.id, estadoPartido);
      }

      if (op) {
        op.resultado = resultado;
        op.estado = 'RESUELTO';
        M11.Store.setDecision(op);
      }

      // --- Libro de Operaciones M11: registro único por partido -----------
      if (M11.Libro && op) {
        const estFinal = M11.Store.getEstrategias();
        const capitalTotalDespues = estFinal.general.disponible + estFinal.pares.disponible + estFinal.impares.disponible;
        const tipoOriginal = (op.montoApostado === null) ? 'no_apostada' : 'apostada';
        let totalApostado = 0, retornoTotal = 0, gananciaNetaTotal = 0;
        const estrategiasRegistro = {};
        ['general', 'pares', 'impares'].forEach(nombre => {
          const snap = (op.snapshotAntes && op.snapshotAntes[nombre]) || null;
          const participa = huboApuestaVálida && op.estrategias.includes(nombre);
          const d = detallePorEstrategia[nombre] || null;
          if (d) { totalApostado += d.montoApostado; retornoTotal += d.retorno; gananciaNetaTotal += d.gananciaNeta; }
          estrategiasRegistro[nombre] = {
            participa,
            nivelAntes: snap ? snap.nivelAntes : null,
            bloqueadaAntes: snap ? snap.bloqueadaAntes : null,
            montoRecomendado: (participa && snap) ? M11.Engine.montoPorNivel(snap.nivelAntes) : null,
            montoApostado: d ? d.montoApostado : null,
            cuota: d ? d.cuota : null,
            retorno: d ? d.retorno : null,
            gananciaNeta: d ? d.gananciaNeta : null,
            nivelDespues: d ? d.nivelNuevo : (snap ? snap.nivelAntes : null),
            saldoAntes: snap ? snap.saldoAntes : null,
            saldoDespues: d ? d.saldoDespues : (snap ? snap.saldoAntes : null),
            secuenciaFinalizada: d ? !!d.secuenciaFinalizada : false
          };
        });
        M11.Libro.registrarPartido({
          partido: p,
          tipoOriginal,
          resultado,
          casaApuestas: op.casaApuestas,
          cuotaConfirmada: op.cuota,
          montoApostadoConfirmado: op.montoApostado,
          capitalTotalAntes: (typeof op.capitalTotalAntes === 'number') ? op.capitalTotalAntes : null,
          capitalTotalDespues,
          totalApostado,
          retornoTotal,
          gananciaNetaTotal,
          estrategias: estrategiasRegistro,
          fechaRegistro: op.fechaRegistroApuesta || new Date().toISOString()
        });
      }

      M11.Store.setModo('flujo');
      M11.Store.setEstadoManual(M11.ESTADOS.FINALIZADO);
      return { detallePorEstrategia, huboApuestaVálida };
    },

    continuarDespuesDeFinalizado() {
      M11.Store.limpiarDecision();
      if (!M11.Calendario.proximoPartido()) {
        M11.Calendario.reprogramarSemilla(M11.CONFIG.DEFAULT_ADELANTO_MIN);
      }
      M11.Store.setModo('auto');
    },

    // Modo de demostración: usa el MISMO mecanismo que las
    // transiciones normales (no un sistema aparte), así que después
    // de saltar a un estado el flujo puede seguir con los botones
    // normales sin quedar "atascado" en el estado fijado.
    irAEstadoDemo(destino) {
      if (destino === 'automatico') { M11.Store.setModo('auto'); return; }
      M11.Store.setModo('flujo');
      M11.Store.setEstadoManual(destino);
    },

    // Reinicia toda la demostración: estrategias a su punto de partida,
    // calendario al único partido de ejemplo, decisión y modo limpios.
    reiniciarDemostracion() {
      M11.Store.limpiarDecision();
      M11.Store.reiniciarEstrategias();
      M11.Calendario.reiniciar();
      M11.Store.setModo('auto');
    },

    // "Iniciar una nueva secuencia" del diálogo de cierre en nivel 11:
    // reinicia ÚNICAMENTE la estrategia indicada (nivel 1, presupuesto
    // completo, desbloqueada). Las demás quedan exactamente igual — esta
    // decisión es del operador, el sistema nunca la toma solo.
    reiniciarSecuencia(nombre) {
      M11.Store.setEstrategia(nombre, M11.Engine.reiniciarSecuencia());
    },

    // Centro de Pruebas M11 — "Reiniciar torneo demo": reinicio completo
    // y más agresivo que "Reiniciar demostración" (esa vuelve a la
    // semilla 8/6/1 y conserva el historial; esta vuelve las tres
    // estrategias a Nivel 1 con presupuesto completo y SÍ borra el
    // historial), pensado para poder repetir pruebas de punta a punta
    // muchas veces seguidas.
    reiniciarTorneoDemo() {
      M11.Store.limpiarDecision();
      ['general', 'pares', 'impares'].forEach(nombre => M11.Store.setEstrategia(nombre, M11.Engine.nuevoEstadoEstrategia()));
      M11.Calendario.reiniciar();
      M11.Audit.limpiar();
      if (M11.Libro) M11.Libro.reiniciar();
      if (M11.Evaluacion) M11.Evaluacion.reiniciar();
      M11.Store.setModo('auto');
    },

    // Centro de Pruebas M11 — "Siguiente estado": avanza manualmente
    // EST-01→02→03→04→05→06. Al pasar de EST-04, confirma automáticamente
    // con los valores recomendados (para poder probar decenas de veces
    // sin llenar el formulario cada vez); al pasar de EST-05, abre el
    // cierre. No hace nada si ya está en EST-06 (para eso está "Siguiente
    // partido").
    centroPruebasSiguienteEstado() {
      const E = M11.ESTADOS;
      const orden = [E.LISTO, E.PROXIMO, E.APOSTAR, E.ESPERANDO_CONFIRMACION, E.ESPERANDO_RESULTADO, E.FINALIZADO];
      const actual = M11.getEstadoActivo();
      const idx = orden.indexOf(actual);
      if (idx === -1 || idx >= orden.length - 1) return;
      if (actual === E.ESPERANDO_CONFIRMACION) {
        const p = M11.getPartidoActual();
        const activas = M11.getEstrategiasParticipantesActual();
        const est = M11.Store.getEstrategias();
        const montoRecomendado = activas.reduce((s, n) => s + M11.Engine.montoPorNivel(est[n].nivel), 0);
        const cuota = (p && p.cuotaReferencia) ? p.cuotaReferencia : 2;
        M11.Transiciones.confirmarApostada({ montoApostado: montoRecomendado, cuota, casaDeApuestas: null });
        return;
      }
      if (actual === E.ESPERANDO_RESULTADO) { M11.Transiciones.abrirCierre(); return; }
      M11.Store.setModo('flujo');
      M11.Store.setEstadoManual(orden[idx + 1]);
    },

    // Centro de Pruebas M11 — "Siguiente partido": cierra el partido
    // actual y selecciona el siguiente por orden cronológico. Se guía por
    // el estado de la propia decisión (no por comparar contra "el próximo
    // partido", que ya puede estar en null justo después de cerrar el
    // anterior): si hay una decisión sin resolver, se cierra como
    // cancelada; si no hay ninguna, se registra como "No apostada" +
    // "Cancelado" para que el partido saltado también quede en el Libro
    // de Operaciones. Si ya se resolvió desde el panel (Empate/No
    // empate/Cancelado), no se toca de nuevo — ya quedó registrado.
    centroPruebasSiguientePartido() {
      const op = M11.Store.getDecision();
      if (op && op.estado !== 'RESUELTO') {
        M11.Transiciones.registrarResultado('cancelado');
      } else if (!op && M11.getPartidoActual()) {
        M11.Transiciones.declararNoApostada();
        M11.Transiciones.registrarResultado('cancelado');
      }
      M11.Store.limpiarDecision();
      if (!M11.Calendario.proximoPartido()) {
        M11.Calendario.reprogramarSemilla(1);
      }
      M11.Store.setModo('auto');
    }
  };

})(window.M11);
