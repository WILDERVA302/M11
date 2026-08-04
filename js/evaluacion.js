/* =========================================================
   M11 · evaluacion.js — Evaluación de recorrido M11
   -----------------------------------------------------------
   Cada 20 partidos completados (numeración natural del Libro de
   Operaciones — nunca se renumera nada), evalúa tres condiciones
   sobre el RECORRIDO DEPORTIVO observado, no sobre el apostador:

   C1: al menos 5 empates en los 20 partidos del bloque.
   C2: el primer empate ocurrió antes de la posición 12 del bloque.
   C3: al menos una pareja de empates consecutivos entre las
       posiciones 16 y 20 del bloque.

   Un partido cancelado o suspendido ocupa su lugar en el bloque
   pero nunca cuenta como empate. Un partido "No apostada" también
   ocupa su lugar y SÍ participa del conteo de empates/no empates
   si el operador registró un resultado real para él (empate o no
   empate) — solo no afectó capital. Esto se resuelve solo, sin
   casos especiales: se usa siempre el campo `resultado` tal como
   quedó guardado en el registro del Libro.

   Módulo desacoplado a propósito (sin depender de dónde se
   muestre) para poder trasladarlo a un futuro módulo de Reportes
   sin tocar su lógica — ver evaluacion-ui.js para el renderizado.
   ========================================================= */
window.M11 = window.M11 || {};

(function (M11) {
  'use strict';

  const LS_KEY = 'm11Evaluaciones';
  const LS_AVISOS = 'm11EvaluacionAvisosPendientes';
  const TAMANO_BLOQUE = 20;
  const DISCLAIMER = 'Este resultado corresponde únicamente al bloque analizado y no constituye garantía sobre el comportamiento futuro del torneo ni sobre la rentabilidad final de la operación.';

  function cargar(key) {
    try { return JSON.parse(localStorage.getItem(key) || '[]'); }
    catch (e) { return []; }
  }
  let evaluaciones = cargar(LS_KEY);
  let avisosPendientes = cargar(LS_AVISOS);
  function persistirEvaluaciones() { localStorage.setItem(LS_KEY, JSON.stringify(evaluaciones)); }
  function persistirAvisos() { localStorage.setItem(LS_AVISOS, JSON.stringify(avisosPendientes)); }

  function mensajePorCondiciones(n) {
    const base = {
      0: 'Evaluación completada. En este bloque no se presentaron las condiciones favorables definidas para el recorrido M11. Continúa aplicando el Modelo con disciplina.',
      1: 'Una condición favorable identificada. Continúa registrando la operación con disciplina.',
      2: 'Buen comportamiento del recorrido. En este bloque se cumplieron dos condiciones favorables del Modelo M11.',
      3: 'Excelente recorrido observado. En este bloque se cumplieron las tres condiciones favorables definidas por el Modelo M11.'
    }[n];
    return `${base} ${DISCLAIMER}`;
  }

  // Evalúa un bloque de exactamente TAMANO_BLOQUE registros consecutivos
  // del Libro (en orden ascendente por número de partido).
  function evaluarBloque(numeroBloque, registros) {
    const posicionesEmpate = [];
    registros.forEach((r, i) => { if (r.resultado === 'empate') posicionesEmpate.push(i + 1); }); // 1..20

    const empates = posicionesEmpate.length;
    const porcentajeEmpates = Math.round((empates / TAMANO_BLOQUE) * 1000) / 10;

    const cumpleC1 = empates >= 5;
    const primerEmpatePosicion = posicionesEmpate.length ? posicionesEmpate[0] : null;
    const cumpleC2 = primerEmpatePosicion !== null && primerEmpatePosicion < 12;
    let cumpleC3 = false;
    for (let p = 16; p <= 19; p++) {
      if (posicionesEmpate.includes(p) && posicionesEmpate.includes(p + 1)) { cumpleC3 = true; break; }
    }

    const condicionesCumplidas = [cumpleC1, cumpleC2, cumpleC3].filter(Boolean).length;

    return {
      bloque: numeroBloque,
      desde: registros[0].numero,
      hasta: registros[registros.length - 1].numero,
      empates,
      porcentajeEmpates,
      primerEmpatePosicion,
      cumpleC1, cumpleC2, cumpleC3,
      condicionesCumplidas,
      mensaje: mensajePorCondiciones(condicionesCumplidas),
      fechaEvaluacion: new Date().toISOString()
    };
  }

  // Revisa si hay bloques de 20 completos sin evaluar todavía (según el
  // Libro de Operaciones actual) y los calcula/persiste. Idempotente:
  // se puede llamar después de cada partido nuevo y también al abrir la
  // app (para ponerse al día con datos ya existentes) sin duplicar ni
  // recalcular un bloque ya evaluado. Devuelve solo las evaluaciones
  // NUEVAS de esta llamada, para poder avisar de un bloque recién
  // cerrado sin volver a avisar de los anteriores.
  function verificarYRegistrar() {
    if (!M11.Libro) return [];
    const todos = M11.Libro.listar(); // orden ascendente por numero
    const bloquesCompletos = Math.floor(todos.length / TAMANO_BLOQUE);
    const yaEvaluados = evaluaciones.length;
    const nuevas = [];
    for (let b = yaEvaluados + 1; b <= bloquesCompletos; b++) {
      const inicio = (b - 1) * TAMANO_BLOQUE;
      const registrosBloque = todos.slice(inicio, inicio + TAMANO_BLOQUE);
      const evaluacion = evaluarBloque(b, registrosBloque);
      evaluaciones.push(evaluacion);
      nuevas.push(evaluacion);
    }
    if (nuevas.length) {
      persistirEvaluaciones();
      nuevas.forEach(e => { if (!avisosPendientes.includes(e.bloque)) avisosPendientes.push(e.bloque); });
      persistirAvisos();
    }
    return nuevas;
  }

  M11.Evaluacion = {
    verificarYRegistrar,
    listar() { return evaluaciones.slice(); },
    ultima() { return evaluaciones.length ? evaluaciones[evaluaciones.length - 1] : null; },
    obtener(bloque) { return evaluaciones.find(e => e.bloque === bloque) || null; },

    // Avisos: bloques recién cerrados que todavía no se le mostraron al
    // operador (para el aviso no invasivo, una sola vez).
    avisosPendientes() { return avisosPendientes.slice(); },
    marcarAvisoMostrado(bloque) {
      avisosPendientes = avisosPendientes.filter(b => b !== bloque);
      persistirAvisos();
    },

    // Se reinicia junto con el torneo demo (M11.Transiciones.reiniciarTorneoDemo) —
    // es parte de los datos del torneo, igual que el Libro de Operaciones.
    reiniciar() {
      evaluaciones = [];
      avisosPendientes = [];
      persistirEvaluaciones();
      persistirAvisos();
    },

    TAMANO_BLOQUE,
    // Expuesta para pruebas automatizadas.
    _evaluarBloque: evaluarBloque
  };

})(window.M11);
