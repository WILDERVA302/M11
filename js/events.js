/* =========================================================
   M11 · events.js
   -----------------------------------------------------------
   Cableado de la interfaz. Cada acción del usuario que cambia el
   estado pasa por M11.Transiciones (y, cuando corresponde,
   M11.Audit) y termina en M11.UI.render().
   ========================================================= */
window.M11 = window.M11 || {};

(function (M11) {
  'use strict';

  const $ = s => document.querySelector(s);
  const $$ = s => document.querySelectorAll(s);

  function showPrivate(on) {
    if (on && M11.OnboardingUI && !M11.Store.getConfiguracionInicial()) {
      // Primer ingreso real: antes de mostrar el Centro de Operaciones,
      // completar la configuración guiada (sección 5). No es una pantalla
      // más del login — es un módulo aparte que solo aparece una vez.
      $('#publicModule').classList.add('hidden');
      $('#privateModule').classList.add('hidden');
      $('#onboardingModule').classList.remove('hidden');
      M11.OnboardingUI.init();
      return;
    }
    $('#onboardingModule') && $('#onboardingModule').classList.add('hidden');
    $('#publicModule').classList.toggle('hidden', on);
    $('#privateModule').classList.toggle('hidden', !on);
  }

  function matchLabel() {
    const p = M11.getPartidoActual();
    return p ? `${p.equipoLocal} vs ${p.equipoVisitante}` : 'Partido no disponible';
  }

  // Cola de estrategias que acaban de cerrar su secuencia en Nivel 11 y
  // esperan la decisión del operador (puede haber más de una a la vez:
  // General y la estrategia secundaria del partido podrían bloquearse
  // en el mismo resultado). El sistema nunca decide solo — solo informa
  // y espera a que el operador elija.
  let colaSecuenciasFinalizadas = [];

  function mostrarSiguienteModalSecuencia() {
    M11.UI.mostrarModalSecuencia(colaSecuenciasFinalizadas[0] || null);
  }

  // Punto único para registrar un resultado (empate/no_empate/cancelado/
  // suspendido), sea desde el selector normal de EST-06 o desde los
  // botones del Centro de Pruebas M11. Detecta si alguna estrategia
  // cerró su secuencia en Nivel 11 y encola el diálogo correspondiente.
  function registrarResultadoYRevisarBloqueos(resultado) {
    const r = M11.Transiciones.registrarResultado(resultado);
    M11.Audit.registrarResultado({
      match: matchLabel(),
      resultado,
      detallePorEstrategia: r.detallePorEstrategia,
      huboApuestaVálida: r.huboApuestaVálida
    });
    M11.UI.registrarResultadoUI(resultado, r.detallePorEstrategia);
    Object.keys(r.detallePorEstrategia).forEach(nombre => {
      if (r.detallePorEstrategia[nombre].secuenciaFinalizada) colaSecuenciasFinalizadas.push(nombre);
    });
    if (colaSecuenciasFinalizadas.length) mostrarSiguienteModalSecuencia();
    M11.UI.render();
    M11.UI.enfocarCentroDecisiones();
  }

  function init() {
    const themeToggleButtons = Array.from(document.querySelectorAll('.theme-toggle'));
    const applyTheme = theme => {
      const isLight = theme === 'light';
      document.body.classList.toggle('theme-light', isLight);
      document.body.classList.toggle('theme-dark', !isLight);
      localStorage.setItem('m11Theme', theme);
      themeToggleButtons.forEach(btn => {
        btn.textContent = isLight ? '🌙 Oscuro' : '☀ Claro';
        btn.setAttribute('aria-label', isLight ? 'Activar modo oscuro' : 'Activar modo claro');
      });
    };

    const savedTheme = localStorage.getItem('m11Theme') || (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
    applyTheme(savedTheme);

    themeToggleButtons.forEach(btn => btn.addEventListener('click', () => {
      const nextTheme = document.body.classList.contains('theme-light') ? 'dark' : 'light';
      applyTheme(nextTheme);
    }));

    $('#loginForm').addEventListener('submit', e => {
      e.preventDefault();
      if ($('#remember').checked) localStorage.setItem('m11Session', 'active');
      showPrivate(true);
    });

    $('#logoutBtn').addEventListener('click', () => {
      localStorage.removeItem('m11Session');
      showPrivate(false);
    });

    // EF-006: el botón nunca ejecuta una apuesta; abre la URL configurada
    // por el usuario en una pestaña nueva y segura. Si no hay URL
    // configurada, no falla en silencio: avisa con un mensaje claro.
    $('#betHouseBtn').addEventListener('click', () => {
      const url = (localStorage.getItem('m11BetHouseUrl') || '').trim();
      if (!url) {
        const msg = 'No hay una casa de apuestas configurada. Agréguela en Configuración.';
        if (M11.Store.getAlertasVisuales()) {
          alert(msg);
          M11.UI.setAvisoConfirmacion('');
        } else {
          M11.UI.setAvisoConfirmacion(msg);
        }
      } else {
        window.open(url, '_blank', 'noopener,noreferrer');
        M11.UI.setAvisoConfirmacion('');
      }
      M11.Transiciones.irACasaDeApuestas();
      M11.UI.render();
      M11.UI.enfocarCentroDecisiones();
    });

    // "Sí" solo MUESTRA el formulario (ver M11.UI.mostrarFormularioApuesta).
    // No cambia de estado ni guarda nada todavía — eso ocurre recién al
    // enviar el formulario, en #betForm 'submit' más abajo.
    $('#yesBtn').addEventListener('click', () => {
      M11.UI.mostrarFormularioApuesta();
      M11.UI.render();
      M11.UI.enfocarCentroDecisiones();
    });

    $('#cancelBetBtn').addEventListener('click', () => {
      M11.UI.ocultarFormularioApuesta();
      M11.UI.render();
    });

    // "No" cierra la decisión de este partido: pasa a EST-05 (igual
    // que "Sí" tras guardar) y ya no vuelve a proponer la misma apuesta.
    // No pide el resultado de inmediato ni toca capital o niveles.
    $('#noBtn').addEventListener('click', () => {
      M11.UI.ocultarFormularioApuesta();
      M11.Audit.registrarNoApostada({ match: matchLabel(), strategies: M11.getEstrategiasParticipantesActual() });
      M11.Transiciones.declararNoApostada();
      M11.UI.render();
      M11.UI.enfocarCentroDecisiones();
    });

    // Guarda la apuesta ANTES de tocar la interfaz: primero la
    // transición (que persiste en localStorage), luego el registro de
    // auditoría, y solo al final se oculta el formulario y se refresca
    // la pantalla.
    $('#betForm').addEventListener('submit', e => {
      e.preventDefault();
      const montoApostado = Number($('#bfMontoApostado').value);
      const cuota = Number($('#bfCuota').value);
      const casaDeApuestas = $('#casaApuestasInput').value.trim() || null;
      M11.Transiciones.confirmarApostada({ montoApostado, cuota, casaDeApuestas });
      M11.Audit.registrarApuesta({ match: matchLabel(), operacion: M11.Store.getDecision() });
      M11.UI.ocultarFormularioApuesta();
      M11.UI.render();
      M11.UI.enfocarCentroDecisiones();
    });

    // EST-05 -> EST-06: sin API deportiva todavía, el cierre se abre
    // manualmente en esta demo (el aviso "DEMO" junto al botón lo deja claro).
    $('#registerResultBtn').addEventListener('click', () => {
      const decision = M11.Store.getDecision();
      if (decision && decision.estado === 'NO_APOSTADA') {
        // No tiene sentido pedir Empate/No empate/Cancelado/Suspendido
        // para un partido en el que el operador ya dijo que no participó.
        // Cierra directo, reutilizando el mismo registrarResultado ya
        // probado (con la estrategia vacía, no toca capital ni niveles).
        registrarResultadoYRevisarBloqueos(null);
        return;
      }
      M11.Transiciones.abrirCierre();
      M11.UI.render();
      M11.UI.enfocarCentroDecisiones();
    });

    // Botones de resultado dentro de EST-06 (delegado, porque no
    // existen todavía cuando arranca la página).
    $('#dc-resultado-selector').addEventListener('click', e => {
      const btn = e.target.closest('.resultado-btn');
      if (!btn) return;
      registrarResultadoYRevisarBloqueos(btn.dataset.resultado);
    });

    // Botones dentro del banner de "Objetivo alcanzado" (sección 10):
    // se generan dinámicamente, por eso van delegados desde la tarjeta
    // contenedora, igual que los botones de resultado en EST-06.
    $('#objetivosRentabilidadCard').addEventListener('click', e => {
      if (e.target.closest('#continuarOperacionBtn')) {
        M11.UI.render(); // no cambia nada: solo confirma que sigue operando con la meta visible
      }
      if (e.target.closest('#finalizarOperacionBtn')) {
        if (!confirm('Esto da por finalizada la operación. El Libro de Operaciones conserva el historial completo, pero el Asistente dejará de mostrar la próxima acción operativa. ¿Confirma que quiere finalizar?')) return;
        M11.Store.finalizarOperacionPorOperador();
        M11.UI.render();
      }
    });

    $('#continueBtn').addEventListener('click', () => {
      M11.Transiciones.continuarDespuesDeFinalizado();
      M11.UI.render();
      M11.UI.enfocarCentroDecisiones();
    });

    // Diálogo de secuencia finalizada (Nivel 11): el sistema informa,
    // el operador decide. Nunca se cierra solo ni se autoselecciona
    // una opción.
    $('#modalFinalizarBtn').addEventListener('click', () => {
      const nombre = colaSecuenciasFinalizadas.shift();
      if (nombre) M11.Audit.registrarDecisionSecuencia({ estrategia: nombre, decision: 'finalizar' });
      mostrarSiguienteModalSecuencia();
      M11.UI.render();
    });
    $('#modalNuevaSecuenciaBtn').addEventListener('click', () => {
      const nombre = colaSecuenciasFinalizadas.shift();
      if (nombre) {
        M11.Transiciones.reiniciarSecuencia(nombre);
        M11.Audit.registrarDecisionSecuencia({ estrategia: nombre, decision: 'nueva_secuencia' });
      }
      mostrarSiguienteModalSecuencia();
      M11.UI.render();
    });

    // Partidos simultáneos (Sprint 006): el sistema nunca elige solo.
    // Habilita "Continuar" recién cuando el operador marcó una opción.
    $('#simultaneidadOpciones').addEventListener('change', e => {
      if (e.target.name === 'simultaneidadElegido') $('#simultaneidadContinuarBtn').disabled = false;
    });
    $('#simultaneidadContinuarBtn').addEventListener('click', () => {
      const elegido = document.querySelector('input[name="simultaneidadElegido"]:checked');
      if (!elegido) return;
      const grupo = M11.Calendario.grupoSimultaneoPendiente();
      if (!grupo) return;
      grupo.forEach(p => {
        if (p.id !== elegido.value) {
          M11.Calendario.marcarEstado(p.id, 'descartado_simultaneidad');
          M11.Libro.registrarDescartadoPorSimultaneidad(p);
        }
      });
      M11.UI.render();
    });

    let confirmacionConfigTimeout = null;
    $('#saveConfigBtn').addEventListener('click', () => {
      const up = Number($('#umbralProximoInput').value);
      const ua = Number($('#umbralApostarInput').value);
      if (Number.isFinite(up) && up > 0) M11.Store.setUmbralProximoMin(up);
      if (Number.isFinite(ua) && ua >= 0) M11.Store.setUmbralApostarMin(ua);
      M11.Store.setAlertasVisuales($('#alertasVisualesCheckbox').checked);
      localStorage.setItem('m11BetHouseNombre', $('#betHouseNombre').value.trim());
      localStorage.setItem('m11BetHouseUrl', $('#betHouseUrl').value.trim());

      const msg = $('#configSavedMsg');
      msg.classList.remove('hidden');
      clearTimeout(confirmacionConfigTimeout);
      confirmacionConfigTimeout = setTimeout(() => msg.classList.add('hidden'), 3000);
      M11.UI.render();
    });

    $('#clearHistory').addEventListener('click', () => {
      if (!confirm('Esto borra el historial de auditoría de esta demostración de forma permanente. No afecta el Libro de Operaciones ni las estrategias. ¿Confirma que quiere borrarlo?')) return;
      M11.Audit.limpiar();
      M11.UI.render();
    });

    $('#resetDemoBtn').addEventListener('click', () => {
      if (!confirm('Esto reinicia estrategias, capital y calendario a su punto de partida de demostración. ¿Continuar?')) return;
      M11.Transiciones.reiniciarDemostracion();
      M11.UI.render();
    });

    // Centro de Pruebas M11: efecto inmediato, no depende de "Guardar
    // cambios" — es un interruptor de uso, no una preferencia a confirmar.
    // Al activarlo, se explica qué son estos controles (para no confundir
    // demostración con funcionamiento normal), salvo que el operador ya
    // haya pedido no volver a verlo. No cambia ningún comportamiento del
    // panel — es solo una ayuda.
    $('#centroPruebasCheckbox').addEventListener('change', e => {
      M11.Store.setCentroPruebas(e.target.checked);
      if (e.target.checked && !M11.Store.getCentroPruebasAyudaOcultar()) {
        $('#modalAyudaCentroPruebas').classList.remove('hidden');
      }
      M11.UI.render();
    });
    $('#ayudaCentroPruebasCerrarBtn').addEventListener('click', () => {
      if ($('#ayudaCentroPruebasNoMostrar').checked) M11.Store.setCentroPruebasAyudaOcultar(true);
      $('#modalAyudaCentroPruebas').classList.add('hidden');
    });

    $('#cpSiguienteEstadoBtn').addEventListener('click', () => {
      M11.Transiciones.centroPruebasSiguienteEstado();
      M11.UI.render();
    });
    $('#cpSiguientePartidoBtn').addEventListener('click', () => {
      M11.Transiciones.centroPruebasSiguientePartido();
      M11.UI.render();
    });
    $('#cpEmpateBtn').addEventListener('click', () => registrarResultadoYRevisarBloqueos('empate'));
    $('#cpNoEmpateBtn').addEventListener('click', () => registrarResultadoYRevisarBloqueos('no_empate'));
    $('#cpCanceladoBtn').addEventListener('click', () => registrarResultadoYRevisarBloqueos('cancelado'));
    $('#cpReiniciarTorneoBtn').addEventListener('click', () => {
      if (!confirm('Esto reinicia partidos, cronología, historial y las tres estrategias a Nivel 1 con $2.047.000 cada una. ¿Continuar?')) return;
      M11.Transiciones.reiniciarTorneoDemo();
      M11.UI.render();
    });

    // Minimizar / cerrar / reabrir: el panel nunca debe quedar atrapando
    // al operador. Cerrar NO apaga el Centro de Pruebas M11 (sigue
    // activado), solo esconde el panel; queda un botón flotante y una
    // opción en Configuración para volver a mostrarlo.
    $('#cpMinimizarBtn').addEventListener('click', () => {
      M11.Store.setCentroPruebasMinimizado(true);
      M11.UI.render();
    });
    $('#centroPruebasMinimizadoBar').addEventListener('click', () => {
      M11.Store.setCentroPruebasMinimizado(false);
      M11.UI.render();
    });
    $('#cpCerrarBtn').addEventListener('click', () => {
      M11.Store.setCentroPruebasOculto(true);
      M11.Store.setCentroPruebasMinimizado(false);
      M11.UI.render();
    });
    $('#centroPruebasReabrirBtn').addEventListener('click', () => {
      M11.Store.setCentroPruebasOculto(false);
      M11.UI.render();
    });
    $('#mostrarCentroPruebasBtn').addEventListener('click', () => {
      M11.Store.setCentroPruebas(true);
      M11.Store.setCentroPruebasOculto(false);
      M11.Store.setCentroPruebasMinimizado(false);
      M11.UI.render();
    });

    // Panel arrastrable: para que nunca tape el Centro de Decisiones. Se
    // avisa a ui.js mientras se arrastra para que el redibujado
    // periódico (cada segundo) no pise la posición en curso — el mismo
    // problema que ya se corrigió con el formulario de apuesta.
    (function habilitarArrastrePanel() {
      const panel = $('#centroPruebasPanel');
      const handle = $('#cpDragHandle');
      let offsetX = 0, offsetY = 0, activo = false;

      function iniciar(x, y) {
        const rect = panel.getBoundingClientRect();
        offsetX = x - rect.left;
        offsetY = y - rect.top;
        panel.style.left = rect.left + 'px';
        panel.style.top = rect.top + 'px';
        activo = true;
        M11.UI.setArrastrandoCentroPruebas(true);
      }
      function mover(x, y) {
        if (!activo) return;
        const maxX = window.innerWidth - panel.offsetWidth;
        const maxY = window.innerHeight - panel.offsetHeight;
        const left = Math.max(0, Math.min(x - offsetX, Math.max(0, maxX)));
        const top = Math.max(0, Math.min(y - offsetY, Math.max(0, maxY)));
        panel.style.left = left + 'px';
        panel.style.top = top + 'px';
      }
      function terminar() {
        if (!activo) return;
        activo = false;
        M11.UI.setArrastrandoCentroPruebas(false);
        M11.Store.setCentroPruebasPosicion({ left: parseFloat(panel.style.left), top: parseFloat(panel.style.top) });
      }

      handle.addEventListener('mousedown', e => { iniciar(e.clientX, e.clientY); e.preventDefault(); });
      window.addEventListener('mousemove', e => mover(e.clientX, e.clientY));
      window.addEventListener('mouseup', terminar);

      handle.addEventListener('touchstart', e => { const t = e.touches[0]; iniciar(t.clientX, t.clientY); }, { passive: true });
      window.addEventListener('touchmove', e => { if (!activo) return; const t = e.touches[0]; mover(t.clientX, t.clientY); }, { passive: true });
      window.addEventListener('touchend', terminar);
    })();

    // Modo de demostración: mismo mecanismo que las transiciones
    // normales (ver M11.Transiciones.irAEstadoDemo), así que después
    // de saltar a un estado los botones normales siguen funcionando.
    $('#demoModeSelect').addEventListener('change', e => {
      M11.Transiciones.irAEstadoDemo(e.target.value);
      M11.UI.render();
    });

    const calendarForm = $('#calendarForm');
    if (calendarForm) {
      calendarForm.remove();
    }

    $$('.nav-btn').forEach(btn => btn.addEventListener('click', () => {
      $$('.nav-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      $$('.view').forEach(v => v.classList.remove('active'));
      $('#' + btn.dataset.view).classList.add('active');
      M11.UI.render();
      if (btn.dataset.view === 'libroView') { M11.LibroUI.render(); if (M11.EvaluacionUI) M11.EvaluacionUI.render(); }
    }));

    // --- Libro de Operaciones M11 -------------------------------------
    $('#libroVistaResumidaBtn').addEventListener('click', () => M11.LibroUI.setVista('resumida'));
    $('#libroVistaDetalladaBtn').addEventListener('click', () => M11.LibroUI.setVista('detallada'));
    $('#libroOrdenBtn').addEventListener('click', () => M11.LibroUI.toggleOrden());

    ['libroFiltroEstrategia', 'libroFiltroResultado', 'libroFiltroFinalizadas', 'libroFiltroFechaDesde', 'libroFiltroFechaHasta'].forEach(id => {
      $('#' + id).addEventListener('change', () => M11.LibroUI.render());
    });
    ['libroBusquedaEquipo', 'libroFiltroDesde', 'libroFiltroHasta'].forEach(id => {
      $('#' + id).addEventListener('input', () => M11.LibroUI.render());
    });
    $('#libroLimpiarFiltrosBtn').addEventListener('click', () => {
      $('#libroFiltroEstrategia').value = 'todos';
      $('#libroFiltroResultado').value = 'todos';
      $('#libroFiltroFinalizadas').checked = false;
      $('#libroBusquedaEquipo').value = '';
      $('#libroFiltroDesde').value = '';
      $('#libroFiltroHasta').value = '';
      $('#libroFiltroFechaDesde').value = '';
      $('#libroFiltroFechaHasta').value = '';
      M11.LibroUI.render();
    });

    // Filas de la vista resumida: pulsar una la expande/colapsa (delegado,
    // porque se reconstruyen en cada render).
    $('#libroContenido').addEventListener('click', e => {
      const fila = e.target.closest('.libro-fila');
      if (!fila) return;
      M11.LibroUI.toggleFila(Number(fila.dataset.numero));
    });

    // Imprimir respeta exactamente la vista y los filtros activos — no se
    // toca nada antes de imprimir (Sprint V1.0). Si el operador quiere
    // imprimir todo, ya tiene "Limpiar filtros" para eso.
    $('#libroImprimirBtn').addEventListener('click', () => {
      window.print();
    });

    // Aviso de Evaluación de recorrido M11: se reconstruye dinámicamente,
    // así que el botón de cerrar se cablea por delegación.
    $('#avisoEvaluacion').addEventListener('click', e => {
      if (e.target.id !== 'avisoEvaluacionCerrarBtn') return;
      const bloque = Number($('#avisoEvaluacion').dataset.bloque);
      if (M11.Evaluacion) M11.Evaluacion.marcarAvisoMostrado(bloque);
      $('#avisoEvaluacion').classList.add('hidden');
    });

    if (M11.OnboardingUI) {
      M11.OnboardingUI.alTerminar = () => {
        $('#onboardingModule').classList.add('hidden');
        $('#publicModule').classList.add('hidden');
        $('#privateModule').classList.remove('hidden');
        M11.UI.render();
      };
    }

    showPrivate(localStorage.getItem('m11Session') === 'active');
    M11.UI.render();

    // Contador y estado: se recalculan cada segundo.
    setInterval(() => M11.UI.render(), 1000);

    // Punto 3 del encargo: al volver de la casa de apuestas (pestaña
    // externa), el estado ya está persistido (no se asume nada nuevo:
    // solo se relee) pero la posición de scroll y el layout pueden haber
    // quedado desalineados. Se fuerza un render limpio y se lleva la
    // vista al comienzo del Centro de Decisiones, sin importar por cuál
    // de los tres eventos volvió el navegador.
    function alVolverAlAsistente() {
      if (document.visibilityState && document.visibilityState !== 'visible') return;
      M11.UI.render();
      window.scrollTo(0, 0);
      M11.UI.enfocarCentroDecisiones();
    }
    window.addEventListener('focus', alVolverAlAsistente);
    document.addEventListener('visibilitychange', alVolverAlAsistente);
    window.addEventListener('pageshow', alVolverAlAsistente);
  }

  M11.Events = { init };

})(window.M11);
