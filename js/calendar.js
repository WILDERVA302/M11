/* =========================================================
   M11 · calendar.js
   -----------------------------------------------------------
   Calendario de partidos con carga automática. Reemplaza los equipos que
   antes estaban escritos directamente en el código por datos persistidos
   en localStorage y, en la primera carga del usuario, intenta obtener
   partidos reales desde una API deportiva gratuita.

   Cada partido: { id, torneo, numeroCronologico, fecha ('YYYY-MM-DD'),
   hora ('HH:MM'), equipoLocal, equipoVisitante,
   estado: 'programado' | 'finalizado' | 'cancelado' | 'suspendido' |
   'descartado_simultaneidad' }

   Simultaneidad (Sprint 006): dos partidos se consideran simultáneos
   cuando la diferencia entre sus horas de inicio es MENOR a 120
   minutos (120 exactos ya NO cuentan como simultáneos). Esta es la
   única función de toda la aplicación que decide esa condición —
   nadie más debe reimplementarla. Cuando el partido "próximo" tiene
   uno o más simultáneos pendientes, el sistema NO elige automático:
   debe preguntarle al operador (ver M11.Calendario.grupoSimultaneoPendiente
   y el modal correspondiente en ui.js/events.js).
   ========================================================= */
window.M11 = window.M11 || {};

