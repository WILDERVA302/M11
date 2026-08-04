/* =========================================================
   M11 · libro.js — Generador Automático de Plantillas M11
   -----------------------------------------------------------
   "Libro de Operaciones M11": una única estructura por partido
   (sección 14 del encargo), en vez de eventos sueltos. Cada partido
   se registra UNA sola vez, en el momento real de la operación
   (dentro de M11.Transiciones.registrarResultado, en state.js) y
   nunca se reconstruye ni se recalcula después con datos actuales.

   Este módulo NO decide reglas del Modelo M11 — solo registra,
   agrega y explica en palabras lo que el motor (m11-engine.js) ya
   calculó. No depende del DOM.
   ========================================================= */
window.M11 = window.M11 || {};

(function (M11) {
  'use strict';

  const LS_KEY = 'm11Libro';
  const LS_CONTADOR = 'm11LibroContador';
  const LS_MIGRADO = 'm11LibroMigrado';
  const LS_MIGRACION_ERROR = 'm11LibroMigracionError';
  const NOMBRE = { general: 'General', pares: 'Pares', impares: 'Impares' };

  function cargar() {
    try { return JSON.parse(localStorage.getItem(LS_KEY) || '[]'); }
    catch (e) { return []; }
  }
  let registros = cargar();
  function persistir() { localStorage.setItem(LS_KEY, JSON.stringify(registros)); }

  function siguienteNumero() {
    const actual = Number(localStorage.getItem(LS_CONTADOR) || '0') + 1;
    localStorage.setItem(LS_CONTADOR, String(actual));
    return actual;
  }

  function fmt(n) {
    if (n === null || n === undefined) return 'Dato no disponible en esta versión del registro.';
    return '$' + Math.round(n).toLocaleString('es-CO');
  }

  // ---- Frase operativa (sección 6) ---------------------------------------
  function fraseEstrategia(nombre, e, contexto) {
    const N = NOMBRE[nombre];
    if (contexto.tipoOriginal === 'descartado_simultaneidad') {
      return `Este partido fue descartado por simultaneidad: el operador eligió otro partido dentro de los 120 minutos para la secuencia. La estrategia ${N} no participa.`;
    }
    if (contexto.tipoOriginal === 'no_apostada') {
      return 'La apuesta no fue realizada. El partido queda registrado, pero no modifica niveles ni capital.';
    }
    if (contexto.resultado === 'cancelado' || contexto.resultado === 'suspendido') {
      return 'El partido fue cancelado. Los niveles y los capitales permanecen sin cambios.';
    }
    if (!e.participa) {
      if (e.bloqueadaAntes) return `La estrategia ${N} está bloqueada por Nivel 11 y no participa hasta que se inicie una nueva secuencia.`;
      const explicitaParidad = nombre === 'pares'
        ? 'porque este corresponde a un partido cronológico impar'
        : (nombre === 'impares' ? 'porque este corresponde a un partido cronológico par' : '');
      return `La estrategia ${N} no participa en este partido${explicitaParidad ? ' ' + explicitaParidad : ''}.`;
    }
    if (e.montoApostado === null) return `La estrategia ${N}: dato no disponible en esta versión del registro.`;
    if (e.secuenciaFinalizada) return `La estrategia ${N} perdió la apuesta del Nivel 11 y su secuencia ha finalizado.`;
    if (e.gananciaNeta !== null && e.gananciaNeta >= 0 && e.retorno) {
      return `La estrategia ${N} obtuvo empate, recibió un retorno de ${fmt(e.retorno)} y reinicia en el Nivel 1.`;
    }
    if (e.nivelAntes !== null && e.nivelDespues !== null) {
      return `La estrategia ${N} no obtuvo empate y pasa del Nivel ${e.nivelAntes} al Nivel ${e.nivelDespues}.`;
    }
    return `La estrategia ${N}: dato no disponible en esta versión del registro.`;
  }

  // Estado legible para la columna "estado después" (sección 5)
  function estadoDespues(e, contexto) {
    if (contexto.tipoOriginal === 'descartado_simultaneidad') return 'no_participa';
    if (contexto.tipoOriginal === 'no_apostada' || contexto.resultado === 'cancelado' || contexto.resultado === 'suspendido') return 'continua';
    if (!e.participa) return e.bloqueadaAntes ? 'bloqueada' : 'no_participa';
    if (e.secuenciaFinalizada) return 'secuencia_finalizada';
    if (e.gananciaNeta !== null && e.gananciaNeta >= 0 && e.retorno) return 'reinicia_nivel_1';
    if (e.nivelDespues !== null && e.nivelAntes !== null && e.nivelDespues > e.nivelAntes) return 'pasa_siguiente_nivel';
    return 'continua';
  }

  // ---- Validación (sección 15) --------------------------------------------
  // Comprueba, para cada estrategia con datos completos, que
  // saldoAntes − montoApostado + retorno = saldoDespues. No valida lo
  // que no está disponible (nunca inventa ni asume).
  function validar(registro) {
    const motivos = [];
    Object.keys(registro.estrategias).forEach(nombre => {
      const e = registro.estrategias[nombre];
      if (!e.participa) return;
      if (e.saldoAntes === null || e.saldoDespues === null || e.montoApostado === null || e.retorno === null) return;
      const esperado = e.saldoAntes - e.montoApostado + e.retorno;
      if (Math.abs(esperado - e.saldoDespues) > 1) {
        motivos.push(`${NOMBRE[nombre]}: saldo esperado ${fmt(esperado)}, registrado ${fmt(e.saldoDespues)}.`);
      }
    });
    if (registro.totalApostado !== null && registro.capitalTotalAntes !== null && registro.capitalTotalDespues !== null && registro.retornoTotal !== null) {
      const esperado = registro.capitalTotalAntes - registro.totalApostado + registro.retornoTotal;
      if (Math.abs(esperado - registro.capitalTotalDespues) > 1) {
        motivos.push(`Capital total: esperado ${fmt(esperado)}, registrado ${fmt(registro.capitalTotalDespues)}.`);
      }
    }
    return motivos;
  }

  // ---- Registrar un partido nuevo (llamado desde state.js) ---------------
  // datos: { partido, tipoOriginal, resultado, casaApuestas, cuotaConfirmada,
  //          montoApostadoConfirmado, capitalTotalAntes, capitalTotalDespues,
  //          totalApostado, retornoTotal, gananciaNetaTotal, estrategias,
  //          fechaRegistro }
  function registrarPartido(datos) {
    const p = datos.partido || {};
    const registro = {
      numero: siguienteNumero(),
      cronologico: (typeof p.numeroCronologico === 'number') ? p.numeroCronologico : null,
      fechaHora: datos.fechaRegistro || new Date().toISOString(),
      torneo: p.torneo || null,
      equipoLocal: p.equipoLocal || null,
      equipoVisitante: p.equipoVisitante || null,
      tipoOriginal: datos.tipoOriginal,
      resultado: datos.resultado,
      cuotaConfirmada: datos.cuotaConfirmada,
      casaApuestas: datos.casaApuestas || null,
      montoApostadoConfirmado: datos.montoApostadoConfirmado,
      capitalTotalAntes: datos.capitalTotalAntes,
      totalApostado: datos.totalApostado,
      retornoTotal: datos.retornoTotal,
      gananciaNetaTotal: datos.gananciaNetaTotal,
      capitalTotalDespues: datos.capitalTotalDespues,
      estrategias: {},
      revisionRequerida: false,
      motivoRevision: null,
      origen: 'nuevo'
    };
    ['general', 'pares', 'impares'].forEach(nombre => {
      const e = datos.estrategias[nombre];
      registro.estrategias[nombre] = {
        ...e,
        estadoDespues: estadoDespues(e, { tipoOriginal: datos.tipoOriginal, resultado: datos.resultado }),
        explicacion: fraseEstrategia(nombre, e, { tipoOriginal: datos.tipoOriginal, resultado: datos.resultado })
      };
    });
    const motivos = validar(registro);
    if (motivos.length) { registro.revisionRequerida = true; registro.motivoRevision = motivos.join(' '); }
    registros.push(registro);
    persistir();
    if (M11.Evaluacion) M11.Evaluacion.verificarYRegistrar();
    return registro;
  }

  // Registra en el Libro un partido descartado por simultaneidad (Sprint
  // 006, sección 2): el operador eligió otro partido dentro de la misma
  // ventana de 120 minutos. Conserva su propio número de partido y su
  // trazabilidad completa — nunca desaparece del Libro, solo queda
  // marcado con este tipo y sin ninguna estrategia participando.
  function registrarDescartadoPorSimultaneidad(partido) {
    const registro = {
      numero: siguienteNumero(),
      cronologico: (typeof partido.numeroCronologico === 'number') ? partido.numeroCronologico : null,
      fechaHora: new Date().toISOString(),
      torneo: partido.torneo || null,
      equipoLocal: partido.equipoLocal || null,
      equipoVisitante: partido.equipoVisitante || null,
      tipoOriginal: 'descartado_simultaneidad',
      resultado: null,
      cuotaConfirmada: null,
      casaApuestas: null,
      montoApostadoConfirmado: null,
      capitalTotalAntes: null,
      totalApostado: null,
      retornoTotal: null,
      gananciaNetaTotal: null,
      capitalTotalDespues: null,
      estrategias: {},
      revisionRequerida: false,
      motivoRevision: null,
      origen: 'nuevo'
    };
    const contexto = { tipoOriginal: 'descartado_simultaneidad', resultado: null };
    ['general', 'pares', 'impares'].forEach(nombre => {
      const e = {
        participa: false, nivelAntes: null, bloqueadaAntes: null, montoRecomendado: null,
        montoApostado: null, cuota: null, retorno: null, gananciaNeta: null, nivelDespues: null,
        saldoAntes: null, saldoDespues: null, secuenciaFinalizada: false
      };
      registro.estrategias[nombre] = {
        ...e,
        estadoDespues: estadoDespues(e, contexto),
        explicacion: fraseEstrategia(nombre, e, contexto)
      };
    });
    registros.push(registro);
    persistir();
    if (M11.Evaluacion) M11.Evaluacion.verificarYRegistrar();
    return registro;
  }

  // ---- Migración desde el historial antiguo (sección 13) ------------------
  // Se ejecuta una sola vez (marcada con LS_MIGRADO). Lee M11.Audit (formato
  // anterior) y construye un registro por cada entrada 'resultado' o
  // 'no_apostada' que todavía no tenga su lugar en el Libro. Nunca inventa
  // cifras: lo que no está disponible en el formato anterior queda marcado
  // explícitamente como "Dato no disponible en esta versión del registro."
  function migrarDesdeHistorialAntiguo() {
    if (localStorage.getItem(LS_MIGRADO) === 'done') return { yaEstaba: true };
    if (!M11.Audit) { return { error: 'M11.Audit no disponible todavía; se reintentará en la próxima apertura.' }; }

    let antiguos;
    try {
      antiguos = M11.Audit.listar().slice().reverse(); // más viejo primero
    } catch (err) {
      localStorage.setItem(LS_MIGRACION_ERROR, 'No se pudo leer el historial antiguo: ' + err.message);
      return { error: err.message };
    }

    // Desde aquí, cualquier entrada corrupta (incluida una que ni siquiera
    // sea un objeto válido) debe frenar TODA la migración sin marcarla
    // completada — nunca un resultado parcial. Por eso el filtro y la
    // construcción quedan bajo el mismo try/catch.
    const nuevosRegistros = [];
    let migrablesCount = 0;
    let numeroBase = Number(localStorage.getItem(LS_CONTADOR) || '0');
    try {
      const migrables = antiguos.filter(x => x && (x.tipo === 'resultado' || x.tipo === 'no_apostada'));
      migrablesCount = migrables.length;
      migrables.forEach(x => {
        numeroBase += 1;
        nuevosRegistros.push(construirRegistroMigrado(x, numeroBase));
      });
    } catch (err) {
      // No se marca como completada: el historial antiguo queda intacto
      // (nunca se tocó) y se podrá reintentar en la siguiente apertura.
      localStorage.setItem(LS_MIGRACION_ERROR, 'Migración interrumpida al procesar un registro: ' + err.message);
      return { error: err.message };
    }

    if (!migrablesCount) {
      // Nada pendiente de migrar (instalación nueva, o ya no queda
      // historial antiguo sin procesar): se puede marcar como terminado.
      localStorage.setItem(LS_MIGRADO, 'done');
      localStorage.removeItem(LS_MIGRACION_ERROR);
      return { migrados: 0 };
    }

    if (nuevosRegistros.length !== migrablesCount) {
      localStorage.setItem(LS_MIGRACION_ERROR, `Verificación fallida: se esperaban ${migrablesCount} registros y se construyeron ${nuevosRegistros.length}.`);
      return { error: 'verificación de cantidad fallida' };
    }

    // Verificado: recién ahora se escribe de forma atómica y se marca.
    registros = registros.concat(nuevosRegistros);
    localStorage.setItem(LS_CONTADOR, String(numeroBase));
    persistir();
    localStorage.setItem(LS_MIGRADO, 'done');
    localStorage.removeItem(LS_MIGRACION_ERROR);
    return { migrados: nuevosRegistros.length };
  }

  // Construye (sin escribir nada) el registro migrado de UNA entrada
  // antigua. Separado de migrarDesdeHistorialAntiguo para poder rodear
  // todo el lote con un único try/catch y no marcar nada como terminado
  // si alguno falla.
  function construirRegistroMigrado(x, numero) {
    const partes = (x.match || '').split(' vs ');
    const equipoLocal = partes[0] || null;
    const equipoVisitante = partes[1] || null;

    const registro = {
      numero,
      cronologico: null,
      fechaHora: x.date || null,
      torneo: null,
      equipoLocal,
      equipoVisitante,
      tipoOriginal: x.tipo === 'no_apostada' ? 'no_apostada' : (x.huboApuestaVálida ? 'apostada' : 'no_apostada'),
      resultado: x.tipo === 'resultado' ? x.resultado : null,
      cuotaConfirmada: null,
      casaApuestas: null,
      montoApostadoConfirmado: null,
      capitalTotalAntes: null,
      totalApostado: null,
      retornoTotal: null,
      gananciaNetaTotal: null,
      capitalTotalDespues: null,
      estrategias: {},
      revisionRequerida: false,
      motivoRevision: null,
      origen: 'migrado'
    };

    const detalle = (x.tipo === 'resultado' && x.detalle) ? x.detalle : {};
    let totalApostado = 0, retornoTotal = 0, gananciaNetaTotal = 0, hayTotales = false;
    ['general', 'pares', 'impares'].forEach(nombre => {
      const d = detalle[nombre] || null;
      const participa = !!d;
      let saldoAntes = null;
      if (d && typeof d.saldoDespues === 'number' && typeof d.retorno === 'number' && typeof d.montoApostado === 'number') {
        // Misma fórmula de auditoría (sección 11), aplicada hacia atrás
        // con los valores que sí quedaron guardados en su momento —
        // no es una cifra inventada, es la que exige esa fórmula.
        saldoAntes = d.saldoDespues - d.retorno + d.montoApostado;
      }
      const e = {
        participa,
        nivelAntes: d ? d.nivelAnterior : null,
        bloqueadaAntes: null,
        montoRecomendado: null,
        montoApostado: d ? d.montoApostado : null,
        cuota: d ? d.cuota : null,
        retorno: d ? d.retorno : null,
        gananciaNeta: d ? d.gananciaNeta : null,
        nivelDespues: d ? d.nivelNuevo : null,
        saldoAntes,
        saldoDespues: d ? d.saldoDespues : null,
        secuenciaFinalizada: d ? !!d.secuenciaFinalizada : false
      };
      if (d) { totalApostado += d.montoApostado; retornoTotal += d.retorno; gananciaNetaTotal += d.gananciaNeta; hayTotales = true; }
      registro.estrategias[nombre] = {
        ...e,
        estadoDespues: estadoDespues(e, { tipoOriginal: registro.tipoOriginal, resultado: registro.resultado }),
        explicacion: fraseEstrategia(nombre, e, { tipoOriginal: registro.tipoOriginal, resultado: registro.resultado })
      };
    });
    if (hayTotales) {
      registro.totalApostado = totalApostado;
      registro.retornoTotal = retornoTotal;
      registro.gananciaNetaTotal = gananciaNetaTotal;
    }
    return registro;
  }

  // ---- Resumen general (sección 9) ----------------------------------------
  function resumenGeneral() {
    const todos = registros;
    const apostados = todos.filter(r => r.tipoOriginal === 'apostada').length;
    const noApostados = todos.filter(r => r.tipoOriginal === 'no_apostada').length;
    const empates = todos.filter(r => r.resultado === 'empate').length;
    const noEmpates = todos.filter(r => r.resultado === 'no_empate').length;
    const cancelados = todos.filter(r => r.resultado === 'cancelado' || r.resultado === 'suspendido').length;

    const est = M11.Store ? M11.Store.getEstrategias() : null;
    const capitalInicial = M11.Store && M11.Store.getCapitalInicialDeclarado()
      ? M11.Store.getCapitalInicialDeclarado()
      : (M11.Engine ? M11.Engine.presupuestoCompleto() * 3 : null);
    const capitalDisponible = est ? est.general.disponible + est.pares.disponible + est.impares.disponible : null;
    const capitalComprometido = est ? est.general.comprometido + est.pares.comprometido + est.impares.comprometido : null;

    // Ganancia/pérdida acumulada: una sola fórmula, sin duplicar retornos
    // ni contar transferencias internas — suma de gananciaNetaTotal de
    // cada partido que sí tiene ese dato (los migrados sin datos suficientes
    // no se cuentan, para no inventar).
    let gananciaAcumulada = 0, totalApostadoAcum = 0, totalRetornadoAcum = 0, hayDatosGanancia = false;
    todos.forEach(r => {
      if (typeof r.gananciaNetaTotal === 'number') { gananciaAcumulada += r.gananciaNetaTotal; hayDatosGanancia = true; }
      if (typeof r.totalApostado === 'number') totalApostadoAcum += r.totalApostado;
      if (typeof r.retornoTotal === 'number') totalRetornadoAcum += r.retornoTotal;
    });

    const primerRegistro = todos.find(r => r.torneo) || todos[0] || null;

    return {
      torneo: primerRegistro ? primerRegistro.torneo : null,
      fechaInicio: todos.length ? todos[0].fechaHora : null,
      totalPartidos: todos.length,
      apostados, noApostados, empates, noEmpates, cancelados,
      capitalInicial, capitalDisponible, capitalComprometido,
      totalApostadoAcum, totalRetornadoAcum,
      gananciaAcumulada: hayDatosGanancia ? gananciaAcumulada : null,
      saldoGeneral: est ? est.general.disponible : null,
      saldoPares: est ? est.pares.disponible : null,
      saldoImpares: est ? est.impares.disponible : null,
      nivelGeneral: est ? est.general.nivel : null,
      nivelPares: est ? est.pares.nivel : null,
      nivelImpares: est ? est.impares.nivel : null,
      estrategiasActivas: est ? ['general', 'pares', 'impares'].filter(n => !est[n].bloqueada).map(n => NOMBRE[n]) : [],
      estrategiasFinalizadas: est ? ['general', 'pares', 'impares'].filter(n => est[n].bloqueada).map(n => NOMBRE[n]) : []
    };
  }

  // ---- Informe de Rentabilidad (Sprint 006, sección 3) --------------------
  // Reutiliza resumenGeneral (no duplica la lógica de capital/empates/
  // estrategias); solo agrega el capital actual (disponible + comprometido,
  // porque lo comprometido sigue siendo parte del capital del operador,
  // no está perdido) y la rentabilidad acumulada en %, con una única
  // fórmula: capital actual − capital inicial. Siempre disponible, para
  // que el operador decida libremente si continúa o se detiene.
  function informeRentabilidad() {
    const r = resumenGeneral();
    const capitalActual = (r.capitalDisponible !== null && r.capitalComprometido !== null)
      ? r.capitalDisponible + r.capitalComprometido : null;
    const gananciaAcumulada = (capitalActual !== null && r.capitalInicial !== null)
      ? capitalActual - r.capitalInicial : null;
    const rentabilidadPct = (gananciaAcumulada !== null && r.capitalInicial)
      ? (gananciaAcumulada / r.capitalInicial) * 100 : null;
    // "Partidos jugados": los que sí llegaron a una decisión real
    // (apostada o no apostada) — un descartado por simultaneidad nunca
    // se llegó a jugar, aunque conserve su número en el Libro.
    const partidosJugados = registros.filter(x => x.tipoOriginal === 'apostada' || x.tipoOriginal === 'no_apostada').length;
    return {
      capitalInicial: r.capitalInicial,
      capitalActual,
      gananciaAcumulada,
      rentabilidadPct,
      partidosJugados,
      empates: r.empates,
      noEmpates: r.noEmpates,
      estrategiasActivas: r.estrategiasActivas,
      estrategiasFinalizadas: r.estrategiasFinalizadas
    };
  }

  M11.Libro = {
    registrarPartido,
    registrarDescartadoPorSimultaneidad,
    migrarDesdeHistorialAntiguo,
    listar() { return registros.slice(); },
    resumenGeneral,
    informeRentabilidad,
    fraseEstrategia,
    fmt,
    getErrorMigracion() { return localStorage.getItem(LS_MIGRACION_ERROR); },

    // Reinicia el Libro junto con el resto del torneo demo (llamado desde
    // M11.Transiciones.reiniciarTorneoDemo). Solo ocurre si el usuario lo
    // pide expresamente y confirma.
    reiniciar() {
      registros = [];
      localStorage.setItem(LS_CONTADOR, '0');
      localStorage.setItem(LS_MIGRADO, 'done'); // no volver a migrar lo ya borrado a propósito
      localStorage.removeItem(LS_MIGRACION_ERROR);
      persistir();
    }
  };

})(window.M11);