(function (M11) {
  'use strict';

  const LS_KEY = 'm11Calendario';
  const VENTANA_SIMULTANEIDAD_MIN = 120;

  // Único partido de ejemplo para que la demo no arranque vacía.
  // Es un dato de demostración (equipos, cuota de referencia), no
  // una regla del modelo. Arranca en cronológico impar (1) para que el
  // primer partido de toda simulación sea General + Impares, y el
  // segundo General + Pares, alternando desde ahí — corrección explícita
  // del Director: "Partido 1: General + Impares; Partido 2: General +
  // Pares". La regla de paridad en sí (par→Pares, impar→Impares) vive
  // únicamente en M11.Engine.estrategiasParticipantes.
  function partidoSemillaDemo() {
    const d = new Date(Date.now() + 10 * 60000);
    const pad = n => String(n).padStart(2, '0');
    return {
      id: 'demo-1',
      torneo: 'Liga demostrativa',
      numeroCronologico: 1,
      fecha: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
      hora: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
      equipoLocal: 'Junior',
      equipoVisitante: 'Nacional',
      cuotaReferencia: 3.60,
      estado: 'programado'
    };
  }

  function load() {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr) && arr.length) return arr;
      }
    } catch (e) { /* datos corruptos: se recrea la semilla abajo */ }
    // Importante: se guarda de inmediato. Si no se persistiera aquí, el
    // partido semilla existiría solo en memoria hasta la primera acción
    // que tocara el calendario, y una recarga de página (cerrar y volver
    // a abrir el Asistente) lo regeneraría con una hora nueva, perdiendo
    // el partido real sobre el que el usuario ya estaba operando.
    const semilla = [partidoSemillaDemo()];
    localStorage.setItem(LS_KEY, JSON.stringify(semilla));
    return semilla;
  }

  let partidos = load();
  let apiCargaEstado = 'idle';
  let apiError = null;

  function persist() {
    localStorage.setItem(LS_KEY, JSON.stringify(partidos));
  }

  const API_ENDPOINTS = [
    'https://www.openligadb.de/api/getmatchdata/bl1/2024',
    'https://www.openligadb.de/api/getmatchdata/bl1/2023'
  ];

  function extraerHora(horaStr) {
    if (!horaStr) return '00:00';
    const base = horaStr.trim().split(' ')[0];
    const partes = base.split(':');
    if (partes.length >= 2) return `${partes[0].padStart(2, '0')}:${partes[1].padStart(2, '0')}`;
    return '00:00';
  }

  function extraerFechaYHoraDesdeEvento(evento) {
    if (evento.matchDateTimeUTC) {
      const d = new Date(evento.matchDateTimeUTC);
      if (!Number.isNaN(d.getTime())) {
        const pad = n => String(n).padStart(2, '0');
        return {
          fecha: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
          hora: `${pad(d.getHours())}:${pad(d.getMinutes())}`
        };
      }
    }
    if (evento.dateEvent) {
      return {
        fecha: evento.dateEvent,
        hora: extraerHora(evento.strTime || evento.time || evento.matchTime)
      };
    }
    return { fecha: '', hora: '00:00' };
  }

  function partidoDesdeApi(evento) {
    if (!evento) return null;
    const { fecha, hora } = extraerFechaYHoraDesdeEvento(evento);
    const local = evento.team1?.teamName || evento.team1?.name || evento.strHomeTeam || (evento.strEvent && evento.strEvent.split(' vs ')[0]) || 'Local';
    const visitante = evento.team2?.teamName || evento.team2?.name || evento.strAwayTeam || (evento.strEvent && evento.strEvent.split(' vs ')[1]) || 'Visitante';
    return {
      id: evento.matchID ? `api-ol-${evento.matchID}` : evento.idEvent ? `api-${evento.idEvent}` : `api-${Date.now()}-${Math.random().toString().slice(2, 8)}`,
      torneo: evento.leagueName || evento.leagueShortcut || evento.strLeague || evento.strSeason || 'Liga API',
      numeroCronologico: 0,
      fecha,
      hora,
      equipoLocal: local,
      equipoVisitante: visitante,
      cuotaReferencia: null,
      estado: 'programado'
    };
  }

  function mapApiResponse(res) {
    if (!res) return [];
    const array = Array.isArray(res) ? res : Array.isArray(res.events) ? res.events : [];
    const partidosApi = array.map(partidoDesdeApi).filter(Boolean);
    if (!partidosApi.length) return [];
    partidosApi.sort((a, b) => fechaHoraMs(a) - fechaHoraMs(b) || a.numeroCronologico - b.numeroCronologico);
    const proximos = partidosApi.filter(p => fechaHoraMs(p) >= Date.now() - 60000);
    const seleccion = proximos.length ? proximos : partidosApi;
    return seleccion.map((p, idx) => ({ ...p, numeroCronologico: idx + 1 }));
  }

  function fetchPartidosDesdeApi() {
    apiCargaEstado = 'cargando';
    apiError = null;
    const intentos = [];
    const intentar = endpoint => fetch(endpoint)
      .then(resp => {
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        return resp.json();
      })
      .then(mapApiResponse)
      .then(partidosApi => {
        if (!partidosApi.length) throw new Error('No se recibieron partidos desde la API');
        apiCargaEstado = 'success';
        apiError = null;
        return partidosApi;
      });

    return API_ENDPOINTS.reduce((promise, endpoint) => {
      return promise.catch(() => {
        intentos.push(endpoint);
        return intentar(endpoint);
      });
    }, Promise.reject())
    .catch(err => {
      // Si el error es de red o CORS (p. ej. "Failed to fetch"),
      // no lo mostramos como banner intrusivo: mantenemos la semilla demo
      // y dejamos el estado en 'idle' para que la UI continúe mostrando
      // el calendario local en vez de un gran aviso de error.
      const msg = err && err.message ? String(err.message) : String(err);
      const esNetwork = /failed to fetch|networkerror|net::err_/i.test(msg);
      if (esNetwork) {
        apiCargaEstado = 'idle';
        apiError = null;
        return [];
      }
      apiCargaEstado = 'error';
      apiError = msg;
      const detalles = intentos.length ? ` (${intentos.join(', ')})` : '';
      throw new Error(`${apiError}${detalles}`);
    });
  }

  function yaTienePartidosApi() {
    return partidos.some(p => typeof p.id === 'string' && p.id.startsWith('api-'));
  }

  function cargarPartidosDesdeApiSiEsNecesario() {
    if (yaTienePartidosApi()) {
      return Promise.resolve(false);
    }
    return fetchPartidosDesdeApi()
      .then(partidosApi => {
        partidos = partidosApi;
        persist();
        return true;
      })
      .catch(err => {
        console.warn('No se pudo cargar calendario desde API:', err);
        return false;
      });
  }

  function fechaHoraMs(p) {
    return new Date(`${p.fecha}T${p.hora}:00`).getTime();
  }

  // Única función de toda la app que decide si dos partidos son
  // simultáneos: diferencia MENOR a 120 minutos (120 exactos no
  // cuentan). 18:00 y 19:59 -> simultáneos. 18:00 y 20:00 -> no.
  function sonSimultaneos(a, b) {
    const diffMin = Math.abs(fechaHoraMs(a) - fechaHoraMs(b)) / 60000;
    return diffMin < VENTANA_SIMULTANEIDAD_MIN;
  }

  M11.Calendario = {
    listar() { return partidos.slice(); },

    agregar(datos) {
      const id = 'p-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
      partidos.push({
        id,
        torneo: datos.torneo || 'Sin especificar',
        numeroCronologico: Number(datos.numeroCronologico),
        fecha: datos.fecha,
        hora: datos.hora,
        equipoLocal: datos.equipoLocal,
        equipoVisitante: datos.equipoVisitante,
        cuotaReferencia: (datos.cuotaReferencia !== undefined && datos.cuotaReferencia !== '') ? Number(datos.cuotaReferencia) : null,
        estado: 'programado'
      });
      persist();
      return id;
    },

    sonSimultaneos,

    // Primer partido 'programado', ordenado por fecha+hora; en caso
    // de empate exacto de fecha+hora, decide el número cronológico
    // (desempate determinista de orden, no reemplaza la pregunta al
    // operador cuando hay simultaneidad real — ver grupoSimultaneoPendiente).
    proximoPartido() {
      const pendientes = partidos.filter(p => p.estado === 'programado');
      if (!pendientes.length) return null;
      pendientes.sort((a, b) => {
        const diff = fechaHoraMs(a) - fechaHoraMs(b);
        if (diff !== 0) return diff;
        return a.numeroCronologico - b.numeroCronologico;
      });
      return pendientes[0];
    },

    // Si el partido "próximo" tiene otro(s) partido(s) programado(s)
    // dentro de la ventana de simultaneidad (120 min), los devuelve a
    // todos juntos (2 o más) para que el operador elija uno. Si no hay
    // ninguno así, devuelve null y el flujo sigue normal.
    grupoSimultaneoPendiente() {
      const pendientes = partidos.filter(p => p.estado === 'programado').slice()
        .sort((a, b) => fechaHoraMs(a) - fechaHoraMs(b));
      if (pendientes.length < 2) return null;
      const primero = pendientes[0];
      const grupo = pendientes.filter(p => sonSimultaneos(p, primero));
      return grupo.length > 1 ? grupo : null;
    },

    obtener(id) { return partidos.find(p => p.id === id) || null; },

    marcarEstado(id, estado) {
      const p = partidos.find(x => x.id === id);
      if (p) { p.estado = estado; persist(); }
    },

    // Reprograma el partido semilla hacia adelante (para repetir el
    // ciclo de demostración) y lo vuelve a poner 'programado'. Incrementa
    // el número cronológico en cada reprogramación: si no lo hiciera, el
    // ciclo automático repetiría siempre el mismo número (y por lo tanto
    // siempre la misma estrategia secundaria, en vez de alternar entre
    // Pares e Impares como exige el modelo).
    reprogramarSemilla(minutosAdelante) {
      const idx = partidos.findIndex(p => p.id === 'demo-1');
      const d = new Date(Date.now() + minutosAdelante * 60000);
      const pad = n => String(n).padStart(2, '0');
      const fecha = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
      const hora = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
      if (idx >= 0) {
        const numeroCronologico = partidos[idx].numeroCronologico + 1;
        partidos[idx] = { ...partidos[idx], fecha, hora, estado: 'programado', numeroCronologico };
      } else {
        partidos.unshift({ ...partidoSemillaDemo(), fecha, hora, estado: 'programado' });
      }
      persist();
    },

    cargarDesdeApiSiEsNecesario: cargarPartidosDesdeApiSiEsNecesario,
    getApiCargaEstado() { return apiCargaEstado; },
    getApiError() { return apiError; },

    // Reinicia el calendario completo al único partido de ejemplo.
    reiniciar() {
      partidos = [partidoSemillaDemo()];
      persist();
    }
  };

})(window.M11);
