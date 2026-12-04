/* -------------------- ☁️ CONEXIÓN A LA NUBE (FIREBASE) -------------------- */
const firebaseConfig = {
    apiKey: "AIzaSyCMwnnspPmQnRwOIL_mb12kLne7jcwIUUk",
    authDomain: "gac-cabal-capacitacion.firebaseapp.com",
    databaseURL: "https://gac-cabal-capacitacion-default-rtdb.firebaseio.com", 
    projectId: "gac-cabal-capacitacion",
    storageBucket: "gac-cabal-capacitacion.firebasestorage.app",
    messagingSenderId: "647249180892",
    appId: "1:647249180892:web:54a9f48cc397bf3dd85c19"
};

if (!firebase.apps.length) { firebase.initializeApp(firebaseConfig); }
const db = firebase.database();
const auth = firebase.auth();

/* 🔐 Roles y perfiles de usuario
   Los admin fijos SIEMPRE tienen edición y acceso al panel de usuarios (no se pueden quitar desde la base). */
const ADMINS_FIJOS = ["mieres@cabal.coop", "bandin@cabal.coop", "hacaraballo@cabal.coop", "klehr@cabal.coop"];

/* Fallback: se usa solo si el usuario todavía no está cargado en la base /usuarios_config.
   Una vez migrados a la base, este mapa deja de tener efecto. */
const ROLES_POR_EMAIL = {
    "supervisores@cabal.coop": "supervisor",
    "hucaa@cabal.coop": "gerente",
    "wraidan@cabal.coop": "gerente"
};
const SEGMENTO_POR_ROL = { supervisor: "Líder", gerente: "TODOS", lectura: "TODOS" };

// Segmentos que cada rol tiene permitido VER. Admin y gerente ven todos.
// - Sin login: solo Operador
// - supervisor: Operador + Líder
// - gerente (Walter/Alcira): todos
const SEGMENTOS_PERMITIDOS = {
    publico:    ["Operador"],                                   // sin login
    lectura:    ["Operador"],                                   // lectura básica
    supervisor: ["Operador", "Líder"],
    gerente:    ["Operador", "Líder", "Supervisor", "Analista"], // ve todos, sin editar
    admin:      ["Operador", "Líder", "Supervisor", "Analista"]
};

// Devuelve la lista de segmentos que puede ver el email dado
function segmentosPermitidosDe(email) {
    email = (email || "").toLowerCase().trim();
    if (!email) return SEGMENTOS_PERMITIDOS.publico;      // sin login → solo Operadores
    if (esAdminFijo(email)) return SEGMENTOS_PERMITIDOS.admin; // admin → todo
    if (rolDeEmail(email) === null) return SEGMENTOS_PERMITIDOS.admin; // perfil edición sin tildes → todo

    // Usuario con config: sus segmentos tildados (Operador siempre incluido)
    let entry = Object.values(usuariosConfig).find(u => (u.email || "").toLowerCase() === email);
    if (entry && Array.isArray(entry.segmentos) && entry.segmentos.length > 0) {
        let segs = entry.segmentos.slice();
        if (!segs.includes("Operador")) segs.unshift("Operador"); // Operadores siempre visible
        return segs;
    }
    // Sin tildes configurados → solo Operadores
    return ["Operador"];
}

// Config de usuarios cargada desde la base (se llena al arrancar)
let usuariosConfig = {};

function esAdminFijo(email) { return ADMINS_FIJOS.includes((email || "").toLowerCase().trim()); }

// Rol de solo lectura de un email: primero la base, luego el fallback. null = admin/edición.
function rolDeEmail(email) {
    email = (email || "").toLowerCase().trim();
    if (esAdminFijo(email)) return null; // admin siempre edición
    // Buscar en la config de la base
    let entry = Object.values(usuariosConfig).find(u => (u.email || "").toLowerCase() === email);
    if (entry) {
        if (entry.perfil === "edicion") return null;      // edición = como admin operativo
        if (entry.perfil === "lectura") return "lectura"; // solo lectura general
        if (entry.perfil === "supervisor") return "supervisor";
        if (entry.perfil === "gerente") return "gerente";
    }
    // Fallback al mapa viejo; si tampoco está, NO es admin: solo lectura mínima por seguridad
    if (ROLES_POR_EMAIL[email]) return ROLES_POR_EMAIL[email];
    return "lectura"; // usuario logueado pero sin perfil asignado → solo lectura (no admin)
}

// ¿El email está bloqueado en la config?
function estaBloqueado(email) {
    email = (email || "").toLowerCase().trim();
    if (esAdminFijo(email)) return false; // los admin fijos nunca se bloquean
    let entry = Object.values(usuariosConfig).find(u => (u.email || "").toLowerCase() === email);
    return entry ? entry.bloqueado === true : false;
}

// ¿Este usuario puede ver el Tablero de Jefatura? Admins siempre; el resto según el tilde "verPanel".
function vePanelJefatura(email) {
    email = (email || "").toLowerCase().trim();
    if (esAdminFijo(email)) return true;
    let entry = Object.values(usuariosConfig).find(u => (u.email || "").toLowerCase() === email);
    return entry ? entry.verPanel === true : false;
}

// Muestra u oculta el botón del Tablero de Jefatura según el usuario actual
function aplicarVisibilidadPanel() {
    let btn = document.querySelector('.panel-jefatura');
    if (!btn) return;
    let email = auth.currentUser ? auth.currentUser.email : null;
    btn.style.display = (email && vePanelJefatura(email)) ? 'inline-block' : 'none';
}

// Muestra el botón de Exportación a Medida a cualquier usuario con sesión iniciada (Visualización
// o Visualización+Edición) -- no depende del perfil ni de ningún tilde por cuenta, a diferencia
// del Tablero de Jefatura que sí es opt-in por usuario.
function aplicarVisibilidadExportacion() {
    let btn = document.querySelector('.exportacion-medida');
    if (!btn) return;
    btn.style.display = auth.currentUser ? 'inline-block' : 'none';
}

/* -------------------- VARIABLES GLOBALES Y MEMORIA DE SESIÓN -------------------- */
let usuarioGuardado = localStorage.getItem("entrenadorActivo");
let emailGuardado = localStorage.getItem("emailActivo");
let modoEdicion = false;
let usuarioActual = usuarioGuardado || "Sistema"; 
let mostrarBajas = false; 
let filtroSegmento = "TODOS"; // filtro de segmento actual en la matriz
let rolVista = null; // null = admin/edición ; "supervisor" o "gerente" = vista de solo lectura
const SEGMENTOS = ["Operador", "Líder", "Supervisor", "Analista"]; // segmentos disponibles
const CLAVE_SECRETA = "Capacitacion2026"; 
// Segmento efectivo de una persona (los que no tienen campo quedan como Operador)
function segmentoDe(op) { return op.segmento || "Operador"; }

// Normaliza un score/porcentaje sin importar cómo venga de Excel/SurveyMonkey.
// Celda con formato % → xlsx da fracción (0.85) → 85. Texto "85%"/"85,5" → 85/85.5. Kahoot (>100) → se deja.
function normScore(v) {
    if (v === null || v === undefined || v === '') return null;
    if (typeof v === 'number') {
        if (v > 0 && v <= 1) return String(Math.round(v * 100));
        return String(Math.round(v));
    }
    let s = String(v).replace('%', '').replace(',', '.').trim();
    if (s === '' || isNaN(parseFloat(s))) return null;
    let n = parseFloat(s);
    if (n > 0 && n <= 1) n = n * 100;
    return String(Math.round(n));
}

function escapeHtml(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// Normaliza una fecha a AAAA-MM-DD sin importar si venía en ese formato o en DD/MM/AAAA (con o
// sin hora al final, ej. "8/10/2026, 11:43:18"). El historial tiene registros viejos en los dos
// formatos; comparar fechas como texto plano sólo funciona si todas están en AAAA-MM-DD, así que
// cualquier filtro por rango de fechas tiene que pasar primero por acá.
function fechaAISO(valor) {
    if (!valor) return '';
    let s = String(valor).split(' ')[0].replace(/,$/, '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    return s;
}

// Las sesiones/actividades viejas (importadas de planillas) quedaron guardadas como "31/3/2026"
// en vez de "2026-03-31", y por eso las tarjetas archivadas mostraban "fecha inválida, editar".
// Se pasan a formato ISO al leerlas: sólo se cambia el FORMATO de la fecha (día/mes/año), nunca
// se borra ni se modifica ningún otro dato. Si algo no se reconoce con certeza, queda como está.
function normalizarFechaDMY(valor) {
    if (typeof valor !== 'string') return valor;
    let m = valor.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (!m) return valor;
    let dia = parseInt(m[1], 10), mes = parseInt(m[2], 10);
    if (dia < 1 || dia > 31 || mes < 1 || mes > 12) return valor;
    return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
}
function normalizarFechasCargadas(listaSesiones, listaActividades) {
    (listaSesiones || []).forEach(s => {
        if (!s) return;
        if (s.fechaInicio) s.fechaInicio = normalizarFechaDMY(s.fechaInicio);
        if (s.fechaFin) s.fechaFin = normalizarFechaDMY(s.fechaFin);
    });
    (listaActividades || []).forEach(a => {
        if (!a) return;
        if (a.fecha) a.fecha = normalizarFechaDMY(a.fecha);
        if (a.fechaHasta) a.fechaHasta = normalizarFechaDMY(a.fechaHasta);
    });
}

// Valida que una fecha de un <input type="date"> sea razonable (año de 4 dígitos entre 2015 y 2099).
// Los inputs nativos a veces guardan años de más dígitos (ej "232026") por un typeo rápido en el selector del navegador.
function fechaAnioOk(valor) {
    if (!valor) return true;
    let m = String(valor).match(/^(\d+)-\d{2}-\d{2}$/);
    if (!m) return false;
    let anio = parseInt(m[1], 10);
    return m[1].length === 4 && anio >= 2015 && anio <= 2099;
}

// Reglas de "No Aplica por Área": { "PRODUCTO": ["CR","MDA"] } — se carga desde la base
let reglasNoAplica = {};
// Bitácora diaria de la planificación: { "2026-09-25": [ {autor, texto, hora} ] }
let bitacoraPlanificacion = {};

// Seguimiento rápido de requerimientos en paralelo: array de ids de sesiones elegidas para seguir en conjunto
let seguimientoSeleccion = [];
// Aviso pendiente para Adriana cuando un seguimiento llega al 100%: { mensaje, fecha, vista }
let notificacionAdriana = null;

// ¿Este producto NO aplica al área de este operador? (regla automática por área)
function noAplicaPorArea(op, curso) {
    let areas = reglasNoAplica[curso];
    if (!areas || areas.length === 0) return false;
    return areas.includes(op.area || "");
}

// Estado EFECTIVO de un operador en un producto: aplica la regla de área al vuelo,
// sin pisar el dato guardado. Si el producto no aplica al área → "noaplica".
function estadoEfectivo(op, curso) {
    if (noAplicaPorArea(op, curso)) return "noaplica";
    let info = op.estados && op.estados[curso];
    return (info && info.estado) ? info.estado : "rojo";
}
// ¿Esta persona entra en el filtro de segmento actual?
function pasaFiltroSegmento(op) {
    // Segmentos que el usuario actual tiene permitido ver
    let email = (auth.currentUser && auth.currentUser.email) ? auth.currentUser.email : null;
    let permitidos = segmentosPermitidosDe(email);
    let segOp = segmentoDe(op);
    if (!permitidos.includes(segOp)) return false; // nunca mostrar segmentos no permitidos
    // Dentro de lo permitido, aplica el filtro elegido en el selector
    return filtroSegmento === "TODOS" || segOp === filtroSegmento;
}

// Restaurar sesión guardada: solo reactiva edición si el email NO es de solo lectura
if (usuarioGuardado) {
    let rolG = rolDeEmail(emailGuardado);
    if (rolG) { rolVista = rolG; modoEdicion = false; filtroSegmento = SEGMENTO_POR_ROL[rolG] || "TODOS"; }
    else { modoEdicion = true; }
}

/* ── Auth state listener ── */
auth.onAuthStateChanged(user => {
    if (user) {
        usuarioActual = user.displayName || user.email.split('@')[0];
        localStorage.setItem("entrenadorActivo", usuarioActual);
        localStorage.setItem("emailActivo", (user.email || "").toLowerCase());
        document.getElementById('loginModal') && (document.getElementById('loginModal').style.display = 'none');

        // Ahora que hay sesión, Firebase permite leer: enganchamos la escucha de datos
        iniciarEscuchaDatos();

        // Chequeo de bloqueo (por base de datos)
        if (estaBloqueado(user.email)) {
            Swal.fire({ title: 'Usuario bloqueado', text: 'Tu acceso fue deshabilitado. Contactá al administrador.', icon: 'error', allowOutsideClick: false })
                .then(() => { auth.signOut(); });
            return;
        }

        let rol = (typeof rolDeEmail === 'function') ? rolDeEmail(user.email) : null;
        if (rol) {
            // Solo lectura (supervisor / gerente / lectura)
            rolVista = rol; modoEdicion = false;
            filtroSegmento = SEGMENTO_POR_ROL[rol] || "TODOS";
            aplicarModoSoloLectura();
            aplicarVisibilidadPanel(); aplicarVisibilidadExportacion(); poblarSelectorSegmentos();
            renderizarSesiones && renderizarSesiones(); renderizarActividades && renderizarActividades();
        } else {
            // Admin / edición
            rolVista = null; modoEdicion = true;
            aplicarInterfazLogueada();
            aplicarVisibilidadPanel(); aplicarVisibilidadExportacion(); poblarSelectorSegmentos();
            crearEncabezado(); crearTabla(); renderizarSesiones(); renderizarActividades();
        }
    } else {
        modoEdicion = false; rolVista = null;
        usuarioActual = "Sistema";
        localStorage.removeItem("entrenadorActivo"); localStorage.removeItem("emailActivo");
        // Reset visual al estado "sin login": solo Operadores, sin tablero, sin panel admin
        filtroSegmento = "Operador";
        let panelAdmin = document.getElementById("panelAdmin"); if (panelAdmin) panelAdmin.style.display = "none";
        document.querySelectorAll('.admin-only').forEach(btn => btn.style.display = 'none');
        let btnCfg = document.getElementById("btnConfigUsuarios"); if (btnCfg) btnCfg.style.display = "none";
        let btnLogin = document.getElementById("btnLogin"); if (btnLogin) { btnLogin.innerHTML = "🔒 Activar Edición"; btnLogin.style.backgroundColor = "#34495e"; }
        // Cargar datos (lectura abierta) y aplicar restricciones de segmento del público
        iniciarEscuchaDatos();
        poblarSelectorSegmentos();
        aplicarVisibilidadPanel(); aplicarVisibilidadExportacion();
        crearEncabezado(); crearTabla(); actualizarDashboard();
    }
});

async function iniciarSesion() {
    const email = document.getElementById('emailInput') ? document.getElementById('emailInput').value : '';
    const pass  = document.getElementById('passwordInput') ? document.getElementById('passwordInput').value : '';
    if (!email || !pass) { Swal.fire('Error', 'Ingresá tu email y contraseña.', 'error'); return; }
    try {
        await auth.signInWithEmailAndPassword(email, pass);
        Swal.close();
    } catch (e) {
        Swal.fire('Error', 'Usuario o contraseña incorrectos.', 'error');
    }
}

async function cerrarSesion() {
    await auth.signOut();
    modoEdicion = false;
    usuarioActual = "Sistema";
    localStorage.removeItem("entrenadorActivo");
    location.reload();
}

/* -------------------- MAPA DE CODIGOS DEFAULT -------------------- */
const mapaCodigosDefault = {
    "CE00000039": "CREDIWARE", "CE00000089": "SEGURCOOP", "CE00000003": "CREDICOOP", "CR00000003": "CREDICOOP",
    "CE00000004": "TELESOFT", "CR00000004": "TELESOFT", "CE00000071": "DENUNCIA DE CELULAR - TARJETAS Y BLOQUEO DE MODO (COLA 57)",
    "CE00000099": "DENUNCIA DE CELULAR - TARJETAS Y BLOQUEO DE MODO (COLA 57)", "CE00000074": "ENTIDADES PROCESADAS Y NO PROCESADAS POR CABAL",
    "CR00000051": "ENTIDADES PROCESADAS Y NO PROCESADAS POR CABAL", "CE00000076": "ENTIDADES PROCESADAS Y NO PROCESADAS POR CABAL",
    "CR00000050": "ENTIDADES PROCESADAS Y NO PROCESADAS POR CABAL", "CE00000090": "ENTIDADES PROCESADAS Y NO PROCESADAS POR CABAL",
    "CR00000053": "ENTIDADES PROCESADAS Y NO PROCESADAS POR CABAL", "CE00000009": "ENTIDADES PROCESADAS Y NO PROCESADAS POR CABAL",
    "CR00000009": "ENTIDADES PROCESADAS Y NO PROCESADAS POR CABAL", "CE00000091": "TARJETA COTO INTELIGENTE",
    "CR00000049": "TARJETA COTO INTELIGENTE", "CE00000006": "TARJETA COTO INTELIGENTE", "CR00000006": "TARJETA COTO INTELIGENTE",
    "CE00000023": "MANUAL PARA LA ESTANDARIZACIÓN DE LA ATENCIÓN A USUARIOS", "CR00000014": "MANUAL PARA LA ESTANDARIZACIÓN DE LA ATENCIÓN A USUARIOS",
    "CE00000069": "MANUAL PARA LA ESTANDARIZACIÓN DE LA ATENCIÓN A USUARIOS", "CE00000070": "PRECARGADAS SOCIALES Y NO SOCIALES",
    "CR00000040": "PRECARGADAS SOCIALES Y NO SOCIALES", "CE00000067": "PRECARGADAS SOCIALES Y NO SOCIALES",
    "CR00000035": "PRECARGADAS SOCIALES Y NO SOCIALES", "CE00000008": "PRECARGADAS SOCIALES Y NO SOCIALES",
    "CE00000075": "PRECARGADAS SOCIALES Y NO SOCIALES", "CR00000047": "PRECARGADAS SOCIALES Y NO SOCIALES",
    "CR00000020": "VERIFICACIÓN EN LÍNEA (INICIALES)", "CE00000007": "COMERCIOS", "CR00000007": "COMERCIOS",
    "CR00000048": "COMERCIOS", "CE00000077": "COMERCIOS", "CE00000102": "MODIFICACIÓN DOMICILIO DE TARJETAS (COLA 56)",
    "CR00000028": "MODIFICACIÓN DOMICILIO DE TARJETAS (COLA 56)", "CE00000085": "MODIFICACIÓN DOMICILIO DE TARJETAS (COLA 56)",
    "CE00000087": "CHAT MDA", "CE00000068": "BPI", "CR00000032": "BPI", "CE00000092": "SIPAGO", "CR00000033": "SIPAGO",
    "CE00000063": "BIE", "CR00000021": "BIE", "CE00000072": "BIE", "CR00000052": "BIE", "CE00000052": "NUEVA BANCA INTERNET",
    "CR00000055": "NUEVA BANCA INTERNET", "CE00000073": "MI PAGO", "CR00000045": "MI PAGO", "CE00000080": "CHAT TARJETAS",
    "CR00000031": "CHAT TARJETAS", "CE00000055": "CHAT TARJETAS", "CE00000083": "AUTORIZACIONES", "CR00000043": "AUTORIZACIONES",
    "CE00000086": "NORMAS ISO - MONITOREO - CONCIENTIZACION", "CE00000046": "NORMAS ISO - MONITOREO - CONCIENTIZACION",
    "CE00000095": "NORMAS ISO - MONITOREO - CONCIENTIZACION", "CE00000098": "NORMAS ISO - MONITOREO - CONCIENTIZACION",
    "CE00000011": "CALIDAD DE ATENCION", "CR00000011": "CALIDAD DE ATENCION", "CE00000096": "6 SOMBREROS PARA PENSAR",
    "CE00000038": "CABAL BBVA", "CE00000084": "DISTRIBUCIÓN DE PIEZAS", "CR00000029": "DISTRIBUCIÓN DE PIEZAS",
    "CR00000042": "BCCL", "CE00000002": "SISTEMA DE TARJETAS DE CRÉDITO Y DÉBITO",
    "CR00000002": "SISTEMA DE TARJETAS DE CRÉDITO Y DÉBITO", "CE00000051": "COMEX", "CE00000057": "CHEQUES (ECHEQ-FISICO-MOVIL)",
    "CR00000034": "CHEQUES (ECHEQ-FISICO-MOVIL)", "CE00000031": "MÓDULO AUTORIZADOR- INGRESO ONLINE", "CE00000061": "DENUNCIAS",
    "CR00000025": "DENUNCIAS", "CE00000101": "SUITE CRM - USUARIOS", "CE00000103": "BOTMAKER"
};

let mapaLocal = JSON.parse(localStorage.getItem("mapaCodigos"));
let mapaCodigos = (mapaLocal && Object.keys(mapaLocal).length > 0) ? mapaLocal : mapaCodigosDefault;

let cursos = [...new Set(Object.values(mapaCodigos))]; 
let operadores = [];
let sesiones = [];
let actividades = [];
let historialAuditoria = []; 

let tabla = document.querySelector("#tabla tbody");
let encabezado = document.getElementById("encabezado");
let chart;
let chartTopCursos, chartNotas; 

/* -------------------- 🔥 SINCRONIZACIÓN MAESTRA 🔥 -------------------- */
// IMPORTANTE: update() y no set(). set() reemplaza TODO el nodo GAC_Sistema con exactamente
// lo que se le pasa acá -- cualquier campo que no esté en este objeto (bitacoraPlanificacion,
// seguimientoSeleccion, notificacionAdriana) quedaría BORRADO del servidor, no "sin tocar".
// Con set() esto causaba que la bitácora diaria se borrara cada vez que CUALQUIER otra acción
// del sistema llamaba a guardarDatos(). update() sólo toca las claves que se le pasan y deja
// el resto del nodo intacto, sea cual sea el orden en que terminen las escrituras concurrentes.
//
// PERO update() con un array ENTERO todavía tiene el mismo problema puertas adentro del array:
// si esta pestaña quedó un rato sin sincronizar (laptop en reposo, wifi cortada) y mientras
// tanto alguien más agregó un requerimiento, cargó un operador o editó un comentario desde OTRA
// pestaña, guardar el array completo de ESTA pestaña (que no sabe nada de ese cambio) lo borra
// sin que nadie lo note. Por eso sesiones/operadores/actividades se fusionan por id/nombre con
// lo que haya en el servidor justo antes de guardar, en vez de pisarlos a ciegas.
function fusionarPorClave(localArr, remotoArr, getClave) {
    let mapa = new Map();
    let sinClave = 0;
    const agregar = (x) => {
        if (!x) return;
        let clave;
        try { clave = getClave(x); } catch (e) { clave = undefined; }
        // Un registro viejo/mal cargado sin id o nombre no puede explotar la fusión de TODOS los
        // demás: se le da una clave sintética única para que se conserve igual en vez de cortar
        // el guardado entero (eso era lo que dejaba sin guardar comentarios, desarchivados, etc.
        // apenas había un solo registro roto en cualquier parte de la base).
        if (clave === undefined || clave === null || clave === '') clave = '__sinclave_' + (sinClave++);
        mapa.set(clave, x);
    };
    (remotoArr || []).forEach(agregar);
    (localArr || []).forEach(agregar); // lo local pisa lo remoto si coinciden
    return Array.from(mapa.values());
}

async function guardarDatos() {
    if (operadores.length > 0) {
        _guardadosEnCurso++;
        try {
            const snap = await db.ref('GAC_Sistema').once('value');
            const remoto = snap.val() || {};

            let sesionesFusionadas = fusionarPorClave(sesiones, remoto.sesiones, s => s.id.toString());
            let operadoresFusionados = fusionarPorClave(operadores, remoto.operadores, o => o.nombre);
            let actividadesFusionadas = fusionarPorClave(actividades, remoto.actividades, a => a.id.toString());
            normalizarFechasCargadas(sesionesFusionadas, actividadesFusionadas);

            await db.ref('GAC_Sistema').update({ mapaCodigos, operadores: operadoresFusionados, sesiones: sesionesFusionadas, actividades: actividadesFusionadas, historialAuditoria, reglasNoAplica });

            // Reflejar la fusión en memoria: si alguien más agregó algo mientras esta pestaña
            // estaba desincronizada, aparece ahora en pantalla en vez de esperar al próximo evento.
            sesiones = sesionesFusionadas;
            operadores = operadoresFusionados;
            actividades = actividadesFusionadas;
            return true;
        } catch (err) {
            console.error('Error al guardar:', err);
            if (err.code === 'PERMISSION_DENIED') {
                Swal.fire({ icon: 'error', title: 'Sin permiso', text: 'No podés guardar cambios. Activá la edición con tu usuario.', timer: 3000, showConfirmButton: false });
            } else {
                Swal.fire({ icon: 'error', title: 'No se pudo guardar', text: 'Revisá tu conexión e intentá de nuevo. Si vuelve a pasar, avisale a soporte: ' + (err && err.message || err), timer: 5000, showConfirmButton: false });
            }
            return false;
        } finally {
            _guardadosEnCurso--;
        }
    }
    return false;
}

// Para las pocas acciones que de verdad necesitan borrar un registro (no sólo editarlo): la
// fusión de guardarDatos() nunca elimina nada que siga estando en el servidor, así que un
// eliminarSesion()/eliminarActividad()/eliminarDefinitivo() tiene que guardar sin fusionar.
async function guardarDatosForzado() {
    if (operadores.length > 0) {
        _guardadosEnCurso++;
        try {
            await db.ref('GAC_Sistema').update({ mapaCodigos, operadores, sesiones, actividades, historialAuditoria, reglasNoAplica });
        } catch (err) {
            console.error('Error al guardar:', err);
            if (err.code === 'PERMISSION_DENIED') {
                Swal.fire({ icon: 'error', title: 'Sin permiso', text: 'No podés guardar cambios. Activá la edición con tu usuario.', timer: 3000, showConfirmButton: false });
            } else {
                Swal.fire({ icon: 'error', title: 'No se pudo guardar', text: 'Revisá tu conexión e intentá de nuevo. Si vuelve a pasar, avisale a soporte: ' + (err && err.message || err), timer: 5000, showConfirmButton: false });
            }
        } finally {
            _guardadosEnCurso--;
        }
    }
}

// Agrega una sesión/actividad nueva al array usando una TRANSACCIÓN de Firebase: a diferencia de
// guardarDatos() (que lee el array entero, lo fusiona y recién después lo escribe en dos pasos
// separados), acá Firebase le entrega a la función el valor MÁS ACTUAL del server en el momento
// exacto de escribir y, si alguien más guardó justo en el medio, la reintenta sola con el dato
// nuevo. Esto es lo único que evita de raíz que un alta nueva se pierda cuando dos personas
// guardan casi al mismo tiempo (el combo leer-fusionar-escribir separado en pasos SIEMPRE puede
// perder una de las dos si la segunda escritura ocurre entre el paso 1 y el paso 3 de la otra).
async function agregarSesionAtomico(nuevaSesion) {
    try {
        const resultado = await db.ref('GAC_Sistema/sesiones').transaction(actual => {
            let arr = actual || [];
            arr.push(nuevaSesion);
            return arr;
        });
        return !!(resultado && resultado.committed);
    } catch (err) {
        console.error('Error al agregar sesión:', err);
        if (err.code === 'PERMISSION_DENIED') {
            Swal.fire({ icon: 'error', title: 'Sin permiso', text: 'No podés guardar cambios. Activá la edición con tu usuario.', timer: 3000, showConfirmButton: false });
        } else {
            Swal.fire({ icon: 'error', title: 'No se pudo guardar', text: 'Revisá tu conexión e intentá de nuevo. Si vuelve a pasar, avisale a soporte: ' + (err && err.message || err), timer: 5000, showConfirmButton: false });
        }
        return false;
    }
}

async function agregarActividadAtomico(nuevaActividad) {
    try {
        const resultado = await db.ref('GAC_Sistema/actividades').transaction(actual => {
            let arr = actual || [];
            arr.push(nuevaActividad);
            return arr;
        });
        return !!(resultado && resultado.committed);
    } catch (err) {
        console.error('Error al agregar actividad:', err);
        if (err.code === 'PERMISSION_DENIED') {
            Swal.fire({ icon: 'error', title: 'Sin permiso', text: 'No podés guardar cambios. Activá la edición con tu usuario.', timer: 3000, showConfirmButton: false });
        } else {
            Swal.fire({ icon: 'error', title: 'No se pudo guardar', text: 'Revisá tu conexión e intentá de nuevo. Si vuelve a pasar, avisale a soporte: ' + (err && err.message || err), timer: 5000, showConfirmButton: false });
        }
        return false;
    }
}

// Saca uno o más elementos de un array compartido (sesiones/actividades/operadores) con la misma
// transacción atómica que agregarSesionAtomico(): guardarDatosForzado() (el borrado "a la fuerza"
// de antes) escribía el array entero tal cual estaba en ESTA pestaña en ese instante, sin leer
// primero el servidor -- si otra pestaña había guardado algo que esta no tenía todavía, ese
// cambio se perdía sin aviso, y si la escritura de otra pestaña llegaba un instante después con
// el registro "borrado" todavía adentro, el borrado ni siquiera quedaba. Acá Firebase entrega el
// valor más actual en el momento de escribir, aplica el filtro sobre ESO y listo.
async function eliminarDeArrayAtomico(nombreArray, mantenerSi) {
    try {
        const resultado = await db.ref(`GAC_Sistema/${nombreArray}`).transaction(actual => {
            let arr = actual || [];
            return arr.filter(mantenerSi);
        });
        return !!(resultado && resultado.committed);
    } catch (err) {
        console.error(`Error al eliminar de ${nombreArray}:`, err);
        if (err.code === 'PERMISSION_DENIED') {
            Swal.fire({ icon: 'error', title: 'Sin permiso', text: 'No podés guardar cambios. Activá la edición con tu usuario.', timer: 3000, showConfirmButton: false });
        } else {
            Swal.fire({ icon: 'error', title: 'No se pudo guardar', text: 'Revisá tu conexión e intentá de nuevo. Si vuelve a pasar, avisale a soporte: ' + (err && err.message || err), timer: 5000, showConfirmButton: false });
        }
        return false;
    }
}

// Igual que guardarCampoDeSesion pero para UN operador puntual, ubicado por nombre en vez de id.
// Lo mismo que con las sesiones: cargar una nota en la Matriz es la acción más frecuente de todo
// el sistema (muchas personas evaluando operadores distintos al mismo tiempo), así que depender
// de leer-fusionar-escribir el array de operadores ENTERO en guardarDatos() es la forma más fácil
// de que una carga se pierda si dos guardados caen casi juntos. Esto escribe sólo ese campo.
async function guardarCampoDeOperador(nombreOperador, campo, valor) {
    try {
        const snap = await db.ref('GAC_Sistema/operadores').once('value');
        const remotoArr = snap.val() || [];
        const idx = remotoArr.findIndex(o => o && o.nombre === nombreOperador);
        if (idx === -1) {
            return await guardarDatos();
        }
        await db.ref(`GAC_Sistema/operadores/${idx}/${campo}`).set(valor);
        return true;
    } catch (err) {
        console.error('Error al guardar campo de operador:', err);
        if (err.code === 'PERMISSION_DENIED') {
            Swal.fire({ icon: 'error', title: 'Sin permiso', text: 'No podés guardar cambios. Activá la edición con tu usuario.', timer: 3000, showConfirmButton: false });
        } else {
            Swal.fire({ icon: 'error', title: 'No se pudo guardar', text: 'Revisá tu conexión e intentá de nuevo. Si vuelve a pasar, avisale a soporte: ' + (err && err.message || err), timer: 5000, showConfirmButton: false });
        }
        return false;
    }
}

// Escribe UN SOLO campo de UNA sesión puntual, directo a su índice actual en el servidor -- ni
// siquiera la fusión por id de guardarDatos() alcanza acá: si otra pestaña desactualizada guarda
// CUALQUIER cosa mientras tanto, su copia vieja de ESTE MISMO requerimiento puede pisar el campo
// que se acaba de editar (gana lo local de quien guardó después, sea cual sea el campo). Esta
// función no toca el resto del requerimiento ni de los demás: sólo ese campo, en su posición
// real en el servidor en este instante. Devuelve true/false según si se pudo guardar.
async function guardarCampoDeSesion(idSesion, campo, valor) {
    try {
        const snap = await db.ref('GAC_Sistema/sesiones').once('value');
        const remotoArr = snap.val() || [];
        const idx = remotoArr.findIndex(s => s && s.id && s.id.toString() === idSesion.toString());
        if (idx === -1) {
            // Todavía no existe en el servidor (sesión nueva sin guardar aún) -> guardado normal.
            return await guardarDatos();
        }
        await db.ref(`GAC_Sistema/sesiones/${idx}/${campo}`).set(valor);
        return true;
    } catch (err) {
        console.error('Error al guardar campo de sesión:', err);
        if (err.code === 'PERMISSION_DENIED') {
            Swal.fire({ icon: 'error', title: 'Sin permiso', text: 'No podés guardar cambios. Activá la edición con tu usuario.', timer: 3000, showConfirmButton: false });
        } else {
            Swal.fire({ icon: 'error', title: 'No se pudo guardar', text: 'Revisá tu conexión e intentá de nuevo. Si vuelve a pasar, avisale a soporte: ' + (err && err.message || err), timer: 5000, showConfirmButton: false });
        }
        return false;
    }
}

// Igual que guardarCampoDeSesion pero para varios campos a la vez (ej: editar todo el requerimiento).
async function guardarCamposDeSesion(idSesion, cambios) {
    try {
        const snap = await db.ref('GAC_Sistema/sesiones').once('value');
        const remotoArr = snap.val() || [];
        const idx = remotoArr.findIndex(s => s && s.id && s.id.toString() === idSesion.toString());
        if (idx === -1) {
            return await guardarDatos();
        }
        await db.ref(`GAC_Sistema/sesiones/${idx}`).update(cambios);
        return true;
    } catch (err) {
        console.error('Error al guardar campos de sesión:', err);
        if (err.code === 'PERMISSION_DENIED') {
            Swal.fire({ icon: 'error', title: 'Sin permiso', text: 'No podés guardar cambios. Activá la edición con tu usuario.', timer: 3000, showConfirmButton: false });
        } else {
            Swal.fire({ icon: 'error', title: 'No se pudo guardar', text: 'Revisá tu conexión e intentá de nuevo. Si vuelve a pasar, avisale a soporte: ' + (err && err.message || err), timer: 5000, showConfirmButton: false });
        }
        return false;
    }
}

// Igual, para actividades (agenda de entrenadores).
async function guardarCamposDeActividad(idActividad, cambios) {
    try {
        const snap = await db.ref('GAC_Sistema/actividades').once('value');
        const remotoArr = snap.val() || [];
        const idx = remotoArr.findIndex(a => a && a.id && a.id.toString() === idActividad.toString());
        if (idx === -1) {
            return await guardarDatos();
        }
        await db.ref(`GAC_Sistema/actividades/${idx}`).update(cambios);
        return true;
    } catch (err) {
        console.error('Error al guardar campos de actividad:', err);
        if (err.code === 'PERMISSION_DENIED') {
            Swal.fire({ icon: 'error', title: 'Sin permiso', text: 'No podés guardar cambios. Activá la edición con tu usuario.', timer: 3000, showConfirmButton: false });
        } else {
            Swal.fire({ icon: 'error', title: 'No se pudo guardar', text: 'Revisá tu conexión e intentá de nuevo. Si vuelve a pasar, avisale a soporte: ' + (err && err.message || err), timer: 5000, showConfirmButton: false });
        }
        return false;
    }
}

// Guarda sólo los campos indicados (bitacoraPlanificacion, seguimientoSeleccion, notificacionAdriana)
// con update() sobre el mismo path que ya usa guardarDatos() -> mismos permisos, y al ser update()
// (no set()) no pisa el resto del nodo. Nunca tira: si falla, avisa y deja seguir la UI en vez de
// cortar en silencio (eso era lo que hacía parecer que la bitácora "no dejaba escribir").
async function guardarCampoGAC(cambios) {
    try {
        await db.ref('GAC_Sistema').update(cambios);
        return true;
    } catch (err) {
        console.error('Error al guardar:', err);
        if (err.code === 'PERMISSION_DENIED') {
            Swal.fire({ icon: 'error', title: 'Sin permiso', text: 'No podés guardar cambios. Activá la edición con tu usuario.', timer: 3000, showConfirmButton: false });
        } else {
            Swal.fire({ icon: 'error', title: 'No se pudo guardar', text: 'Revisá tu conexión e intentá de nuevo.', timer: 3000, showConfirmButton: false });
        }
        return false;
    }
}

function registrarAccion(detalle, usuarioEspecial = null) {
    if (!modoEdicion && !usuarioEspecial) return;
    let now = new Date();
    let fechaFormat = now.getDate().toString().padStart(2, '0') + '/' + (now.getMonth()+1).toString().padStart(2, '0') + ' ' + now.getHours().toString().padStart(2, '0') + ':' + now.getMinutes().toString().padStart(2, '0') + 'hs';
    let userToLog = usuarioEspecial ? `Invitado (${usuarioEspecial})` : usuarioActual;

    historialAuditoria.unshift({ fecha: fechaFormat, usuario: userToLog, detalle: detalle });
    if(historialAuditoria.length > 300) historialAuditoria.pop();
    // Guarda SÓLO el log de auditoría, en su propio update() -- no guardarDatos(). Si esto llamara
    // a guardarDatos(), cada acción (incluidos los borrados) dispararía una fusión de
    // sesiones/operadores/actividades en un momento que no le corresponde a esta función: por
    // ejemplo, un eliminarSesion() podría ver "revivido" el registro que acaba de borrar, porque
    // la fusión toma del servidor cualquier id que ya no esté en memoria local. Quien cambia esos
    // datos ya llama a guardarDatos()/guardarDatosForzado() por su cuenta justo después.
    //
    // PERO no se escribe en el acto: cualquier escritura en GAC_Sistema dispara el listener 'value'
    // en el momento, y ese listener recarga mapaCodigos/operadores/sesiones desde el servidor. Como
    // casi todas las acciones hacen "cambiar en memoria → registrarAccion() → guardarDatos()", escribir
    // acá pisaba el cambio recién hecho antes de que se guardara (así se perdían las importaciones de
    // cursos y los productos nuevos). Por eso la auditoría se guarda un instante después, y si hay un
    // guardarDatos() en curso, espera a que termine.
    programarGuardadoAuditoria();
}

let _guardadosEnCurso = 0;
let _timerAuditoria = null;
function programarGuardadoAuditoria(demora = 400) {
    clearTimeout(_timerAuditoria);
    _timerAuditoria = setTimeout(() => {
        if (_guardadosEnCurso > 0) { programarGuardadoAuditoria(300); return; }
        _timerAuditoria = null;
        guardarCampoGAC({ historialAuditoria });
    }, demora);
}

let _dataListenerAttached = false;
function iniciarEscuchaDatos() {
    if (_dataListenerAttached) return; // no enganchar dos veces
    _dataListenerAttached = true;
    db.ref('GAC_Sistema').on('value', (snapshot) => {
        const data = snapshot.val();
        if (data) {
            if (data.mapaCodigos) mapaCodigos = data.mapaCodigos;
            cursos = [...new Set(Object.values(mapaCodigos))];

            if (data.operadores) { 
                operadores = data.operadores; 
                operadores.forEach(op => { 
                    if (!op.estados) op.estados = {}; 
                    if(op.activo === undefined) op.activo = true; 
                }); 
            } else { operadores = []; }

            sesiones = data.sesiones || [];
            actividades = data.actividades || [];
            normalizarFechasCargadas(sesiones, actividades);
            historialAuditoria = data.historialAuditoria || [];
            reglasNoAplica = data.reglasNoAplica || {};
            bitacoraPlanificacion = data.bitacoraPlanificacion || {};
            seguimientoSeleccion = data.seguimientoSeleccion || [];
            notificacionAdriana = data.notificacionAdriana || null;

            aplicarInterfazLogueada();
            crearEncabezado();
            actualizarFiltros();
            crearTabla();
            renderizarSesiones();
            renderizarActividades();
            actualizarDashboard();
            mostrarNotificacionAdrianaSiHay();
        } else {
            console.warn("⚠️ La base de datos en la nube parece estar vacía.");
        }
    }, (error) => {
        console.warn("No se pudo leer la base (¿sin sesión?):", error && error.message);
    });

    // Cargar la config de usuarios (perfiles/bloqueos) para el control de acceso por roles
    db.ref('usuarios_config').on('value', (snap) => {
        usuariosConfig = snap.val() || {};
        // Si hay una sesión activa, reevaluar su rol por si cambió su perfil/bloqueo
        if (auth.currentUser) reaplicarRolActual(auth.currentUser);
    }, (err) => {
        console.warn("No se pudo leer usuarios_config:", err && err.message);
    });
}

// Reaplica el rol del usuario actual según la config vigente (sin recargar la página)
function reaplicarRolActual(user) {
    if (!user) return;
    if (estaBloqueado(user.email)) {
        Swal.fire({ title: 'Usuario bloqueado', text: 'Tu acceso fue deshabilitado. Contactá al administrador.', icon: 'error', allowOutsideClick: false })
            .then(() => { auth.signOut(); });
        return;
    }
    let rol = rolDeEmail(user.email);
    if (rol) {
        rolVista = rol; modoEdicion = false;
        filtroSegmento = SEGMENTO_POR_ROL[rol] || "TODOS";
        aplicarModoSoloLectura();
    } else {
        rolVista = null; modoEdicion = true;
        aplicarInterfazLogueada();
        crearEncabezado(); crearTabla();
    }
    aplicarVisibilidadPanel(); aplicarVisibilidadExportacion(); poblarSelectorSegmentos();
}

/* -------------------- 👥 PANEL ABM DE USUARIOS (solo admin) -------------------- */

// ¿El usuario actual puede administrar usuarios? Solo los admin fijos.
function puedeAdministrarUsuarios() {
    return auth.currentUser && esAdminFijo(auth.currentUser.email);
}

// Abre el panel de configuración de usuarios
async function abrirPanelUsuarios() {
    if (!puedeAdministrarUsuarios()) { Swal.fire('Acceso denegado', 'Solo los administradores pueden gestionar usuarios.', 'warning'); return; }

    const perfilLabel = { lectura: 'Visualización', edicion: 'Visualización + Edición', supervisor: 'Supervisor', gerente: 'Gerente' };
    let filas = Object.entries(usuariosConfig).map(([id, u]) => {
        let estado = u.bloqueado ? '<span style="color:#c0392b;font-weight:bold;">🚫 Bloqueado</span>' : '<span style="color:#27ae60;font-weight:bold;">✅ Activo</span>';
        let panelTag = u.verPanel ? ' <span style="background:#8e44ad;color:white;font-size:10px;padding:1px 6px;border-radius:8px;">📈 Panel</span>' : '';
        let segs = Array.isArray(u.segmentos) ? u.segmentos.filter(s => s !== 'Operador') : [];
        let segsTag = segs.length ? ` <span style="color:#555;font-size:10px;">+ ${segs.join(', ')}</span>` : '';
        return `<tr style="border-bottom:1px solid #eee;">
            <td style="padding:8px;text-align:left;font-size:12px;">${u.email}</td>
            <td style="padding:8px;font-size:12px;">${perfilLabel[u.perfil] || u.perfil}${segsTag}${panelTag}</td>
            <td style="padding:8px;font-size:12px;">${estado}</td>
            <td style="padding:8px;white-space:nowrap;">
                <button onclick="resetPassUsuario('${u.email}')" title="Restablecer contraseña" style="background:#f39c12;color:white;border:none;border-radius:4px;padding:4px 7px;margin:1px;cursor:pointer;">🔑</button>
                <button onclick="toggleBloqueoUsuario('${id}')" title="${u.bloqueado ? 'Desbloquear' : 'Bloquear'}" style="background:${u.bloqueado ? '#27ae60' : '#c0392b'};color:white;border:none;border-radius:4px;padding:4px 7px;margin:1px;cursor:pointer;">${u.bloqueado ? '🔓' : '🔒'}</button>
                <button onclick="cambiarPerfilUsuario('${id}')" title="Editar perfil" style="background:#2980b9;color:white;border:none;border-radius:4px;padding:4px 7px;margin:1px;cursor:pointer;">✏️</button>
                <button onclick="eliminarUsuario('${id}')" title="Eliminar usuario" style="background:#7f2d1c;color:white;border:none;border-radius:4px;padding:4px 7px;margin:1px;cursor:pointer;">🗑️</button>
            </td></tr>`;
    }).join('');

    if (!filas) filas = `<tr><td colspan="4" style="padding:15px;color:#999;">Todavía no hay usuarios cargados. Creá el primero.</td></tr>`;

    await Swal.fire({
        title: '👥 Configuración de usuarios',
        width: 700,
        html: `<div style="text-align:right;margin-bottom:10px;">
                    <button onclick="crearUsuarioNuevo()" style="background:#27ae60;color:white;border:none;border-radius:5px;padding:8px 14px;font-weight:bold;cursor:pointer;">➕ Crear usuario</button>
               </div>
               <div style="max-height:340px;overflow-y:auto;border:1px solid #eee;border-radius:6px;">
                    <table style="width:100%;border-collapse:collapse;">
                        <thead><tr style="background:#f5f5f5;position:sticky;top:0;">
                            <th style="padding:8px;text-align:left;font-size:12px;">Email</th>
                            <th style="padding:8px;font-size:12px;">Perfil</th>
                            <th style="padding:8px;font-size:12px;">Estado</th>
                            <th style="padding:8px;font-size:12px;">Acciones</th>
                        </tr></thead>
                        <tbody>${filas}</tbody>
                    </table>
               </div>
               <p style="font-size:11px;color:#999;margin-top:8px;">Los administradores (${ADMINS_FIJOS.length}) siempre tienen edición y no aparecen en esta lista.</p>`,
        showConfirmButton: true, confirmButtonText: 'Cerrar'
    });
}

// Crea un usuario nuevo usando una app secundaria (para no desloguear al admin)
async function crearUsuarioNuevo() {
    const { value: form } = await Swal.fire({
        title: 'Crear usuario nuevo',
        html: `<input id="nu-email" class="swal2-input" placeholder="email@cabal.coop" type="email">
               <input id="nu-pass" class="swal2-input" placeholder="Contraseña (mín. 6)" type="text">
               <select id="nu-perfil" class="swal2-select" style="width:90%;padding:8px;">
                    <option value="lectura">Visualización</option>
                    <option value="edicion">Visualización + Edición</option>
               </select>
               <div style="text-align:left;padding:8px 5%;font-size:13px;">
                    <b>¿Qué segmentos puede ver?</b>
                    <label style="display:block;margin-top:4px;"><input type="checkbox" checked disabled> Operadores <span style="color:#999;">(siempre)</span></label>
                    <label style="display:block;"><input type="checkbox" class="nu-seg" value="Líder"> Líderes</label>
                    <label style="display:block;"><input type="checkbox" class="nu-seg" value="Supervisor"> Supervisores</label>
                    <label style="display:block;"><input type="checkbox" class="nu-seg" value="Analista"> Analistas</label>
               </div>
               <label style="display:block;margin-top:6px;font-size:14px;text-align:left;padding-left:5%;">
                    <input type="checkbox" id="nu-panel"> Ve el Tablero de Jefatura
               </label>`,
        showCancelButton: true, confirmButtonText: 'Crear',
        preConfirm: () => {
            let email = document.getElementById('nu-email').value.trim().toLowerCase();
            let pass = document.getElementById('nu-pass').value;
            let perfil = document.getElementById('nu-perfil').value;
            let verPanel = document.getElementById('nu-panel').checked;
            let segmentos = ["Operador", ...Array.from(document.querySelectorAll('.nu-seg:checked')).map(c => c.value)];
            if (!email || !email.includes('@')) { Swal.showValidationMessage('Email inválido'); return false; }
            if (!pass || pass.length < 6) { Swal.showValidationMessage('La contraseña debe tener al menos 6 caracteres'); return false; }
            return { email, pass, perfil, verPanel, segmentos };
        }
    });
    if (!form) return;

    // App secundaria: crea el usuario sin tocar la sesión del admin
    let appSec;
    try {
        appSec = firebase.initializeApp(firebaseConfig, 'Secundaria_' + Date.now());
        const cred = await appSec.auth().createUserWithEmailAndPassword(form.email, form.pass);
        const uid = cred.user.uid;
        await db.ref('usuarios_config/' + uid).set({
            email: form.email, perfil: form.perfil, verPanel: form.verPanel, segmentos: form.segmentos, bloqueado: false,
            creadoPor: usuarioActual, fecha: new Date().toLocaleString('es-AR')
        });
        await appSec.auth().signOut();
        registrarAccion(`Creó el usuario ${form.email} (perfil: ${form.perfil})`);
        Swal.fire('¡Usuario creado!', `${form.email} ya puede ingresar.`, 'success').then(() => abrirPanelUsuarios());
    } catch (e) {
        let msg = e.code === 'auth/email-already-in-use' ? 'Ese email ya está registrado.' : (e.message || 'Error al crear el usuario.');
        Swal.fire('Error', msg, 'error');
    } finally {
        if (appSec) { try { await appSec.delete(); } catch (_) {} }
    }
}

// Bloquea o desbloquea un usuario (por base de datos)
async function toggleBloqueoUsuario(id) {
    let u = usuariosConfig[id]; if (!u) return;
    let nuevoEstado = !u.bloqueado;
    const { isConfirmed } = await Swal.fire({
        title: nuevoEstado ? '¿Bloquear usuario?' : '¿Desbloquear usuario?',
        text: `${u.email}`, icon: 'question', showCancelButton: true,
        confirmButtonText: nuevoEstado ? 'Bloquear' : 'Desbloquear',
        confirmButtonColor: nuevoEstado ? '#c0392b' : '#27ae60'
    });
    if (!isConfirmed) return;
    await db.ref('usuarios_config/' + id + '/bloqueado').set(nuevoEstado);
    registrarAccion(`${nuevoEstado ? 'Bloqueó' : 'Desbloqueó'} al usuario ${u.email}`);
    abrirPanelUsuarios();
}

// Cambia el perfil (visualización <-> edición) y el acceso al panel de un usuario
async function cambiarPerfilUsuario(id) {
    let u = usuariosConfig[id]; if (!u) return;
    let segsActuales = Array.isArray(u.segmentos) ? u.segmentos : [];
    const { value: form } = await Swal.fire({
        title: 'Editar perfil', 
        html: `<p style="font-size:13px;color:#555;margin-bottom:10px;">${u.email}</p>
               <select id="ep-perfil" class="swal2-select" style="width:90%;padding:8px;">
                    <option value="lectura" ${u.perfil === 'lectura' ? 'selected' : ''}>Visualización</option>
                    <option value="edicion" ${u.perfil === 'edicion' ? 'selected' : ''}>Visualización + Edición</option>
               </select>
               <div style="text-align:left;padding:8px 5%;font-size:13px;">
                    <b>¿Qué segmentos puede ver?</b>
                    <label style="display:block;margin-top:4px;"><input type="checkbox" checked disabled> Operadores <span style="color:#999;">(siempre)</span></label>
                    <label style="display:block;"><input type="checkbox" class="ep-seg" value="Líder" ${segsActuales.includes('Líder') ? 'checked' : ''}> Líderes</label>
                    <label style="display:block;"><input type="checkbox" class="ep-seg" value="Supervisor" ${segsActuales.includes('Supervisor') ? 'checked' : ''}> Supervisores</label>
                    <label style="display:block;"><input type="checkbox" class="ep-seg" value="Analista" ${segsActuales.includes('Analista') ? 'checked' : ''}> Analistas</label>
               </div>
               <label style="display:block;margin-top:6px;font-size:14px;text-align:left;padding-left:5%;">
                    <input type="checkbox" id="ep-panel" ${u.verPanel ? 'checked' : ''}> Ve el Tablero de Jefatura
               </label>`,
        showCancelButton: true, confirmButtonText: 'Guardar',
        preConfirm: () => ({
            perfil: document.getElementById('ep-perfil').value,
            verPanel: document.getElementById('ep-panel').checked,
            segmentos: ["Operador", ...Array.from(document.querySelectorAll('.ep-seg:checked')).map(c => c.value)]
        })
    });
    if (!form) return;
    await db.ref('usuarios_config/' + id).update({ perfil: form.perfil, verPanel: form.verPanel, segmentos: form.segmentos });
    registrarAccion(`Editó el perfil de ${u.email}: ${form.perfil}, segmentos [${form.segmentos.join(', ')}]${form.verPanel ? ', +panel' : ''}`);
    abrirPanelUsuarios();
}

// Envía mail de restablecimiento de contraseña
async function resetPassUsuario(email) {
    const { isConfirmed } = await Swal.fire({
        title: '¿Restablecer contraseña?',
        html: `Se enviará un correo a <b>${email}</b> con un enlace para que defina una contraseña nueva.`,
        icon: 'question', showCancelButton: true, confirmButtonText: 'Enviar correo'
    });
    if (!isConfirmed) return;
    try {
        await auth.sendPasswordResetEmail(email);
        registrarAccion(`Envió restablecimiento de contraseña a ${email}`);
        Swal.fire('Correo enviado', `${email} recibirá el enlace para cambiar su contraseña.`, 'success').then(() => abrirPanelUsuarios());
    } catch (e) {
        Swal.fire('Error', e.message || 'No se pudo enviar el correo.', 'error');
    }
}

// Elimina un usuario de la lista de configuración (pierde su perfil y acceso en el GIC)
async function eliminarUsuario(id) {
    let u = usuariosConfig[id]; if (!u) return;
    const { isConfirmed } = await Swal.fire({
        title: '¿Eliminar usuario?',
        html: `Se quitará a <b>${u.email}</b> de la lista y perderá su acceso al GIC.<br><br><span style="font-size:12px;color:#7f8c8d;">Nota: su cuenta de correo en el sistema de autenticación no se elimina desde acá; queda sin permisos.</span>`,
        icon: 'warning', showCancelButton: true, confirmButtonColor: '#c0392b',
        confirmButtonText: 'Sí, eliminar', cancelButtonText: 'Cancelar'
    });
    if (!isConfirmed) return;
    try {
        await db.ref('usuarios_config/' + id).remove();
        registrarAccion(`Eliminó al usuario ${u.email} de la configuración`);
        Swal.fire('Eliminado', `${u.email} fue quitado de la lista.`, 'success').then(() => abrirPanelUsuarios());
    } catch (e) {
        Swal.fire('Error', e.message || 'No se pudo eliminar.', 'error');
    }
}
iniciarEscuchaDatos();

/* -------------------- 🗂️ NAVEGACIÓN Y FILTROS -------------------- */
function cambiarModulo(idModulo, elementoBoton) {
    document.querySelectorAll('.modulo-contenido').forEach(modulo => modulo.classList.remove('activo'));
    if (idModulo === 'vista-tablero') actualizarTableroJefatura();
    document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
    document.getElementById(idModulo).classList.add('activo');
    elementoBoton.classList.add('active');
}

function actualizarFiltros() {
    let selectFiltro = document.getElementById("filtroProducto");
    if(selectFiltro) {
        selectFiltro.innerHTML = '<option value="TODOS">Todos los productos (General)</option>';
        cursos.forEach(c => { selectFiltro.innerHTML += `<option value="${c}">${c}</option>`; });
    }
}

// Rellena el selector de segmentos con SOLO los que el usuario actual puede ver
function poblarSelectorSegmentos() {
    let sel = document.getElementById("filtroSegmento");
    if (!sel) return;
    let email = (auth.currentUser && auth.currentUser.email) ? auth.currentUser.email : null;
    let permitidos = segmentosPermitidosDe(email);
    let labels = { Operador: "Operadores", Líder: "Líderes", Supervisor: "Supervisores", Analista: "Analistas de Calidad" };

    let opciones = "";
    // "Todos los segmentos" solo si ve más de uno
    if (permitidos.length > 1) opciones += `<option value="TODOS">👥 Todos los segmentos</option>`;
    permitidos.forEach(s => { opciones += `<option value="${s}">${labels[s] || s}</option>`; });
    sel.innerHTML = opciones;

    // Ajustar el filtro actual si quedó fuera de lo permitido
    if (filtroSegmento !== "TODOS" && !permitidos.includes(filtroSegmento)) {
        filtroSegmento = permitidos.length > 1 ? "TODOS" : permitidos[0];
    }
    if (permitidos.length === 1) filtroSegmento = permitidos[0]; // un solo segmento: fijo
    sel.value = filtroSegmento;
}

/* -------------------- 📈 DASHBOARD Y MÉTRICAS -------------------- */
// Cambia el segmento visible en la matriz y refresca todo
function cambiarSegmento(valor) {
    let email = (auth.currentUser && auth.currentUser.email) ? auth.currentUser.email : null;
    let permitidos = segmentosPermitidosDe(email);
    // Si el valor elegido no está permitido, se ignora y se reajusta
    if (valor && valor !== "TODOS" && !permitidos.includes(valor)) {
        poblarSelectorSegmentos();
        crearEncabezado(); crearTabla(); actualizarDashboard();
        return;
    }
    filtroSegmento = valor || "TODOS";
    crearEncabezado(); crearTabla(); actualizarDashboard();
}
function actualizarDashboard(){
    let filtro = document.getElementById("filtroProducto")?.value || "TODOS"; let opsActivos = operadores.filter(op => (mostrarBajas ? op.activo === false : op.activo !== false) && pasaFiltroSegmento(op)); let domTotalOp = document.getElementById("totalOperadores"); if(domTotalOp) domTotalOp.innerText = opsActivos.length; let domTotalCu = document.getElementById("totalCursos"); if(domTotalCu) domTotalCu.innerText = cursos.length;
    let total = 0, completos = 0, enProceso = 0, pendientes = 0; if (filtro === "TODOS") { opsActivos.forEach(op => { cursos.forEach(c => { let est = estadoEfectivo(op, c); if (est === "noaplica") return; total++; if (est === "verde") completos++; else if (est === "amarillo") enProceso++; else pendientes++; }); }); } else { opsActivos.forEach(op => { let est = estadoEfectivo(op, filtro); if (est === "noaplica") return; total++; if (est === "verde") completos++; else if (est === "amarillo") enProceso++; else pendientes++; }); }
    let domCob = document.getElementById("cobertura"); if(domCob) domCob.innerText = (total > 0 ? Math.round((completos / total) * 100) : 0) + "%"; let ctx = document.getElementById("grafico"); if(ctx) { if(chart) chart.destroy(); chart = new Chart(ctx, { type: "doughnut", data: { labels: ["Capacitados (Verde)", "En proceso (Amarillo)", "Pendientes (Rojo)"], datasets: [{ data: [completos, enProceso, pendientes], backgroundColor: ["#2ecc71", "#f1c40f", "#e74c3c"] }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { title: { display: true, text: filtro === "TODOS" ? "Métricas Generales" : `Métricas de: ${filtro}`, font: { size: 16 } } } } }); }
}

/* -------------------- 📈 TABLERO JEFATURA (CON GRUPOS DE TRATAMIENTO Y EXCEL) -------------------- */
// Dibuja el buscador "¿quiénes faltan?" arriba del tablero (una sola vez)
function renderizarBuscadorPendientes() {
    let vista = document.getElementById('vista-tablero');
    if (!vista) return;
    if (document.getElementById('buscador-pendientes')) { poblarSelectProductoPend(); return; }

    let cont = document.createElement('div');
    cont.id = 'buscador-pendientes';
    cont.style.cssText = 'background:white;border-radius:8px;box-shadow:0 4px 6px rgba(0,0,0,0.05);padding:20px;margin:20px;';
    cont.innerHTML = `
        <h3 style="color:#1f497d;margin:0 0 15px 0;"><i class="fa-solid fa-user-magnifying-glass"></i> ¿Quiénes faltan capacitar?</h3>
        <div style="display:flex;gap:12px;flex-wrap:wrap;align-items:end;margin-bottom:15px;">
            <div>
                <label style="font-size:12px;color:#555;display:block;margin-bottom:3px;">Producto</label>
                <select id="pend-producto" onchange="actualizarListaPendientes()" style="padding:8px;border-radius:5px;min-width:200px;"></select>
            </div>
            <div>
                <label style="font-size:12px;color:#555;display:block;margin-bottom:3px;">Estado</label>
                <select id="pend-estado" onchange="actualizarListaPendientes()" style="padding:8px;border-radius:5px;">
                    <option value="rojo">🔴 Pendiente</option>
                    <option value="amarillo">🟡 En proceso</option>
                    <option value="verde">🟢 Capacitado</option>
                    <option value="noaplica">🚫 No aplica</option>
                </select>
            </div>
            <div>
                <label style="font-size:12px;color:#555;display:block;margin-bottom:3px;">Segmento</label>
                <select id="pend-segmento" onchange="actualizarListaPendientes()" style="padding:8px;border-radius:5px;">
                    <option value="TODOS">Todos</option>
                    <option value="Operador">Operadores</option>
                    <option value="Líder">Líderes</option>
                    <option value="Supervisor">Supervisores</option>
                    <option value="Analista">Analistas</option>
                </select>
            </div>
        </div>
        <div id="pend-resultado"></div>`;
    // Insertar al principio del tablero
    vista.insertBefore(cont, vista.firstChild);
    poblarSelectProductoPend();
    actualizarListaPendientes();
}

function poblarSelectProductoPend() {
    let sel = document.getElementById('pend-producto');
    if (!sel) return;
    let actual = sel.value;
    sel.innerHTML = cursos.map(c => `<option value="${c}">${c}</option>`).join('');
    if (actual && cursos.includes(actual)) sel.value = actual;
}

// Arma la lista de operadores según producto + estado + segmento
function actualizarListaPendientes() {
    let producto = document.getElementById('pend-producto')?.value;
    let estado = document.getElementById('pend-estado')?.value;
    let segFiltro = document.getElementById('pend-segmento')?.value || 'TODOS';
    let cont = document.getElementById('pend-resultado');
    if (!cont || !producto) return;

    let opsActivos = operadores.filter(op => op.activo !== false);
    let lista = opsActivos.filter(op => {
        if (segFiltro !== 'TODOS' && segmentoDe(op) !== segFiltro) return false;
        let estOp = estadoEfectivo(op, producto);
        return estOp === estado;
    });
    lista.sort((a, b) => a.nombre.localeCompare(b.nombre));

    let estLabel = { rojo: 'pendientes', amarillo: 'en proceso', verde: 'capacitados', noaplica: 'con "No Aplica"' }[estado];
    if (lista.length === 0) {
        cont.innerHTML = `<p style="color:#7f8c8d;padding:10px;">No hay operadores ${estLabel} en <b>${producto}</b>${segFiltro !== 'TODOS' ? ' (segmento ' + segFiltro + ')' : ''}.</p>`;
        return;
    }

    let filas = lista.map(op => `<tr style="border-bottom:1px solid #eee;">
        <td style="padding:8px;text-align:left;">${op.nombre}</td>
        <td style="padding:8px;text-align:center;">${op.area || '---'}</td>
        <td style="padding:8px;text-align:center;">${segmentoDe(op)}</td></tr>`).join('');

    cont.innerHTML = `
        <p style="font-size:13px;color:#333;margin:5px 0 10px 0;"><b>${lista.length}</b> operador(es) ${estLabel} en <b>${producto}</b>${segFiltro !== 'TODOS' ? ' — segmento ' + segFiltro : ''}:</p>
        <div style="max-height:320px;overflow-y:auto;border:1px solid #ecf0f1;border-radius:5px;">
            <table style="width:100%;border-collapse:collapse;font-size:13px;">
                <thead style="position:sticky;top:0;background:#2c3e50;color:white;">
                    <tr><th style="padding:10px;text-align:left;">Operador</th><th style="padding:10px;">Grupo</th><th style="padding:10px;">Segmento</th></tr>
                </thead>
                <tbody>${filas}</tbody>
            </table>
        </div>`;
}

function actualizarTableroJefatura() {
    // Buscador "quiénes faltan" por producto + estado (pedido de jefatura)
    renderizarBuscadorPendientes();
    let totalNotas = 0; let cantidadNotas = 0; let notasAprobadas = 0; let notasDesaprobadas = 0; let notasCriticas = 0; let opsActivos = operadores.filter(op => op.activo !== false);
    
    opsActivos.forEach(op => { cursos.forEach(c => { if(op.estados && op.estados[c] && op.estados[c].historial) { op.estados[c].historial.forEach(h => { if(h.porcentaje !== undefined && h.porcentaje !== "" && h.porcentaje !== "N/A") { let nota = parseInt(h.porcentaje); if(nota >= 0 && nota <= 100) { totalNotas += nota; cantidadNotas++; } 
        if(nota >= 85) notasAprobadas++; else if(nota >= 70) notasDesaprobadas++; else notasCriticas++; 
    } }); } }); });
    
    let promedio = cantidadNotas > 0 ? Math.round(totalNotas / cantidadNotas) : 0; 
    let kpiProm = document.getElementById('kpi-promedio'); if (kpiProm) kpiProm.innerText = promedio + '%'; 
    let kpiCerradas = document.getElementById('kpi-sesiones-cerradas'); if (kpiCerradas) kpiCerradas.innerText = sesiones.filter(s => !s.activa).length; 
    let kpiOps = document.getElementById('kpi-total-ops'); if (kpiOps) kpiOps.innerText = opsActivos.length;
    
    let ctxNotas = document.getElementById("graficoDistribucionNotas"); 
    if(ctxNotas) { 
        if(chartNotas) chartNotas.destroy(); 
        chartNotas = new Chart(ctxNotas, { type: "doughnut", data: { labels: ["Aprobado (≥85%)", "Desaprobado (70-84%)", "Crítico (<70%)"], datasets: [{ data: [notasAprobadas, notasDesaprobadas, notasCriticas], backgroundColor: ["#27ae60", "#f39c12", "#c0392b"] }] }, options: { responsive: true, plugins: { title: { display: true, text: "Calidad de Evaluaciones", font: { size: 16 } } } } }); 
    }
    
    let conteoCursos = cursos.map(curso => { let verdes = opsActivos.filter(op => op.estados && op.estados[curso] && op.estados[curso].estado === "verde").length; return { nombre: curso, cantidad: verdes }; }); conteoCursos.sort((a, b) => b.cantidad - a.cantidad); let top5Cursos = conteoCursos.slice(0, 5).map(c => c.nombre);
    let mesesLabels = []; let mesesKeys = []; let hoy = new Date();
    for (let i = 5; i >= 0; i--) { let d = new Date(hoy.getFullYear(), hoy.getMonth() - i, 1); let mesStr = d.toISOString().substring(0, 7); mesesKeys.push(mesStr); let nombreMes = d.toLocaleDateString('es-ES', { month: 'short', year: 'numeric' }).replace('.', ''); mesesLabels.push(nombreMes.charAt(0).toUpperCase() + nombreMes.slice(1)); }
    let colores = ["#3498db", "#e74c3c", "#2ecc71", "#f39c12", "#8e44ad"];
    let datasetsCursos = top5Cursos.map((curso, index) => { return { label: curso.length > 15 ? curso.substring(0, 15) + "..." : curso, data: [0, 0, 0, 0, 0, 0], backgroundColor: colores[index], borderRadius: 4 }; });

    opsActivos.forEach(op => { top5Cursos.forEach((curso, indexCurso) => { if(op.estados && op.estados[curso] && op.estados[curso].historial) { op.estados[curso].historial.forEach(h => { if(h.fecha) { let mesEvento = h.fecha.substring(0, 7); let idxMes = mesesKeys.indexOf(mesEvento); if(idxMes !== -1) { datasetsCursos[indexCurso].data[idxMes]++; } } }); } }); });

    let ctxTop = document.getElementById("graficoTopCursos"); 
    if(ctxTop) { if(chartTopCursos) chartTopCursos.destroy(); chartTopCursos = new Chart(ctxTop, { type: "bar", data: { labels: mesesLabels, datasets: datasetsCursos }, options: { responsive: true, plugins: { title: { display: true, text: "Top 5 Productos (Últimos 6 meses)", font: { size: 16 } }, legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11 } } } }, scales: { y: { beginAtZero: true, ticks: { stepSize: 1 } } } } }); }

    let vistaTablero = document.getElementById('vista-tablero');
    if (vistaTablero) {
        let contenedorCob = document.getElementById('contenedor-cobertura-areas');
        if (!contenedorCob) {
            contenedorCob = document.createElement('div'); contenedorCob.id = 'contenedor-cobertura-areas'; contenedorCob.style.marginTop = '30px'; contenedorCob.style.padding = '0 20px 20px 20px'; vistaTablero.appendChild(contenedorCob);
        }
        let areas = [...new Set(opsActivos.map(op => op.area || 'Sin Asignar'))].filter(a => a !== 'Sin Asignar' && a !== '---' && a !== '');
        areas.sort();

        let htmlTabla = `
        <div style="background: white; border-radius: 8px; box-shadow: 0 4px 6px rgba(0,0,0,0.05); padding: 20px;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 15px;">
                <h3 style="color: #1f497d; margin: 0;"><i class="fa-solid fa-chart-pie"></i> Cobertura por Producto y Grupo de Tratamiento</h3>
                <button onclick="descargarReporteJefaturaExcel()" style="background-color: #27ae60; color: white; padding: 8px 15px; border: none; border-radius: 5px; font-weight: bold; cursor: pointer; box-shadow: 0 2px 4px rgba(0,0,0,0.1); transition: background 0.3s;"><i class="fa-solid fa-file-excel"></i> Descargar Reporte</button>
            </div>
            <div style="max-height: 400px; overflow-y: auto; border: 1px solid #ecf0f1; border-radius: 5px;">
                <table style="width: 100%; border-collapse: collapse; font-family: Arial, sans-serif; font-size: 13px; text-align: center;">
                    <thead style="position: sticky; top: 0; background: #2c3e50; color: white; z-index: 10;">
                        <tr>
                            <th style="padding: 12px; text-align: left; border-right: 1px solid #34495e;">Producto / Curso</th>
                            <th style="padding: 12px; border-right: 1px solid #34495e; background: #1a252f;">Global CABAL</th>`;
        
        areas.forEach(area => { htmlTabla += `<th style="padding: 12px;">Grupo: ${area}</th>`; });
        htmlTabla += `</tr></thead><tbody>`;

        cursos.forEach(curso => {
            let aplicaGlobal = opsActivos.filter(op => estadoEfectivo(op, curso) !== 'noaplica');
            let capacitadosGlobal = aplicaGlobal.filter(op => estadoEfectivo(op, curso) === 'verde').length;
            let totalGlobal = aplicaGlobal.length;
            let percGlobal = totalGlobal > 0 ? Math.round((capacitadosGlobal / totalGlobal) * 100) : 0;
            let colorGlobal = percGlobal >= 85 ? '#27ae60' : (percGlobal >= 70 ? '#f39c12' : '#c0392b');

            htmlTabla += `<tr style="border-bottom: 1px solid #ecf0f1; transition: background 0.2s;" onmouseover="this.style.background='#f8f9fa'" onmouseout="this.style.background='transparent'"><td style="padding: 10px; text-align: left; font-weight: bold; color: #34495e; border-right: 1px solid #ecf0f1;">${curso}</td><td style="padding: 10px; font-weight: bold; color: ${colorGlobal}; background: #fdfefe; border-right: 1px solid #ecf0f1;">${percGlobal}% <br><span style="font-size:10px; color:#7f8c8d;">(${capacitadosGlobal}/${totalGlobal} ops)</span></td>`;

            areas.forEach(area => {
                let opsArea = opsActivos.filter(op => (op.area || 'Sin Asignar') === area && estadoEfectivo(op, curso) !== 'noaplica');
                let totalArea = opsArea.length;
                let capacitadosArea = opsArea.filter(op => estadoEfectivo(op, curso) === 'verde').length;
                let percArea = totalArea > 0 ? Math.round((capacitadosArea / totalArea) * 100) : 0;
                let colorArea = percArea >= 85 ? '#27ae60' : (percArea >= 70 ? '#f39c12' : '#c0392b');
                htmlTabla += `<td style="padding: 10px; color: ${colorArea}; font-weight: bold;">${percArea}% <br><span style="font-size:10px; color:#7f8c8d;">(${capacitadosArea}/${totalArea} ops)</span></td>`;
            });
            htmlTabla += `</tr>`;
        });
        htmlTabla += `</tbody></table></div></div>`;
        contenedorCob.innerHTML = htmlTabla;
    }
}

/* -------------------- 📊 DESCARGAR REPORTE DE JEFATURA (EXCEL) -------------------- */
function descargarReporteJefaturaExcel() {
    let fechaHoy = new Date().toLocaleDateString(); let opsActivos = operadores.filter(op => op.activo !== false);
    let areas = [...new Set(opsActivos.map(op => op.area || 'Sin Asignar'))].filter(a => a !== 'Sin Asignar' && a !== '---' && a !== ''); areas.sort();
    if (opsActivos.length === 0) { Swal.fire('Atención', 'No hay operadores activos para generar el reporte.', 'warning'); return; }

    let tablaHTML = `<table border="1" style="width: 100%; border-collapse: collapse; font-family: Arial, sans-serif; font-size: 11px; text-align: center;"><thead><tr style="background-color: #2c3e50; color: white; font-weight: bold;"><th style="padding: 8px;">Producto / Curso</th><th style="padding: 8px; background-color: #1a252f;">Global CABAL (%)</th><th style="padding: 8px; background-color: #1a252f;">Global CABAL (Cantidades)</th>`;
    areas.forEach(area => { tablaHTML += `<th style="padding: 8px;">Grupo: ${area} (%)</th><th style="padding: 8px;">Grupo: ${area} (Cantidades)</th>`; });
    tablaHTML += `</tr></thead><tbody>`;

    cursos.forEach(curso => {
        let capacitadosGlobal = opsActivos.filter(op => op.estados[curso] && op.estados[curso].estado === 'verde').length;
        let percGlobal = opsActivos.length > 0 ? Math.round((capacitadosGlobal / opsActivos.length) * 100) : 0;
        tablaHTML += `<tr><td style="padding: 5px; text-align: left; font-weight: bold;">${curso}</td><td style="padding: 5px; font-weight: bold;">${percGlobal}%</td><td style="padding: 5px; color: #555;">${capacitadosGlobal} de ${opsActivos.length}</td>`;

        areas.forEach(area => {
            let opsArea = opsActivos.filter(op => (op.area || 'Sin Asignar') === area);
            let capacitadosArea = opsArea.filter(op => op.estados[curso] && op.estados[curso].estado === 'verde').length;
            let percArea = opsArea.length > 0 ? Math.round((capacitadosArea / opsArea.length) * 100) : 0;
            tablaHTML += `<td style="padding: 5px; font-weight: bold;">${percArea}%</td><td style="padding: 5px; color: #555;">${capacitadosArea} de ${opsArea.length}</td>`;
        });
        tablaHTML += `</tr>`;
    });
    tablaHTML += `</tbody></table>`;

    let htmlExcel = `<html xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8" /></head><body><table><tr><td colspan="${3 + (areas.length * 2)}" style="text-align: center; font-size: 16px; font-weight: bold; background-color: #1f497d; color: white; padding: 10px;">REPORTE DE COBERTURA POR GRUPOS DE TRATAMIENTO</td></tr><tr><td colspan="2" style="font-weight: bold; background-color: #f2f2f2;">Fecha de Emisión:</td><td colspan="${1 + (areas.length * 2)}">${fechaHoy}</td></tr><tr><td colspan="${3 + (areas.length * 2)}" style="height: 15px;">&nbsp;</td></tr></table>${tablaHTML}</body></html>`;
    try { let blob = new Blob(['\ufeff' + htmlExcel], { type: 'application/vnd.ms-excel;charset=utf-8;' }); let link = document.createElement("a"); let url = URL.createObjectURL(blob); link.href = url; link.download = `Reporte_Cobertura_Jefatura_${new Date().toISOString().split('T')[0]}.xls`; link.style.display = "none"; document.body.appendChild(link); link.click(); document.body.removeChild(link); window.URL.revokeObjectURL(url); if (typeof registrarAccion === "function") registrarAccion("Descargó Reporte de Cobertura de Jefatura (Excel)"); Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'Reporte descargado', showConfirmButton: false, timer: 2000 }); } catch (e) { Swal.fire('Error', 'Tu navegador bloqueó la descarga del Excel.', 'error'); }
}

/* -------------------- 🗄️ ARCHIVO DE BAJAS Y ESPÍA -------------------- */

// 🧹 Limpieza única de duplicados históricos (mismo curso+tipo+fecha+porcentaje en un operador).
// Deja el primero de cada grupo y descarta el resto. Muestra cuántos limpió.
async function limpiarDuplicadosHistorial() {
    const { isConfirmed } = await Swal.fire({
        title: '¿Limpiar duplicados?',
        html: 'Va a recorrer toda la matriz y eliminar registros repetidos (mismo curso, tipo, fecha y nota) dejando uno solo.<br><br><b>Se descarga un backup automático antes.</b>',
        icon: 'warning', showCancelButton: true, confirmButtonColor: '#c0392b',
        confirmButtonText: 'Sí, limpiar', cancelButtonText: 'Cancelar'
    });
    if (!isConfirmed) return;

    // backup preventivo
    try {
        let blob = new Blob([JSON.stringify({ operadores, sesiones, actividades, historialAuditoria }, null, 2)], { type: 'application/json' });
        let a = document.createElement('a'); a.href = URL.createObjectURL(blob);
        a.download = `backup_antes_limpieza_${new Date().toISOString().split('T')[0]}.json`; a.click();
    } catch (e) { /* si falla el backup, seguimos igual con confirmación abajo */ }

    const soloDia = (f) => f ? String(f).split(' ')[0].trim() : '';
    const normPct = (p) => (p === null || p === undefined || p === '' || String(p).toUpperCase() === 'N/A') ? 'N/A' : String(p).replace('%', '').trim();
    let eliminados = 0;

    operadores.forEach(op => {
        if (!op.estados) return;
        Object.keys(op.estados).forEach(curso => {
            let h = op.estados[curso] && op.estados[curso].historial;
            if (!Array.isArray(h)) return;
            let vistos = new Set();
            let limpio = [];
            h.forEach(reg => {
                let huella = `${reg.tipo}|${soloDia(reg.fecha)}|${normPct(reg.porcentaje)}`;
                if (vistos.has(huella)) { eliminados++; return; }
                vistos.add(huella); limpio.push(reg);
            });
            op.estados[curso].historial = limpio;
        });
    });

    registrarAccion(`Limpieza de duplicados: eliminó ${eliminados} registros repetidos`);
    guardarDatos(); crearTabla(); actualizarDashboard();
    Swal.fire('Listo', `Se eliminaron <b>${eliminados}</b> registros duplicados.`, 'success');
}

/* -------------------- 🧹 BORRAR UN TIPO DE REGISTRO EN UNA COLUMNA -------------------- */
// Para cuando se cargó por error un tipo (ej. CE y CR) en un producto: borra SOLO los registros
// de ese tipo en esa columna, en todos los operadores, y deja intactos los demás (ej. VRS).
// Antes de borrar muestra a quién afecta y descarga un backup automático.
async function borrarTipoEnColumna() {
    if (!modoEdicion) { Swal.fire('Sin permiso', 'Activá la edición con tu usuario.', 'info'); return; }
    const esc = (t) => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    let listaCursos = cursos.slice().sort((a, b) => a.localeCompare(b));

    // Paso 1: elegir la columna
    const { value: curso } = await Swal.fire({
        title: '🧹 Borrar registros de una columna',
        html: `<p style="font-size:13px; text-align:left;">Elegí el producto (columna) donde se cargaron registros por error.</p>
               <select id="btc-curso" class="swal2-select" style="width:100%; margin:0; box-sizing:border-box;">
               <option value="">-- Elegí un producto --</option>
               ${listaCursos.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('')}</select>`,
        showCancelButton: true, confirmButtonText: 'Siguiente', cancelButtonText: 'Cancelar', width: 650,
        preConfirm: () => { let v = document.getElementById('btc-curso').value; if (!v) { Swal.showValidationMessage('Elegí un producto.'); return false; } return v; }
    });
    if (!curso) return;

    // Contar qué tipos hay cargados en esa columna
    let conteo = {};
    operadores.forEach(op => {
        let h = op.estados && op.estados[curso] && op.estados[curso].historial;
        (Array.isArray(h) ? h : []).forEach(r => { let t = (r && r.tipo) || '(sin tipo)'; conteo[t] = (conteo[t] || 0) + 1; });
    });
    let tipos = Object.keys(conteo).sort();
    if (tipos.length === 0) { Swal.fire('Sin registros', `No hay registros cargados en <b>${esc(curso)}</b>.`, 'info'); return; }

    // Paso 2: elegir tipos y (opcional) rango de fechas
    const { value: filtro } = await Swal.fire({
        title: esc(curso),
        html: `<p style="font-size:13px; text-align:left;">Marcá el/los tipos que querés <b>BORRAR</b>. Los que no marques quedan como están.</p>
               <div style="text-align:left; border:1px solid #ccc; border-radius:5px; padding:10px; background:#fff;">
               ${tipos.map(t => `<label style="display:block; margin:4px 0; cursor:pointer;"><input type="checkbox" class="btc-tipo" value="${esc(t)}"> <b>${esc(t)}</b> <span style="color:#7f8c8d;">(${conteo[t]} registros)</span></label>`).join('')}
               </div>
               <p style="font-size:12px; text-align:left; margin-top:12px;">Opcional: borrar sólo los cargados entre estas fechas (si lo dejás vacío, borra todos los de ese tipo).</p>
               <div style="display:flex; gap:10px;">
                 <div style="flex:1; text-align:left;"><label style="font-size:12px;"><b>Desde:</b></label><input type="date" id="btc-desde" class="swal2-input" style="margin:0; width:100%; box-sizing:border-box;"></div>
                 <div style="flex:1; text-align:left;"><label style="font-size:12px;"><b>Hasta:</b></label><input type="date" id="btc-hasta" class="swal2-input" style="margin:0; width:100%; box-sizing:border-box;"></div>
               </div>`,
        showCancelButton: true, confirmButtonText: 'Ver a quiénes afecta', cancelButtonText: 'Cancelar', width: 650,
        preConfirm: () => {
            let sel = Array.from(document.querySelectorAll('.btc-tipo:checked')).map(c => c.value);
            if (sel.length === 0) { Swal.showValidationMessage('Marcá al menos un tipo.'); return false; }
            let desde = document.getElementById('btc-desde').value, hasta = document.getElementById('btc-hasta').value;
            if (!fechaAnioOk(desde) || !fechaAnioOk(hasta)) { Swal.showValidationMessage('La fecha no es válida (revisá el año).'); return false; }
            return { tipos: sel, desde, hasta };
        }
    });
    if (!filtro) return;

    const coincide = (r) => {
        let t = (r && r.tipo) || '(sin tipo)';
        if (!filtro.tipos.includes(t)) return false;
        if (filtro.desde || filtro.hasta) {
            let f = fechaAISO(r.fecha);
            if (!/^\d{4}-\d{2}-\d{2}$/.test(f)) return false; // fecha ilegible: no se toca
            if (filtro.desde && f < filtro.desde) return false;
            if (filtro.hasta && f > filtro.hasta) return false;
        }
        return true;
    };

    // Vista previa
    let afectados = [];
    operadores.forEach(op => {
        let h = op.estados && op.estados[curso] && op.estados[curso].historial;
        if (!Array.isArray(h)) return;
        let borrar = h.filter(coincide);
        if (borrar.length) afectados.push({ op, borrar, quedan: h.length - borrar.length });
    });
    let total = afectados.reduce((s, a) => s + a.borrar.length, 0);
    if (total === 0) { Swal.fire('Nada para borrar', 'No hay registros que coincidan con lo que elegiste.', 'info'); return; }

    let filas = afectados.map(a => `<tr><td style="padding:3px 6px;">${esc(a.op.nombre)}${a.op.activo === false ? ' <span style="color:#e74c3c;">(baja)</span>' : ''}</td>
        <td style="padding:3px 6px;">${a.borrar.map(r => `${esc(r.tipo)} ${esc(r.codigo || '')} · ${esc(String(r.fecha || '').split(' ')[0])}`).join('<br>')}</td>
        <td style="padding:3px 6px; text-align:center;${a.quedan === 0 ? ' color:#c0392b; font-weight:bold;' : ''}">${a.quedan === 0 ? '0 ⚠️' : a.quedan}</td></tr>`).join('');
    let quedanVacios = afectados.filter(a => a.quedan === 0).length;
    const { isConfirmed } = await Swal.fire({
        title: `¿Borrar ${total} registros?`,
        html: `<p style="font-size:13px;">Producto: <b>${esc(curso)}</b> · Tipos: <b>${filtro.tipos.map(esc).join(', ')}</b>${filtro.desde || filtro.hasta ? ` · Fechas: ${esc(filtro.desde || '…')} a ${esc(filtro.hasta || '…')}` : ''}<br>Operadores afectados: <b>${afectados.length}</b>. Antes de borrar se descarga un backup automático.</p>
               ${quedanVacios ? `<p style="font-size:13px; color:#c0392b; background:#fdecea; padding:8px; border-radius:5px;">⚠️ <b>${quedanVacios}</b> operador(es) van a quedar <b>sin ningún registro</b> en esta columna (en rojo). Revisá que sea correcto.</p>` : ''}
               <div style="max-height:320px; overflow-y:auto; border:1px solid #ccc; border-radius:5px;">
               <table style="width:100%; font-size:12px; border-collapse:collapse; text-align:left;">
               <thead><tr style="background:#ecf0f1;"><th style="padding:4px 6px;">Operador</th><th style="padding:4px 6px;">Se borra</th><th style="padding:4px 6px;">Quedan</th></tr></thead>
               <tbody>${filas}</tbody></table></div>`,
        icon: 'warning', showCancelButton: true, confirmButtonColor: '#c0392b', confirmButtonText: 'Sí, borrar', cancelButtonText: 'Cancelar', width: 750
    });
    if (!isConfirmed) return;

    // Backup preventivo
    try {
        let blob = new Blob([JSON.stringify({ mapaCodigos, operadores, sesiones, actividades, historialAuditoria }, null, 2)], { type: 'application/json' });
        let a = document.createElement('a'); a.href = URL.createObjectURL(blob);
        a.download = `Backup_antes_de_borrar_${new Date().toISOString().split('T')[0]}.json`; a.click();
    } catch (e) { /* si no se pudo descargar, se sigue: ya se confirmó */ }

    afectados.forEach(a => {
        let info = a.op.estados[curso];
        info.historial = info.historial.filter(r => !coincide(r));
        if (info.historial.length === 0 && info.estado === 'verde') info.estado = 'rojo';
    });

    registrarAccion(`Borró ${total} registros ${filtro.tipos.join('/')} de "${curso}" (${afectados.length} operadores)`);
    let ok = await guardarDatos();
    crearTabla(); actualizarDashboard();
    if (ok) Swal.fire('Listo', `Se borraron <b>${total}</b> registros de <b>${esc(curso)}</b>.`, 'success');
}

// Botón en el panel de administración (se agrega desde acá para no tener que tocar el index.html)
function agregarBotonBorrarTipoEnColumna() {
    let panel = document.getElementById('panelAdmin');
    if (!panel || document.getElementById('btnBorrarTipoColumna')) return;
    let btn = document.createElement('button');
    btn.id = 'btnBorrarTipoColumna';
    btn.innerHTML = '🧹 Borrar tipo en una columna';
    btn.style.cssText = 'background-color: #c0392b; color: white;';
    btn.onclick = borrarTipoEnColumna;
    panel.insertBefore(btn, panel.querySelector('button[onclick="descargarBackup()"]') || null);
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', agregarBotonBorrarTipoEnColumna);
else agregarBotonBorrarTipoEnColumna();

function alternarBajas() {
    mostrarBajas = !mostrarBajas;
    let btn = document.getElementById("btnVerBajas");
    if (btn) {
        if (mostrarBajas) {
            btn.innerHTML = "🔙 Volver a Activos"; btn.style.backgroundColor = "#e74c3c"; document.getElementById("encabezado").parentElement.parentElement.style.opacity = "0.8";
        } else {
            btn.innerHTML = "👁️ Ver Bajas"; btn.style.backgroundColor = "#7f8c8d"; document.getElementById("encabezado").parentElement.parentElement.style.opacity = "1";
        }
    }
    crearEncabezado(); crearTabla(); actualizarDashboard();
}

async function darDeBaja(nombre) { const { isConfirmed } = await Swal.fire({ title: `¿Archivar a ${nombre}?`, text: "Pasará a la pestaña de Bajas.", icon: 'warning', showCancelButton: true, confirmButtonColor: '#e67e22', confirmButtonText: 'Sí, archivar' }); if (isConfirmed) { let op = operadores.find(o => o.nombre === nombre); if (op) { op.activo = false; registrarAccion(`Archivó/Dio de baja al operador: ${nombre}`); guardarDatos(); crearTabla(); actualizarDashboard(); } } }
async function darDeAlta(nombre) { const { isConfirmed } = await Swal.fire({ title: `¿Reincorporar a ${nombre}?`, text: "Volverá a aparecer en la matriz principal.", icon: 'info', showCancelButton: true, confirmButtonColor: '#27ae60', confirmButtonText: 'Sí, reincorporar' }); if (isConfirmed) { let op = operadores.find(o => o.nombre === nombre); if (op) { op.activo = true; registrarAccion(`Reincorporó (Alta) al operador: ${nombre}`); guardarDatos(); crearTabla(); actualizarDashboard(); } } }
async function eliminarDefinitivo(nombre) {
    const { isConfirmed } = await Swal.fire({ title: `¿Eliminar a ${nombre} PARA SIEMPRE?`, text: "Se borrará todo su historial.", icon: 'error', showCancelButton: true, confirmButtonColor: '#c0392b', confirmButtonText: 'Eliminar definitivamente' });
    if (isConfirmed) {
        operadores = operadores.filter(op => op.nombre !== nombre);
        registrarAccion(`Eliminó de forma definitiva al operador: ${nombre}`);
        crearTabla(); actualizarDashboard();
        await eliminarDeArrayAtomico('operadores', op => op && op.nombre !== nombre);
    }
}

function verHistorialAuditoria() {
    let html = '<div style="max-height: 400px; overflow-y: auto; text-align: left; font-size: 13px; background: #f8f9fa; padding: 10px; border-radius: 5px; border: 1px solid #ccc;">';
    if (historialAuditoria.length === 0) { html += '<p style="text-align:center; color:#7f8c8d; margin-top:20px;">🕵️ No hay movimientos registrados aún.</p>'; } else {
        historialAuditoria.forEach(log => { html += `<div style="border-bottom: 1px dashed #bdc3c7; padding: 10px 0;"><span style="color:#7f8c8d; font-size:11px; float:right;">⏰ ${log.fecha}</span><strong style="color:#2980b9; display:block; margin-bottom:3px;"><i class="fa-solid fa-user-shield"></i> ${log.usuario}</strong><span style="color:#2c3e50;">${log.detalle}</span></div>`; });
    } html += '</div>';
    Swal.fire({ title: '🕵️ Registro de Actividad', html: html, width: '600px', confirmButtonColor: '#34495e', confirmButtonText: 'Cerrar ventana' });
}

/* -------------------- ENCABEZADO Y TABLA (CON N/A Y COLORES) -------------------- */
function crearEncabezado(){
    let tituloAccion = mostrarBajas ? "Acciones" : "Archivar"; let colEliminar = modoEdicion ? `<th>${tituloAccion}</th>` : ``;
    encabezado.innerHTML = `<th>Operador</th><th>Segmento</th><th>Área</th><th title="Carpeta de evaluaciones">📁</th>${colEliminar}`; cursos.forEach(curso => { encabezado.innerHTML += `<th>${curso}</th>`; });
}

function crearTabla(){
    let fragmento = ""; let opsAMostrar = operadores.filter(op => (mostrarBajas ? op.activo === false : op.activo !== false) && pasaFiltroSegmento(op));

    opsAMostrar.forEach(op => {
        let claseArea = "area-vacia"; let textoArea = "---";
        if (op.area === "MDA") { claseArea = "area-mda"; textoArea = "MDA"; } else if (op.area === "CR") { claseArea = "area-cr"; textoArea = "CR"; }

        let celdaEliminar = "";
        if (modoEdicion) {
            if (mostrarBajas) { celdaEliminar = `<td style="text-align: center; min-width: 70px;"><button onclick="darDeAlta('${op.nombre}')" style="background:transparent; border:none; color:#27ae60; cursor:pointer; font-size:16px;" title="Reincorporar"><i class="fa-solid fa-rotate-left"></i></button><button onclick="eliminarDefinitivo('${op.nombre}')" style="background:transparent; border:none; color:#c0392b; cursor:pointer; font-size:16px; margin-left:10px;" title="Eliminar Permanente"><i class="fa-solid fa-trash"></i></button></td>`; } 
            else { celdaEliminar = `<td style="text-align: center;"><button onclick="darDeBaja('${op.nombre}')" style="background:transparent; border:none; color:#e67e22; cursor:pointer; font-size:15px;" title="Archivar Operador"><i class="fa-solid fa-box-archive"></i></button></td>`; }
        }

        let clickArea = modoEdicion ? `onclick="asignarArea('${op.nombre}')"` : ``;
        let clickSeg = modoEdicion ? `onclick="asignarSegmento('${op.nombre}')"` : ``;
        let seg = segmentoDe(op);
        let celdaSegmento = `<td style="text-align: center;"><span ${clickSeg} style="display:inline-block; background:#eaf2fb; color:#1a5fa5; font-size:11px; font-weight:bold; padding:3px 8px; border-radius:10px; cursor:${modoEdicion ? 'pointer' : 'default'};">${seg}</span></td>`;
        let celdaCarpeta = `<td style="text-align: center;"><button onclick="abrirCarpetaOperador('${op.nombre}')" style="background:transparent; border:none; color:#2980b9; cursor:pointer; font-size:15px;" title="Carpeta de evaluaciones"><i class="fa-solid fa-folder-open"></i></button></td>`;
            let fila = `<tr><td style="cursor: pointer; color: #2980b9; text-decoration: underline; font-weight: bold;" onclick="verEstadisticas('${op.nombre}')"><i class="fa-solid fa-user-chart"></i> ${op.nombre}</td>${celdaSegmento}<td style="text-align: center;"><span class="badge-area ${claseArea}" ${clickArea}>${textoArea}</span></td>${celdaCarpeta}${celdaEliminar}`; 

        cursos.forEach(curso => {
            let info = op.estados[curso] || { estado: "rojo", historial: [] }; if (!info.historial) info.historial = []; let lineasInfo = [];
            // Estado de VISTA: si el producto no aplica al área del operador, se muestra N/A (regla automática)
            let estadoVista = noAplicaPorArea(op, curso) ? "noaplica" : info.estado;

            if (estadoVista !== "noaplica" && info.historial.length > 0) { 
                info.historial.forEach(evento => { 
                    let fechaVisual = "";
                    if(evento.fecha){ let partes = evento.fecha.split(' '); let soloFecha = partes[0]; let soloHora = partes[1] ? ` ${partes[1]} hs` : ""; fechaVisual = soloFecha.split('-').reverse().join('/') + soloHora; }

                    let txt = `<b>${evento.tipo}</b> ${evento.codigo || ''}`; 
                    if(fechaVisual) txt += ` <br><span style="font-size:0.85em; color:#555;">🗓️ ${fechaVisual}</span>`; 
                    
                    if (evento.porcentaje === "N/A" || evento.porcentaje === undefined || evento.porcentaje === "") { txt += `<br><span style="display: inline-block; margin-top: 5px; font-size: 1.2em; color: #7f8c8d; font-weight: bold;">(N/A)</span>`; } 
                    else {
                        let num = parseInt(evento.porcentaje); let esKahoot = num > 100; let colorBadge = "#16a085"; 
                        if (num >= 85) colorBadge = "#27ae60"; else if (num >= 70) colorBadge = "#f39c12"; else colorBadge = "#c0392b"; 
                        txt += `<br><span style="display: inline-block; margin-top: 5px; font-size: 1.3em; color: ${colorBadge}; font-weight: 900;">${esKahoot ? "🎮 "+evento.porcentaje+" pts" : "💯 "+evento.porcentaje+"%"}</span>`; 
                    }
                    lineasInfo.push(txt); 
                }); 
            } else if (estadoVista === "amarillo") { lineasInfo.push("<i>En capacitación</i>"); }
            else if (estadoVista === "noaplica") { lineasInfo.push("<i>No aplica a este grupo</i>"); }
            
            let clickCelda = (modoEdicion && !mostrarBajas) ? `onclick="cargarCapacitacion('${op.nombre}', '${curso}')"` : `style="cursor: default;"`;
            let contenidoCelda = estadoVista === "noaplica"
                ? `<span style="display:inline-block;background:#bdc3c7;color:#555;font-size:10px;font-weight:bold;padding:2px 6px;border-radius:8px;">N/A</span>`
                : `<span class="estado ${estadoVista}"></span>`;
            fila += `<td ${clickCelda}>${contenidoCelda}<div class="miniInfo">${lineasInfo.join("<hr style='margin: 4px 0; border: 0; border-top: 1px dashed #ccc;'>")}</div></td>`;
        });
        fila += "</tr>"; fragmento += fila;
    });
    
    if (opsAMostrar.length === 0) { let colSpan = cursos.length + (modoEdicion ? 4 : 3); fragmento = `<tr><td colspan="${colSpan}" style="text-align:center; padding: 20px; color:#7f8c8d;">No hay personas en esta vista.</td></tr>`; }
    tabla.innerHTML = fragmento;
}

async function asignarArea(nombre) { let op = operadores.find(o => o.nombre === nombre); if (!op) return; const { value: area } = await Swal.fire({ title: 'Asignar Área', input: 'select', inputOptions: { 'MDA': 'MDA', 'CR': 'CR', '': 'Quitar asignación' }, showCancelButton: true }); if (area !== undefined) { op.area = area; registrarAccion(`Asignó el área ${area || 'Vacia'} a ${nombre}`); guardarDatos(); } }

/* -------------------- 🎨 CARGA DE CAPACITACIÓN EN MATRIZ -------------------- */
async function cargarCapacitacion(nombre, cursoNombre){
    let op = operadores.find(o => o.nombre === nombre); if (!op) return; let info = op.estados[cursoNombre] || { estado: "rojo", historial: [] }; if (!info.historial) info.historial = [];
    let validosCE = Object.keys(mapaCodigos).filter(key => mapaCodigos[key] === cursoNombre && key.startsWith("CE")); let validosCR = Object.keys(mapaCodigos).filter(key => mapaCodigos[key] === cursoNombre && key.startsWith("CR")); let validosVA = Object.keys(mapaCodigos).filter(key => mapaCodigos[key] === cursoNombre && key.startsWith("VA")); let validosVRS = Object.keys(mapaCodigos).filter(key => mapaCodigos[key] === cursoNombre && key.startsWith("VRS")); let validosEI = Object.keys(mapaCodigos).filter(key => mapaCodigos[key] === cursoNombre && key.startsWith("EI"));

    const { value: accion } = await Swal.fire({ 
        title: cursoNombre, text: `Editando a: ${nombre}`, input: 'select', 
        inputOptions: { '1': '🟡 Marcar "En capacitación"', '2': '🟢 Cargar Entrenamiento (CE)', '3': '🟢 Cargar Re-entrenamiento (CR)', '6': '🟢 Cargar Entrenamiento Inicial (EI)', '4': '🔵 Cargar Verificación Anual (VA)', '7': '🔵 Cargar Verif. Requerimiento (VRS)', '10': '🚫 Marcar "No Aplica"', '8': '✏️ EDITAR Nota/Fecha existente', '9': '🗑️ BORRAR un registro específico', '5': '🔴 BORRAR historial completo' }, showCancelButton: true 
    });

    if (accion === '8') { editarHistorialCapacitacion(nombre, cursoNombre); return; }
    if (accion === '9') { eliminarRegistroCapacitacion(nombre, cursoNombre); return; }
    if (!accion) return; let fechaHoy = new Date().toISOString().split('T')[0]; let guardadoExitoso = false; let textoEspia = "";

    if (accion === '1') { info.estado = "amarillo"; guardadoExitoso = true; textoEspia = `Marcó "En Capacitación" a ${nombre} en ${cursoNombre}`; }
    else if (accion === '10') {
        // Si ya estaba en No Aplica, permite revertir a pendiente
        if (info.estado === "noaplica") {
            info.estado = "rojo"; guardadoExitoso = true; textoEspia = `Quitó "No Aplica" a ${nombre} en ${cursoNombre} (vuelve a pendiente)`;
        } else {
            info.estado = "noaplica"; guardadoExitoso = true; textoEspia = `Marcó "No Aplica" a ${nombre} en ${cursoNombre}`;
        }
    }
    else if (accion === '2' || accion === '3') {
        let tipo = accion === '2' ? 'CE' : 'CR'; let permitidos = accion === '2' ? validosCE : validosCR;
        const { value: inputCodigo } = await Swal.fire({ 
            title: `Código ${tipo}`, text: `Aceptados: ${permitidos.join(" o ") || "No tiene asignado"}`, input: 'text', showCancelButton: true, 
            inputValidator: (value) => { 
                if (!value) return '¡Debes escribir un código!'; 
                let limpio = value.trim().toUpperCase(); 
                if (!permitidos.includes(limpio)) return `Código erróneo. Usa: ${permitidos.join(" o ")}`; 
            } 
        }); 
        if (!inputCodigo) return; let codigoFinal = inputCodigo.trim().toUpperCase();
        
        const { value: fechaFinal } = await Swal.fire({ title: `Fecha del ${tipo}`, input: 'date', inputValue: fechaHoy, showCancelButton: true }); if (!fechaFinal) return; 
        
        const { value: porcentajeFinal } = await Swal.fire({ 
            title: 'Nota %', 
            html: `<input type="number" id="swal-nota-individual" class="swal2-input" placeholder="Nota %" value="100" min="0" max="100" style="width: 80%; margin: 0 auto;">
                <label style="display:flex; align-items:center; justify-content:center; gap:5px; margin-top:15px; cursor:pointer; font-weight:bold; color:#7f8c8d;">
                    <input type="checkbox" id="swal-na-individual" onchange="document.getElementById('swal-nota-individual').disabled = this.checked; if(this.checked) document.getElementById('swal-nota-individual').value = '';"> N/A (Sin evaluación)
                </label>`,
            showCancelButton: true,
            preConfirm: () => {
                let isNA = document.getElementById('swal-na-individual').checked; let notaVal = document.getElementById('swal-nota-individual').value;
                if (!isNA && notaVal === "") { Swal.showValidationMessage('Ingresá una nota o marcá N/A'); return false; }
                return isNA ? "N/A" : notaVal;
            }
        }); 
        if (porcentajeFinal === undefined) return;
        
        info.historial.push({ tipo: tipo, codigo: codigoFinal, fecha: fechaFinal, porcentaje: porcentajeFinal }); 
        info.estado = "verde"; guardadoExitoso = true; textoEspia = `Cargó ${tipo} (${porcentajeFinal !== "N/A" ? porcentajeFinal+"%" : "N/A"}) a ${nombre} en ${cursoNombre}`;
    }
    else if (accion === '4' || accion === '6' || accion === '7') {
        let tipoNombre = accion === '4' ? 'VA' : (accion === '6' ? 'EI' : 'VRS'); let validosTipo = accion === '4' ? validosVA : (accion === '6' ? validosEI : validosVRS); let codigoTipo = validosTipo.length > 0 ? validosTipo[0] : "";
        const { value: fechaVerif } = await Swal.fire({ title: `Código ${tipoNombre}`, text: codigoTipo ? `Código asignado: ${codigoTipo}` : 'Sin código asignado para este producto', input: 'date', inputLabel: 'Fecha', inputValue: fechaHoy, showCancelButton: true }); if (!fechaVerif) return; 
        
        const { value: porcentajeVerif } = await Swal.fire({ 
            title: 'Nota %', 
            html: `<input type="number" id="swal-nota-individual" class="swal2-input" placeholder="Nota %" value="100" min="0" max="100" style="width: 80%; margin: 0 auto;">
                <label style="display:flex; align-items:center; justify-content:center; gap:5px; margin-top:15px; cursor:pointer; font-weight:bold; color:#7f8c8d;">
                    <input type="checkbox" id="swal-na-individual" onchange="document.getElementById('swal-nota-individual').disabled = this.checked; if(this.checked) document.getElementById('swal-nota-individual').value = '';"> N/A (Sin evaluación)
                </label>`,
            showCancelButton: true,
            preConfirm: () => {
                let isNA = document.getElementById('swal-na-individual').checked; let notaVal = document.getElementById('swal-nota-individual').value;
                if (!isNA && notaVal === "") { Swal.showValidationMessage('Ingresá una nota o marcá N/A'); return false; }
                return isNA ? "N/A" : notaVal;
            }
        }); 
        if (porcentajeVerif === undefined) return;

        info.historial.push({ tipo: tipoNombre, codigo: codigoTipo, fecha: fechaVerif, porcentaje: porcentajeVerif }); 
        info.estado = "verde"; guardadoExitoso = true; textoEspia = `Cargó ${tipoNombre} (${porcentajeVerif !== "N/A" ? porcentajeVerif+"%" : "N/A"}) a ${nombre} en ${cursoNombre}`;
    }
    else if (accion === '5') {
        const { isConfirmed } = await Swal.fire({ title: '¿Seguro?', text: "Borrará todo el historial de este curso", icon: 'warning', showCancelButton: true });
        if (isConfirmed) { info = { estado: "rojo", historial: [] }; guardadoExitoso = true; textoEspia = `BORRÓ el historial de ${nombre} en ${cursoNombre}`; }
    }
    if (guardadoExitoso) {
        op.estados[cursoNombre] = info;
        registrarAccion(textoEspia);
        crearTabla(); actualizarDashboard();
        await guardarCampoDeOperador(nombre, `estados/${cursoNombre}`, info);
    }
}

async function eliminarRegistroCapacitacion(nombre, cursoNombre) {
    let op = operadores.find(o => o.nombre === nombre); if (!op || !op.estados[cursoNombre]) return;
    let historial = op.estados[cursoNombre].historial; if (!historial || historial.length === 0) { Swal.fire('Aviso', 'No hay registros para borrar en este producto.', 'info'); return; }

    let opcionesHistorial = {};
    historial.forEach((evento, index) => {
        let fVisual = evento.fecha ? evento.fecha.split(' ')[0].split('-').reverse().join('/') : "---";
        let notaTxt = (evento.porcentaje !== undefined && evento.porcentaje !== "N/A" && evento.porcentaje !== "") ? evento.porcentaje + '%' : 'N/A';
        opcionesHistorial[index] = `${evento.tipo} | ${fVisual} | Nota: ${notaTxt}`;
    });

    const { value: indexSelec } = await Swal.fire({ title: 'Borrar un registro', text: `Operador: ${nombre} - Producto: ${cursoNombre}`, input: 'select', inputOptions: opcionesHistorial, showCancelButton: true, confirmButtonColor: '#c0392b', confirmButtonText: '🗑️ Eliminar este registro', cancelButtonText: 'Cancelar' });
    if (indexSelec !== undefined) {
        historial.splice(indexSelec, 1);
        if (historial.length === 0) { op.estados[cursoNombre].estado = "rojo"; }
        registrarAccion(`Eliminó un registro individual de ${nombre} en ${cursoNombre}`);
        crearTabla();
        let okElim = await guardarCampoDeOperador(nombre, `estados/${cursoNombre}`, op.estados[cursoNombre]);
        if (okElim) Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'Registro eliminado', showConfirmButton: false, timer: 2000 });
    }
}

async function agregarOperador(){ const { value: formValues } = await Swal.fire({ title: 'Nueva Persona', html: `<input id="swal-nombre-op" class="swal2-input" placeholder="Nombre y Apellido"><select id="swal-segmento-op" class="swal2-select" style="width:100%; padding:8px; margin-top:10px;">${SEGMENTOS.map(s => `<option value="${s}">${s}</option>`).join('')}</select>`, showCancelButton: true, preConfirm: () => { let nombre = document.getElementById('swal-nombre-op').value.trim(); if (!nombre) { Swal.showValidationMessage('Ingresá un nombre'); return false; } return { nombre: nombre.toUpperCase(), segmento: document.getElementById('swal-segmento-op').value }; } }); if (formValues) { operadores.push({ nombre: formValues.nombre, area: "", segmento: formValues.segmento, estados: {}, activo: true }); registrarAccion(`Agregó ${formValues.segmento}: ${formValues.nombre}`); guardarDatos(); crearTabla(); actualizarDashboard(); } }

async function asignarSegmento(nombre) { let op = operadores.find(o => o.nombre === nombre); if (!op) return; const { value: seg } = await Swal.fire({ title: 'Asignar Segmento', input: 'select', inputValue: segmentoDe(op), inputOptions: Object.fromEntries(SEGMENTOS.map(s => [s, s])), showCancelButton: true }); if (seg !== undefined) { op.segmento = seg; registrarAccion(`Asignó el segmento ${seg} a ${nombre}`); guardarDatos(); crearTabla(); actualizarDashboard(); } }

async function editarHistorialCapacitacion(nombre, cursoNombre) {
    let op = operadores.find(o => o.nombre === nombre); if (!op || !op.estados[cursoNombre]) return;
    let historial = op.estados[cursoNombre].historial; if (!historial || historial.length === 0) { Swal.fire('Aviso', 'No hay registros para editar en este producto.', 'info'); return; }

    let opcionesHistorial = {};
    historial.forEach((evento, index) => { let fVisual = evento.fecha ? evento.fecha.split(' ')[0].split('-').reverse().join('/') : "---"; let notaTxt = (evento.porcentaje !== undefined && evento.porcentaje !== "N/A" && evento.porcentaje !== "") ? evento.porcentaje + '%' : 'N/A'; opcionesHistorial[index] = `${evento.tipo} | ${fVisual} | Nota: ${notaTxt}`; });

    const { value: indexSelec } = await Swal.fire({ title: 'Seleccionar registro a editar', text: `Operador: ${nombre} - Producto: ${cursoNombre}`, input: 'select', inputOptions: opcionesHistorial, showCancelButton: true, confirmButtonText: 'Siguiente', cancelButtonText: 'Cancelar' });
    if (indexSelec !== undefined) {
        let registro = historial[indexSelec]; let esNA = (registro.porcentaje === undefined || registro.porcentaje === "N/A" || registro.porcentaje === "");

        const { value: formValues } = await Swal.fire({
            title: 'Editar Registro',
            html: `<div style="text-align: left; font-size: 14px;"><label><b>Fecha:</b></label><input id="edit-h-fecha" class="swal2-input" type="date" value="${registro.fecha ? registro.fecha.split(' ')[0] : ''}"><label><b>Nota %:</b></label><div style="display:flex; align-items:center; gap:10px; margin-top:5px;"><input id="edit-h-nota" class="swal2-input" type="number" value="${esNA ? '' : registro.porcentaje}" min="0" max="100" style="margin:0; width:100%;" ${esNA ? 'disabled' : ''}><label style="font-size:11px; font-weight:bold; color:#7f8c8d; cursor:pointer; display:flex; align-items:center; gap:3px;"><input type="checkbox" id="edit-h-na" onchange="document.getElementById('edit-h-nota').disabled = this.checked; if(this.checked) document.getElementById('edit-h-nota').value = '';" ${esNA ? 'checked' : ''}> N/A</label></div><label style="margin-top:15px; display:block;"><b>Observaciones:</b></label><textarea id="edit-h-obs" class="swal2-textarea" style="height: 100px; margin-top:5px;">${registro.observacion || ""}</textarea></div>`,
            focusConfirm: false, showCancelButton: true, confirmButtonText: 'Guardar Cambios',
            preConfirm: () => {
                let isNA = document.getElementById('edit-h-na').checked; let notaVal = document.getElementById('edit-h-nota').value;
                if (!isNA && notaVal === "") { Swal.showValidationMessage('Ingresá una nota o marcá N/A'); return false; }
                return { fecha: document.getElementById('edit-h-fecha').value, porcentaje: isNA ? "N/A" : notaVal, observacion: document.getElementById('edit-h-obs').value }
            }
        });
        if (formValues) {
            registro.fecha = formValues.fecha; registro.porcentaje = formValues.porcentaje; registro.observacion = formValues.observacion;
            let notaNotificacion = formValues.porcentaje !== "N/A" ? formValues.porcentaje + '%' : 'N/A';
            registrarAccion(`Editó nota de ${nombre} en ${cursoNombre}: ahora es ${notaNotificacion}`);
            crearTabla();
            let okEdit = await guardarCampoDeOperador(nombre, `estados/${cursoNombre}`, op.estados[cursoNombre]);
            if (okEdit) Swal.fire('¡Actualizado!', 'El registro ha sido corregido.', 'success');
        }
    }
}

/* -------------------- GESTIÓN DE PRODUCTOS Y VARIOS -------------------- */
let buscador = document.getElementById("buscador");
if(buscador) { buscador.addEventListener("input", function(){ let texto = this.value.toLowerCase(); document.querySelectorAll("#tabla tbody tr").forEach(fila => { fila.style.display = fila.innerText.toLowerCase().includes(texto) ? "" : "none"; }); }); }

/* ================== 📦 PRODUCTOS Y CÓDIGOS ==================
   OJO con el orden: registrarAccion() escribe la auditoría en Firebase y eso dispara al instante el
   listener 'value', que vuelve a cargar mapaCodigos/operadores desde el servidor. Si se modifica la
   memoria ANTES de registrarAccion() y se guarda DESPUÉS, el cambio se pierde (pasaba con "Agregar
   Producto" y "Renombrar"). Por eso acá primero se guarda en Firebase y recién después se audita. */
const CODIGO_INVALIDO = /[.#$\/\[\]\s]/;
function refrescarProductosUI() {
    cursos = [...new Set(Object.values(mapaCodigos))];
    try { crearEncabezado(); actualizarFiltros(); crearTabla(); actualizarDashboard(); } catch (e) { console.warn(e); }
}
function opcionesCodigos() {
    const opc = {};
    Object.keys(mapaCodigos).sort().forEach(c => { opc[c] = `${c} — ${mapaCodigos[c]}`; });
    return opc;
}
async function agregarProducto() {
    const escH = (t) => String(t).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
    const productos = [...new Set(Object.values(mapaCodigos))].sort();
    const { value: formValues } = await Swal.fire({
        title: 'Nuevo Producto / Código',
        html: `<p style="font-size:12px; color:#7f8c8d; margin:0 0 6px;">Para sumar un código a un producto que ya existe, elegilo de la lista al escribir el nombre.</p>
            <input id="swal-input1" class="swal2-input" placeholder="Nombre del producto" list="lista-productos-existentes">
            <datalist id="lista-productos-existentes">${productos.map(p => `<option value="${escH(p)}">`).join('')}</datalist>
            <input id="swal-input2" class="swal2-input" placeholder="Código (ej: CE00000201)">`,
        focusConfirm: false, showCancelButton: true,
        preConfirm: () => {
            const producto = document.getElementById('swal-input1').value.trim().toUpperCase();
            const codigo = document.getElementById('swal-input2').value.trim().toUpperCase();
            if (!producto) { Swal.showValidationMessage('Ingresá el nombre del producto.'); return false; }
            if (!codigo) { Swal.showValidationMessage('Ingresá el código.'); return false; }
            if (CODIGO_INVALIDO.test(codigo)) { Swal.showValidationMessage('El código no puede tener espacios ni . # $ / [ ]'); return false; }
            if (mapaCodigos[codigo]) { Swal.showValidationMessage(`El código ${codigo} ya existe (${mapaCodigos[codigo]}). Usá "Gestionar Productos → Editar Código".`); return false; }
            return { producto, codigo };
        }
    });
    if (!formValues) return;
    const esNuevo = !productos.includes(formValues.producto);
    const ok = await guardarCampoGAC({ [`mapaCodigos/${formValues.codigo}`]: formValues.producto });
    if (!ok) return;
    mapaCodigos[formValues.codigo] = formValues.producto;
    refrescarProductosUI();
    registrarAccion(esNuevo ? `Creó un nuevo producto: ${formValues.producto} (código ${formValues.codigo})` : `Agregó el código ${formValues.codigo} al producto ${formValues.producto}`);
    Swal.fire({ icon: 'success', title: esNuevo ? 'Producto creado' : 'Código agregado', text: `${formValues.codigo} — ${formValues.producto}`, timer: 2500, showConfirmButton: false });
}

async function editarCodigoProducto() {
    const { value: viejo } = await Swal.fire({ title: 'Editar Código', text: 'Elegí el código a modificar', input: 'select', inputOptions: opcionesCodigos(), showCancelButton: true });
    if (!viejo) return;
    const producto = mapaCodigos[viejo];
    let usos = 0;
    operadores.forEach(op => Object.values(op.estados || {}).forEach(info => (info.historial || []).forEach(h => { if (h.codigo === viejo) usos++; })));
    const { value: datosNuevo } = await Swal.fire({
        title: `Nuevo código para ${viejo}`,
        html: `<p style="font-size:13px; color:#555;">Producto: <b>${producto}</b></p>
            <input id="swal-codigo-nuevo" class="swal2-input" value="${viejo}">
            ${usos ? `<label style="display:block; margin-top:10px; font-size:13px;"><input type="checkbox" id="swal-codigo-hist" checked> Actualizar también los <b>${usos}</b> registros ya cargados con ${viejo}</label>` : ''}`,
        showCancelButton: true, focusConfirm: false,
        preConfirm: () => {
            const nuevo = document.getElementById('swal-codigo-nuevo').value.trim().toUpperCase();
            if (!nuevo) { Swal.showValidationMessage('Ingresá el código.'); return false; }
            if (CODIGO_INVALIDO.test(nuevo)) { Swal.showValidationMessage('El código no puede tener espacios ni . # $ / [ ]'); return false; }
            if (nuevo === viejo) { Swal.showValidationMessage('Es el mismo código.'); return false; }
            if (mapaCodigos[nuevo]) { Swal.showValidationMessage(`El código ${nuevo} ya existe (${mapaCodigos[nuevo]}).`); return false; }
            const chk = document.getElementById('swal-codigo-hist');
            return { nuevo, actualizarHistorial: chk ? chk.checked : false };
        }
    });
    if (!datosNuevo) return;
    const { nuevo, actualizarHistorial } = datosNuevo;
    const ok = await guardarCampoGAC({ [`mapaCodigos/${nuevo}`]: producto, [`mapaCodigos/${viejo}`]: null });
    if (!ok) return;
    mapaCodigos[nuevo] = producto; delete mapaCodigos[viejo];
    let cambiados = 0;
    if (actualizarHistorial) {
        operadores.forEach(op => Object.values(op.estados || {}).forEach(info => (info.historial || []).forEach(h => { if (h.codigo === viejo) { h.codigo = nuevo; cambiados++; } })));
        if (cambiados) await guardarDatos();
    }
    refrescarProductosUI();
    registrarAccion(`Cambió el código ${viejo} por ${nuevo} (${producto})${cambiados ? ` y actualizó ${cambiados} registros` : ''}`);
    Swal.fire({ icon: 'success', title: 'Código actualizado', text: `${viejo} → ${nuevo}${cambiados ? ` (${cambiados} registros actualizados)` : ''}`, timer: 3000, showConfirmButton: false });
}

// Configura qué áreas (MDA/CR) NO aplican a cada producto
async function configurarNoAplicaPorArea() {
    // Áreas existentes en los operadores + las típicas
    let areasSet = new Set(["MDA", "CR"]);
    operadores.forEach(op => { if (op.area) areasSet.add(op.area); });
    let areas = [...areasSet];

    // Elegir producto
    let opcProd = {}; cursos.slice().sort().forEach(c => opcProd[c] = c);
    const { value: producto } = await Swal.fire({
        title: '🚫 No Aplica por Área',
        text: 'Elegí el producto a configurar',
        input: 'select', inputOptions: opcProd, showCancelButton: true, confirmButtonText: 'Siguiente'
    });
    if (!producto) return;

    let actuales = reglasNoAplica[producto] || [];
    let checks = areas.map(a => `<label style="display:block;text-align:left;padding:6px 20px;font-size:15px;">
        <input type="checkbox" class="na-area" value="${a}" ${actuales.includes(a) ? 'checked' : ''}> No aplica a <b>${a}</b>
    </label>`).join('');

    const { isConfirmed, value: sel } = await Swal.fire({
        title: `${producto}`,
        html: `<p style="font-size:13px;color:#555;">Tildá las áreas a las que <b>NO</b> corresponde este producto. Los operadores de esas áreas lo verán como "N/A" y saldrá de su cobertura.</p>${checks}`,
        showCancelButton: true, confirmButtonText: 'Guardar',
        preConfirm: () => Array.from(document.querySelectorAll('.na-area:checked')).map(c => c.value)
    });
    if (!isConfirmed) return;

    // Guardamos: si no hay ninguna, borramos la regla del producto
    if (!sel || sel.length === 0) delete reglasNoAplica[producto];
    else reglasNoAplica[producto] = sel;

    registrarAccion(`Configuró "No Aplica" de ${producto}: ${(sel && sel.length) ? sel.join(', ') : 'ninguna área'}`);
    guardarDatos(); crearTabla(); actualizarDashboard();
    Swal.fire('Guardado', `Regla de "${producto}" actualizada.`, 'success');
}

async function gestionarProductos() {
    const { value: accion } = await Swal.fire({ title: 'Gestión', input: 'select', inputOptions: { 'editarcodigo': '✏️ Editar Código', 'eliminar': 'Eliminar Código', 'renombrar': 'Renombrar Producto', 'noaplica': '🚫 Configurar "No Aplica" por Área' }, showCancelButton: true });
    if (accion === 'noaplica') { await configurarNoAplicaPorArea(); return; }
    if (accion === 'editarcodigo') { await editarCodigoProducto(); return; }
    if (accion === 'eliminar') {
        const { value: codigo } = await Swal.fire({ title: 'Código', input: 'select', inputOptions: opcionesCodigos(), showCancelButton: true });
        if (codigo) {
            const producto = mapaCodigos[codigo];
            const ok = await guardarCampoGAC({ [`mapaCodigos/${codigo}`]: null });
            if (!ok) return;
            delete mapaCodigos[codigo];
            refrescarProductosUI();
            registrarAccion(`Eliminó el código ${codigo} (${producto})`);
        }
    } else if (accion === 'renombrar') {
        let opciones = {}; cursos.forEach(p => opciones[p] = p);
        const { value: viejo } = await Swal.fire({ title: 'Renombrar', input: 'select', inputOptions: opciones, showCancelButton: true });
        if (viejo) {
            const { value: nuevo } = await Swal.fire({ title: `Nuevo nombre para ${viejo}`, input: 'text', inputValue: viejo, showCancelButton: true });
            if (nuevo) {
                let n = nuevo.trim().toUpperCase();
                if (!n || n === viejo) return;
                for (let code in mapaCodigos) { if (mapaCodigos[code] === viejo) mapaCodigos[code] = n; }
                operadores.forEach(op => { if (op.estados && op.estados[viejo]) { op.estados[n] = op.estados[viejo]; delete op.estados[viejo]; } });
                // Se guarda ANTES de auditar (ver comentario arriba) para que el listener no pise el cambio.
                const ok = await guardarDatos();
                if (!ok) return;
                refrescarProductosUI();
                registrarAccion(`Renombró el producto ${viejo} a ${n}`);
            }
        }
    }
}

function verReporteCursos() { let reporte = []; let opsActivos = operadores.filter(op => op.activo !== false); cursos.forEach(curso => { let completados = 0; opsActivos.forEach(op => { if (op.estados[curso] && op.estados[curso].estado === "verde") completados++; }); reporte.push({ nombre: curso, cantidad: completados }); }); reporte.sort((a, b) => b.cantidad - a.cantidad); let htmlTabla = `<table style="width:100%; border-collapse:collapse; font-size:14px; text-align:left;"><tr style="background:#f2f2f2; border-bottom:2px solid #ccc;"><th style="padding:8px;">Producto</th><th style="padding:8px; text-align:center;">Capacitados (Activos)</th></tr>`; reporte.forEach(r => { htmlTabla += `<tr style="border-bottom:1px solid #eee;"><td style="padding:8px;">${r.nombre}</td><td style="padding:8px; text-align:center; font-weight:bold; color:${r.cantidad > 0 ? '#2ecc71' : '#e74c3c'}">${r.cantidad}</td></tr>`; }); htmlTabla += `</table>`; Swal.fire({ title: 'Reporte: Capacitados por Producto', html: `<div style="max-height: 400px; overflow-y: auto;">${htmlTabla}</div>`, width: '700px', confirmButtonColor: '#8e44ad', confirmButtonText: 'Cerrar reporte' }); }

function copiarRutaCarpeta(nombre) { const RUTA_GENERAL = "\\\\central\\GDS\\Proyectos Tecnologicos\\Call_Center\\Registros y Documentos\\08_Archivo de evaluaciones OP\\"; let textArea = document.createElement("textarea"); textArea.value = RUTA_GENERAL; textArea.style.position = "fixed"; textArea.style.opacity = "0"; document.body.appendChild(textArea); textArea.focus(); textArea.select(); try { document.execCommand('copy'); Swal.fire({ title: '¡Ruta General Copiada!', icon: 'success', timer: 2000, showConfirmButton: false }); } catch (err) {} document.body.removeChild(textArea); }

function accederManuales() { const RUTA_MANUALES = "\\\\central\\GDS\\Proyectos Tecnologicos\\Call_Center\\Registros y Documentos\\06_Manuales"; let textArea = document.createElement("textarea"); textArea.value = RUTA_MANUALES; textArea.style.position = "fixed"; textArea.style.opacity = "0"; document.body.appendChild(textArea); textArea.focus(); textArea.select(); try { document.execCommand('copy'); Swal.fire({ title: 'Ruta de Manuales copiada', text: 'Pegala en el Explorador de Archivos para acceder.', icon: 'success', timer: 2500, showConfirmButton: false, toast: true, position: 'top-end' }); } catch (err) { } document.body.removeChild(textArea); if (typeof registrarAccion === "function") registrarAccion("Accedió a la ruta de Biblioteca de Manuales"); }

/* -------------------- 📊 LIBRETA VIRTUAL Y ESTADÍSTICAS INDIVIDUALES -------------------- */
function verEstadisticas(nombre) {
    let op = operadores.find(o => o.nombre === nombre); if(!op) return; let completados = []; let enProceso = []; let faltantes = []; let noAplica = [];
    cursos.forEach(c => { let est = estadoEfectivo(op, c); if (est === "verde") completados.push(c); else if (est === "amarillo") enProceso.push(c); else if (est === "noaplica") noAplica.push(c); else faltantes.push(c); }); let baseCursos = cursos.length - noAplica.length; let porcentaje = baseCursos > 0 ? Math.round((completados.length / baseCursos) * 100) : 0; let areaBadge = op.area ? `| Área: <b>${op.area}</b>` : ""; let estadoBadge = op.activo === false ? `<br><span style="color:#e74c3c; font-size:14px;">[Operador Inactivo / Archivado]</span>` : '';
    
    let botonInforme = modoEdicion ? `<button onclick="emitirActaRefuerzo('${nombre}')" style="padding: 8px 15px; background-color: #1f497d; color: white; border: none; border-radius: 5px; cursor: pointer; font-size: 13px; font-weight: bold; width: 100%; transition: background 0.3s; margin-top: 10px;"><i class="fa-solid fa-file-excel"></i> Descargar Informe Oficial (Excel)</button>` : `<button onclick="emitirActaRefuerzo('${nombre}')" style="padding: 8px 15px; background-color: #8e44ad; color: white; border: none; border-radius: 5px; cursor: pointer; font-size: 13px; font-weight: bold; width: 100%; transition: background 0.3s; margin-top: 10px;"><i class="fa-solid fa-file-pdf"></i> Descargar Informe Específico (PDF)</button>`;

    let htmlContent = `<div style="text-align: left; font-size: 14px;"><h2 style="text-align:center; color: #2ecc71;">Completitud: ${porcentaje}% ${areaBadge} ${estadoBadge}</h2><div style="background-color: #f8f9fa; padding: 15px; border-radius: 8px; margin-top: 15px; text-align: center; border: 1px dashed #bdc3c7;"><button onclick="copiarRutaCarpeta('${nombre}')" style="padding: 8px 15px; background-color: #34495e; color: white; border: none; border-radius: 5px; cursor: pointer; font-size: 13px; font-weight: bold; width: 100%; transition: background 0.3s; margin-bottom: 10px;"><i class="fa-regular fa-copy"></i> Copiar Ruta de Exámenes en Red</button><button onclick="descargarBoletinPDF('${nombre}')" style="padding: 8px 15px; background-color: #c0392b; color: white; border: none; border-radius: 5px; cursor: pointer; font-size: 13px; font-weight: bold; width: 100%; transition: background 0.3s;"><i class="fa-solid fa-file-pdf"></i> Descargar Libreta PDF General</button>${botonInforme}</div><hr style="margin: 20px 0; border: 0; border-top: 1px solid #eee;"><h4 style="color:#2ecc71; margin-bottom: 5px;">✅ Completados (${completados.length}):</h4><p style="font-size:12px; margin-top: 0;">${completados.join(' | ') || 'Ninguno'}</p><h4 style="color:#f1c40f; margin-bottom: 5px;">⏳ En Proceso (${enProceso.length}):</h4><p style="font-size:12px; margin-top: 0;">${enProceso.join(' | ') || 'Ninguno'}</p><h4 style="color:#e74c3c; margin-bottom: 5px;">❌ N/A para su grupo de tratamiento (${faltantes.length}):</h4><p style="font-size:12px; margin-top: 0;">${faltantes.join(' | ') || 'Ninguno'}</p>${noAplica.length > 0 ? `<h4 style="color:#7f8c8d; margin-bottom: 5px;">🚫 No Aplica (${noAplica.length}):</h4><p style="font-size:12px; margin-top: 0;">${noAplica.join(' | ')}</p>` : ''}</div>`; 
    Swal.fire({ title: `Estadísticas: ${nombre}`, html: htmlContent, icon: 'info', width: '700px', showConfirmButton: false, showCloseButton: true });
}

function descargarBoletinPDF(nombre) {
    let op = operadores.find(o => o.nombre === nombre); if(!op) return;
    let fechaHoy = new Date().toLocaleDateString(); let iframe = document.createElement('iframe'); iframe.style.position = 'absolute'; iframe.style.width = '0px'; iframe.style.height = '0px'; iframe.style.border = 'none'; document.body.appendChild(iframe);
    
    let completados = []; let enProceso = []; let faltantes = [];
    cursos.forEach(c => { let est = op.estados && op.estados[c]?.estado || "rojo"; if (est === "verde") completados.push(c); else if (est === "amarillo") enProceso.push(c); else faltantes.push(c); });
    let porcentaje = cursos.length > 0 ? Math.round((completados.length / cursos.length) * 100) : 0;

    let doc = iframe.contentWindow.document;
    doc.write(`<html><head><title>Libreta_${nombre.replace(/\s+/g, '_')}</title><style>@media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } @page { size: portrait; margin: 15mm; } } body { font-family: Arial, sans-serif; padding: 20px; }</style></head><body><div style="text-align: center; margin-bottom: 20px; border-bottom: 2px solid #2c3e50; padding-bottom: 10px;"><h2 style="color: #2c3e50; margin: 0;">LIBRETA VIRTUAL DE CAPACITACIÓN</h2><h3 style="color: #c0392b; margin: 5px 0;">Operador: ${nombre} ${op.area ? '('+op.area+')' : ''}</h3><p style="color: #7f8c8d; margin: 5px 0;">Fecha de Emisión: ${fechaHoy} | Nivel de Completitud: ${porcentaje}%</p></div><h4 style="color:#27ae60;">✅ Cursos Completados (${completados.length})</h4><p style="font-size:12px;">${completados.join(' | ') || 'Ninguno'}</p><hr><h4 style="color:#f39c12;">⏳ Cursos en Proceso (${enProceso.length})</h4><p style="font-size:12px;">${enProceso.join(' | ') || 'Ninguno'}</p><hr><h4 style="color:#c0392b;">❌ Cursos Pendientes (${faltantes.length})</h4><p style="font-size:12px;">${faltantes.join(' | ') || 'Ninguno'}</p></body></html>`); doc.close();
    setTimeout(() => { iframe.contentWindow.focus(); iframe.contentWindow.print(); setTimeout(() => { document.body.removeChild(iframe); }, 5000); }, 500);
}

/* -------------------- 🔒 MAGIA DE LA SESIÓN PERMANENTE -------------------- */
function aplicarInterfazLogueada() {
    if(modoEdicion) {
        let panelAdmin = document.getElementById("panelAdmin"); if (panelAdmin) panelAdmin.style.display = "block";
        document.querySelectorAll('.admin-only').forEach(btn => btn.style.display = 'inline-block');
        let btnLogin = document.getElementById("btnLogin"); if (btnLogin) { btnLogin.innerHTML = `🔓 Cerrar Sesión (${usuarioActual})`; btnLogin.style.backgroundColor = "#c0392b"; }
        // El panel de usuarios (ABM) solo lo ven los admin fijos, no un usuario con perfil "edición"
        let btnCfg = document.getElementById("btnConfigUsuarios");
        if (btnCfg) btnCfg.style.display = puedeAdministrarUsuarios() ? "inline-block" : "none";
    }
}

async function solicitarAcceso() {
    if (modoEdicion || rolVista) {
        modoEdicion = false; rolVista = null; filtroSegmento = "TODOS";
        registrarAccion(`Cerró sesión`); usuarioActual = "Sistema"; localStorage.removeItem("entrenadorActivo"); localStorage.removeItem("emailActivo");
        try { if (typeof auth !== 'undefined' && auth.currentUser) auth.signOut(); } catch(e) {}
        let panelAdmin = document.getElementById("panelAdmin"); if (panelAdmin) panelAdmin.style.display = "none";
        document.querySelectorAll('.admin-only').forEach(btn => btn.style.display = 'none');
        let selSeg = document.getElementById("filtroSegmento"); if (selSeg) { selSeg.value = "TODOS"; selSeg.disabled = false; }
        let btnMatriz = document.querySelector('.navegacion-modulos button'); if (btnMatriz) cambiarModulo('vista-matriz', btnMatriz);
        let btnLogin = document.getElementById("btnLogin"); if (btnLogin) { btnLogin.innerHTML = "🔒 Activar Edición"; btnLogin.style.backgroundColor = "#34495e"; }
        crearEncabezado(); crearTabla(); renderizarSesiones(); renderizarActividades(); return;
    }
    const { value: creds } = await Swal.fire({
        title: 'Acceso de Entrenadores',
        html: `<input type="email" id="swl-email" class="swal2-input" placeholder="Correo electrónico">
               <input type="password" id="swl-pass" class="swal2-input" placeholder="Contraseña">`,
        confirmButtonText: 'Iniciar Sesión',
        confirmButtonColor: '#2ecc71',
        showCancelButton: true,
        allowOutsideClick: false,
        preConfirm: () => ({
            email: document.getElementById('swl-email').value,
            pass: document.getElementById('swl-pass').value
        })
    });
    if (!creds || !creds.email) return;
    try {
        const result = await auth.signInWithEmailAndPassword(creds.email, creds.pass);
        const user = result.user;
        const nombre = user.displayName || creds.email.split('@')[0];
        const rol = rolDeEmail(user.email);

        if (rol) {
            // Usuario de SOLO LECTURA (supervisor o gerente)
            rolVista = rol;
            modoEdicion = false;
            filtroSegmento = SEGMENTO_POR_ROL[rol] || "TODOS";
            usuarioActual = nombre;
            localStorage.setItem("entrenadorActivo", usuarioActual);
            localStorage.setItem("emailActivo", (user.email || "").toLowerCase());
            aplicarModoSoloLectura();
            registrarAccion(`Ingresó en solo lectura como ${rol}: ${nombre}`);
            let queVe = filtroSegmento === "TODOS" ? "todos los segmentos" : `el segmento ${filtroSegmento}s`;
            Swal.fire({ title: `¡Hola ${nombre}!`, text: `Vista de solo lectura — viendo ${queVe}.`, icon: 'success', timer: 2000, showConfirmButton: false });
        } else {
            // Usuario ADMIN / entrenador (edición total, como siempre)
            usuarioActual = nombre; modoEdicion = true; rolVista = null;
            localStorage.setItem("entrenadorActivo", usuarioActual);
            localStorage.setItem("emailActivo", (user.email || "").toLowerCase());
            aplicarInterfazLogueada(); registrarAccion(`Inició sesión en el sistema.`);
            crearEncabezado(); crearTabla(); renderizarSesiones(); renderizarActividades();
            Swal.fire({ title: `¡Hola ${usuarioActual}!`, text: 'Módulos de Capacitadores desbloqueados.', icon: 'success', timer: 1500, showConfirmButton: false });
        }
    } catch (e) {
        Swal.fire('Error', 'Usuario o contraseña incorrectos.', 'error');
    }
}

/* -------------------- 👁️ VISTAS DE SOLO LECTURA (SUPERVISOR / GERENTE) -------------------- */
function aplicarModoSoloLectura() {
    // Ocultar todo lo de admin/edición
    let panelAdmin = document.getElementById("panelAdmin"); if (panelAdmin) panelAdmin.style.display = "none";
    document.querySelectorAll('.admin-only').forEach(btn => btn.style.display = 'none');
    // Selector de segmento: bloqueado para supervisor (segmento fijo); para gerente queda libre (ve todo)
    let selSeg = document.getElementById("filtroSegmento");
    if (selSeg) {
        selSeg.value = filtroSegmento;
        selSeg.disabled = (rolVista === "supervisor"); // gerente puede navegar entre segmentos
    }
    // El botón de login pasa a "Cerrar Sesión" para poder salir
    let btnLogin = document.getElementById("btnLogin");
    if (btnLogin) { btnLogin.innerHTML = `🔓 Cerrar Sesión (${usuarioActual})`; btnLogin.style.backgroundColor = "#c0392b"; btnLogin.style.display = "inline-block"; }
    // Ir a la matriz y refrescar
    let btnMatriz = document.querySelector('.navegacion-modulos button'); if (btnMatriz) cambiarModulo('vista-matriz', btnMatriz);
    crearEncabezado(); crearTabla(); actualizarDashboard();
}

function syncEstadoActividad(idSesion, nuevoEstado) {
    let actVinculada = actividades.find(a => a.idSesionVinculada === idSesion || a.id === 'ACT-' + idSesion);
    if (actVinculada) {
        if (nuevoEstado === 'Pendiente') actVinculada.estado = 'Sin comenzar';
        else if (nuevoEstado === 'En curso') actVinculada.estado = 'En curso';
        else if (nuevoEstado === 'Finalizado') actVinculada.estado = 'Finalizado';
    }
}

async function actualizarEstadoOpSesion(idSesion, nombreOp, nuevoEstado) {
    let sesion = sesiones.find(s => s.id.toString() === idSesion.toString());
    if(sesion) { let conv = sesion.convocados.find(c => c.nombre === nombreOp); if(conv) conv.estado = nuevoEstado; renderizarSesiones(); await guardarCamposDeSesion(idSesion, { convocados: sesion.convocados }); }
}

async function cambiarEstadoRequerimiento(idSesion, nuevoEstado) { 
    let sesion = sesiones.find(s => s.id.toString() === idSesion.toString()); 
    if(sesion) { 
        let estadoAnterior = sesion.estadoReq || "Pendiente"; sesion.estadoReq = nuevoEstado; syncEstadoActividad(sesion.id.toString(), nuevoEstado);
        let cursosAImpactar = (sesion.cursos && sesion.cursos.length > 0) ? sesion.cursos : [sesion.curso];

        if (nuevoEstado === "En curso") {
            sesion.convocados.forEach(conv => { if (conv.estado !== 'capacitado') { let op = operadores.find(o => o.nombre === conv.nombre); if (op) { cursosAImpactar.forEach(curso => { if (!op.estados[curso] || op.estados[curso].estado !== "verde") { op.estados[curso] = { estado: "amarillo", historial: op.estados[curso]?.historial || [] }; } }); } } });
            Swal.fire({ toast: true, position: 'top-end', icon: 'info', title: 'Matriz actualizada: Operadores en capacitación (🟡)', showConfirmButton: false, timer: 3000 });
        } else if (nuevoEstado === "Pendiente") {
            sesion.convocados.forEach(conv => { let op = operadores.find(o => o.nombre === conv.nombre); if (op) { cursosAImpactar.forEach(curso => { if (op.estados[curso] && op.estados[curso].estado === "amarillo") { op.estados[curso].estado = "rojo"; } }); } });
        }
        if (nuevoEstado === "Finalizado") {
            let cambiados = 0;
            sesion.convocados.forEach(conv => {
                let est = conv.estado ? conv.estado.toLowerCase() : "";
                if (est !== "ausente" && est !== "licencia" && est !== "capacitado" && est !== "presente") { conv.estado = "presente"; cambiados++; }
                if (est === "ausente" || est === "licencia" || est === "pendiente") { let op = operadores.find(o => o.nombre === conv.nombre); if (op) { cursosAImpactar.forEach(curso => { if (op.estados[curso] && op.estados[curso].estado === "amarillo") { op.estados[curso].estado = "rojo"; } }); } }
            });
            if (cambiados > 0) Swal.fire({ toast: true, position: 'top-end', icon: 'info', title: `Se marcaron ${cambiados} presentes automáticamente.`, showConfirmButton: false, timer: 3000 }); else Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'Sesión Finalizada', showConfirmButton: false, timer: 1000 });
        } else if (estadoAnterior === "Finalizado" && (nuevoEstado === "Pendiente" || nuevoEstado === "En curso")) {
            let revertidos = 0; sesion.convocados.forEach(conv => { let est = conv.estado ? conv.estado.toLowerCase() : ""; if (est === "presente") { conv.estado = "pendiente"; revertidos++; } }); Swal.fire({ toast: true, position: 'top-end', icon: 'warning', title: `Deshacer: Se revirtieron ${revertidos} operadores a Pendiente.`, showConfirmButton: false, timer: 3000 });
        }
        let labelCurso = (sesion.cursos && sesion.cursos.length > 0) ? sesion.cursos.join(' + ') : sesion.curso; registrarAccion(`Cambió estado del req. ${labelCurso} a: ${nuevoEstado}`);
        renderizarSesiones(); renderizarActividades(); crearTabla();
        verificarSeguimientoCompleto();
        await guardarDatos();
        let actVincEstado = actividades.find(a => a.idSesionVinculada === sesion.id.toString() || a.id === 'ACT-' + sesion.id.toString());
        await guardarCamposDeSesion(sesion.id, { estadoReq: sesion.estadoReq, convocados: sesion.convocados });
        if (actVincEstado) await guardarCamposDeActividad(actVincEstado.id, { estado: actVincEstado.estado });
    }
}

/* -------------------- 🎯 SEGUIMIENTO RÁPIDO DE REQUERIMIENTOS EN PARALELO -------------------- */
// Guarda un comentario libre en el encabezado azul de la tarjeta del requerimiento
async function actualizarComentarioSesion(idSesion, texto) {
    let sesion = sesiones.find(s => s.id.toString() === idSesion.toString());
    if (!sesion) { Swal.fire({ icon: 'error', title: 'Error interno', text: 'No encontré ese requerimiento (id: ' + idSesion + ').' }); return; }
    if ((sesion.comentarios || '') === texto) return; // sin cambios, no gastar una escritura
    sesion.comentarios = texto;
    registrarAccion(`Editó comentarios del req. ${(sesion.cursos || [sesion.curso]).join(' + ')}`);
    let ok = await guardarCampoDeSesion(idSesion, 'comentarios', texto);
    if (ok) {
        Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'Comentario guardado', showConfirmButton: false, timer: 1800 });
    }
    // si falló, guardarCampoDeSesion() ya mostró su propio cartel de error -- no hace falta duplicarlo acá.
}

// Suma o saca un requerimiento de la selección de seguimiento conjunto
async function toggleSeguimiento(idSesion) {
    let idStr = idSesion.toString();
    let i = seguimientoSeleccion.indexOf(idStr);
    if (i >= 0) seguimientoSeleccion.splice(i, 1); else seguimientoSeleccion.push(idStr);
    await guardarCampoGAC({ seguimientoSeleccion });
    renderizarSesiones();
}

async function vaciarSeguimiento() {
    seguimientoSeleccion = [];
    await guardarCampoGAC({ seguimientoSeleccion });
    renderizarSesiones();
}

// Arma la barra flotante con el % de avance de los requerimientos elegidos para seguir juntos
function renderizarBarraSeguimiento() {
    let cont = document.getElementById('barra-seguimiento');
    if (!cont) return;
    if (!seguimientoSeleccion || seguimientoSeleccion.length === 0) { cont.innerHTML = ''; return; }

    let elegidos = sesiones.filter(s => seguimientoSeleccion.includes(s.id.toString()));
    let total = elegidos.length;
    let finalizados = elegidos.filter(s => s.estadoReq === 'Finalizado').length;
    let pct = total > 0 ? Math.round((finalizados / total) * 100) : 0;
    let nombres = elegidos.map(s => (s.cursos && s.cursos.length > 0) ? s.cursos.join('+') : (s.curso || 'Sin producto'));

    cont.innerHTML = `
        <div style="background:#eafaf1; border:1px solid #27ae60; border-radius:8px; padding:12px 15px; margin-bottom:20px; display:flex; align-items:center; gap:15px; flex-wrap:wrap;">
            <div style="flex:1; min-width:220px;">
                <b style="color:#1e8449;">🎯 Seguimiento conjunto (${total} req.):</b>
                <span style="font-size:12px; color:#555;"> ${nombres.join(' | ')}</span>
                <div style="background:#d5f5e3; border-radius:6px; height:14px; margin-top:6px; overflow:hidden;">
                    <div style="background:#27ae60; height:100%; width:${pct}%; transition: width 0.3s;"></div>
                </div>
            </div>
            <div style="font-weight:bold; color:#1e8449; font-size:16px;">${finalizados}/${total} (${pct}%)</div>
            <button onclick="vaciarSeguimiento()" style="background:#7f8c8d; color:white; border:none; padding:6px 10px; border-radius:5px; cursor:pointer; font-size:12px;">Vaciar</button>
        </div>`;
}

// Si todos los requerimientos elegidos llegaron a "Finalizado", deja un aviso pendiente para Adriana
async function verificarSeguimientoCompleto() {
    if (!seguimientoSeleccion || seguimientoSeleccion.length === 0) return;
    let elegidos = sesiones.filter(s => seguimientoSeleccion.includes(s.id.toString()));
    if (elegidos.length === 0 || elegidos.length !== seguimientoSeleccion.length) return;
    let todosFinalizados = elegidos.every(s => s.estadoReq === 'Finalizado');
    if (!todosFinalizados) return;

    let nombres = elegidos.map(s => (s.cursos && s.cursos.length > 0) ? s.cursos.join('+') : (s.curso || 'Sin producto'));
    let mensaje = `Se completó el 100% del seguimiento conjunto: ${nombres.join(' | ')}`;
    registrarAccion(`Seguimiento conjunto llegó al 100% (${nombres.join(' | ')})`);
    let nuevoAviso = { mensaje, fecha: new Date().toLocaleString('es-AR'), vista: false };
    await guardarCampoGAC({ notificacionAdriana: nuevoAviso, seguimientoSeleccion: [] }); // se vacía para poder armar el próximo seguimiento
    seguimientoSeleccion = [];
    Swal.fire({ icon: 'success', title: '🎉 ¡100% completado!', text: 'Se dejó un aviso para Adriana la próxima vez que entre al sistema.', timer: 3500, showConfirmButton: false });
}

// Muestra el aviso pendiente (si hay uno sin ver) la próxima vez que alguien entra al sistema
async function mostrarNotificacionAdrianaSiHay() {
    if (!notificacionAdriana || notificacionAdriana.vista) return;
    const { isConfirmed } = await Swal.fire({
        icon: 'success',
        title: '📣 Aviso para Adriana',
        html: `<p>${notificacionAdriana.mensaje}</p><p style="font-size:12px; color:#7f8c8d;">${notificacionAdriana.fecha}</p>`,
        confirmButtonText: 'Entendido',
        confirmButtonColor: '#27ae60'
    });
    if (isConfirmed) {
        await guardarCampoGAC({ notificacionAdriana: { ...notificacionAdriana, vista: true } });
    }
}

/* -------------------- 🆕 FUNCIONES NUEVAS (Excel líderes / estado masivo / duplicados) -------------------- */

// #1 — Exportar a Excel la lista de convocados de una sesión (para enviar a líderes)
function exportarConvocadosExcel(idSesion) {
    let sesion = sesiones.find(s => s.id.toString() === idSesion.toString());
    if (!sesion) { Swal.fire('Error', 'No encontré la sesión.', 'error'); return; }
    let productos = (sesion.cursos && sesion.cursos.length > 0) ? sesion.cursos.join(' + ') : (sesion.curso || 'Sin producto');
    let mapaEstado = {
        pendiente: 'Pendiente', presente: 'Presente', ausente: 'Ausente',
        licencia: 'Licencia', capacitado: 'Evaluado'
    };
    // Mapa nombre → área (desde los operadores cargados)
    let areaDe = (nombre) => { let op = operadores.find(o => o.nombre === nombre); return (op && op.area) ? op.area : 'Sin área'; };

    // Encabezado + filas: Operador | Área | Producto | Estado | Fecha de deslogueo | Comentarios
    let aoa = [['Operador', 'Área', 'Producto', 'Estado', 'Fecha de deslogueo', 'Comentarios']];

    // Agrupar convocados por área (ordenados: CR, MDA, luego el resto)
    let convocadosConArea = sesion.convocados.map(conv => ({ ...conv, area: areaDe(conv.nombre) }));
    let ordenAreas = ["CR", "MDA"];
    let areasPresentes = [...new Set(convocadosConArea.map(c => c.area))]
        .sort((a, b) => {
            let ia = ordenAreas.indexOf(a); let ib = ordenAreas.indexOf(b);
            if (ia === -1 && ib === -1) return a.localeCompare(b);
            if (ia === -1) return 1; if (ib === -1) return -1;
            return ia - ib;
        });

    areasPresentes.forEach(area => {
        let delArea = convocadosConArea
            .filter(c => c.area === area)
            .sort((a, b) => a.nombre.localeCompare(b.nombre));
        delArea.forEach(conv => {
            let est = conv.estado ? (mapaEstado[conv.estado.toLowerCase()] || conv.estado) : 'Pendiente';
            aoa.push([conv.nombre, area, productos, est, '', '']);
        });
        // Subtotal por área
        let evalArea = delArea.filter(c => (c.estado || '').toLowerCase() === 'capacitado').length;
        aoa.push([`Subtotal ${area}`, `${delArea.length} operador(es)`, '', `${evalArea} evaluado(s)`, '', '']);
        aoa.push([]); // fila en blanco separadora
    });

    // Fila de conteo general al pie
    let total = sesion.convocados.length;
    let evaluados = sesion.convocados.filter(c => (c.estado || '').toLowerCase() === 'capacitado').length;
    let pendientes = total - evaluados;
    aoa.push(['TOTAL GENERAL', total, '', '', '', '']);
    aoa.push(['Evaluados', evaluados, '', '', '', '']);
    aoa.push(['Pendientes de evaluar', pendientes, '', '', '', '']);

    let ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [{ wch: 32 }, { wch: 12 }, { wch: 30 }, { wch: 16 }, { wch: 18 }, { wch: 40 }];
    let wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'A evaluar');
    let nombreArchivo = `Convocados_${productos.replace(/[^a-zA-Z0-9]/g, '_').substring(0, 40)}_${sesion.tipo || ''}.xlsx`;
    XLSX.writeFile(wb, nombreArchivo);
    registrarAccion(`Descargó Excel de convocados: ${productos} (${sesion.tipo || ''})`);
}

// #2 — Poner a TODOS los convocados de una sesión en un mismo estado de asistencia
async function estadoMasivoConvocados(idSesion) {
    let sesion = sesiones.find(s => s.id.toString() === idSesion.toString());
    if (!sesion || !sesion.convocados || sesion.convocados.length === 0) {
        Swal.fire('Sin convocados', 'Esta sesión no tiene operadores convocados.', 'info'); return;
    }
    const { value: nuevoEstado } = await Swal.fire({
        title: 'Cambiar estado a TODOS',
        input: 'select',
        inputOptions: {
            pendiente: '⏳ Pendiente', presente: '✅ Presente',
            ausente: '❌ Ausente', licencia: '🏖️ Licencia'
        },
        inputPlaceholder: 'Elegí un estado',
        html: `<p style="font-size:13px;color:#555;">Se aplicará a los <b>${sesion.convocados.length}</b> convocados de esta sesión.</p>`,
        showCancelButton: true, confirmButtonText: 'Aplicar a todos', cancelButtonText: 'Cancelar',
        inputValidator: (v) => !v ? 'Elegí un estado' : undefined
    });
    if (!nuevoEstado) return;
    let cambiados = 0;
    sesion.convocados.forEach(conv => {
        // No piso a los que ya están evaluados (capacitado), para no borrar notas cargadas
        if ((conv.estado || '').toLowerCase() === 'capacitado') return;
        conv.estado = nuevoEstado; cambiados++;
    });
    registrarAccion(`Cambió estado masivo de ${cambiados} convocados a "${nuevoEstado}" en ${(sesion.cursos||[sesion.curso]).join(' + ')}`);
    renderizarSesiones();
    await guardarCamposDeSesion(idSesion, { convocados: sesion.convocados });
    Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: `${cambiados} convocados → ${nuevoEstado}`, showConfirmButton: false, timer: 2500 });
}

// #3 — Detectar registros duplicados en el historial de un operador.
// Coincide si: mismo tipo de requerimiento + misma fecha (día) + mismo porcentaje.
// Devuelve un array de mensajes de advertencia (vacío si no hay duplicados).
function detectarDuplicados(registrosNuevos) {
    // registrosNuevos: [{ nombreOp, curso, tipo, fecha, porcentaje }]
    let avisos = [];
    const soloDia = (f) => f ? String(f).split(' ')[0].trim() : '';
    const normPct = (p) => (p === null || p === undefined || p === '' || String(p).toUpperCase() === 'N/A') ? 'N/A' : String(p).replace('%', '').trim();

    registrosNuevos.forEach(reg => {
        let op = operadores.find(o => o.nombre === reg.nombreOp);
        if (!op || !op.estados || !op.estados[reg.curso] || !op.estados[reg.curso].historial) return;
        let existe = op.estados[reg.curso].historial.some(h =>
            (h.tipo === reg.tipo) &&
            (soloDia(h.fecha) === soloDia(reg.fecha)) &&
            (normPct(h.porcentaje) === normPct(reg.porcentaje))
        );
        if (existe) {
            avisos.push(`${reg.nombreOp} — ${reg.curso} (${reg.tipo}, ${soloDia(reg.fecha)}, ${normPct(reg.porcentaje)}${normPct(reg.porcentaje) !== 'N/A' ? '%' : ''})`);
        }
    });
    return avisos;
}


// 🔧 Inserta o actualiza un registro del historial evitando duplicados.
// Marca cada registro con idSesion. Si ya existe uno de la misma sesión + tipo, lo edita en vez de duplicar.
// Si el registro no tiene idSesion (carga vieja), usa tipo+fecha+curso como huella para no duplicar.
function upsertHistorial(op, cursoActual, registro, idSesion) {
    if (!op.estados) op.estados = {};
    let info = op.estados[cursoActual] || { estado: "rojo", historial: [] };
    if (!info.historial) info.historial = [];
    const soloDia = (f) => f ? String(f).split(' ')[0].trim() : '';

    let idx = -1;
    if (idSesion) {
        // 1º criterio: mismo origen de sesión + mismo tipo
        idx = info.historial.findIndex(h => h.idSesion && h.idSesion.toString() === idSesion.toString() && h.tipo === registro.tipo);
    }
    if (idx === -1) {
        // 2º criterio (registros viejos sin idSesion): misma huella tipo+fecha
        idx = info.historial.findIndex(h => !h.idSesion && h.tipo === registro.tipo && soloDia(h.fecha) === soloDia(registro.fecha));
    }

    registro.idSesion = idSesion ? idSesion.toString() : (registro.idSesion || null);
    if (idx >= 0) {
        // editar el existente (conserva lo que no venga en el registro nuevo)
        info.historial[idx] = { ...info.historial[idx], ...registro };
    } else {
        info.historial.push(registro);
    }
    info.estado = "verde";
    op.estados[cursoActual] = info;
    return info;
}

/* -------------------- 📅 RENDERIZAR SESIONES Y REQUERIMIENTOS -------------------- */
function renderizarSesiones() {
    let contenedorActivas = document.getElementById('contenedor-sesiones'); 
    let contenedorArchivadas = document.getElementById('contenedor-archivadas'); 
    if(!contenedorActivas) return; 
    contenedorActivas.innerHTML = ""; 
    if(contenedorArchivadas) contenedorArchivadas.innerHTML = "";
    
    let htmlActivas = "";
    let htmlArchivadas = "";
    let cantArchivadas = 0;

    // Ordenadas por fecha de inicio (más reciente primero) para que activas y archivadas
    // se puedan recorrer/buscar de forma predecible, en vez del orden de carga original.
    let sesionesOrdenadas = sesiones.slice().sort((a, b) => new Date(b.fechaInicio || 0) - new Date(a.fechaInicio || 0));

    sesionesOrdenadas.forEach(sesion => {
      try {
        let esArchivada = (sesion.activa === false);
        let formatFecha = (f) => (f = normalizarFechaDMY(f)) ? (fechaAnioOk(f) ? f.split('-').reverse().join('/') : '⚠️ fecha inválida, editar') : '';
        let estadoReq = sesion.estadoReq || "Pendiente"; 
        let colorFondoReq = esArchivada ? '#f4f6f6' : (estadoReq === 'Finalizado' ? '#e8f8f5' : 'white'); 
        let disableSelect = (!modoEdicion || esArchivada) ? 'disabled' : '';
        
        let htmlConvocados = (sesion.convocados || []).map(conv => `<li><span style="${conv.estado === 'capacitado' ? 'text-decoration: line-through; color:#95a5a6;' : ''}">${conv.nombre}</span><select class="select-asistencia" onchange="actualizarEstadoOpSesion('${sesion.id}', '${conv.nombre}', this.value)" ${disableSelect}><option value="pendiente" ${conv.estado === 'pendiente' ? 'selected' : ''}>⏳ Pend</option><option value="presente" ${conv.estado === 'presente' ? 'selected' : ''}>✅ Pres</option><option value="ausente" ${conv.estado === 'ausente' ? 'selected' : ''}>❌ Aus</option><option value="licencia" ${conv.estado === 'licencia' ? 'selected' : ''}>🏖️ Lic</option><option value="capacitado" ${conv.estado === 'capacitado' ? 'selected' : ''}>🎓 Eval</option></select></li>`).join('');
        
        let btnEditar = (modoEdicion && !esArchivada) ? `<button onclick="editarSesion('${sesion.id}')" style="position:absolute; top:15px; right:45px; background:transparent; border:none; color:#f39c12; cursor:pointer;" title="Editar Requerimiento"><i class="fa-solid fa-pen"></i></button>` : ''; 
        let btnEliminar = modoEdicion ? `<button onclick="eliminarSesion('${sesion.id}')" style="position:absolute; top:15px; right:15px; background:transparent; border:none; color:#e74c3c; cursor:pointer;" title="Eliminar"><i class="fa-solid fa-trash"></i></button>` : ''; 
        
        let cantNotas = sesion.notas ? sesion.notas.length : 0; 
        let btnNotas = `<button onclick="abrirBitacora('${sesion.id}')" style="width:100%; margin-top:10px; background-color:#f39c12; color:white; border:none; padding:8px; border-radius:5px; font-weight:bold; cursor:${modoEdicion ? 'pointer' : 'not-allowed'}; opacity:${modoEdicion ? '1' : '0.6'}; box-shadow: 0 2px 4px rgba(0,0,0,0.1);" ${!modoEdicion ? 'disabled' : ''}><i class="fa-solid fa-comments"></i> Bitácora de Entrenadores ${cantNotas > 0 ? '<span style="background:white; color:#f39c12; padding:2px 6px; border-radius:10px; font-size:11px; margin-left:5px;">'+cantNotas+'</span>' : ''}</button>`;
        
        let btnVincularCR = (modoEdicion && sesion.tipo === 'CE' && !esArchivada) ? `<button onclick="abrirModalNuevaSesion('${sesion.id}')" style="width:100%; margin-top:5px; background-color:#8e44ad; color:white; border:none; padding:8px; border-radius:5px; font-weight:bold; cursor:pointer; box-shadow: 0 2px 4px rgba(0,0,0,0.1);"><i class="fa-solid fa-link"></i> Programar Re-entrenamiento (CR)</button>` : '';
        let badgeVinculo = sesion.idVinculada ? `<span style="font-size: 10px; background: #8e44ad; color: white; padding: 3px 6px; border-radius: 10px; margin-left: 5px; vertical-align: top;"><i class="fa-solid fa-link"></i> CR Vinculado</span>` : '';

        let enlacesHTML = "";
        if (sesion.linkVerificacion || sesion.linkKahoot || sesion.linkEncuesta) {
            enlacesHTML += `<div style="display: flex; gap: 5px; justify-content: center; margin-top: 10px; padding: 5px; background: #f8f9fa; border-radius: 5px; border: 1px dashed #bdc3c7;">`;
            if (sesion.linkVerificacion) enlacesHTML += `<a href="${sesion.linkVerificacion}" target="_blank" style="flex:1; text-align:center; padding: 5px; background: #3498db; color: white; border-radius: 4px; text-decoration: none; font-size: 11px; font-weight: bold; transition: 0.3s;" title="Ir a Verificación"><i class="fa-solid fa-clipboard-check"></i> Verif.</a>`;
            if (sesion.linkKahoot) enlacesHTML += `<a href="${sesion.linkKahoot}" target="_blank" style="flex:1; text-align:center; padding: 5px; background: #8e44ad; color: white; border-radius: 4px; text-decoration: none; font-size: 11px; font-weight: bold; transition: 0.3s;" title="Jugar Kahoot"><i class="fa-solid fa-gamepad"></i> Kahoot</a>`;
            if (sesion.linkEncuesta) enlacesHTML += `<a href="${sesion.linkEncuesta}" target="_blank" style="flex:1; text-align:center; padding: 5px; background: #f1c40f; color: #2c3e50; border-radius: 4px; text-decoration: none; font-size: 11px; font-weight: bold; transition: 0.3s;" title="Ir a Encuesta"><i class="fa-solid fa-star"></i> Encuesta</a>`;
            enlacesHTML += `</div>`;
        }

        let footerHTML = !esArchivada 
            ? `<div class="card-sesion-footer" style="display:flex; flex-direction:column; gap:8px; padding:15px; background:white; border-top:1px solid #eee;"><div style="display:flex; gap:8px;"><button style="flex:1; background:#27ae60; color:white; border:none; padding:9px; border-radius:5px; cursor:pointer; font-size:13px;" onclick="exportarConvocadosExcel('${sesion.id}')" title="Descargar Excel de convocados para líderes"><i class="fa-solid fa-file-excel"></i> Excel</button><button style="flex:1; background:#16a085; color:white; border:none; padding:9px; border-radius:5px; cursor:${modoEdicion ? 'pointer' : 'not-allowed'}; font-size:13px; opacity:${modoEdicion ? '1' : '0.6'};" ${!modoEdicion ? 'disabled' : ''} onclick="estadoMasivoConvocados('${sesion.id}')" title="Poner el mismo estado a todos los convocados"><i class="fa-solid fa-layer-group"></i> Estado a todos</button></div><div style="display:flex; gap:10px;"><button style="flex:2; background:#2980b9; color:white; border:none; padding:10px; border-radius:5px; cursor:pointer;" ${!modoEdicion ? 'disabled' : ''} onclick="volcarNotasParciales('${sesion.id}')">📝 Evaluar</button><button style="flex:1; background:#7f8c8d; color:white; border:none; padding:10px; border-radius:5px; cursor:pointer;" ${!modoEdicion ? 'disabled' : ''} onclick="archivarSesion('${sesion.id}')">📦 Archivar</button></div></div>` 
            : `<div class="card-sesion-footer" style="display:flex; gap:10px; padding:15px; background:#ecf0f1; border-top:1px solid #ddd; align-items:center;"><button style="flex:1; background:#27ae60; color:white; border:none; padding:10px; border-radius:5px; cursor:pointer; font-weight:bold;" onclick="exportarConvocadosExcel('${sesion.id}')" title="Descargar Excel de convocados para líderes"><i class="fa-solid fa-file-excel"></i> Excel</button><button style="flex:2; background:#2980b9; color:white; border:none; padding:10px; border-radius:5px; cursor:pointer; font-weight:bold;" ${!modoEdicion ? 'disabled' : ''} onclick="desarchivarSesion('${sesion.id}')"><i class="fa-solid fa-rotate-left"></i> Desarchivar</button></div>`;
        
        let tituloTarjeta = (sesion.cursos && sesion.cursos.length > 0) ? sesion.cursos.join(' + ').toUpperCase() : (sesion.curso ? sesion.curso.toUpperCase() : 'SIN PRODUCTO');

        let tarjetaHTML = `
            <div class="card-sesion" id="sesion-${sesion.id}" style="background: ${colorFondoReq}; ${esArchivada ? 'filter: grayscale(0.5); opacity: 0.9;' : ''}">
                <div class="card-sesion-header">
                    <span class="badge-tipo">${sesion.tipo}</span> ${badgeVinculo} ${btnEditar}${btnEliminar}
                    <h3>${tituloTarjeta}</h3>
                    <p class="entrenador">${sesion.entrenador}</p>
                    <textarea placeholder="Agregar comentario..." onchange="actualizarComentarioSesion('${sesion.id}', this.value)" ${!modoEdicion ? 'disabled' : ''} style="width:100%; margin-top:8px; padding:6px 8px; border-radius:4px; border:none; background:rgba(255,255,255,0.18); color:white; font-size:12px; resize:vertical; min-height:32px; box-sizing:border-box;">${escapeHtml(sesion.comentarios)}</textarea>
                </div>
                <div class="card-sesion-body">
                    <div class="info-fechas">
                        <p><b>Inicio:</b> ${formatFecha(sesion.fechaInicio)} ${sesion.horaInicio ? `| ⏰ ${sesion.horaInicio}` : ''}</p>
                        <p><b>Fin:</b> ${formatFecha(sesion.fechaFin)} ${sesion.horaFin ? `| ⏰ ${sesion.horaFin}` : ''}</p>
                    </div>
                    <div style="margin-top:15px; padding:10px; background:#ecf0f1; border-radius:5px; display:flex; justify-content:space-between; align-items:center;">
                        <span style="font-size:12px; font-weight:bold;">Estado:</span>
                        <select onchange="cambiarEstadoRequerimiento('${sesion.id}', this.value)" ${disableSelect} style="padding:4px; border-radius:4px;">
                            <option value="Pendiente" ${estadoReq === 'Pendiente' ? 'selected' : ''}>⏳ Pendiente</option>
                            <option value="En curso" ${estadoReq === 'En curso' ? 'selected' : ''}>🏃‍♂️ En curso</option>
                            <option value="Finalizado" ${estadoReq === 'Finalizado' ? 'selected' : ''}>✅ Finalizado</option>
                        </select>
                    </div>
                    ${!esArchivada ? `<label style="display:flex; align-items:center; gap:6px; margin-top:8px; font-size:12px; cursor:pointer;"><input type="checkbox" onchange="toggleSeguimiento('${sesion.id}')" ${seguimientoSeleccion.includes(sesion.id.toString()) ? 'checked' : ''} ${!modoEdicion ? 'disabled' : ''}> 🎯 Sumar a seguimiento conjunto</label>` : ''}
                    ${btnNotas}
                    ${btnVincularCR}
                    ${enlacesHTML}
                    <hr class="divisor">
                    <h4 class="titulo-asistencia">Convocados</h4>
                    <ul class="lista-asistencia">${htmlConvocados}</ul>
                </div>
                ${footerHTML}
            </div>`;
            
        if (esArchivada) {
            htmlArchivadas += tarjetaHTML;
            cantArchivadas++;
        } else {
            htmlActivas += tarjetaHTML;
        }
      } catch (errTarjeta) {
        // Si UN requerimiento tiene datos rotos (ej: sin lista de convocados), que no tire abajo
        // el resto de la grilla -- mostrar esta tarjeta como error y seguir con las demás.
        console.error('No se pudo armar la tarjeta de un requerimiento:', errTarjeta, sesion);
        let idSeguro = (sesion && sesion.id) ? sesion.id : 'desconocido';
        let tarjetaError = `<div class="card-sesion" style="background:#fdecea; border:2px solid #e74c3c; padding:15px;"><b>⚠️ No se pudo mostrar este requerimiento</b><br><span style="font-size:12px;">(id: ${idSeguro}). Tiene datos incompletos o corruptos. Avisale a soporte.</span></div>`;
        if (sesion && sesion.activa === false) { htmlArchivadas += tarjetaError; cantArchivadas++; } else { htmlActivas += tarjetaError; }
      }
    });

    contenedorActivas.innerHTML = htmlActivas;
    renderizarBarraSeguimiento();

    if (contenedorArchivadas) {
        if (cantArchivadas > 0) {
            contenedorArchivadas.innerHTML = `
            <div style="grid-column: 1 / -1; width: 100%;">
                <details style="background: #ecf0f1; border: 1px solid #bdc3c7; border-radius: 8px; padding: 15px; cursor: pointer; box-shadow: 0 2px 4px rgba(0,0,0,0.05);">
                    <summary style="font-size: 15px; font-weight: bold; color: #34495e; outline: none; display: flex; align-items: center; gap: 8px;">
                        <i class="fa-solid fa-folder-closed"></i> Ver Requerimientos Archivados (${cantArchivadas})
                    </summary>
                    <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 20px; margin-top: 15px; cursor: default;">
                        ${htmlArchivadas}
                    </div>
                </details>
            </div>`;
        } else {
            contenedorArchivadas.innerHTML = "";
        }
    }
}


/* -------------------- 📓 BITÁCORA DIARIA DE PLANIFICACIÓN -------------------- */
async function abrirBitacoraDiaria() {
    if (!modoEdicion) return;
    // Fecha de hoy en formato YYYY-MM-DD
    let hoy = new Date().toISOString().split('T')[0];

    // Armar el historial de días (más reciente primero)
    let dias = Object.keys(bitacoraPlanificacion).sort().reverse();
    let htmlDias = dias.map(dia => {
        let fechaVisual = dia.split('-').reverse().join('/');
        let comentarios = (bitacoraPlanificacion[dia] || []).map((c, i) => `
            <div style="background:white; border-left:4px solid #f39c12; padding:8px 10px; margin-bottom:8px; text-align:left; border-radius:4px; position:relative;">
                <strong style="color:#2c3e50; font-size:13px;">🧑‍🏫 ${c.autor}</strong>
                <span style="color:#7f8c8d; font-size:11px; float:right;">${c.hora || ''}</span>
                <button onclick="Swal.close(); setTimeout(()=>eliminarComentarioDiario('${dia}', ${i}),300)" style="background:none;border:none;color:#e74c3c;cursor:pointer;float:right;margin-right:8px;font-size:12px;" title="Eliminar">🗑️</button>
                <p style="margin:6px 0 0 0; color:#444; font-size:13px;">${c.texto}</p>
            </div>`).join('');
        return `<div style="margin-bottom:15px;">
            <div style="font-weight:bold; color:#1f497d; font-size:14px; border-bottom:2px solid #eee; padding-bottom:4px; margin-bottom:8px;">📅 ${fechaVisual}</div>
            ${comentarios || '<p style="color:#999; font-size:12px;">Sin comentarios.</p>'}
        </div>`;
    }).join('');
    if (!htmlDias) htmlDias = '<p style="color:#999; text-align:center;">Todavía no hay comentarios en la bitácora.</p>';

    // Autores
    let autores = ["Solange Mieres", "Hernán Caraballo", "Julia Bandin"];
    let opcAutores = autores.map(a => `<option value="${a}">${a}</option>`).join('');

    await Swal.fire({
        title: '📓 Bitácora Diaria de Planificación',
        width: '650px',
        html: `
            <div style="background:#f8f9fa; padding:12px; border-radius:6px; border:1px dashed #ccc; margin-bottom:15px; text-align:left;">
                <label style="font-size:12px; font-weight:bold; color:#34495e;">Fecha:</label>
                <input type="date" id="bd-fecha" class="swal2-input" style="margin:5px 0; width:100%;" value="${hoy}">
                <label style="font-size:12px; font-weight:bold; color:#34495e;">¿Quién comenta?</label>
                <select id="bd-autor" class="swal2-select" style="width:100%; margin:5px 0; padding:6px;">${opcAutores}</select>
                <label style="font-size:12px; font-weight:bold; color:#34495e;">Comentario del día:</label>
                <textarea id="bd-texto" class="swal2-textarea" style="width:100%; margin:5px 0 0 0; height:70px;" placeholder="Ej: Hoy se coordinó con Sistemas la carga de..."></textarea>
                <button onclick="guardarComentarioDiario()" style="margin-top:8px; background:#27ae60; color:white; border:none; padding:8px 16px; border-radius:5px; font-weight:bold; cursor:pointer;">💾 Agregar comentario</button>
            </div>
            <div style="max-height:300px; overflow-y:auto; text-align:left; background:#ecf0f1; padding:12px; border-radius:6px;">${htmlDias}</div>`,
        showConfirmButton: true, confirmButtonText: 'Cerrar', confirmButtonColor: '#7f8c8d'
    });
}

// Guarda el comentario directo en GAC_Sistema/bitacoraPlanificacion/{fecha}, leyendo primero
// el valor actual del servidor para ese día puntual. No depende de la variable local
// bitacoraPlanificacion (que el listener .on('value') puede reemplazar por otra referencia
// en cualquier momento al llegar un cambio de cualquier pestaña) para no perder el comentario.
async function guardarComentarioDiario() {
    let fecha = document.getElementById('bd-fecha').value;
    let autor = document.getElementById('bd-autor').value;
    let texto = document.getElementById('bd-texto').value.trim();
    if (!fecha || !texto) { Swal.showValidationMessage('Completá la fecha y el comentario'); return; }
    let hora = new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
    let nuevoComentario = { autor, texto, hora };
    if (!bitacoraPlanificacion[fecha]) bitacoraPlanificacion[fecha] = [];
    bitacoraPlanificacion[fecha].push(nuevoComentario);
    registrarAccion(`Agregó comentario en bitácora diaria (${fecha})`);
    try {
        const snap = await db.ref(`GAC_Sistema/bitacoraPlanificacion/${fecha}`).once('value');
        let listaRemota = snap.val() || [];
        listaRemota.push(nuevoComentario);
        await db.ref(`GAC_Sistema/bitacoraPlanificacion/${fecha}`).set(listaRemota);
    } catch (err) {
        console.error('Error al guardar comentario diario:', err);
        if (err.code === 'PERMISSION_DENIED') {
            Swal.fire({ icon: 'error', title: 'Sin permiso', text: 'No podés guardar cambios. Activá la edición con tu usuario.', timer: 3000, showConfirmButton: false });
        } else {
            Swal.fire({ icon: 'error', title: 'No se pudo guardar', text: 'Revisá tu conexión e intentá de nuevo.', timer: 3000, showConfirmButton: false });
        }
    }
    abrirBitacoraDiaria(); // refrescar (se vuelve a abrir siempre, haya guardado bien o no)
}

async function eliminarComentarioDiario(dia, index) {
    const { isConfirmed } = await Swal.fire({ title: '¿Eliminar comentario?', icon: 'warning', showCancelButton: true, confirmButtonColor: '#e74c3c', confirmButtonText: 'Eliminar' });
    if (!isConfirmed) { abrirBitacoraDiaria(); return; }
    registrarAccion(`Eliminó comentario de bitácora diaria (${dia})`);
    try {
        const snap = await db.ref(`GAC_Sistema/bitacoraPlanificacion/${dia}`).once('value');
        let listaRemota = snap.val() || [];
        listaRemota.splice(index, 1);
        if (listaRemota.length === 0) {
            await db.ref(`GAC_Sistema/bitacoraPlanificacion/${dia}`).remove();
        } else {
            await db.ref(`GAC_Sistema/bitacoraPlanificacion/${dia}`).set(listaRemota);
        }
        if (bitacoraPlanificacion[dia]) {
            bitacoraPlanificacion[dia] = listaRemota;
            if (listaRemota.length === 0) delete bitacoraPlanificacion[dia];
        }
    } catch (err) {
        console.error('Error al eliminar comentario diario:', err);
        if (err.code === 'PERMISSION_DENIED') {
            Swal.fire({ icon: 'error', title: 'Sin permiso', text: 'No podés guardar cambios. Activá la edición con tu usuario.', timer: 3000, showConfirmButton: false });
        } else {
            Swal.fire({ icon: 'error', title: 'No se pudo guardar', text: 'Revisá tu conexión e intentá de nuevo.', timer: 3000, showConfirmButton: false });
        }
    }
    abrirBitacoraDiaria();
}

/* -------------------- 📔 BITÁCORA DE ENTRENADORES (NOMBRES Y EDICIÓN) -------------------- */
async function abrirBitacora(idSesion) {
    if (!modoEdicion) return; let sesion = sesiones.find(s => s.id.toString() === idSesion.toString()); if (!sesion) return; if (!sesion.notas) sesion.notas = [];
    
    let htmlNotas = sesion.notas.map((n, index) => `<div style="background: white; border-left: 4px solid #f39c12; padding: 10px; margin-bottom: 10px; text-align: left; border-radius: 4px; box-shadow: 0 2px 4px rgba(0,0,0,0.05); position:relative;"><strong style="color: #2c3e50; font-size: 13px;">🧑‍🏫 ${n.autor}</strong> <div style="position:absolute; top:10px; right:10px; display:flex; align-items:center; gap:8px;"><span style="color: #7f8c8d; font-size: 11px;">${n.fecha}</span><button onclick="Swal.close(); setTimeout(()=> editarNotaBitacora('${idSesion}', ${index}), 300)" style="background:none; border:none; color:#3498db; cursor:pointer; padding:0; font-size:13px;" title="Editar"><i class="fa-solid fa-pen"></i></button><button onclick="Swal.close(); setTimeout(()=> eliminarNotaBitacora('${idSesion}', ${index}), 300)" style="background:none; border:none; color:#e74c3c; cursor:pointer; padding:0; font-size:13px;" title="Eliminar"><i class="fa-solid fa-trash"></i></button></div><p style="margin: 8px 0 0 0; color: #444; font-size: 13px; padding-right:45px;">${n.texto}</p></div>`).join('');
    if (sesion.notas.length === 0) { htmlNotas = '<p style="font-size: 13px; color: #7f8c8d; text-align: center; margin-top: 20px;">No hay notas previas.<br>¡Agregá la primera novedad para el equipo!</p>'; }

    let opcionesAutores = ['Solange Mieres', 'Julia Bandin', 'Hernán Caraballo', 'Adriana Klehr'].map(nombre => `<option value="${nombre}" ${usuarioActual === nombre ? 'selected' : ''}>${nombre}</option>`).join('');
    
    const { value: formValues } = await Swal.fire({ title: '📝 Bitácora de Entrenadores', html: `<div style="background: #ecf0f1; padding: 10px; border-radius: 5px; margin-bottom: 15px; height: 200px; overflow-y: auto; border: 1px solid #bdc3c7;">${htmlNotas}</div><div style="text-align: left; background: #f8f9fa; padding: 10px; border-radius: 5px; border: 1px dashed #ccc;"><label style="font-size: 12px; font-weight: bold; color: #34495e;">¿Quién deja la nota?</label><select id="swal-nota-autor" class="swal2-select" style="width: 100%; margin: 5px 0 15px 0; padding: 5px; font-size: 14px;">${opcionesAutores}</select><label style="font-size: 12px; font-weight: bold; color: #34495e;">Novedades o seguimiento:</label><textarea id="swal-nota-texto" class="swal2-textarea" style="width: 100%; margin: 5px 0 0 0; padding: 10px; font-size: 14px; height: 80px;" placeholder="Ej: Hoy dimos la primera parte..."></textarea></div>`, width: '550px', showCancelButton: true, confirmButtonColor: '#f39c12', cancelButtonColor: '#7f8c8d', confirmButtonText: '💾 Guardar Mensaje', cancelButtonText: 'Cerrar', preConfirm: () => { let autor = document.getElementById('swal-nota-autor').value; let texto = document.getElementById('swal-nota-texto').value.trim(); if (!texto) return false; return { autor, texto }; } });
    
    if (formValues && formValues.texto) { let now = new Date(); let fechaFormat = now.getDate().toString().padStart(2, '0') + '/' + (now.getMonth()+1).toString().padStart(2, '0') + ' ' + now.getHours().toString().padStart(2, '0') + ':' + now.getMinutes().toString().padStart(2, '0') + 'hs'; sesion.notas.push({ autor: formValues.autor, texto: formValues.texto, fecha: fechaFormat }); registrarAccion(`Dejó un mensaje en una bitácora.`); renderizarSesiones(); await guardarCamposDeSesion(idSesion, { notas: sesion.notas }); setTimeout(() => abrirBitacora(idSesion), 300); }
}

async function editarNotaBitacora(idSesion, indexNota) {
    let sesion = sesiones.find(s => s.id.toString() === idSesion.toString()); if (!sesion || !sesion.notas || !sesion.notas[indexNota]) return; let nota = sesion.notas[indexNota];
    const { value: nuevoTexto } = await Swal.fire({ title: '✏️ Editar Mensaje', html: `<div style="text-align: left;"><label style="font-size: 12px; font-weight: bold; color: #34495e;">Modificá el texto:</label><textarea id="swal-edit-nota-texto" class="swal2-textarea" style="width: 100%; margin: 5px 0 0 0; padding: 10px; font-size: 14px; height: 120px;">${nota.texto}</textarea></div>`, showCancelButton: true, confirmButtonColor: '#3498db', cancelButtonColor: '#7f8c8d', confirmButtonText: '💾 Guardar Cambios', cancelButtonText: 'Cancelar', preConfirm: () => { let texto = document.getElementById('swal-edit-nota-texto').value.trim(); if (!texto) { Swal.showValidationMessage('El mensaje no puede estar vacío'); return false; } return texto; } });
    if (nuevoTexto) { nota.texto = nuevoTexto; nota.fecha = nota.fecha.includes("(Editado)") ? nota.fecha : nota.fecha + " (Editado)"; registrarAccion(`Editó un mensaje en una bitácora.`); await guardarCamposDeSesion(idSesion, { notas: sesion.notas }); } setTimeout(() => abrirBitacora(idSesion), 300);
}

async function eliminarNotaBitacora(idSesion, indexNota) {
    const { isConfirmed } = await Swal.fire({ title: '¿Borrar mensaje?', text: "Se eliminará permanentemente de la bitácora.", icon: 'warning', showCancelButton: true, confirmButtonColor: '#e74c3c', cancelButtonColor: '#7f8c8d', confirmButtonText: 'Sí, borrar', cancelButtonText: 'Cancelar' });
    if (isConfirmed) { let sesion = sesiones.find(s => s.id.toString() === idSesion.toString()); if (sesion && sesion.notas) { sesion.notas.splice(indexNota, 1); registrarAccion(`Eliminó un mensaje en una bitácora.`); renderizarSesiones(); await guardarCamposDeSesion(idSesion, { notas: sesion.notas }); } } setTimeout(() => abrirBitacora(idSesion), 300);
}

async function desarchivarSesion(idSesion) {
    let sesion = sesiones.find(s => s.id.toString() === idSesion.toString());
    if (!sesion) { Swal.fire({ icon: 'error', title: 'Error interno', text: 'No encontré ese requerimiento (id: ' + idSesion + ').' }); return; }
    sesion.activa = true;
    registrarAccion(`Desarchivó una sesión`);
    let ok = await guardarCampoDeSesion(idSesion, 'activa', true);
    renderizarSesiones();
    if (ok) {
        Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'Requerimiento desarchivado', showConfirmButton: false, timer: 1800 });
    }
}

/* -------------------- 📝 EVALUAR Y VOLCAR NOTAS (CON LÓGICA DE FECHAS) -------------------- */
async function volcarNotasParciales(idSesion) {
    let sesion = sesiones.find(s => s.id.toString() === idSesion.toString()); if (!sesion) return; 
    let tarjeta = document.getElementById(`sesion-${idSesion}`); let selects = tarjeta.querySelectorAll('.select-asistencia'); let presentes = [];
    sesion.convocados.forEach((conv, index) => { conv.estado = selects[index].value; if (conv.estado === 'presente') presentes.push(conv.nombre); }); 
    if (presentes.length === 0) { Swal.fire('Aviso', 'Marcá al menos a un operador como Presente', 'warning'); return; }
    
    let fechaHoy = new Date().toISOString().split('T')[0]; let horaAhora = new Date().toTimeString().substring(0,5); 
    let fechaFinSesion = sesion.fechaFin || sesion.fechaInicio || fechaHoy;
    
    let htmlNotas = presentes.map(nombre => { 
        let idLimpio = nombre.replace(/\s+/g, ''); 
        return `<div style="background: #f8f9fa; padding: 10px; border-radius: 5px; margin-bottom: 10px; text-align: left; border: 1px solid #dee2e6;"><label style="font-weight:bold; font-size:14px; color:#2980b9;">${nombre}</label><div style="display: flex; gap: 10px; align-items: center; margin-top:5px;"><div style="flex: 1.5;" title="Fecha de Carga"><input type="date" id="fecha-${idLimpio}" class="swal2-input" style="width:100%; margin:0; height:32px;" value="${fechaHoy}"></div><div style="flex: 1;"><input type="time" id="hora-${idLimpio}" class="swal2-input" style="width:100%; margin:0; height:32px;" value="${horaAhora}"></div><div style="flex: 1.2; display: flex; align-items: center; gap: 8px;"><input type="number" id="nota-${idLimpio}" class="swal2-input" style="width:100%; margin:0; height:32px;" min="0" max="100" placeholder="Nota %"><label style="font-size: 11px; font-weight:bold; color:#7f8c8d; cursor:pointer; display:flex; align-items:center; gap:3px;" title="Sin evaluación usa la Fecha de Fin del curso"><input type="checkbox" id="na-${idLimpio}" onchange="let n = document.getElementById('nota-${idLimpio}'); n.disabled = this.checked; if(this.checked){ n.value = ''; }"> N/A</label></div></div><textarea id="obs-${idLimpio}" class="swal2-textarea" style="width:100%; margin: 5px 0 0 0; padding:8px; font-size: 13px; border: 1px dashed #bdc3c7; resize:vertical; box-sizing:border-box;" rows="3" placeholder="Observaciones / Temas a reforzar (Usá ENTER para bajar de línea)"></textarea></div>` 
    }).join('');
        
    const { value: datosGuardados } = await Swal.fire({ 
        title: 'Evaluar y Cargar a Matriz', html: `<div style="max-height:350px; overflow-y:auto; overflow-x:hidden; padding-right: 5px;">${htmlNotas}</div>`, width: '600px', showCancelButton: true, confirmButtonText: 'Guardar Notas', allowOutsideClick: false, 
        preConfirm: () => { 
            let resultados = {}; 
            for (let nombre of presentes) { 
                let idLimpio = nombre.replace(/\s+/g, ''); let isNA = document.getElementById(`na-${idLimpio}`).checked; let fecha = document.getElementById(`fecha-${idLimpio}`).value; let hora = document.getElementById(`hora-${idLimpio}`).value; let notaVal = document.getElementById(`nota-${idLimpio}`).value; let obs = document.getElementById(`obs-${idLimpio}`).value; 
                if (!fecha) { Swal.showValidationMessage(`Falta fecha para ${nombre}`); return false; } 
                if (!isNA && notaVal === "") { Swal.showValidationMessage(`Ingresá una nota o marcá N/A para ${nombre}`); return false; }
                resultados[nombre] = { fecha, hora, nota: isNA ? "N/A" : notaVal, obs }; 
            } return resultados; 
        } 
    });
    
    if (datosGuardados) {
        let cursosAImpactar = (sesion.cursos && sesion.cursos.length > 0) ? sesion.cursos : [sesion.curso];
        presentes.forEach(nombre => {
            let datos = datosGuardados[nombre]; let op = operadores.find(o => o.nombre === nombre);
            if (op) { cursosAImpactar.forEach(cursoActual => { let codigoReal = Object.keys(mapaCodigos).find(key => mapaCodigos[key] === cursoActual && key.startsWith(sesion.tipo)) || ""; let fh = datos.fecha; if (datos.hora) fh += ` ${datos.hora} hs`; upsertHistorial(op, cursoActual, { tipo: sesion.tipo, codigo: codigoReal, fecha: fh, porcentaje: datos.nota, observacion: datos.obs, linkVerificacion: sesion.linkVerificacion || "" }, sesion.id); }); }
            let conv = sesion.convocados.find(c => c.nombre === nombre); if(conv) conv.estado = "capacitado";
        });
        if(sesion.estadoReq === "Pendiente") { sesion.estadoReq = "En curso"; syncEstadoActividad(sesion.id.toString(), "En curso"); }
        registrarAccion(`Evaluó y mandó notas a la matriz de: ${cursosAImpactar.join(' + ')}`);
        crearTabla(); renderizarActividades();
        await guardarDatos();
        let actVincEval = actividades.find(a => a.idSesionVinculada === sesion.id.toString() || a.id === 'ACT-' + sesion.id.toString());
        await guardarCamposDeSesion(sesion.id, { estadoReq: sesion.estadoReq, convocados: sesion.convocados });
        if (actVincEval) await guardarCamposDeActividad(actVincEval.id, { estado: actVincEval.estado });
        Swal.fire('¡Éxito!', 'Notas cargadas en la matriz para todos los productos.', 'success');
    }
}

/* -------------------- 📦 ARCHIVAR SESIÓN (CON LÓGICA DE FECHAS) -------------------- */
async function archivarSesion(idSesion) {
    let sesion = sesiones.find(s => s.id.toString() === idSesion.toString()); if(!sesion) return; 
    let presentesSinEvaluar = sesion.convocados.filter(c => c.estado === 'presente'); let cursosAImpactar = (sesion.cursos && sesion.cursos.length > 0) ? sesion.cursos : [sesion.curso];

    sesion.convocados.forEach(conv => {
        let est = conv.estado ? conv.estado.toLowerCase() : "";
        if (est === "ausente" || est === "licencia" || est === "pendiente") { let op = operadores.find(o => o.nombre === conv.nombre); if (op) { cursosAImpactar.forEach(cursoActual => { if (op.estados[cursoActual] && op.estados[cursoActual].estado === "amarillo") { op.estados[cursoActual].estado = "rojo"; } }); } }
    });

    if (presentesSinEvaluar.length > 0) {
        const { isConfirmed } = await Swal.fire({ title: '¡Falta Evaluación!', html: `Tenés a <b>${presentesSinEvaluar.length}</b> operador/es como "Presente" que no enviaste a la Matriz.<br><br>¿Querés mandarlos automáticamente (sin nota) y archivar la sesión?`, icon: 'warning', showCancelButton: true, confirmButtonColor: '#2980b9', confirmButtonText: 'Sí, enviar a Matriz y archivar', cancelButtonText: 'Cancelar' });
        if (isConfirmed) {
            let fechaParaGuardar = sesion.fechaFin || sesion.fechaInicio || new Date().toISOString().split('T')[0];
            presentesSinEvaluar.forEach(conv => { let op = operadores.find(o => o.nombre === conv.nombre); if (op) { cursosAImpactar.forEach(cursoActual => { let codigoReal = Object.keys(mapaCodigos).find(key => mapaCodigos[key] === cursoActual && key.startsWith(sesion.tipo)) || ""; upsertHistorial(op, cursoActual, { tipo: sesion.tipo, codigo: codigoReal, fecha: fechaParaGuardar, porcentaje: "N/A" }, sesion.id); }); } conv.estado = "capacitado"; });
            sesion.activa = false; sesion.estadoReq = "Finalizado"; syncEstadoActividad(sesion.id.toString(), "Finalizado"); registrarAccion(`Autoevaluó y archivó sesión de: ${cursosAImpactar.join(' + ')}`);
            crearTabla(); renderizarSesiones(); renderizarActividades(); verificarSeguimientoCompleto();
            await guardarDatos();
            let actVinculadaArch = actividades.find(a => a.idSesionVinculada === sesion.id.toString() || a.id === 'ACT-' + sesion.id.toString());
            let okArch = await guardarCamposDeSesion(sesion.id, { activa: false, estadoReq: "Finalizado", convocados: sesion.convocados });
            if (actVinculadaArch) await guardarCamposDeActividad(actVinculadaArch.id, { estado: actVinculadaArch.estado });
            if (okArch) Swal.fire('¡Solucionado!', 'Sesión archivada y Matriz actualizada.', 'success');
        }
    } else {
        const { isConfirmed } = await Swal.fire({ title: '¿Archivar Sesión?', text: "La tarjeta pasará al historial de archivadas en la parte inferior.", icon: 'warning', showCancelButton: true, confirmButtonColor: '#7f8c8d', cancelButtonColor: '#d33', confirmButtonText: 'Sí, archivar', cancelButtonText: 'Cancelar' });
        if (isConfirmed) {
            sesion.activa = false; registrarAccion(`Archivó una sesión`);
            crearTabla(); renderizarSesiones();
            let ok = await guardarCamposDeSesion(sesion.id, { activa: false });
            if (ok) Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'Archivado correctamente', showConfirmButton: false, timer: 1500 });
        }
    }
}

/* -------------------- 📅 CREAR NUEVA SESIÓN Y AUTO-SINCRO -------------------- */
async function abrirModalNuevaActividad() {
    if (!modoEdicion) return;
    const { value: formValues } = await Swal.fire({ 
        title: 'Planificar Actividad', 
        html: `
            <div style="text-align: left; font-size: 14px; display: grid; gap: 10px;">
                <div><label><b>Título:</b></label><input id="swal-act-titulo" class="swal2-input" style="width:90%; margin:0; height:35px;"></div>
                <div><label><b>Tipo:</b></label><select id="swal-act-tipo" class="swal2-select" style="width:100%; margin:0; padding:5px;">
                    <option value="Administrativa">Administrativa</option>
                    <option value="Reunión de Equipo">Reunión de Equipo</option>
                    <option value="Armado de Curso">Armado de Curso / Material</option>
                    <option value="Capacitación">Capacitación a Operadores</option>
                    <option value="Otro">Otro</option>
                </select></div>
                <div><label><b>Responsable:</b></label><select id="swal-act-entrenador" class="swal2-select" style="width:100%; margin:0; padding:5px;">
                    <option value="Todos">Equipo Completo</option>
                    <option value="Solange Mieres">Solange Mieres</option>
                    <option value="Julia Bandin">Julia Bandin</option>
                    <option value="Hernán Caraballo">Hernán Caraballo</option>
                    <option value="Julia Bandin / Solange Mieres">Julia Bandin / Solange Mieres</option>
                    <option value="Solange Mieres / Hernán Caraballo">Solange Mieres / Hernán Caraballo</option>
                    <option value="Hernán Caraballo / Julia Bandin">Hernán Caraballo/ Julia Bandin</option>
                    <option value="Julia Bandin / Hernán Caraballo / Solange Mieres">Julia Bandin / Hernán Caraballo / Solange Mieres</option>
                </select></div>
                <div><label><b>Estado:</b></label><select id="swal-act-estado" class="swal2-select" style="width:100%; margin:0; padding:5px;">
                    <option value="Sin comenzar" selected>⏳ Sin comenzar</option>
                    <option value="En curso">🏃‍♂️ En curso</option>
                    <option value="Finalizado">✅ Finalizado</option>
                    <option value="Cancelado">❌ Cancelado</option>
                    <option value="Otro">🔘 Otro</option>
                </select></div>
                <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 10px;">
                    <div><label><b>Fecha Desde:</b></label><input type="date" id="swal-act-fecha" class="swal2-input" style="width:100%; margin:0; height:35px; padding: 0 5px;"></div>
                    <div><label><b>Fecha Hasta:</b></label><input type="date" id="swal-act-fecha-hasta" class="swal2-input" style="width:100%; margin:0; height:35px; padding: 0 5px;"></div>
                    <div><label><b>Hora:</b></label><input type="time" id="swal-act-hora" class="swal2-input" style="width:100%; margin:0; height:35px; padding: 0 5px;"></div>
                </div>
            </div>`, 
        width: '550px', showCancelButton: true, confirmButtonColor: '#27ae60', confirmButtonText: '💾 Guardar', 
        preConfirm: () => { 
            let titulo = document.getElementById('swal-act-titulo').value; let fecha = document.getElementById('swal-act-fecha').value; let fechaHasta = document.getElementById('swal-act-fecha-hasta').value; 
            if (!titulo || !fecha) { Swal.showValidationMessage('Título y Fecha Desde son obligatorios'); return false; }
            if (!fechaHasta) fechaHasta = fecha;
            if (!fechaAnioOk(fecha) || !fechaAnioOk(fechaHasta)) { Swal.showValidationMessage('La fecha ingresada no es válida (revisá el año). Volvé a seleccionarla desde el calendario.'); return false; }
            if (fechaHasta < fecha) { Swal.showValidationMessage('La Fecha Hasta no puede ser anterior a la Fecha Desde'); return false; }
            return { id: Date.now().toString(), titulo: titulo, tipo: document.getElementById('swal-act-tipo').value, entrenador: document.getElementById('swal-act-entrenador').value, estado: document.getElementById('swal-act-estado').value, fecha: fecha, fechaHasta: fechaHasta, hora: document.getElementById('swal-act-hora').value }; 
        } 
    });
    if (formValues) {
        actividades.push(formValues);
        actividades.sort((a, b) => new Date(a.fecha) - new Date(b.fecha));
        registrarAccion(`Agendó actividad para entrenadores: ${formValues.titulo}`);
        renderizarActividades();
        await agregarActividadAtomico(formValues);
    }
}

/* -------------------- 📆 AGENDA DE ENTRENADORES (AGRUPADA POR AÑO) -------------------- */
function renderizarActividades() {
    let contenedor = document.getElementById('contenedor-actividades'); 
    if(!contenedor) return; 
    contenedor.innerHTML = "";

    if (actividades.length === 0) { 
        contenedor.innerHTML = "<p style='text-align:center; color:#7f8c8d; grid-column: 1 / -1;'>No hay actividades planificadas.</p>"; 
    } else {
        // 1. Agrupamos las actividades por año. Algunas quedaron guardadas como DD/MM/AAAA en vez
        // de AAAA-MM-DD; si sólo se cortaba por "-" esas quedaban agrupadas bajo la fecha entera
        // como si fuera un "año" (ej. carpetas sueltas "29/7/2026"). Se reconocen ambos formatos.
        let sacarAnio = (fecha) => {
            if (!fecha) return "S/F";
            if (fecha.includes('-')) return fecha.split('-')[0];
            if (fecha.includes('/')) { let partes = fecha.split('/'); return partes[partes.length - 1]; }
            return fecha;
        };
        let gruposPorAnio = {};
        actividades.forEach(act => {
            let anio = sacarAnio(act.fecha);
            if (!gruposPorAnio[anio]) gruposPorAnio[anio] = [];
            gruposPorAnio[anio].push(act);
        });

        // 2. Ordenamos los años de más reciente a más viejo
        let aniosOrdenados = Object.keys(gruposPorAnio).sort((a, b) => b - a);
        let anioActual = new Date().getFullYear().toString();

        let htmlFinal = "";

        aniosOrdenados.forEach(anio => {
            let htmlActivasAnio = "";
            let htmlCerradasAnio = "";
            let cantActivas = 0;
            let cantCerradas = 0;

            gruposPorAnio[anio].forEach(act => {
              try {
                let formatFecha = fechaAnioOk(act.fecha) ? act.fecha.split('-').reverse().join('/') : '⚠️ fecha inválida';
                let formatFechaHasta = act.fechaHasta ? (fechaAnioOk(act.fechaHasta) ? act.fechaHasta.split('-').reverse().join('/') : '⚠️ fecha inválida') : formatFecha;
                let textoFechas = formatFecha === formatFechaHasta ? formatFecha : `${formatFecha} al ${formatFechaHasta}`;

                let btnEditar = modoEdicion ? `<button onclick="editarActividad('${act.id}')" style="position:absolute; top:12px; right:40px; background:transparent; border:none; color:#f39c12; cursor:pointer; font-size:16px;"><i class="fa-solid fa-pen"></i></button>` : ''; 
                let btnEliminar = modoEdicion ? `<button onclick="eliminarActividad('${act.id}')" style="position:absolute; top:12px; right:12px; background:transparent; border:none; color:#e74c3c; cursor:pointer; font-size:16px;"><i class="fa-solid fa-trash"></i></button>` : ''; 
                
                let colorBorde = act.tipo === 'Administrativa' ? '#3498db' : (act.tipo === 'Reunión de Equipo' ? '#9b59b6' : (act.tipo === 'Capacitación' ? '#27ae60' : '#e67e22')); 
                let estadoActual = act.estado || "Sin comenzar"; 
                let opacidad = (estadoActual === 'Cancelado' || estadoActual === 'Finalizado') ? '0.7' : '1'; 
                let tachado = estadoActual === 'Cancelado' ? 'text-decoration: line-through; color: #95a5a6;' : 'color: #2c3e50;'; 
                
                let tarjeta = `<div style="background: white; border-radius: 8px; padding: 15px; box-shadow: 0 4px 6px rgba(0,0,0,0.05); border-left: 5px solid ${colorBorde}; position:relative; opacity: ${opacidad};">${btnEditar}${btnEliminar}<h3 style="margin: 0 0 10px 0; font-size: 15px; padding-right: 50px; ${tachado}">${act.titulo}</h3><p style="margin: 5px 0; font-size: 12px; color: #7f8c8d;"><i class="fa-solid fa-tag"></i> ${act.tipo}</p><p style="margin: 5px 0; font-size: 12px; color: #7f8c8d;"><i class="fa-solid fa-user-tie"></i> ${act.entrenador}</p><p style="margin: 5px 0; font-size: 13px; color: #2c3e50;"><i class="fa-regular fa-calendar"></i> <b>${textoFechas}</b> ${act.hora ? `| ⏰ ${act.hora} hs` : ''}</p><div style="margin-top:10px; background:#f8f9fa; padding:5px; border-radius:4px; border:1px solid #eee; display:flex; justify-content:space-between; align-items:center;"><span style="font-size:11px; font-weight:bold; color:#7f8c8d;">Estado:</span><select onchange="cambiarEstadoActividad('${act.id}', this.value)" ${!modoEdicion ? 'disabled' : ''} style="font-size:11px; border:none; background:transparent; font-weight:bold; cursor:pointer;"><option value="Sin comenzar" ${estadoActual === 'Sin comenzar' ? 'selected' : ''}>⏳ Pendiente</option><option value="En curso" ${estadoActual === 'En curso' ? 'selected' : ''}>🏃‍♂️ En curso</option><option value="Finalizado" ${estadoActual === 'Finalizado' ? 'selected' : ''}>✅ Finalizado</option><option value="Cancelado" ${estadoActual === 'Cancelado' ? 'selected' : ''}>❌ Cancelado</option></select></div></div>`;

                if (estadoActual === 'Finalizado' || estadoActual === 'Cancelado') { htmlCerradasAnio += tarjeta; cantCerradas++; }
                else { htmlActivasAnio += tarjeta; cantActivas++; }
              } catch (errTarjetaAct) {
                console.error('No se pudo armar la tarjeta de una actividad:', errTarjetaAct, act);
                let idSeguroAct = (act && act.id) ? act.id : 'desconocido';
                let tarjetaErrorAct = `<div style="background:#fdecea; border:2px solid #e74c3c; border-radius:8px; padding:15px;"><b>⚠️ No se pudo mostrar esta actividad</b><br><span style="font-size:12px;">(id: ${idSeguroAct}). Avisale a soporte.</span></div>`;
                htmlActivasAnio += tarjetaErrorAct; cantActivas++;
              }
            });

            // Creamos la carpeta del año
            let estaAbierto = (anio === anioActual) ? "open" : "";
            htmlFinal += `
            <div style="grid-column: 1 / -1; margin-bottom: 20px;">
                <details ${estaAbierto} style="background: #fdfefe; border: 1px solid #dcdde1; border-radius: 10px; padding: 10px; box-shadow: 0 2px 4px rgba(0,0,0,0.02);">
                    <summary style="font-size: 18px; font-weight: 900; color: #1f497d; cursor: pointer; outline: none; display: flex; align-items: center; gap: 10px; padding: 10px;">
                        <i class="fa-solid fa-calendar-check"></i> PLANIFICACIÓN ${anio} 
                        <span style="font-size: 12px; font-weight: normal; background: #eee; color: #666; padding: 2px 8px; border-radius: 10px;">${gruposPorAnio[anio].length} actividades</span>
                    </summary>
                    <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 15px; padding: 15px; cursor: default;">
                        ${htmlActivasAnio}
                        ${cantCerradas > 0 ? `
                            <div style="grid-column: 1 / -1; margin-top: 10px;">
                                <details style="background: #f4f6f6; border-radius: 8px; padding: 10px;">
                                    <summary style="font-size: 13px; font-weight: bold; color: #7f8c8d; cursor: pointer;">
                                        <i class="fa-solid fa-clock-rotate-left"></i> Ver historial de cerradas (${cantCerradas})
                                    </summary>
                                    <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 15px; margin-top: 15px;">
                                        ${htmlCerradasAnio}
                                    </div>
                                </details>
                            </div>` : ''}
                    </div>
                </details>
            </div>`;
        });

        contenedor.innerHTML = htmlFinal;
    } 
    renderizarCalendarioAnual();
}

function cambiarEstadoActividad(id, nuevoEstado) { let act = actividades.find(a => a.id.toString() === id.toString()); if (act) { act.estado = nuevoEstado; registrarAccion(`Cambió el estado de actividad entrenadores a: ${nuevoEstado}`); guardarDatos(); renderizarActividades(); } }

async function editarActividad(id) { 
    let act = actividades.find(a => a.id.toString() === id.toString()); if (!act) return; 
    const { value: formValues } = await Swal.fire({ 
        title: 'Editar Actividad', 
        html: `
            <div style="text-align: left; font-size: 14px; display: grid; gap: 10px;">
                <div><label><b>Título:</b></label><input id="swal-edit-titulo" class="swal2-input" style="width:90%; margin:0; height:35px;" value="${act.titulo}"></div>
                <div><label><b>Tipo:</b></label><select id="swal-edit-tipo" class="swal2-select" style="width:100%; margin:0; padding:5px;">
                    <option value="Administrativa" ${act.tipo === 'Administrativa' ? 'selected' : ''}>Administrativa</option>
                    <option value="Reunión de Equipo" ${act.tipo === 'Reunión de Equipo' ? 'selected' : ''}>Reunión de Equipo</option>
                    <option value="Armado de Curso" ${act.tipo === 'Armado de Curso' ? 'selected' : ''}>Armado de Curso / Material</option>
                    <option value="Capacitación" ${act.tipo === 'Capacitación' ? 'selected' : ''}>Capacitación a Operadores</option>
                    <option value="Otro" ${act.tipo === 'Otro' ? 'selected' : ''}>Otro</option>
                </select></div>
                <div><label><b>Responsable:</b></label><select id="swal-edit-entrenador" class="swal2-select" style="width:100%; margin:0; padding:5px;">
                    <option value="Todos" ${act.entrenador === 'Todos' ? 'selected' : ''}>Equipo Completo</option>
                    <option value="Solange Mieres" ${act.entrenador === 'Solange Mieres' ? 'selected' : ''}>Solange Mieres</option>
                    <option value="Julia Bandin" ${act.entrenador === 'Julia Bandin' ? 'selected' : ''}>Julia Bandin</option>
                    <option value="Hernán Caraballo" ${act.entrenador === 'Hernán Caraballo' ? 'selected' : ''}>Hernán Caraballo</option>
                    <option value="Julia Bandin / Solange Mieres" ${act.entrenador === 'Julia Bandin / Solange Mieres' ? 'selected' : ''}>Julia Bandin/ Solange Mieres</option>
                    <option value="Solange Mieres/ Hernán Caraballo" ${act.entrenador === 'Solange Mieres / Hernán Caraballo' ? 'selected' : ''}>Solange Mieres / Hernán Caraballo</option>
                    <option value="Hernán Caraballo / Julia Bandin" ${act.entrenador === 'Hernán Caraballo / Julia Bandin' ? 'selected' : ''}>Hernán Caraballo/ Julia Bandin</option>
                    <option value="Julia Bandin / Hernán Caraballo / Solange Mieres" ${act.entrenador === 'Julia Bandin / Hernán Caraballo / Solange Mieres' ? 'selected' : ''}>Julia Bandin / Hernán Caraballo / Solange Mieres</option>
                </select></div>
                <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 10px;">
                    <div><label><b>Fecha Desde:</b></label><input type="date" id="swal-edit-fecha" class="swal2-input" style="width:100%; margin:0; height:35px; padding: 0 5px;" value="${fechaAnioOk(act.fecha) ? act.fecha : ''}"></div>
                    <div><label><b>Fecha Hasta:</b></label><input type="date" id="swal-edit-fecha-hasta" class="swal2-input" style="width:100%; margin:0; height:35px; padding: 0 5px;" value="${fechaAnioOk(act.fechaHasta || act.fecha) ? (act.fechaHasta || act.fecha) : ''}"></div>
                    <div><label><b>Hora:</b></label><input type="time" id="swal-edit-hora" class="swal2-input" style="width:100%; margin:0; height:35px; padding: 0 5px;" value="${act.hora || ''}"></div>
                </div>
            </div>`, 
        width: '550px', showCancelButton: true, confirmButtonColor: '#f39c12', confirmButtonText: '💾 Guardar Cambios',
        preConfirm: () => { 
            let titulo = document.getElementById('swal-edit-titulo').value; let fecha = document.getElementById('swal-edit-fecha').value; let fechaHasta = document.getElementById('swal-edit-fecha-hasta').value; 
            if (!titulo || !fecha) { Swal.showValidationMessage('Título y Fecha Desde son obligatorios'); return false; }
            if (!fechaHasta) fechaHasta = fecha;
            if (!fechaAnioOk(fecha) || !fechaAnioOk(fechaHasta)) { Swal.showValidationMessage('La fecha ingresada no es válida (revisá el año). Volvé a seleccionarla desde el calendario.'); return false; }
            if (fechaHasta < fecha) { Swal.showValidationMessage('La Fecha Hasta no puede ser anterior a la Fecha Desde'); return false; }
            return { titulo: titulo, tipo: document.getElementById('swal-edit-tipo').value, entrenador: document.getElementById('swal-edit-entrenador').value, fecha: fecha, fechaHasta: fechaHasta, hora: document.getElementById('swal-edit-hora').value }; 
        } 
    }); 
    if (formValues) { act.titulo = formValues.titulo; act.tipo = formValues.tipo; act.entrenador = formValues.entrenador; act.fecha = formValues.fecha; act.fechaHasta = formValues.fechaHasta; act.hora = formValues.hora; actividades.sort((a, b) => new Date(a.fecha) - new Date(b.fecha)); registrarAccion(`Editó la actividad: ${act.titulo}`); guardarDatos(); renderizarActividades(); } 
}

async function eliminarActividad(id) {
    const { isConfirmed } = await Swal.fire({ title: '¿Eliminar Actividad?', icon: 'warning', showCancelButton: true });
    if (isConfirmed) {
        let idStr = id.toString();
        actividades = actividades.filter(a => a.id.toString() !== idStr);
        registrarAccion(`Eliminó una actividad de entrenadores`);
        renderizarActividades();
        await eliminarDeArrayAtomico('actividades', a => a && a.id && a.id.toString() !== idStr);
    }
}

function renderizarCalendarioAnual() { 
    let contenedor = document.getElementById('contenedor-calendario'); if (!contenedor) return; 
    let anio = new Date().getFullYear(); let nombresMeses = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"]; 
    let html = `<div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 15px; margin-bottom: 30px;">`; 
    
    let diasOcupados = {}; 
    actividades.forEach(act => { 
        let fechaInicio = new Date(act.fecha + "T12:00:00"); let fechaFin = act.fechaHasta ? new Date(act.fechaHasta + "T12:00:00") : fechaInicio;
        for(let d = new Date(fechaInicio); d <= fechaFin; d.setDate(d.getDate() + 1)) { let mesStr = (d.getMonth() + 1).toString().padStart(2, '0'); let diaStr = d.getDate().toString().padStart(2, '0'); diasOcupados[`${d.getFullYear()}-${mesStr}-${diaStr}`] = true; }
    }); 
    
    for (let mes = 0; mes < 12; mes++) { 
        html += `<div style="background: white; padding: 10px; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.05); text-align: center; border-top: 3px solid #34495e;"><h4 style="margin: 5px 0 10px 0; color: #2980b9;">${nombresMeses[mes]}</h4><div style="display: grid; grid-template-columns: repeat(7, 1fr); gap: 2px; font-size: 11px; font-weight: bold; color: #7f8c8d; margin-bottom: 5px;"><div>D</div><div>L</div><div>M</div><div>M</div><div>J</div><div>V</div><div>S</div></div><div style="display: grid; grid-template-columns: repeat(7, 1fr); gap: 2px; font-size: 13px;">`; 
        let primerDia = new Date(anio, mes, 1).getDay(); let diasEnMes = new Date(anio, mes + 1, 0).getDate(); 
        for (let i = 0; i < primerDia; i++) { html += `<div></div>`; } 
        for (let dia = 1; dia <= diasEnMes; dia++) { 
            let mesStr = (mes + 1).toString().padStart(2, '0'); let diaStr = dia.toString().padStart(2, '0'); let fechaActual = `${anio}-${mesStr}-${diaStr}`; let tieneActividad = diasOcupados[fechaActual]; 
            let estiloDia = tieneActividad ? `background-color: #e74c3c; color: white; border-radius: 50%; font-weight: bold; cursor: pointer; box-shadow: 0 2px 4px rgba(0,0,0,0.2);` : `color: #2c3e50; padding: 2px;`; 
            let accionClic = tieneActividad ? `onclick="verDetalleDia('${fechaActual}')"` : ``; html += `<div style="${estiloDia} padding: 4px 0;" ${accionClic}>${dia}</div>`; 
        } 
        html += `</div></div>`; 
    } 
    html += `</div>`; contenedor.innerHTML = html; 
}

function verDetalleDia(fecha) { 
    let actsDelDia = actividades.filter(a => { let fInicio = a.fecha; let fFin = a.fechaHasta || a.fecha; return fecha >= fInicio && fecha <= fFin; }); 
    if(actsDelDia.length === 0) return; let formatFechaClick = fecha.split('-').reverse().join('/'); 
    
    let listaHTML = actsDelDia.map(a => { 
        let est = a.estado || "Sin comenzar"; let iconEst = est === 'Finalizado' ? '✅' : (est === 'Cancelado' ? '❌' : (est === 'En curso' ? '🏃‍♂️' : '⏳')); 
        let fIni = a.fecha.split('-').reverse().join('/'); let fFin = a.fechaHasta ? a.fechaHasta.split('-').reverse().join('/') : fIni; let textoFechas = fIni === fFin ? '' : `<br>🗓️ ${fIni} al ${fFin}`;
        return `<div style="background: #f8f9fa; border-left: 4px solid #3498db; padding: 10px; margin-bottom: 10px; text-align: left; border-radius: 4px;"><p style="margin: 0; font-weight: bold; color: #2c3e50; ${est === 'Cancelado' ? 'text-decoration:line-through;' : ''}">${a.titulo}</p><p style="margin: 5px 0 0 0; font-size: 12px; color: #7f8c8d;"><i class="fa-solid fa-tag"></i> ${a.tipo} | <i class="fa-solid fa-user"></i> ${a.entrenador} ${a.hora ? `| ⏰ ${a.hora} hs` : ''} ${textoFechas}</p><p style="margin: 5px 0 0 0; font-size: 12px; font-weight:bold; color: #e67e22;">${iconEst} ${est}</p></div>`; 
    }).join(''); 
    
    Swal.fire({ title: `Agenda del ${formatFechaClick}`, html: listaHTML, icon: 'calendar', confirmButtonColor: '#27ae60', confirmButtonText: 'Cerrar' }); 
}

async function abrirModalNuevaSesion() {
    let checkboxesProductos = cursos.map(c => `<label style="display: flex; align-items: center; padding: 8px 10px; margin-bottom: 5px; background-color: #f8f9fa; border: 1px solid #dcdde1; border-radius: 6px; cursor: pointer; transition: background 0.2s;"><input type="checkbox" class="chk-producto-multi" value="${c}" style="margin: 0 10px 0 0; transform: scale(1.2); cursor: pointer;"><span style="font-size: 11px; font-weight: bold; color: #2c3e50; line-height: 1.4; text-align: left;">${c}</span></label>`).join('');
    let opsHtml = operadores.filter(o => o.activo !== false).map(o => `<label style="display:block; text-align:left; margin:5px 0;"><input type="checkbox" class="chk-convocado" value="${o.nombre}"> ${o.nombre}</label>`).join('');

    const { value: formValues } = await Swal.fire({
        title: 'Nueva Sesión',
        html: `<div style="display:flex; gap:15px; margin-bottom: 15px;"><div style="flex:1; display:flex; flex-direction:column; text-align:left;"><label style="font-size:12px; font-weight:bold; margin-bottom: 3px;">Tipo:</label><select id="swal-tipo" class="swal2-select" style="margin:0; width:100%; box-sizing:border-box; padding:0 10px; height: 3em;"><option value="CE" selected>CE</option><option value="CR">CR</option><option value="EI">EI</option><option value="VA">VA</option><option value="VRS">VRS</option></select></div><div style="flex:2; display:flex; flex-direction:column; text-align:left;"><label style="font-size:12px; font-weight:bold; margin-bottom: 3px;">Entrenador/a:</label><select id="swal-entrenador" class="swal2-select" style="margin:0; width:100%; box-sizing:border-box; padding:0 10px; height: 3em;"><option value="Solange Mieres">Solange Mieres</option><option value="Hernán Caraballo">Hernán Caraballo</option><option value="Julia Bandin">Julia Bandin</option><option value="Julia Bandin / Hernán Caraballo">Julia Bandin / Hernán Caraballo</option><option value="Julia Bandin / Solange Mieres">Julia Bandin / Solange Mieres</option><option value="Hernán Caraballo / Solange Mieres">Hernán Caraballo / Solange Mieres</option><option value="Julia Bandin / Hernán Caraballo / Solange Mieres">Julia Bandin / Hernán Caraballo / Solange Mieres</option></select></div></div><label style="font-size:12px; font-weight:bold; display:block; text-align:left; margin-bottom:3px;">Producto/s (Podés tildar varios):</label><div style="max-height: 160px; overflow-y: auto; border: 1px solid #ccc; padding: 10px; border-radius: 5px; background: #fff; margin-bottom: 15px; display: block;">${checkboxesProductos}</div><div style="display:flex; gap:10px; margin-bottom: 10px;"><div style="flex:1; display:flex; flex-direction:column; text-align:left;"><label style="font-size:12px; font-weight:bold; margin-bottom: 3px;">Inicio:</label><input type="date" id="swal-fecha-inicio" class="swal2-input" style="margin:0; width:100%; box-sizing:border-box;"></div><div style="flex:1; display:flex; flex-direction:column; text-align:left;"><label style="font-size:12px; font-weight:bold; margin-bottom: 3px;">Fin:</label><input type="date" id="swal-fecha-fin" class="swal2-input" style="margin:0; width:100%; box-sizing:border-box;"></div></div><div style="display:flex; gap:10px;"><div style="flex:1; display:flex; flex-direction:column; text-align:left;"><label style="font-size:12px; font-weight:bold; margin-bottom: 3px;">Hora Inicio:</label><input type="time" id="swal-hora-inicio" class="swal2-input" style="margin:0; width:100%; box-sizing:border-box;"></div><div style="flex:1; display:flex; flex-direction:column; text-align:left;"><label style="font-size:12px; font-weight:bold; margin-bottom: 3px;">Hora Fin:</label><input type="time" id="swal-hora-fin" class="swal2-input" style="margin:0; width:100%; box-sizing:border-box;"></div></div><hr style="margin: 15px 0;"><label style="font-size:12px; font-weight:bold; display:block; text-align:left;"><i class="fa-solid fa-link"></i> Enlaces Útiles (Opcionales):</label><input id="swal-link-verif" class="swal2-input" style="margin-top:5px; height: 35px; font-size:13px; width:100%; box-sizing:border-box;" placeholder="🔗 Link de Verificación"><input id="swal-link-kahoot" class="swal2-input" style="margin-top:5px; height: 35px; font-size:13px; width:100%; box-sizing:border-box;" placeholder="🎮 Link de Kahoot"><input id="swal-link-encuesta" class="swal2-input" style="margin-top:5px; height: 35px; font-size:13px; width:100%; box-sizing:border-box;" placeholder="⭐ Link de Encuesta Satisfacción"><hr style="margin: 15px 0;"><div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:5px;"><label style="font-size:12px; font-weight:bold;">Convocados:</label><div><button type="button" onclick="document.querySelectorAll('.chk-convocado').forEach(c => { if(c.parentElement.style.display !== 'none') c.checked = true; })" style="font-size:10px; padding:2px 5px; background:#2ecc71; color:white; border:none; border-radius:3px; cursor:pointer;">✔ Marcar Visibles</button><button type="button" onclick="document.querySelectorAll('.chk-convocado').forEach(c => c.checked = false)" style="font-size:10px; padding:2px 5px; background:#e74c3c; color:white; border:none; border-radius:3px; cursor:pointer;">✖ Desmarcar Todos</button></div></div><input type="text" id="swal-buscar-op" placeholder="🔍 Escribí para buscar..." style="width:100%; padding:8px; border:1px solid #ccc; border-radius:4px; margin-bottom:5px; box-sizing:border-box;" onkeyup="let val=this.value.toLowerCase(); document.querySelectorAll('.chk-convocado').forEach(c => { c.parentElement.style.display = c.value.toLowerCase().includes(val) ? 'block' : 'none'; })"><div id="lista-convocados-swal" style="max-height: 150px; overflow-y: auto; border: 1px solid #ccc; padding: 10px; border-radius: 5px; background: #fff;">${opsHtml}</div>`,
        width: '650px', showCancelButton: true, confirmButtonText: 'Guardar Requerimiento', cancelButtonText: 'Cancel', confirmButtonColor: '#3498db',
        preConfirm: () => {
            let tipo = document.getElementById('swal-tipo').value; let entrenador = document.getElementById('swal-entrenador').value; let cursosSeleccionados = Array.from(document.querySelectorAll('.chk-producto-multi:checked')).map(cb => cb.value); let fechaInicio = document.getElementById('swal-fecha-inicio').value; let fechaFin = document.getElementById('swal-fecha-fin').value; let convocadosSeleccionados = Array.from(document.querySelectorAll('.chk-convocado:checked')).map(cb => ({ nombre: cb.value, estado: "pendiente" }));
            if (!tipo || !entrenador || cursosSeleccionados.length === 0 || !fechaInicio || convocadosSeleccionados.length === 0) { Swal.showValidationMessage('Faltan campos obligatorios: Entrenador, Producto, Fecha de Inicio y Convocados.'); return false; }
            if (!fechaAnioOk(fechaInicio) || !fechaAnioOk(fechaFin)) { Swal.showValidationMessage('La fecha ingresada no es válida (revisá el año). Volvé a seleccionarla desde el calendario.'); return false; }
            return { id: Date.now().toString(), tipo, entrenador, cursos: cursosSeleccionados, fechaInicio, fechaFin, horaInicio: document.getElementById('swal-hora-inicio').value, horaFin: document.getElementById('swal-hora-fin').value, linkVerificacion: document.getElementById('swal-link-verif').value, linkKahoot: document.getElementById('swal-link-kahoot').value, linkEncuesta: document.getElementById('swal-link-encuesta').value, convocados: convocadosSeleccionados, activa: true, estadoReq: "Pendiente" };
        }
    });

    if (formValues) {
        sesiones.push(formValues);
        let nuevaActividad = { id: 'ACT-' + formValues.id, idSesionVinculada: formValues.id, titulo: `🎓 ${formValues.tipo} - ${formValues.cursos.join(' + ')}`, tipo: 'Capacitación', entrenador: formValues.entrenador, estado: 'Sin comenzar', fecha: formValues.fechaInicio, fechaHasta: formValues.fechaFin || formValues.fechaInicio, hora: formValues.horaInicio || '' };
        actividades.push(nuevaActividad); registrarAccion(`Agendó sesión de: ${formValues.cursos.join(' + ')}`);
        renderizarSesiones(); renderizarActividades();
        let okSesion = await agregarSesionAtomico(formValues);
        let okActividad = await agregarActividadAtomico(nuevaActividad);
        if (okSesion && okActividad) Swal.fire('Sesión Creada', 'El requerimiento y la actividad fueron agendados con éxito.', 'success');
        // si falló, agregarSesionAtomico()/agregarActividadAtomico() ya mostraron su propio cartel de error.
    }
}

async function editarSesion(id) {
    let sesion = sesiones.find(s => s.id.toString() === id.toString()); if (!sesion) return;
    let cursosActuales = sesion.cursos ? sesion.cursos : (sesion.curso ? [sesion.curso] : []);
    let checkboxesProductos = cursos.map(c => `<label style="display: flex; align-items: center; padding: 8px 10px; margin-bottom: 5px; background-color: #f8f9fa; border: 1px solid #dcdde1; border-radius: 6px; cursor: pointer; transition: background 0.2s;"><input type="checkbox" class="chk-producto-multi-edit" value="${c}" style="margin: 0 10px 0 0; transform: scale(1.2); cursor: pointer;" ${cursosActuales.includes(c) ? 'checked' : ''}><span style="font-size: 11px; font-weight: bold; color: #2c3e50; line-height: 1.4; text-align: left;">${c}</span></label>`).join('');
    let opsHtml = operadores.filter(o => o.activo !== false).map(o => { let conv = sesion.convocados.find(c => c.nombre === o.nombre); return `<label style="display:block; text-align:left; margin:5px 0;"><input type="checkbox" class="chk-convocado-edit" value="${o.nombre}" ${conv ? "checked" : ""}> ${o.nombre}</label>`; }).join('');

    const { value: formValues } = await Swal.fire({
        title: 'Editar Requerimiento',
        html: `<div style="display:flex; gap:15px; margin-bottom: 15px;"><div style="flex:1; display:flex; flex-direction:column; text-align:left;"><label style="font-size:12px; font-weight:bold; margin-bottom: 3px;">Tipo:</label><select id="swal-tipo-edit" class="swal2-select" style="margin:0; width:100%; box-sizing:border-box; padding:0 10px; height: 3em;"><option value="CE" ${sesion.tipo === 'CE' ? 'selected' : ''}>CE</option><option value="CR" ${sesion.tipo === 'CR' ? 'selected' : ''}>CR</option><option value="EI" ${sesion.tipo === 'EI' ? 'selected' : ''}>EI</option><option value="VA" ${sesion.tipo === 'VA' ? 'selected' : ''}>VA</option><option value="VRS" ${sesion.tipo === 'VRS' ? 'selected' : ''}>VRS</option></select></div><div style="flex:2; display:flex; flex-direction:column; text-align:left;"><label style="font-size:12px; font-weight:bold; margin-bottom: 3px;">Entrenador/a:</label><select id="swal-entrenador-edit" class="swal2-select" style="margin:0; width:100%; box-sizing:border-box; padding:0 10px; height: 3em;"><option value="Solange Mieres" ${sesion.entrenador === 'Solange Mieres' ? 'selected' : ''}>Solange Mieres</option><option value="Hernán Caraballo" ${sesion.entrenador === 'Hernán Caraballo' ? 'selected' : ''}>Hernán Caraballo</option><option value="Julia Bandin" ${sesion.entrenador === 'Julia Bandin' ? 'selected' : ''}>Julia Bandin</option><option value="Julia Bandin / Hernán Caraballo" ${sesion.entrenador === 'Julia Bandin / Hernán Caraballo' ? 'selected' : ''}>Julia Bandin / Hernán Caraballo</option><option value="Julia Bandin / Solange Mieres" ${sesion.entrenador === 'Julia Bandin / Solange Mieres' ? 'selected' : ''}>Julia Bandin / Solange Mieres</option><option value="Hernán Caraballo / Solange Mieres" ${sesion.entrenador === 'Hernán Caraballo / Solange Mieres' ? 'selected' : ''}>Hernán Caraballo / Solange Mieres</option><option value="Julia Bandin / Hernán Caraballo / Solange Mieres" ${sesion.entrenador === 'Julia Bandin / Hernán Caraballo / Solange Mieres' ? 'selected' : ''}>Julia Bandin / Hernán Caraballo / Solange Mieres</option></select></div></div><label style="font-size:12px; font-weight:bold; display:block; text-align:left; margin-bottom:3px;">Producto/s:</label><div style="max-height: 150px; overflow-y: auto; border: 1px solid #ccc; padding: 10px; border-radius: 5px; background: #fff; margin-bottom: 15px; display: block;">${checkboxesProductos}</div><div style="display:flex; gap:10px; margin-bottom: 10px;"><div style="flex:1; display:flex; flex-direction:column; text-align:left;"><label style="font-size:12px; font-weight:bold; margin-bottom: 3px;">Inicio:</label><input type="date" id="swal-fecha-inicio-edit" class="swal2-input" style="margin:0; width:100%; box-sizing:border-box;" value="${fechaAnioOk(sesion.fechaInicio) ? (sesion.fechaInicio || '') : ''}"></div><div style="flex:1; display:flex; flex-direction:column; text-align:left;"><label style="font-size:12px; font-weight:bold; margin-bottom: 3px;">Fin:</label><input type="date" id="swal-fecha-fin-edit" class="swal2-input" style="margin:0; width:100%; box-sizing:border-box;" value="${fechaAnioOk(sesion.fechaFin) ? (sesion.fechaFin || '') : ''}"></div></div><div style="display:flex; gap:10px;"><div style="flex:1; display:flex; flex-direction:column; text-align:left;"><label style="font-size:12px; font-weight:bold; margin-bottom: 3px;">Hora Inicio:</label><input type="time" id="swal-hora-inicio-edit" class="swal2-input" style="margin:0; width:100%; box-sizing:border-box;" value="${sesion.horaInicio || ''}"></div><div style="flex:1; display:flex; flex-direction:column; text-align:left;"><label style="font-size:12px; font-weight:bold; margin-bottom: 3px;">Hora Fin:</label><input type="time" id="swal-hora-fin-edit" class="swal2-input" style="margin:0; width:100%; box-sizing:border-box;" value="${sesion.horaFin || ''}"></div></div><hr style="margin: 15px 0;"><label style="font-size:12px; font-weight:bold; display:block; text-align:left;"><i class="fa-solid fa-link"></i> Enlaces Útiles (Opcionales):</label><input id="swal-link-verif-edit" class="swal2-input" style="margin-top:5px; height: 35px; font-size:13px; width:100%; box-sizing:border-box;" placeholder="🔗 Link de Verificación" value="${(sesion.linkVerificacion || '').replace(/"/g, '&quot;')}"><input id="swal-link-kahoot-edit" class="swal2-input" style="margin-top:5px; height: 35px; font-size:13px; width:100%; box-sizing:border-box;" placeholder="🎮 Link de Kahoot" value="${(sesion.linkKahoot || '').replace(/"/g, '&quot;')}"><input id="swal-link-encuesta-edit" class="swal2-input" style="margin-top:5px; height: 35px; font-size:13px; width:100%; box-sizing:border-box;" placeholder="⭐ Link de Encuesta Satisfacción" value="${(sesion.linkEncuesta || '').replace(/"/g, '&quot;')}"><label style="font-size:12px; font-weight:bold; margin-top:10px; display:block; text-align:left;">Convocados:</label><div style="max-height: 120px; overflow-y: auto; border: 1px solid #ccc; padding: 10px; border-radius: 5px; background: #fff;">${opsHtml}</div>`,
        width: '650px', showCancelButton: true, confirmButtonText: 'Guardar Cambios',
        preConfirm: () => {
            let cursosSeleccionados = Array.from(document.querySelectorAll('.chk-producto-multi-edit:checked')).map(cb => cb.value);
            let convocadosNuevos = Array.from(document.querySelectorAll('.chk-convocado-edit:checked')).map(cb => { let yaEstaba = sesion.convocados.find(c => c.nombre === cb.value); return yaEstaba ? yaEstaba : { nombre: cb.value, estado: "pendiente" }; });
            if (cursosSeleccionados.length === 0 || convocadosNuevos.length === 0) { Swal.showValidationMessage('Elegí al menos un producto y un convocado.'); return false; }
            let fechaInicioEdit = document.getElementById('swal-fecha-inicio-edit').value; let fechaFinEdit = document.getElementById('swal-fecha-fin-edit').value;
            if (!fechaAnioOk(fechaInicioEdit) || !fechaAnioOk(fechaFinEdit)) { Swal.showValidationMessage('La fecha ingresada no es válida (revisá el año). Volvé a seleccionarla desde el calendario.'); return false; }
            sesion.tipo = document.getElementById('swal-tipo-edit').value; sesion.entrenador = document.getElementById('swal-entrenador-edit').value; sesion.cursos = cursosSeleccionados; delete sesion.curso; sesion.fechaInicio = fechaInicioEdit; sesion.fechaFin = fechaFinEdit; sesion.horaInicio = document.getElementById('swal-hora-inicio-edit').value; sesion.horaFin = document.getElementById('swal-hora-fin-edit').value; sesion.linkVerificacion = document.getElementById('swal-link-verif-edit').value; sesion.linkKahoot = document.getElementById('swal-link-kahoot-edit').value; sesion.linkEncuesta = document.getElementById('swal-link-encuesta-edit').value; sesion.convocados = convocadosNuevos; return true;
        }
    });

    if (formValues) {
        let actVinculada = actividades.find(a => a.idSesionVinculada === sesion.id.toString() || a.id === 'ACT-' + sesion.id.toString());
        if (actVinculada) { actVinculada.titulo = `🎓 ${sesion.tipo} - ${sesion.cursos.join(' + ')}`; actVinculada.entrenador = sesion.entrenador; actVinculada.fecha = sesion.fechaInicio; actVinculada.fechaHasta = sesion.fechaFin || sesion.fechaInicio; actVinculada.hora = sesion.horaInicio || ''; }
        registrarAccion(`Editó la sesión de: ${sesion.cursos.join(' + ')}`);
        renderizarSesiones(); renderizarActividades();
        let ok = await guardarCamposDeSesion(sesion.id, { tipo: sesion.tipo, entrenador: sesion.entrenador, cursos: sesion.cursos, curso: null, fechaInicio: sesion.fechaInicio, fechaFin: sesion.fechaFin, horaInicio: sesion.horaInicio, horaFin: sesion.horaFin, linkVerificacion: sesion.linkVerificacion, linkKahoot: sesion.linkKahoot, linkEncuesta: sesion.linkEncuesta, convocados: sesion.convocados });
        if (actVinculada) { await guardarCamposDeActividad(actVinculada.id, { titulo: actVinculada.titulo, entrenador: actVinculada.entrenador, fecha: actVinculada.fecha, fechaHasta: actVinculada.fechaHasta, hora: actVinculada.hora }); }
        if (ok) Swal.fire('Actualizado', 'Sesión modificada con éxito', 'success');
    }
}

async function eliminarSesion(id) {
    const { isConfirmed } = await Swal.fire({ title: '¿Eliminar Sesión?', text: "Esta acción borrará la sesión de la agenda para siempre.", icon: 'warning', showCancelButton: true, confirmButtonColor: '#e74c3c' });
    if (isConfirmed) {
        let idStr = id.toString();
        actividades = actividades.filter(a => a.idSesionVinculada !== idStr && a.id !== 'ACT-' + idStr);
        sesiones = sesiones.filter(s => s.id.toString() !== idStr);
        registrarAccion(`Eliminó un requerimiento de capacitación de la agenda`);
        renderizarSesiones(); renderizarActividades();
        await eliminarDeArrayAtomico('sesiones', s => s && s.id && s.id.toString() !== idStr);
        await eliminarDeArrayAtomico('actividades', a => a && a.idSesionVinculada !== idStr && a.id !== 'ACT-' + idStr);
    }
}

function descargarMatrizExcel() {
    let fechaHoy = new Date().toLocaleDateString(); let horaHoy = new Date().toLocaleTimeString().substring(0, 5); let opsActivos = operadores.filter(op => mostrarBajas ? op.activo === false : op.activo !== false);
    if (opsActivos.length === 0) { Swal.fire('Atención', 'No hay datos para exportar.', 'warning'); return; }
    let tablaHTML = `<table border="1" style="width: 100%; border-collapse: collapse; font-family: Arial, sans-serif; font-size: 10px; text-align: center;"><thead><tr style="background-color: #2c3e50; color: white; font-weight: bold;"><th style="padding: 5px;">Operador</th><th style="padding: 5px;">Segmento</th><th style="padding: 5px;">Área</th>${cursos.map(c => `<th style="padding: 5px; font-size: 8px; width: 60px;">${c}</th>`).join('')}</tr></thead><tbody>`;
    opsActivos.forEach(op => {
        tablaHTML += `<tr><td style="font-weight: bold; padding: 5px; text-align: left;">${op.nombre}</td><td style="padding: 5px;">${segmentoDe(op)}</td><td style="padding: 5px;">${op.area || '---'}</td>`;
        cursos.forEach(curso => {
            let info = op.estados && op.estados[curso] ? op.estados[curso] : { historial: [] }; let celdaTexto = "---"; let colorFondo = "#ffffff";
            if (info.historial && info.historial.length > 0) {
                let ultimo = info.historial[info.historial.length - 1]; let fechaVisual = ultimo.fecha ? ultimo.fecha.split(' ')[0].split('-').reverse().join('/') : ""; let nota = (ultimo.porcentaje !== undefined && ultimo.porcentaje !== "" && ultimo.porcentaje !== "N/A") ? `${ultimo.porcentaje}%` : "N/A"; celdaTexto = `${fechaVisual}<br>${nota}`;
                if (ultimo.porcentaje !== undefined && ultimo.porcentaje !== "" && ultimo.porcentaje !== "N/A") { let num = parseInt(ultimo.porcentaje); if (num >= 85) colorFondo = "#e8f8f5"; else if (num >= 70) colorFondo = "#fef5e7"; else colorFondo = "#fdedec"; } else { colorFondo = "#ecf0f1"; }
            } tablaHTML += `<td style="background-color: ${colorFondo}; padding: 3px;">${celdaTexto}</td>`;
        }); tablaHTML += `</tr>`;
    }); tablaHTML += `</tbody></table>`;
    if (modoEdicion) {
        let htmlExcel = `<html xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8" /></head><body><table><tr><td colspan="${cursos.length + 2}" style="text-align: center; font-size: 14px; font-weight: bold; background-color: #c0392b; color: white; padding: 5px;">DOCUMENTO DE EXPORTACIÓN - LOS DATOS OFICIALES Y AUDITABLES RESIDEN EXCLUSIVAMENTE EN EL SISTEMA GIC</td></tr><tr><td colspan="${cursos.length + 2}" style="height: 10px;">&nbsp;</td></tr><tr><td colspan="${cursos.length + 2}" style="text-align: center; font-size: 18px; font-weight: bold; background-color: #1f497d; color: white; padding: 12px;">MATRIZ GENERAL DE CAPACITACIÓN</td></tr><tr><td colspan="2" style="font-weight: bold; background-color: #f2f2f2;">Fecha de Emisión:</td><td colspan="${cursos.length}">${fechaHoy} - ${horaHoy} hs</td></tr><tr><td colspan="${cursos.length + 2}" style="height: 20px;">&nbsp;</td></tr></table>${tablaHTML}</body></html>`;
        try { let blob = new Blob(['\ufeff' + htmlExcel], { type: 'application/vnd.ms-excel;charset=utf-8;' }); let link = document.createElement("a"); let url = URL.createObjectURL(blob); link.href = url; link.download = `GIC_Matriz_OFICIAL_${new Date().toISOString().split('T')[0]}.xls`; link.style.display = "none"; document.body.appendChild(link); link.click(); document.body.removeChild(link); window.URL.revokeObjectURL(url); if (typeof registrarAccion === "function") registrarAccion("Exportó Matriz General OFICIAL (Excel)"); Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'Excel descargado', showConfirmButton: false, timer: 2000 }); } catch (e) { Swal.fire('Error', 'Tu navegador bloqueó la descarga del Excel.', 'error'); }
    } else {
        Swal.fire({ title: 'Preparando PDF...', allowOutsideClick: false, didOpen: () => { Swal.showLoading(); } }); let iframe = document.createElement('iframe'); iframe.style.position = 'absolute'; iframe.style.width = '0px'; iframe.style.height = '0px'; iframe.style.border = 'none'; document.body.appendChild(iframe); let doc = iframe.contentWindow.document; doc.write(`<html><head><title>Matriz_Consulta_${new Date().toISOString().split('T')[0]}</title><style>@media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } @page { size: landscape; margin: 10mm; } } body { font-family: Arial, sans-serif; padding: 20px; }</style></head><body><div style="text-align: center; margin-bottom: 20px;"><h2 style="color: #1f497d; margin: 0;">Reporte de Matriz General</h2><p style="color: #7f8c8d; margin: 5px 0;">Fecha: ${fechaHoy} | Sólo Lectura</p></div>${tablaHTML}</body></html>`); doc.close(); setTimeout(() => { Swal.close(); iframe.contentWindow.focus(); iframe.contentWindow.print(); setTimeout(() => { document.body.removeChild(iframe); }, 5000); }, 500);
    }
}

async function emitirActaRefuerzo(nombre) {
    let op = operadores.find(o => o.nombre === nombre); if(!op) return; let cursosDisponibles = {}; cursos.forEach(c => { if(op.estados && op.estados[c] && op.estados[c].historial && op.estados[c].historial.length > 0) { cursosDisponibles[c] = c; } });
    if(Object.keys(cursosDisponibles).length === 0) { Swal.fire('Sin datos', 'Este operador no tiene capacitaciones finalizadas.', 'info'); return; }
    const { value: cursoSelec } = await Swal.fire({ title: 'Emitir Informe', text: '¿De qué producto querés generar el Informe?', input: 'select', inputOptions: cursosDisponibles, showCancelButton: true }); if(!cursoSelec) return;
    let hist = op.estados[cursoSelec].historial;
    // Detectar tipos disponibles para este producto
    const tiposEnHistorial = {};
    hist.forEach(e => { if(e.tipo) tiposEnHistorial[e.tipo] = e.tipo; });
    let tipoSelec = null;
    if (Object.keys(tiposEnHistorial).length > 1) {
        const { value: ts } = await Swal.fire({ title: 'Tipo de requerimiento', text: `Hay más de un tipo registrado para ${cursoSelec}. ¿Cuál querés informar?`, input: 'select', inputOptions: tiposEnHistorial, showCancelButton: true, allowOutsideClick: false });
        if (!ts) return;
        tipoSelec = ts;
    } else {
        tipoSelec = Object.keys(tiposEnHistorial)[0] || null;
    }
    // Si hay más de un registro del tipo seleccionado, preguntar cuál descargar
    const registrosDelTipo = tipoSelec ? hist.filter(e => e.tipo === tipoSelec) : hist;
    let ultimoEvento;
    if (registrosDelTipo.length > 1) {
        const opcionesRegistros = {};
        registrosDelTipo.forEach((e, i) => {
            const label = `${e.fecha || 'Sin fecha'} — ${e.porcentaje !== undefined && e.porcentaje !== null ? e.porcentaje + '%' : 'N/A'} — ${e.codigo || ''}`;
            opcionesRegistros[i] = label;
        });
        const { value: idxSelec } = await Swal.fire({
            title: `Hay ${registrosDelTipo.length} registros de ${tipoSelec}`,
            text: '¿Cuál querés descargar?',
            input: 'select',
            inputOptions: opcionesRegistros,
            showCancelButton: true,
            allowOutsideClick: false
        });
        if (idxSelec === undefined || idxSelec === null || idxSelec === '') return;
        ultimoEvento = registrosDelTipo[parseInt(idxSelec)];
    } else {
        ultimoEvento = registrosDelTipo[registrosDelTipo.length - 1] || hist[hist.length - 1];
    } let tituloInput = modoEdicion ? 'Capacitador/a' : 'Tu Nombre (Solicitante)'; let valorInput = modoEdicion && usuarioActual !== 'Sistema' ? usuarioActual : ''; const { value: nombreIngresado } = await Swal.fire({ title: tituloInput, input: 'text', inputValue: valorInput, showCancelButton: true, inputValidator: (value) => { if (!value) return 'Por favor, completá este campo para continuar.'; } }); if(!nombreIngresado) return;
    let obs = ultimoEvento.observacion || "No se registraron respuestas incorrectas."; let obsExcel = obs.replace(/\n/g, "<br style='mso-data-placement:same-cell;' />"); let linkVerifHTML = ultimoEvento.linkVerificacion ? `<br><br><b>Link de Verificación / Examen:</b> <a href="${ultimoEvento.linkVerificacion}" style="color: #2980b9; text-decoration: underline;">${ultimoEvento.linkVerificacion}</a>` : ""; let fechaVisual = ultimoEvento.fecha ? ultimoEvento.fecha.split(' ')[0].split('-').reverse().join('/') : ''; let etiquetaRol = modoEdicion ? 'Capacitador/a:' : 'Solicitante:'; let notaObtenida = (ultimoEvento.porcentaje !== undefined && ultimoEvento.porcentaje !== "" && ultimoEvento.porcentaje !== "N/A") ? ultimoEvento.porcentaje + '%' : 'N/A (Asistencia)';
    let tablaActaHTML = `<table border="0" style="width: 100%; border-collapse: collapse;"><tr><td colspan="4" style="text-align: center; font-size: 14px; font-weight: bold; background-color: #c0392b; color: white; padding: 5px; border: 1px solid #000;">DOCUMENTO DE EXPORTACIÓN - LOS DATOS OFICIALES RESIDEN EXCLUSIVAMENTE EN EL SISTEMA GIC</td></tr><tr><td colspan="4" style="height: 15px;">&nbsp;</td></tr><tr><td colspan="4" style="text-align: center; font-size: 16px; font-weight: bold; background-color: #1f497d; color: white; padding: 10px; border: 1px solid #000;">INFORME DE CAPACITACIÓN</td></tr><tr><td colspan="4" style="height: 25px;">&nbsp;</td></tr><tr><td style="font-weight: bold; border: 1px solid #000; padding: 5px; background-color: #f2f2f2; width: 25%;">Fecha:</td><td style="border: 1px solid #000; padding: 5px; text-align: center; width: 25%;">${fechaVisual}</td><td style="font-weight: bold; border: 1px solid #000; padding: 5px; background-color: #f2f2f2; width: 25%;">${etiquetaRol}</td><td style="border: 1px solid #000; padding: 5px; text-align: center; width: 25%;">${nombreIngresado}</td></tr><tr><td style="font-weight: bold; border: 1px solid #000; padding: 5px; background-color: #f2f2f2;">Operador:</td><td style="border: 1px solid #000; padding: 5px; text-align: center;">${op.nombre}</td><td style="font-weight: bold; border: 1px solid #000; padding: 5px; background-color: #f2f2f2;">Lider:</td><td style="border: 1px solid #000; padding: 5px; text-align: center;"></td></tr><tr><td style="font-weight: bold; border: 1px solid #000; padding: 5px; background-color: #f2f2f2;">Tipo de Capacitación:</td><td colspan="3" style="border: 1px solid #000; padding: 5px; text-align: center;">${ultimoEvento.tipo || ''}</td></tr><tr><td colspan="4" style="height: 20px;">&nbsp;</td></tr><tr><td colspan="4" style="font-weight: bold; background-color: #1f497d; color: white; padding: 5px; border: 1px solid #000;">Respuestas correctas / incorrectas / incompletas (Producto: ${cursoSelec})</td></tr><tr style="mso-height-source:auto;"><td colspan="4" style="vertical-align: top; border: 1px solid #000; padding: 10px; word-wrap: break-word; white-space: pre-wrap;">${obsExcel}</td></tr><tr><td colspan="4" style="height: 20px;">&nbsp;</td></tr><tr><td colspan="4" style="font-weight: bold; background-color: #1f497d; color: white; padding: 5px; border: 1px solid #000;">Observaciones generales de la capacitación</td></tr><tr><td colspan="4" style="height: 60px; vertical-align: top; border: 1px solid #000; padding: 10px;">Nota obtenida: ${notaObtenida}. ${linkVerifHTML}</td></tr><tr><td colspan="4" style="height: 20px;">&nbsp;</td></tr><tr><td style="font-weight: bold; background-color: #2c3e50; color: white; padding: 5px; border: 1px solid #000; text-align: center;">Sigla</td><td colspan="3" style="font-weight: bold; background-color: #2c3e50; color: white; padding: 5px; border: 1px solid #000;">Referencia de Capacitación</td></tr><tr><td style="border: 1px solid #000; padding: 5px; font-weight: bold; text-align: center;">CE</td><td colspan="3" style="border: 1px solid #000; padding: 5px;">Entrenamiento / Capacitación</td></tr><tr><td style="border: 1px solid #000; padding: 5px; font-weight: bold; text-align: center;">CR</td><td colspan="3" style="border: 1px solid #000; padding: 5px;">Re-entrenamiento</td></tr><tr><td style="border: 1px solid #000; padding: 5px; font-weight: bold; text-align: center;">EI</td><td colspan="3" style="border: 1px solid #000; padding: 5px;">Entrenamiento Inicial</td></tr><tr><td style="border: 1px solid #000; padding: 5px; font-weight: bold; text-align: center;">VA</td><td colspan="3" style="border: 1px solid #000; padding: 5px;">Verificación Anual</td></tr><tr><td style="border: 1px solid #000; padding: 5px; font-weight: bold; text-align: center;">VRS</td><td colspan="3" style="border: 1px solid #000; padding: 5px;">Verificación de Requerimiento de Sector</td></tr></table>`;
    if (modoEdicion) {
        let htmlCompletado = `<html xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8" /></head><body style="font-family: Arial, sans-serif;">${tablaActaHTML}</body></html>`;
        try { let blob = new Blob(['\ufeff' + htmlCompletado], { type: 'application/vnd.ms-excel;charset=utf-8;' }); let link = document.createElement("a"); let url = URL.createObjectURL(blob); link.href = url; link.download = `Informe_${op.nombre.replace(/\s+/g, '_')}_${cursoSelec}.xls`; link.style.display = "none"; document.body.appendChild(link); link.click(); document.body.removeChild(link); window.URL.revokeObjectURL(url); if (typeof registrarAccion === "function") registrarAccion(`Emitió Informe OFICIAL para ${op.nombre}`); } catch (e) { Swal.fire('Error', 'Tu navegador bloqueó la descarga del Excel.', 'error'); }
    } else {
        Swal.fire({ title: 'Preparando PDF...', allowOutsideClick: false, didOpen: () => { Swal.showLoading(); } }); let iframe = document.createElement('iframe'); iframe.style.position = 'absolute'; iframe.style.width = '0px'; iframe.style.height = '0px'; iframe.style.border = 'none'; document.body.appendChild(iframe); let doc = iframe.contentWindow.document; doc.write(`<html><head><title>Informe_${op.nombre.replace(/\s+/g, '_')}_${cursoSelec}</title><style>@media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } @page { size: portrait; margin: 15mm; } } body { font-family: Arial, sans-serif; padding: 20px; }</style></head><body>${tablaActaHTML}</body></html>`); doc.close(); setTimeout(() => { Swal.close(); iframe.contentWindow.focus(); iframe.contentWindow.print(); setTimeout(() => { document.body.removeChild(iframe); }, 5000); }, 500); if (typeof registrarAccion === "function") registrarAccion(`Descargó Informe (PDF) de ${op.nombre} en ${cursoSelec}`, nombreIngresado);
    }
}

function descargarInformeEvaluaciones() {
    let fechaHoy = new Date().toLocaleDateString(); let tablaHTML = `<table border="1" style="width: 100%; border-collapse: collapse; font-family: Arial, sans-serif; font-size: 11px; text-align: center;"><thead><tr style="background-color: #8e44ad; color: white; font-weight: bold;"><th style="padding: 8px;">Operador</th><th style="padding: 8px;">Área</th><th style="padding: 8px;">Producto / Curso</th><th style="padding: 8px;">Tipo (CE/CR/EI)</th><th style="padding: 8px;">Código CABAL</th><th style="padding: 8px;">Fecha de Carga</th><th style="padding: 8px;">Nota (%)</th><th style="padding: 8px;">Estado</th></tr></thead><tbody>`; let filasGeneradas = 0;
    operadores.forEach(op => { cursos.forEach(c => { if (op.estados && op.estados[c] && op.estados[c].historial) { op.estados[c].historial.forEach(evento => { filasGeneradas++; let nota = (evento.porcentaje !== undefined && evento.porcentaje !== "" && evento.porcentaje !== "N/A") ? evento.porcentaje : '-'; let estado = 'Sin nota'; let colorNota = '#333'; if (nota !== '-') { let num = parseInt(nota); if (num >= 85) { estado = 'Aprobado'; colorNota = '#27ae60'; } else if (num >= 70) { estado = 'Desaprobado'; colorNota = '#f39c12'; } else { estado = 'Crítico'; colorNota = '#c0392b'; } } else { estado = 'Asistió (N/A)'; } tablaHTML += `<tr><td style="padding: 5px; text-align: left;"><b>${op.nombre}</b></td><td style="padding: 5px;">${op.area || '---'}</td><td style="padding: 5px; text-align: left;">${c}</td><td style="padding: 5px;">${evento.tipo || '---'}</td><td style="padding: 5px;">${evento.codigo || '---'}</td><td style="padding: 5px;">${evento.fecha ? evento.fecha.split(' ')[0].split('-').reverse().join('/') : '---'}</td><td style="font-weight:bold; padding: 5px; color: ${colorNota}">${nota}</td><td style="padding: 5px;">${estado}</td></tr>`; }); } }); });
    tablaHTML += `</tbody></table>`; let referenciasHTML = `<br><table border="1" style="width: 50%; border-collapse: collapse; font-family: Arial, sans-serif; font-size: 10px; text-align: left; margin-top: 15px;"><tr><td style="font-weight: bold; background-color: #2c3e50; color: white; padding: 5px; text-align: center; width: 50px;">Sigla</td><td style="font-weight: bold; background-color: #2c3e50; color: white; padding: 5px;">Referencia de Capacitación</td></tr><tr><td style="padding: 5px; font-weight: bold; text-align: center;">CE</td><td style="padding: 5px;">Entrenamiento / Capacitación</td></tr><tr><td style="padding: 5px; font-weight: bold; text-align: center;">CR</td><td style="padding: 5px;">Re-entrenamiento</td></tr><tr><td style="padding: 5px; font-weight: bold; text-align: center;">EI</td><td style="padding: 5px;">Entrenamiento Inicial</td></tr><tr><td style="padding: 5px; font-weight: bold; text-align: center;">VA</td><td style="padding: 5px;">Verificación Anual</td></tr><tr><td style="padding: 5px; font-weight: bold; text-align: center;">VRS</td><td style="padding: 5px;">Verificación de Requerimiento de Sector</td></tr></table>`;

    if (filasGeneradas === 0) { Swal.fire('Sin datos', 'Todavía no hay evaluaciones cargadas para exportar.', 'info'); return; }
    if (modoEdicion) {
        let htmlExcel = `<html xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8" /></head><body><table><tr><td colspan="8" style="text-align: center; font-size: 14px; font-weight: bold; background-color: #c0392b; color: white; padding: 5px;">DOCUMENTO DE EXPORTACIÓN - LOS DATOS OFICIALES RESIDEN EXCLUSIVAMENTE EN EL SISTEMA GIC</td></tr><tr><td colspan="8" style="height: 10px;">&nbsp;</td></tr><tr><td colspan="8" style="text-align: center; font-size: 16px; font-weight: bold; background-color: #8e44ad; color: white; padding: 10px;">INFORME DETALLADO DE EVALUACIONES</td></tr><tr><td colspan="8" style="height: 15px;">&nbsp;</td></tr></table>${tablaHTML}${referenciasHTML.replace(/<br>/g, '')}</body></html>`;
        try { let blob = new Blob(['\ufeff' + htmlExcel], { type: 'application/vnd.ms-excel;charset=utf-8;' }); let link = document.createElement("a"); let url = URL.createObjectURL(blob); link.href = url; link.download = `Informe_Evaluaciones_Detallado_${new Date().toISOString().split('T')[0]}.xls`; link.style.display = "none"; document.body.appendChild(link); link.click(); document.body.removeChild(link); window.URL.revokeObjectURL(url); if (typeof registrarAccion === "function") registrarAccion(`Descargó el Informe Detallado de Evaluaciones OFICIAL`); Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'Excel descargado', showConfirmButton: false, timer: 2000 }); } catch (e) { Swal.fire('Error', 'Tu navegador bloqueó la descarga del Excel.', 'error'); }
    } else {
        Swal.fire({ title: 'Preparando PDF...', allowOutsideClick: false, didOpen: () => { Swal.showLoading(); } }); let iframe = document.createElement('iframe'); iframe.style.position = 'absolute'; iframe.style.width = '0px'; iframe.style.height = '0px'; iframe.style.border = 'none'; document.body.appendChild(iframe); let doc = iframe.contentWindow.document; doc.write(`<html><head><title>Evaluaciones_Consulta_${new Date().toISOString().split('T')[0]}</title><style>@media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } @page { size: portrait; margin: 10mm; } } body { font-family: Arial, sans-serif; padding: 20px; }</style></head><body><div style="text-align: center; margin-bottom: 20px;"><h2 style="color: #8e44ad; margin: 0;">Informe Detallado de Evaluaciones</h2><p style="color: #7f8c8d; margin: 5px 0;">Fecha: ${fechaHoy} | Sólo Lectura</p></div>${tablaHTML}${referenciasHTML}</body></html>`); doc.close(); setTimeout(() => { Swal.close(); iframe.contentWindow.focus(); iframe.contentWindow.print(); setTimeout(() => { document.body.removeChild(iframe); }, 5000); }, 500); if (typeof registrarAccion === "function") registrarAccion(`Descargó Informe Detallado (PDF)`, "Invitado");
    }
}

/* -------------------- 📤 RESTAURAR BACKUP -------------------- */
function restaurarBackup(event) {
    let file = event.target.files[0];
    if (!file) return;
    let reader = new FileReader();
    reader.onload = async function(e) {
        try {
            let data = JSON.parse(e.target.result);
            const { isConfirmed } = await Swal.fire({
                title: '¿Restaurar Backup?',
                text: "Esto sobreescribirá la base de datos actual. ¿Estás seguro?",
                icon: 'warning',
                showCancelButton: true,
                confirmButtonColor: '#e74c3c'
            });
            if (isConfirmed) {
                if (data.mapaCodigos) mapaCodigos = data.mapaCodigos;
                if (data.operadores) operadores = data.operadores;
                if (data.sesiones) sesiones = data.sesiones;
                if (data.actividades) actividades = data.actividades;
                if (data.historialAuditoria) historialAuditoria = data.historialAuditoria;
                
                cursos = [...new Set(Object.values(mapaCodigos))];
                registrarAccion("Restauró la base de datos desde un Backup");
                guardarDatos();
                Swal.fire('¡Restaurado!', 'La base de datos ha sido restaurada con éxito.', 'success').then(() => {
                    location.reload();
                });
            }
        } catch (err) {
            Swal.fire('Error', 'El archivo no es un JSON válido.', 'error');
        }
    };
    reader.readAsText(file);
}

/* -------------------- 📖 INSTRUCTIVO TÉCNICO (IT) INTEGRADO -------------------- */
function abrirManualGIC() {
    if (modoEdicion) {
        const contenidoCapacitador = `
        <div style="text-align: left; font-size: 13px; max-height: 600px; overflow-y: auto; padding-right: 15px; font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; line-height: 1.5;">
            <div style="background: #2980b9; color: white; padding: 12px; border-radius: 5px; margin-bottom: 15px; text-align: center;">
                <h3 style="margin: 0;">🛠️ Manual Avanzado del GIC (Editores)</h3>
                <p style="margin: 5px 0 0 0; font-size: 11px;">Exclusivo para Capacitación y Jefatura</p>
            </div>
            
            <h4 style="color: #2c3e50; border-bottom: 2px solid #3498db; padding-bottom: 3px;"><i class="fa-solid fa-table-cells"></i> 1. GESTIÓN DE LA MATRIZ GENERAL</h4>
            <ul>
                <li><b>Cargar Evaluaciones:</b> Hacé clic en la celda de un operador. Podés cargar Entrenamientos (CE, CR, EI) o Verificaciones (VA, VRS).</li>
                <li><b>Notas y N/A:</b> Si el operador solo asistió pero no rindió examen, tildá <b>N/A</b> (la nota no promediará y se usará la fecha de fin de curso).</li>
                <li><b>Corregir Errores:</b> Al hacer clic en una celda, tenés opciones para <i>"✏️ Editar Nota/Fecha"</i> o <i>"🗑️ Borrar un registro específico"</i> sin perder el resto del historial.</li>
                <li><b>Altas y Bajas:</b> Podés archivar operadores (pasan a la vista "Ver Bajas") o eliminarlos definitivamente. También podés asignarles su Área (CR, MDA).</li>
                <li><b>Descarga Oficial:</b> El botón "Exportar Matriz" genera el Excel general blindado para auditorías.</li>
            </ul>

            <h4 style="color: #2c3e50; border-bottom: 2px solid #3498db; padding-bottom: 3px; margin-top: 15px;"><i class="fa-solid fa-calendar-check"></i> 2. AGENDA DE CAPACITACIONES (Requerimientos)</h4>
            <ul>
                <li><b>Crear Sesión:</b> Asigná tipo (CE, CR, etc.), Entrenador, Fechas, Producto y marcá a los convocados.</li>
                <li><b>Bitácora:</b> Cada tarjeta tiene un chat interno para dejar novedades del grupo al resto de los entrenadores.</li>
                <li><b>📝 Evaluar:</b> Marcá las asistencias (Presente, Ausente, Licencia). Al tocar "Evaluar", el sistema te pedirá las notas de los presentes y las enviará automáticamente a la Matriz.</li>
                <li><b>📦 Archivar:</b> Cierra la sesión. Si quedaron "Presentes" sin evaluar, los carga automáticamente como N/A. Los Ausentes vuelven a estado Rojo en la matriz.</li>
            </ul>

            <h4 style="color: #2c3e50; border-bottom: 2px solid #3498db; padding-bottom: 3px; margin-top: 15px;"><i class="fa-solid fa-chart-line"></i> 3. TABLERO JEFATURA Y REPORTES</h4>
            <ul>
                <li><b>Tablero Ejecutivo:</b> Muestra KPIs globales, distribución de notas (Aprobado ≥85%, Desaprobado 70-84%, Crítico <70%) y el Top 5 de cursos.</li>
                <li><b>Cobertura por Grupo:</b> Tabla dinámica que cruza Productos vs. Áreas (CR, MDA) calculando porcentajes y cantidades. Incluye botón de descarga a Excel.</li>
                <li><b>Exportación a Medida:</b> En la barra superior, permite generar un Excel filtrando por fechas exactas, productos específicos y selección manual de operadores.</li>
                <li><b>Informe de Evaluaciones:</b> Descarga un Excel crudo con el detalle de cada nota sacada por cada operador.</li>
            </ul>

            <h4 style="color: #2c3e50; border-bottom: 2px solid #3498db; padding-bottom: 3px; margin-top: 15px;"><i class="fa-solid fa-user-chart"></i> 4. LIBRETAS E INFORMES INDIVIDUALES</h4>
            <ul>
                <li>Haciendo clic en el nombre de un operador (en azul), accedés a sus estadísticas.</li>
                <li>Podés descargar su <b>Libreta Virtual (PDF)</b> o emitir el <b>Informe Oficial (Excel)</b> para enviarlo firmado a Calidad/Jefatura.</li>
            </ul>
        </div>`;
        Swal.fire({ title: 'Manual GIC', html: contenidoCapacitador, width: '800px', confirmButtonText: 'Entendido, ¡a trabajar!', confirmButtonColor: '#2980b9' });
    } else {
        const contenidoUsuario = `
        <div style="text-align: left; font-size: 14px; font-family: 'Segoe UI', sans-serif; line-height: 1.6; max-height: 500px; overflow-y: auto; padding-right: 15px;">
            <div style="background: #27ae60; color: white; padding: 12px; border-radius: 5px; margin-bottom: 15px; text-align: center;">
                <h3 style="margin: 0;">📊 Guía de Consulta Rápida</h3>
                <p style="margin: 5px 0 0 0; font-size: 12px;">Vista Perfil Visualización</p>
            </div>
            
            <p>Bienvenido/a al <b>GIC (Gestión Integral de Capacitación)</b>. En esta vista de solo lectura podrás hacer seguimiento de tu estado de formación.</p>

            <h4 style="color: #27ae60; border-bottom: 1px solid #eee;"><i class="fa-solid fa-traffic-light"></i> 1. El Semáforo de Capacitación</h4>
            <p>En la Matriz General verás círculos de colores que indican tu estado en cada producto:</p>
            <ul>
                <li>🟢 <b>Verde:</b> Capacitación completada y aprobada (o N/A de asistencia).</li>
                <li>🟡 <b>Amarillo:</b> Actualmente en período de capacitación.</li>
                <li>🔴 <b>Rojo:</b> Capacitación pendiente o no realizada.</li>
            </ul>
            <p><i>Nota: Al posar el mouse sobre un círculo verde, podrás ver el detalle de la fecha y la nota obtenida (💯). Las notas ≥85% se muestran en verde, las notas entre 70-84% en naranja y las menores a 70% en rojo.</i></p>

            <h4 style="color: #27ae60; border-bottom: 1px solid #eee; margin-top: 15px;"><i class="fa-solid fa-id-card"></i> 2. Tu Libreta Virtual</h4>
            <p>Si hacés <b>clic sobre tu nombre</b> (marcado en azul subrayado en la tabla), se abrirá tu perfil personal. Desde allí podrás:</p>
            <ul>
                <li>Ver tu porcentaje de completitud global.</li>
                <li>Revisar qué cursos tenés aprobados, en proceso y pendientes.</li>
                <li>Descargar tu <b>Libreta Virtual en PDF</b> para guardarla en tus registros.</li>
            </ul>

            <h4 style="color: #27ae60; border-bottom: 1px solid #eee; margin-top: 15px;"><i class="fa-solid fa-magnifying-glass"></i> 3. Búsqueda y Filtros</h4>
            <ul>
                <li>Usá el buscador principal para encontrar tu nombre rápidamente en la lista.</li>
                <li>En la sección del gráfico superior, podés usar el filtro desplegable para ver las métricas generales de todo el Call Center respecto a un producto en particular.</li>
            </ul>
        </div>`;
        Swal.fire({ title: 'Instructivo GIC', html: contenidoUsuario, width: '700px', confirmButtonText: 'Cerrar', confirmButtonColor: '#27ae60' });
    }
}

/* -------------------- 📊 EXPORTACIÓN A MEDIDA -------------------- */
async function modalExportacionAvanzada() {
    console.log("¡El botón fue clickeado!"); // Esto es para ver si funciona internamente
    
    let opsActivos = operadores.filter(op => op.activo !== false);
    if (opsActivos.length === 0) {
        Swal.fire('Atención', 'No hay operadores activos para generar el reporte.', 'warning');
        return;
    }

    // Armamos los checkboxes de Productos y Operadores
    let checkboxesProductos = cursos.map(c => `<label style="display:flex; align-items:center; margin-bottom:5px; font-size:12px; cursor:pointer;"><input type="checkbox" class="chk-exp-prod" value="${c}" checked style="margin-right:8px;"> ${c}</label>`).join('');
    let checkboxesOperadores = opsActivos.map(o => `<label style="display:flex; align-items:center; margin-bottom:5px; font-size:12px; cursor:pointer;"><input type="checkbox" class="chk-exp-op" value="${o.nombre}" checked style="margin-right:8px;"> ${o.nombre}</label>`).join('');

    let fechaHoyStr = new Date().toISOString().split('T')[0];
    let haceUnMes = new Date();
    haceUnMes.setMonth(haceUnMes.getMonth() - 1);
    let fechaHaceUnMesStr = haceUnMes.toISOString().split('T')[0];

    const { value: formValues } = await Swal.fire({
        title: 'Exportación a Medida',
        html: `
        <div style="text-align: left;">
            <p style="font-size:13px; color:#7f8c8d; margin-bottom:15px;">Seleccioná los filtros para generar un Excel detallado con las evaluaciones correspondientes a ese período.</p>
            
            <div style="display:flex; gap:15px; margin-bottom:15px;">
                <div style="flex:1;">
                    <label style="font-size:12px; font-weight:bold;">Fecha Desde:</label>
                    <input type="date" id="swal-exp-desde" class="swal2-input" value="${fechaHaceUnMesStr}" style="width:100%; height:35px; margin:5px 0 0 0; box-sizing:border-box;">
                </div>
                <div style="flex:1;">
                    <label style="font-size:12px; font-weight:bold;">Fecha Hasta:</label>
                    <input type="date" id="swal-exp-hasta" class="swal2-input" value="${fechaHoyStr}" style="width:100%; height:35px; margin:5px 0 0 0; box-sizing:border-box;">
                </div>
            </div>

            <div style="display:flex; gap:15px; margin-bottom:10px;">
                <div style="flex:1; border:1px solid #ccc; border-radius:5px; padding:10px; background:#fff;">
                    <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid #eee; padding-bottom:5px; margin-bottom:5px;">
                        <label style="font-size:12px; font-weight:bold; color:#2c3e50;">Productos:</label>
                        <div>
                            <button onclick="document.querySelectorAll('.chk-exp-prod').forEach(c=>c.checked=true)" style="font-size:9px; padding:2px 4px; background:#2ecc71; color:white; border:none; border-radius:3px; cursor:pointer;">Todos</button>
                            <button onclick="document.querySelectorAll('.chk-exp-prod').forEach(c=>c.checked=false)" style="font-size:9px; padding:2px 4px; background:#e74c3c; color:white; border:none; border-radius:3px; cursor:pointer;">Ninguno</button>
                        </div>
                    </div>
                    <div style="max-height:120px; overflow-y:auto;">${checkboxesProductos}</div>
                </div>

                <div style="flex:1; border:1px solid #ccc; border-radius:5px; padding:10px; background:#fff;">
                    <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid #eee; padding-bottom:5px; margin-bottom:5px;">
                        <label style="font-size:12px; font-weight:bold; color:#2c3e50;">Operadores:</label>
                        <div>
                            <button onclick="document.querySelectorAll('.chk-exp-op').forEach(c=>c.checked=true)" style="font-size:9px; padding:2px 4px; background:#2ecc71; color:white; border:none; border-radius:3px; cursor:pointer;">Todos</button>
                            <button onclick="document.querySelectorAll('.chk-exp-op').forEach(c=>c.checked=false)" style="font-size:9px; padding:2px 4px; background:#e74c3c; color:white; border:none; border-radius:3px; cursor:pointer;">Ninguno</button>
                        </div>
                    </div>
                    <div style="max-height:120px; overflow-y:auto;">${checkboxesOperadores}</div>
                </div>
            </div>
        </div>`,
        width: '700px',
        showCancelButton: true,
        confirmButtonText: '<i class="fa-solid fa-file-excel"></i> Generar Excel',
        confirmButtonColor: '#27ae60',
        cancelButtonText: 'Cancelar',
        preConfirm: () => {
            let desde = document.getElementById('swal-exp-desde').value;
            let hasta = document.getElementById('swal-exp-hasta').value;
            let prodsSeleccionados = Array.from(document.querySelectorAll('.chk-exp-prod:checked')).map(cb => cb.value);
            let opsSeleccionados = Array.from(document.querySelectorAll('.chk-exp-op:checked')).map(cb => cb.value);
            
            if (!desde || !hasta) { Swal.showValidationMessage('Ambas fechas son obligatorias.'); return false; }
            if (hasta < desde) { Swal.showValidationMessage('La Fecha Hasta no puede ser anterior a la Fecha Desde.'); return false; }
            if (prodsSeleccionados.length === 0) { Swal.showValidationMessage('Elegí al menos un producto.'); return false; }
            if (opsSeleccionados.length === 0) { Swal.showValidationMessage('Elegí al menos un operador.'); return false; }
            
            return { desde, hasta, productos: prodsSeleccionados, operadores: opsSeleccionados };
        }
    });

    if (formValues) {
        let tablaHTML = `<table border="1" style="width: 100%; border-collapse: collapse; font-family: Arial, sans-serif; font-size: 11px; text-align: center;">
            <thead>
                <tr style="background-color: #16a085; color: white; font-weight: bold;">
                    <th style="padding: 8px;">Operador</th>
                    <th style="padding: 8px;">Área</th>
                    <th style="padding: 8px;">Producto / Curso</th>
                    <th style="padding: 8px;">Tipo</th>
                    <th style="padding: 8px;">Código CABAL</th>
                    <th style="padding: 8px;">Fecha de Evaluación</th>
                    <th style="padding: 8px;">Nota (%)</th>
                    <th style="padding: 8px;">Estado</th>
                    <th style="padding: 8px;">Aclaraciones</th>
                </tr>
            </thead>
            <tbody>`;
        
        let filasGeneradas = 0;
        let opsFiltrados = opsActivos.filter(op => formValues.operadores.includes(op.nombre));

        opsFiltrados.forEach(op => {
            formValues.productos.forEach(curso => {
                if (op.estados && op.estados[curso] && op.estados[curso].historial) {
                    op.estados[curso].historial.forEach(evento => {
                        let fechaEventoVal = fechaAISO(evento.fecha);
                        if (fechaEventoVal >= formValues.desde && fechaEventoVal <= formValues.hasta) {
                            filasGeneradas++;
                            let nota = (evento.porcentaje !== undefined && evento.porcentaje !== "" && evento.porcentaje !== "N/A") ? evento.porcentaje : '-';
                            let estado = 'Sin nota'; let colorNota = '#333';
                            if (nota !== '-') {
                                let num = parseInt(nota);
                                if (num >= 85) { estado = 'Aprobado'; colorNota = '#27ae60'; } 
                                else if (num >= 70) { estado = 'Desaprobado'; colorNota = '#f39c12'; } 
                                else { estado = 'Crítico'; colorNota = '#c0392b'; }
                            } else {
                                estado = 'Asistió (N/A)';
                            }
                            
                            let fechaVisual = fechaEventoVal.split('-').reverse().join('/');
                            // Si el registro no tiene idSesion (entradas viejas o cargadas manualmente
                            // fuera de un requerimiento), buscamos por coincidencia: mismo curso, el
                            // operador convocado, y la fecha de la evaluación dentro del rango de la sesión.
                            let sesionOrigen = evento.idSesion ? sesiones.find(s => s.id.toString() === evento.idSesion.toString()) : null;
                            if (!sesionOrigen) {
                                sesionOrigen = sesiones.find(s => {
                                    let cursosSesion = (s.cursos && s.cursos.length > 0) ? s.cursos : [s.curso];
                                    if (!cursosSesion.includes(curso)) return false;
                                    if (!s.convocados || !s.convocados.some(c => c.nombre === op.nombre)) return false;
                                    let ini = fechaAISO(s.fechaInicio);
                                    let fin = fechaAISO(s.fechaFin || s.fechaInicio);
                                    return fechaEventoVal >= ini && fechaEventoVal <= fin;
                                });
                            }
                            let aclaraciones = (sesionOrigen && sesionOrigen.comentarios) ? sesionOrigen.comentarios : '';
                            tablaHTML += `<tr>
                                <td style="padding: 5px; text-align: left;"><b>${op.nombre}</b></td>
                                <td style="padding: 5px;">${op.area || '---'}</td>
                                <td style="padding: 5px; text-align: left;">${curso}</td>
                                <td style="padding: 5px;">${evento.tipo || '---'}</td>
                                <td style="padding: 5px;">${evento.codigo || '---'}</td>
                                <td style="padding: 5px;">${fechaVisual}</td>
                                <td style="font-weight:bold; padding: 5px; color: ${colorNota}">${nota}</td>
                                <td style="padding: 5px;">${estado}</td>
                                <td style="padding: 5px; text-align: left;">${escapeHtml(aclaraciones)}</td>
                            </tr>`;
                        }
                    });
                }
            });
        });
        
        tablaHTML += `</tbody></table>`;

        if (filasGeneradas === 0) {
            Swal.fire('Sin resultados', 'No se encontraron evaluaciones que coincidan con esos filtros y fechas.', 'info');
            return;
        }

        let formatDesde = formValues.desde.split('-').reverse().join('/');
        let formatHasta = formValues.hasta.split('-').reverse().join('/');
        let htmlExcel = `
        <html xmlns:x="urn:schemas-microsoft-com:office:excel">
        <head><meta charset="utf-8" /></head>
        <body>
            <table>
                <tr><td colspan="9" style="text-align: center; font-size: 14px; font-weight: bold; background-color: #c0392b; color: white; padding: 5px;">DOCUMENTO DE EXPORTACIÓN - GIC</td></tr>
                <tr><td colspan="9" style="text-align: center; font-size: 16px; font-weight: bold; background-color: #16a085; color: white; padding: 10px;">INFORME A MEDIDA DE EVALUACIONES</td></tr>
                <tr>
                    <td colspan="2" style="font-weight: bold; background-color: #f2f2f2;">Período consultado:</td>
                    <td colspan="7">${formatDesde} al ${formatHasta}</td>
                </tr>
                <tr><td colspan="9" style="height: 15px;">&nbsp;</td></tr>
            </table>
            ${tablaHTML}
        </body>
        </html>`;

        try { 
            let blob = new Blob(['\ufeff' + htmlExcel], { type: 'application/vnd.ms-excel;charset=utf-8;' }); 
            let link = document.createElement("a"); 
            let url = URL.createObjectURL(blob); 
            link.href = url; 
            link.download = `Reporte_Medida_GIC_${new Date().toISOString().split('T')[0]}.xls`; 
            link.style.display = "none"; 
            document.body.appendChild(link); 
            link.click(); 
            document.body.removeChild(link); 
            window.URL.revokeObjectURL(url); 
            if (typeof registrarAccion === "function") registrarAccion(`Descargó un Reporte a Medida (Excel)`); 
            Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'Excel generado con éxito', showConfirmButton: false, timer: 2000 }); 
        } catch (e) {
            Swal.fire('Error', 'Tu navegador bloqueó la descarga del Excel.', 'error');
        }
    }
}

/* -------------------- 📊 INFORME PPT (BORRADOR) -------------------- */
// Arma el PPT directo desde los requerimientos (sesiones): cada uno ya tiene la lista exacta de
// convocados y el estado de cada uno (evaluado/ausente/licencia/pendiente), así no hace falta
// re-seleccionar operadores a mano ni depender del campo área, que no es confiable. Arma lo que
// sale de los datos (título, tabla de resultados, % de cobertura, motivo de los no evaluados) y
// deja como texto editable lo que requiere criterio humano (objetivo, norma, periodicidad).
async function abrirModalInformePPTDesdeSesiones() {
    if (typeof PptxGenJS === 'undefined') {
        Swal.fire('Error', 'No se pudo cargar el generador de PowerPoint (revisá tu conexión) y recargá la página.', 'error');
        return;
    }
    let sesionesDisponibles = sesiones.filter(s => s.convocados && s.convocados.length > 0);
    if (sesionesDisponibles.length === 0) {
        Swal.fire('Atención', 'No hay requerimientos con convocados cargados.', 'warning');
        return;
    }
    sesionesDisponibles = sesionesDisponibles.slice().sort((a, b) => new Date(b.fechaInicio || 0) - new Date(a.fechaInicio || 0));

    let checkboxes = sesionesDisponibles.map(s => {
        let titulo = (s.cursos && s.cursos.length > 0) ? s.cursos.join(' + ') : (s.curso || 'Sin producto');
        let fecha = s.fechaInicio ? s.fechaInicio.split('-').reverse().join('/') : '';
        let detalle = s.comentarios ? ` — <i style="color:#7f8c8d;">${escapeHtml(s.comentarios)}</i>` : '';
        return `<label style="display:flex; align-items:flex-start; gap:8px; margin-bottom:8px; font-size:12px; cursor:pointer; border-bottom:1px solid #eee; padding-bottom:6px;">
            <input type="checkbox" class="chk-ppt-sesion" value="${s.id}" style="margin-top:3px;">
            <span><b>[${s.tipo}] ${titulo}</b> (${fecha}, ${s.convocados.length} convocados)${detalle}</span>
        </label>`;
    }).join('');

    const { value: idsSeleccionados } = await Swal.fire({
        title: '📊 Informe PPT (borrador)',
        html: `
        <div style="text-align:left; font-size:13px;">
            <p style="color:#7f8c8d; margin-bottom:10px;">Elegí uno o más requerimientos (ej. la verificación de BIE y la de BPI). Cada uno sale en su propia diapositiva de resultados, usando sus convocados reales y el estado cargado de cada uno.</p>
            <div style="max-height:320px; overflow-y:auto; border:1px solid #ccc; border-radius:5px; padding:10px;">${checkboxes}</div>
        </div>`,
        width: '650px',
        showCancelButton: true,
        confirmButtonText: '<i class="fa-solid fa-file-powerpoint"></i> Generar borrador',
        confirmButtonColor: '#d35400',
        cancelButtonText: 'Cancelar',
        preConfirm: () => {
            let ids = Array.from(document.querySelectorAll('.chk-ppt-sesion:checked')).map(cb => cb.value);
            if (ids.length === 0) { Swal.showValidationMessage('Elegí al menos un requerimiento.'); return false; }
            return ids;
        }
    });

    if (idsSeleccionados) generarInformePPTPorSesiones(idsSeleccionados);
}

function generarInformePPTPorSesiones(idsSeleccionados) {
    let sesionesEl = sesiones.filter(s => idsSeleccionados.includes(s.id.toString()));
    if (sesionesEl.length === 0) return;

    let meses = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
    let mesAnio = (f) => { if (!f) return ''; let [a, m] = f.split('-'); return meses[parseInt(m, 10) - 1] + ' ' + a; };

    let fechasInicio = sesionesEl.map(s => s.fechaInicio).filter(Boolean).sort();
    let fechasFin = sesionesEl.map(s => s.fechaFin || s.fechaInicio).filter(Boolean).sort();
    let desdeGlobal = fechasInicio[0] || '';
    let hastaGlobal = fechasFin[fechasFin.length - 1] || '';
    let periodoLabel = (!hastaGlobal || mesAnio(desdeGlobal) === mesAnio(hastaGlobal)) ? mesAnio(desdeGlobal) : `${mesAnio(desdeGlobal)} - ${mesAnio(hastaGlobal)}`;
    periodoLabel = periodoLabel.charAt(0).toUpperCase() + periodoLabel.slice(1);

    let tituloGeneral = [...new Set(sesionesEl.flatMap(s => (s.cursos && s.cursos.length > 0) ? s.cursos : [s.curso]))].join(' / ');

    const AZUL = '003A79', TEAL = '16A085', GRIS = '7F8C8D', VERDE = '27AE60', AMBAR = 'F39C12', ROJO = 'C0392B';

    let pptx = new PptxGenJS();
    pptx.defineLayout({ name: 'GIC', width: 10, height: 5.63 });
    pptx.layout = 'GIC';

    let s1 = pptx.addSlide();
    s1.background = { color: AZUL };
    s1.addText('Verificación de Conocimiento', { x: 0.5, y: 1.5, w: 9, h: 0.8, fontSize: 32, bold: true, color: 'FFFFFF', align: 'center' });
    s1.addText(tituloGeneral, { x: 0.5, y: 2.4, w: 9, h: 0.7, fontSize: 22, bold: true, color: TEAL, align: 'center' });
    s1.addText(periodoLabel, { x: 0.5, y: 3.2, w: 9, h: 0.5, fontSize: 16, color: 'FFFFFF', align: 'center' });

    let s2 = pptx.addSlide();
    s2.addText('Verificación de Conocimiento — ' + tituloGeneral, { x: 0.4, y: 0.25, w: 9.2, h: 0.5, fontSize: 18, bold: true, color: AZUL });
    s2.addText([
        { text: 'Objetivo: ', options: { bold: true } },
        { text: `Verificar los conocimientos del grupo de atención que realiza la atención sobre la temática "${tituloGeneral}".` },
    ], { x: 0.4, y: 1.0, w: 9.2, h: 0.8, fontSize: 13, color: '333333' });
    s2.addText([
        { text: 'Requisito de la Norma: ', options: { bold: true } },
        { text: '[COMPLETAR — ej. 7 Apoyo / 7.1 Recursos / 8.4 Control de procesos, productos y servicios suministrados externamente]', options: { italic: true, color: GRIS } },
    ], { x: 0.4, y: 1.9, w: 9.2, h: 0.6, fontSize: 13 });
    s2.addText([
        { text: 'Periodicidad: ', options: { bold: true } },
        { text: '[COMPLETAR — ej. Semestral, por requerimiento del Banco]', options: { italic: true, color: GRIS } },
    ], { x: 0.4, y: 2.6, w: 9.2, h: 0.5, fontSize: 13 });
    let consideracionesTexto = sesionesEl.map(s => s.comentarios).filter(Boolean).join(' | ');
    s2.addText([
        { text: 'Consideraciones: ', options: { bold: true } },
        { text: consideracionesTexto || '[COMPLETAR — ej. criterios usados para armar el cuestionario, monitoreos de Calidad considerados]', options: { italic: !consideracionesTexto, color: consideracionesTexto ? '333333' : GRIS } },
    ], { x: 0.4, y: 3.3, w: 9.2, h: 0.8, fontSize: 13 });

    sesionesEl.forEach(sesion => {
        let titulo = (sesion.cursos && sesion.cursos.length > 0) ? sesion.cursos.join(' + ') : (sesion.curso || 'Sin producto');
        let s = pptx.addSlide();
        s.addText('Resultados — ' + titulo, { x: 0.4, y: 0.25, w: 9.2, h: 0.5, fontSize: 18, bold: true, color: AZUL });
        let yTabla = 0.9;
        if (sesion.comentarios) {
            s.addText(sesion.comentarios, { x: 0.4, y: 0.72, w: 9.2, h: 0.4, fontSize: 11, italic: true, color: GRIS });
            yTabla = 1.25;
        }

        let convocados = sesion.convocados || [];
        let totalAsig = convocados.length;
        let evaluados = convocados.filter(c => c.estado === 'capacitado').length;
        let ausentes = convocados.filter(c => c.estado === 'ausente').length;
        let licencia = convocados.filter(c => c.estado === 'licencia').length;
        let pendientes = totalAsig - evaluados - ausentes - licencia;
        let pctOf = (n) => totalAsig > 0 ? (Math.round((n / totalAsig) * 10000) / 100).toLocaleString('es-AR') + '%' : '0%';
        let pct = totalAsig > 0 ? Math.round((evaluados / totalAsig) * 10000) / 100 : 0;

        let filas = [[
            { text: 'Operadores a Evaluar', options: { bold: true, color: 'FFFFFF', fill: { color: TEAL } } },
            { text: String(totalAsig), options: { bold: true, color: 'FFFFFF', fill: { color: TEAL }, align: 'center' } },
            { text: '100%', options: { bold: true, color: 'FFFFFF', fill: { color: TEAL }, align: 'center' } },
        ], [
            { text: 'Operadores evaluados' },
            { text: String(evaluados), options: { align: 'center' } },
            { text: pct.toLocaleString('es-AR') + '%', options: { align: 'center', bold: true, color: pct >= 85 ? VERDE : (pct >= 70 ? AMBAR : ROJO) } },
        ]];
        if (ausentes > 0) filas.push([{ text: 'Ausentes' }, { text: String(ausentes), options: { align: 'center' } }, { text: pctOf(ausentes), options: { align: 'center' } }]);
        if (licencia > 0) filas.push([{ text: 'Con licencia' }, { text: String(licencia), options: { align: 'center' } }, { text: pctOf(licencia), options: { align: 'center' } }]);
        if (pendientes > 0) filas.push([{ text: 'Pendientes' }, { text: String(pendientes), options: { align: 'center' } }, { text: pctOf(pendientes), options: { align: 'center' } }]);
        s.addTable(filas, { x: 0.4, y: yTabla, w: 4.3, fontSize: 11, border: { type: 'solid', color: 'DDDDDD', pt: 0.5 }, autoPage: false });

        // Segunda tabla: desglose de los evaluados por nota real, usando el historial vinculado
        // a este requerimiento (idSesion) — igual que la tabla "Resultado de la verificación" del informe real.
        let cursosAImpactar = (sesion.cursos && sesion.cursos.length > 0) ? sesion.cursos : [sesion.curso];
        let notas = [];
        convocados.filter(c => c.estado === 'capacitado').forEach(c => {
            let op = operadores.find(o => o.nombre === c.nombre);
            if (!op) return;
            for (let curso of cursosAImpactar) {
                let hist = (op.estados && op.estados[curso] && op.estados[curso].historial) || [];
                let h = hist.find(h => h.idSesion && h.idSesion.toString() === sesion.id.toString());
                if (h) { notas.push(h.porcentaje); break; }
            }
        });
        let notasNumericas = notas.map(n => parseInt(n, 10)).filter(n => !isNaN(n));
        let sinNota = notas.length - notasNumericas.length;
        let insuficientes = notasNumericas.filter(n => n < 75).length;
        let aReentrenar = notasNumericas.filter(n => n >= 75 && n < 85).length;
        let esperado = notasNumericas.filter(n => n >= 85).length;
        let totalConNota = notasNumericas.length;
        let pctNota = (n) => totalConNota > 0 ? (Math.round((n / totalConNota) * 10000) / 100).toLocaleString('es-AR') + '%' : '0%';

        let filasNotas = [[
            { text: 'Resultado de la evaluación', options: { bold: true, color: 'FFFFFF', fill: { color: TEAL } } },
            { text: 'Cant.', options: { bold: true, color: 'FFFFFF', fill: { color: TEAL }, align: 'center' } },
            { text: '%', options: { bold: true, color: 'FFFFFF', fill: { color: TEAL }, align: 'center' } },
        ], [
            { text: 'Menor al 75% (Insuficiente)' },
            { text: String(insuficientes), options: { align: 'center' } },
            { text: pctNota(insuficientes), options: { align: 'center' } },
        ], [
            { text: 'Entre 75% y 84% (A reentrenar)' },
            { text: String(aReentrenar), options: { align: 'center' } },
            { text: pctNota(aReentrenar), options: { align: 'center' } },
        ], [
            { text: 'Mayor o igual a 85% (Esperado)', options: { bold: true, color: VERDE } },
            { text: String(esperado), options: { align: 'center', bold: true, color: VERDE } },
            { text: pctNota(esperado), options: { align: 'center', bold: true, color: VERDE } },
        ]];
        if (sinNota > 0) filasNotas.push([{ text: 'Sin nota cargada (N/A)' }, { text: String(sinNota), options: { align: 'center' } }, { text: pctNota(sinNota), options: { align: 'center' } }]);
        filasNotas.push([
            { text: 'Totales evaluados', options: { bold: true, fill: { color: 'ECF0F1' } } },
            { text: String(notas.length), options: { align: 'center', bold: true, fill: { color: 'ECF0F1' } } },
            { text: notas.length > 0 ? '100%' : '0%', options: { align: 'center', bold: true, fill: { color: 'ECF0F1' } } },
        ]);
        if (evaluados > 0) {
            s.addTable(filasNotas, { x: 4.9, y: yTabla, w: 4.6, fontSize: 10, border: { type: 'solid', color: 'DDDDDD', pt: 0.5 }, autoPage: false });
        }


        let motivos = [];
        if (ausentes > 0) motivos.push(`${ausentes} se encontraban ausentes`);
        if (licencia > 0) motivos.push(`${licencia} con licencia`);
        if (pendientes > 0) motivos.push(`${pendientes} pendientes de evaluar`);
        let motivoTexto = motivos.length > 0 ? ` Los no evaluados: ${motivos.join(', ')}.` : '';
        let notaTexto = totalConNota > 0 ? ` De los evaluados con nota cargada, ${esperado} alcanzaron el resultado esperado (≥85%)${aReentrenar > 0 ? `, ${aReentrenar} quedaron para reentrenar (75%-84%)` : ''}${insuficientes > 0 ? ` y ${insuficientes} con resultado insuficiente (<75%)` : ''}.` : '';
        let conclusionAuto = `De un total de ${totalAsig} operadores convocados a "${titulo}", se evaluaron a ${evaluados}, lo que representa el ${pct.toLocaleString('es-AR')}% del total.${motivoTexto}${notaTexto}`;
        let yConclusiones = yTabla + 0.35 * Math.max(filas.length, filasNotas.length) + 0.3;
        s.addText([
            { text: 'Conclusiones\n', options: { bold: true, fontSize: 13, color: AZUL, breakLine: true } },
            { text: conclusionAuto + '\n', options: { fontSize: 12, color: '333333', breakLine: true } },
            { text: '[COMPLETAR — si correspondió reentrenamiento a los que quedaron por debajo de lo esperado, y cuál fue el resultado]', options: { fontSize: 12, italic: true, color: GRIS } },
        ], { x: 0.4, y: yConclusiones, w: 9.2, h: 5.3 - yConclusiones - 0.15 });
    });

    let nombreArchivo = `Informe_${tituloGeneral.replace(/[^a-zA-Z0-9]/g, '_')}_${new Date().toISOString().split('T')[0]}.pptx`;
    pptx.writeFile({ fileName: nombreArchivo }).then(() => {
        if (typeof registrarAccion === 'function') registrarAccion(`Generó borrador de Informe PPT de: ${tituloGeneral}`);
        Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'Borrador de PPT generado', showConfirmButton: false, timer: 2500 });
    }).catch(() => {
        Swal.fire('Error', 'No se pudo generar el PowerPoint. Probá de nuevo.', 'error');
    });
}

/* -------------------- 📥 DESCARGAR BACKUP (JSON) -------------------- */
function descargarBackup() {
    // 1. Juntamos toda la información actual del sistema
    let backupData = {
        mapaCodigos: mapaCodigos,
        operadores: operadores,
        sesiones: sesiones,
        actividades: actividades,
        historialAuditoria: historialAuditoria
    };

    // 2. Lo transformamos a formato texto JSON (para que sea liviano)
    let dataStr = JSON.stringify(backupData, null, 2);
    let blob = new Blob([dataStr], { type: "application/json" });
    let url = URL.createObjectURL(blob);
    
    // 3. Forzamos la descarga del archivo
    let link = document.createElement('a');
    link.href = url;
    let fechaHoy = new Date().toISOString().split('T')[0];
    link.download = `Backup_GIC_Completo_${fechaHoy}.json`;
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    // 4. Registramos en la auditoría y avisamos que salió bien
    if (typeof registrarAccion === "function") {
        registrarAccion("Descargó un Backup completo del sistema (JSON)");
    }
    
    Swal.fire({
        toast: true,
        position: 'top-end',
        icon: 'success',
        title: 'Backup descargado con éxito',
        showConfirmButton: false,
        timer: 2500
    });
}


/* -------------------- 🗑️ VACIAR MATRIZ Y AGENDA DIARIA -------------------- */
async function resetearMatrizYAgendaDiaria() {
    const { isConfirmed: paso1 } = await Swal.fire({
        title: '⚠️ ¿Estás segura?',
        html: 'Esta acción va a <strong>borrar todos los estados de capacitación</strong> de todos los operadores y <strong>vaciar la Agenda Diaria</strong>.<br><br>Los operadores y sus nombres se mantienen. <strong>Esta acción no se puede deshacer.</strong>',
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#c0392b',
        cancelButtonColor: '#7f8c8d',
        confirmButtonText: 'Sí, vaciar',
        cancelButtonText: 'Cancelar'
    });
    if (!paso1) return;

    const { value: confirmacion } = await Swal.fire({
        title: 'Confirmación final',
        text: 'Escribí VACIAR para confirmar:',
        input: 'text',
        showCancelButton: true,
        confirmButtonColor: '#c0392b',
        inputValidator: (v) => {
            if (v !== 'VACIAR') return 'Escribí exactamente: VACIAR';
        }
    });
    if (!confirmacion) return;

    try {
        // 1. Resetear estados de todos los operadores
        operadores.forEach(op => { op.estados = {}; });
        await db.ref('GAC_Sistema/operadores').set(operadores);

        // 2. Vaciar sesiones (Agenda Diaria)
        sesiones = [];
        await db.ref('GAC_Sistema/sesiones').set([]);

        registrarAccion('Vació la Matriz y la Agenda Diaria completa');
        await guardarDatos();

        await Swal.fire({
            title: '✅ Listo',
            text: 'La Matriz y la Agenda Diaria fueron vaciadas correctamente.',
            icon: 'success',
            timer: 2500,
            showConfirmButton: false
        });

        location.reload();

    } catch (error) {
        Swal.fire('Error', 'No se pudo completar la operación: ' + error.message, 'error');
    }
}


/* -------------------- 📥 IMPORTAR EVALUACIONES DESDE SURVEYMONKEY -------------------- */
async function importarEvaluacionesSurveyMonkey() {

    // Paso 1: elegir tipo y producto
    const cursoNombres = [...new Set(Object.values(mapaCodigos))].sort();
    const opcionesCursos = Object.fromEntries(cursoNombres.map(c => [c, c]));

    const { value: cursoElegido } = await Swal.fire({
        title: '📥 Importar desde SurveyMonkey',
        text: 'Seleccioná el producto a cargar:',
        input: 'select',
        inputOptions: opcionesCursos,
        showCancelButton: true,
        confirmButtonText: 'Siguiente →',
        allowOutsideClick: false
    });
    if (!cursoElegido) return;

    const tipoOpciones = { 'CE': 'CE — Entrenamiento', 'CR': 'CR — Re-entrenamiento', 'VA': 'VA — Verificación Anual', 'VRS': 'VRS — Verif. Requerimiento Sector', 'EI': 'EI — Entrenamiento Inicial' };
    const { value: tipoElegido } = await Swal.fire({
        title: 'Tipo de capacitación',
        input: 'select',
        inputOptions: tipoOpciones,
        showCancelButton: true,
        confirmButtonText: 'Siguiente →',
        allowOutsideClick: false
    });
    if (!tipoElegido) return;

    // Código automático del mapa
    const codigoAuto = Object.keys(mapaCodigos).find(k => mapaCodigos[k] === cursoElegido && k.startsWith(tipoElegido)) || '';

    // Paso 2: datos del requerimiento + archivos
    const entrenadorOpciones = {
        'Solange Mieres': 'Solange Mieres',
        'Hernán Caraballo': 'Hernán Caraballo',
        'Julia Bandin': 'Julia Bandin',
        'Julia Bandin / Hernán Caraballo': 'Julia Bandin / Hernán Caraballo',
        'Julia Bandin / Solange Mieres': 'Julia Bandin / Solange Mieres',
        'Hernán Caraballo / Solange Mieres': 'Hernán Caraballo / Solange Mieres',
        'Julia Bandin / Hernán Caraballo / Solange Mieres': 'Julia Bandin / Hernán Caraballo / Solange Mieres'
    };

    const { value: datosReq } = await Swal.fire({
        title: 'Datos del requerimiento',
        width: '620px',
        allowOutsideClick: false,
        showCancelButton: true,
        confirmButtonText: 'Siguiente →',
        html: `
            <div style="text-align:left; font-size:13px;">
            <label style="font-weight:bold;">Entrenador/a</label>
            <select id="req-entrenador" class="swal2-select" style="width:100%; margin:4px 0 10px;">
                ${Object.keys(entrenadorOpciones).map(e => `<option value="${e}">${e}</option>`).join('')}
            </select>
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-bottom:10px;">
                <div><label style="font-weight:bold;">Fecha Inicio</label>
                <input type="date" id="req-fecha-inicio" class="swal2-input" style="margin:4px 0 0; width:100%;"></div>
                <div><label style="font-weight:bold;">Fecha Fin</label>
                <input type="date" id="req-fecha-fin" class="swal2-input" style="margin:4px 0 0; width:100%;"></div>
                <div><label style="font-weight:bold;">Hora Inicio</label>
                <input type="time" id="req-hora-inicio" class="swal2-input" style="margin:4px 0 0; width:100%;"></div>
                <div><label style="font-weight:bold;">Hora Fin</label>
                <input type="time" id="req-hora-fin" class="swal2-input" style="margin:4px 0 0; width:100%;"></div>
            </div>
            <label style="font-weight:bold;">🔗 Link de Verificación (SurveyMonkey)</label>
            <input type="text" id="req-link-verif" class="swal2-input" placeholder="https://..." style="margin:4px 0 8px; width:100%;">
            <label style="font-weight:bold;">🎮 Link de Kahoot (opcional)</label>
            <input type="text" id="req-link-kahoot" class="swal2-input" placeholder="https://..." style="margin:4px 0 8px; width:100%;">
            <label style="font-weight:bold;">⭐ Link de Encuesta (opcional)</label>
            <input type="text" id="req-link-encuesta" class="swal2-input" placeholder="https://..." style="margin:4px 0 8px; width:100%;">
            <hr style="margin:10px 0;">
            <p style="font-weight:bold; margin-bottom:4px;">📁 Archivos de SurveyMonkey:</p>
            <label style="font-weight:bold; font-size:12px;">1⃣ Archivo de respuestas (.csv con nombre y fecha)</label>
            <input type="file" id="csv-respuestas" accept=".csv" style="margin-bottom:8px; width:100%;">
            <label style="font-weight:bold; font-size:12px;">2⃣ Archivo QuizSummary.csv (con scores)</label>
            <input type="file" id="csv-summary" accept=".csv" style="margin-bottom:4px; width:100%;">
            </div>
        `,
        preConfirm: () => {
            const r = document.getElementById('csv-respuestas').files[0];
            const s = document.getElementById('csv-summary').files[0];
            if (!r || !s) { Swal.showValidationMessage('Subí los dos archivos CSV'); return false; }
            return {
                entrenador: document.getElementById('req-entrenador').value,
                fechaInicio: document.getElementById('req-fecha-inicio').value,
                fechaFin: document.getElementById('req-fecha-fin').value,
                horaInicio: document.getElementById('req-hora-inicio').value,
                horaFin: document.getElementById('req-hora-fin').value,
                linkVerificacion: document.getElementById('req-link-verif').value,
                linkKahoot: document.getElementById('req-link-kahoot').value,
                linkEncuesta: document.getElementById('req-link-encuesta').value,
                respuestas: r, summary: s
            };
        }
    });
    if (!datosReq) return;
    const archivos = { respuestas: datosReq.respuestas, summary: datosReq.summary };

    // Paso 3: parsear CSVs
    const leerCSV = (file) => new Promise((res) => {
        const reader = new FileReader();
        reader.onload = e => {
            const lines = e.target.result.split(/\r?\n/).filter(l => l.trim());
            const rows = lines.map(l => {
                const result = [];
                let cur = '', inQ = false;
                for (const ch of l) {
                    if (ch === '"') { inQ = !inQ; }
                    else if (ch === ',' && !inQ) { result.push(cur.trim()); cur = ''; }
                    else { cur += ch; }
                }
                result.push(cur.trim());
                return result;
            });
            res(rows);
        };
        reader.readAsText(file, 'UTF-8');
    });

    Swal.fire({ title: 'Procesando...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });

    const [rowsResp, rowsSum] = await Promise.all([leerCSV(archivos.respuestas), leerCSV(archivos.summary)]);

    // Construir mapa scores — detecta automáticamente QuizSummary (%) o QuizResponses (puntos por pregunta)
    const mapaScores = {};
    const _subh = rowsSum[1] || [];
    const _pointsCols = _subh.map((h, i) => h.trim() === 'Points' ? i : -1).filter(i => i >= 0);
    const _esRespuestas = _pointsCols.length > 0;

    for (let i = 2; i < rowsSum.length; i++) {
        const row = rowsSum[i];
        if (!row[0]) continue;
        let score = null;
        if (_esRespuestas) {
            let totalC = 0, totalP = 0;
            _pointsCols.forEach(col => {
                const val = (row[col] || '');
                if (val.includes('/')) {
                    const parts = val.split('/');
                    const c = parseInt(parts[0]), t = parseInt(parts[1]);
                    if (!isNaN(c) && !isNaN(t)) { totalC += c; totalP += t; }
                }
            });
            score = totalP > 0 ? Math.round(totalC / totalP * 100) : null;
        } else {
            const raw = (row[1] || '').replace('%', '').trim();
            score = raw ? parseInt(raw) : null;
        }
        mapaScores[row[0]] = score;
    }

    // Parsear respuestas: respondent_id, nombre (col9), fecha (col10)
    // 🔧 Normaliza el score sin importar cómo lo devuelva xlsx:
    //  - Celda con formato %  → xlsx devuelve fracción (0.85)  → 85
    //  - Texto "85%" / "85,5" → 85 / 85.5
    //  - Kahoot (>100 pts)     → se deja tal cual
    const registros = [];
    for (let i = 2; i < rowsResp.length; i++) {
        const row = rowsResp[i];
        if (!row[0]) continue;
        const rid = row[0];
        const nombre = row[9] || '';
        // Normalizar fecha: si viene en MM/DD/YYYY (formato americano) → convertir a DD/MM/YYYY
const _fechaRaw = row[10] || '';
const _fechaMatch = _fechaRaw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
const fecha = _fechaMatch
    ? (_fechaMatch[2].padStart(2,'0') + '/' + _fechaMatch[1].padStart(2,'0') + '/' + _fechaMatch[3])
    : _fechaRaw;
        const scorePct = mapaScores[rid];
        if (nombre) registros.push({ rid, nombre: nombre.trim().toUpperCase(), fecha: fecha.trim(), score: scorePct });
    }

    // Paso 4: cruzar con operadores del GIC — matching mejorado
    // Normaliza acentos + minúsculas diferencias + similitud por palabras
    const normNombre = s => s.toUpperCase()
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[^A-Z ]/g, '').replace(/\s+/g, ' ').trim();

    const palabrasSimilar = (a, b) => {
        if (a === b) return true;
        if (Math.abs(a.length - b.length) > 2) return false;
        let matches = 0;
        for (let i = 0; i < Math.min(a.length, b.length); i++) { if (a[i] === b[i]) matches++; }
        return matches / Math.max(a.length, b.length) >= 0.75;
    };

    const calcMatchScore = (csvName, opName) => {
        const pc = normNombre(csvName).split(' ').filter(p => p.length > 2);
        const po = normNombre(opName).split(' ').filter(p => p.length > 2);
        return pc.filter(w => po.some(v => palabrasSimilar(w, v))).length;
    };

    const cruces = registros.map(reg => {
        let mejorOp = null, mejorScore = 0;
        operadores.forEach(o => {
            const s = calcMatchScore(reg.nombre, o.nombre);
            if (s > mejorScore) { mejorScore = s; mejorOp = o; }
        });
        const encontrado = mejorScore >= 2 ? mejorOp : null;
        return { ...reg, operadorEncontrado: encontrado ? encontrado.nombre : null, operador: encontrado };
    });

    const encontrados = cruces.filter(c => c.operadorEncontrado);
    const noEncontrados = cruces.filter(c => !c.operadorEncontrado);

    Swal.close();

    // #3 — chequeo de duplicados (mismo tipo + fecha + porcentaje ya en el historial)
    const dupsSM = detectarDuplicados(encontrados.map(c => ({ nombreOp: c.operadorEncontrado, curso: cursoElegido, tipo: tipoElegido, fecha: c.fecha, porcentaje: c.score })));
    const htmlDupsSM = dupsSM.length ? `<div style="background:#fff3cd;border:1px solid #ffc107;border-radius:5px;padding:8px;margin-bottom:8px;font-size:11px;color:#856404;"><strong>⚠️ ${dupsSM.length} posible(s) duplicado(s)</strong> (ya existe un registro igual):<br>${dupsSM.slice(0,10).join('<br>')}${dupsSM.length>10?`<br>…y ${dupsSM.length-10} más`:''}</div>` : '';

    // Paso 5: mostrar preview
    const htmlPreview = `
        <div style="max-height:320px; overflow-y:auto; font-size:12px;">
            ${htmlDupsSM}
            <p style="margin-bottom:8px;"><strong>✅ ${encontrados.length} operadores encontrados</strong>${noEncontrados.length ? ` · ⚠️ ${noEncontrados.length} no encontrados` : ''}</p>
            <table style="width:100%; border-collapse:collapse;">
                <tr style="background:#f0f0f0;"><th style="padding:4px 8px; text-align:left;">CSV</th><th>GIC</th><th>Fecha</th><th>Score</th></tr>
                ${encontrados.map(c => `<tr style="border-bottom:1px solid #eee;">
                    <td style="padding:4px 8px; font-size:11px;">${c.nombre}</td>
                    <td style="padding:4px 8px; font-size:11px; color:#27ae60;">${c.operadorEncontrado}</td>
                    <td style="padding:4px 8px;">${c.fecha}</td>
                    <td style="padding:4px 8px; font-weight:bold;">${c.score !== null && c.score !== undefined ? c.score+'%' : 'N/A'}</td>
                </tr>`).join('')}
                ${noEncontrados.map(c => `<tr style="border-bottom:1px solid #eee; background:#fff5f5;">
                    <td style="padding:4px 8px; font-size:11px; color:#e74c3c;">${c.nombre}</td>
                    <td style="padding:4px 8px; color:#e74c3c; font-size:11px;">No encontrado</td>
                    <td style="padding:4px 8px;">${c.fecha}</td>
                    <td style="padding:4px 8px;">${c.score !== null && c.score !== undefined ? c.score+'%' : 'N/A'}</td>
                </tr>`).join('')}
            </table>
        </div>`;

    const { isConfirmed } = await Swal.fire({
        title: `Importar: ${cursoElegido} (${tipoElegido})`,
        html: htmlPreview,
        width: '700px',
        showCancelButton: true,
        confirmButtonText: `✅ Cargar ${encontrados.length} registros`,
        cancelButtonText: 'Cancelar',
        allowOutsideClick: false
    });
    if (!isConfirmed) return;

    // Paso 6: cargar en Firebase
    const fechaHoy = new Date().toISOString().split('T')[0];
    for (const c of encontrados) {
        const op = c.operador;
        if (!op.estados) op.estados = {};
        if (!op.estados[cursoElegido]) op.estados[cursoElegido] = { estado: 'rojo', historial: [] };
        if (!op.estados[cursoElegido].historial) op.estados[cursoElegido].historial = [];

        const scoreVal = c.score !== null && c.score !== undefined ? c.score : null;
        op.estados[cursoElegido].estado = 'verde';
        op.estados[cursoElegido].historial.push({
            tipo: tipoElegido,
            codigo: codigoAuto,
            fecha: c.fecha || fechaHoy,
            porcentaje: scoreVal !== null ? String(scoreVal) : 'N/A',
            linkVerificacion: datosReq.linkVerificacion || ''
        });
    }

    // Crear el requerimiento en la Agenda Diaria
    const nuevaSesionId = Date.now().toString();
    const convocadosSesion = encontrados.map(c => ({ nombre: c.operadorEncontrado, asistencia: 'Pres' }));
    const nuevaSesion = {
        id: nuevaSesionId,
        tipo: tipoElegido,
        entrenador: datosReq.entrenador,
        cursos: [cursoElegido],
        fechaInicio: datosReq.fechaInicio || new Date().toISOString().split('T')[0],
        fechaFin: datosReq.fechaFin || datosReq.fechaInicio || new Date().toISOString().split('T')[0],
        horaInicio: datosReq.horaInicio || '',
        horaFin: datosReq.horaFin || '',
        linkVerificacion: datosReq.linkVerificacion || '',
        linkKahoot: datosReq.linkKahoot || '',
        linkEncuesta: datosReq.linkEncuesta || '',
        convocados: convocadosSesion,
        activa: false,
        estadoReq: 'Finalizado'
    };
    sesiones.push(nuevaSesion);
    // Actividad vinculada
    actividades.push({
        id: 'ACT-' + nuevaSesionId,
        idSesionVinculada: nuevaSesionId,
        titulo: `🎓 ${tipoElegido} - ${cursoElegido}`,
        tipo: 'Capacitación',
        entrenador: datosReq.entrenador,
        estado: 'Finalizado',
        fecha: nuevaSesion.fechaInicio,
        fechaHasta: nuevaSesion.fechaFin,
        hora: nuevaSesion.horaInicio || ''
    });

    await guardarDatos();
    registrarAccion(`Importó ${encontrados.length} evaluaciones de SurveyMonkey para ${cursoElegido} (${tipoElegido}) y creó requerimiento en Agenda`);

    await Swal.fire({
        icon: 'success',
        title: '✅ Importación completa',
        html: `Se cargaron <strong>${encontrados.length} registros</strong> en la matriz.${noEncontrados.length ? `<br><small style="color:#e74c3c">⚠️ ${noEncontrados.length} no encontrados: ${noEncontrados.map(c=>c.nombre).join(', ')}</small>` : ''}`,
        timer: 4000
    });

    renderizarTabla();
    actualizarDashboard();
}

/* -------------------- 📁 CARPETA DE EVALUACIONES -------------------- */
function generarRutaOperador(nombre) {
    // GIC: "AMOEDO MARIELA" → "Amoedo, Mariela"
    const toTitle = s => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
    const partes = nombre.trim().split(/\s+/);
    const apellido = toTitle(partes[0]);
    const nombreResto = partes.slice(1).map(toTitle).join(' ');
    const carpeta = apellido + (nombreResto ? ', ' + nombreResto : '');
    return `\\\\central\\GDS\\Proyectos Tecnologicos\\Call_Center\\Registros y Documentos\\08_Archivo de evaluaciones OP\\${carpeta}`;
}

async function abrirCarpetaOperador(nombre) {
    const ruta = generarRutaOperador(nombre).replace(/\\\\/g, '\\\\');
    const rutaDisplay = `\\\\central\\GDS\\Proyectos Tecnologicos\\Call_Center\\Registros y Documentos\\08_Archivo de evaluaciones OP\\${(() => {
        const toTitle = s => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
        const partes = nombre.trim().split(/\s+/);
        const ap = toTitle(partes[0]);
        const nom = partes.slice(1).map(toTitle).join(' ');
        return ap + (nom ? ', ' + nom : '');
    })()}`;

    const { isConfirmed } = await Swal.fire({
        title: `📁 Evaluaciones de ${nombre}`,
        html: `
            <p style="font-size:13px; color:#666; margin-bottom:8px;">Ruta de la carpeta en la red:</p>
            <div style="background:#f4f6f9; border:1px solid #ccc; border-radius:6px; padding:10px; font-family:monospace; font-size:11.5px; word-break:break-all; text-align:left; color:#2c3e50; user-select:all;">
                ${rutaDisplay}
            </div>
            <p style="font-size:12px; color:#888; margin-top:8px;">Copiá la ruta y pegala en la barra de direcciones del Explorador de Windows.</p>
        `,
        showCancelButton: true,
        confirmButtonText: '📋 Copiar ruta',
        cancelButtonText: 'Cerrar',
        confirmButtonColor: '#2980b9',
        allowOutsideClick: true
    });
    if (isConfirmed) {
        const fallback = () => {
            const tmp = document.createElement('textarea');
            tmp.value = rutaDisplay;
            document.body.appendChild(tmp);
            tmp.select();
            document.execCommand('copy');
            document.body.removeChild(tmp);
        };
        try {
            await navigator.clipboard.writeText(rutaDisplay);
        } catch {
            fallback();
        }
        showToast('✅ Ruta copiada — pegala en el Explorador (Ctrl+V en la barra de dirección)');
    }
}

/* ================== 📥 IMPORTAR CURSO (EXCEL DE RESULTADOS POR PREGUNTA) ================== */
// Formato esperado (el que hoy exportan las plataformas de cursos en HTML, empezando por
// Estandarización, pero sirve para cualquier curso con la misma estructura): columnas OPERADOR |
// PUNTAJE (pts) | % | ESTADO | FECHA INICIO | FECHA FINALIZACIÓN | CONFORMIDAD MANUAL |
// FECHA CONFORMIDAD | P1 | P2 | ... | Pn, donde cada Pn dice
// "CORRECTA: <texto>" o "INCORRECTA (Eligió: <elegida> | Correcta: <correcta>)".
// Carga la nota de cada operador en la Matriz (vinculada a un requerimiento nuevo y archivado en
// Agenda Diaria) y guarda el detalle de las respuestas incorrectas en "Observaciones" del
// historial -- ese campo ya es el que usa el Informe de Capacitación oficial para mostrar
// "Respuestas correctas / incorrectas / incompletas", así que queda reflejado ahí sin tocar nada más.
async function importarCurso() {
    if (typeof XLSX === 'undefined') {
        Swal.fire('Error', 'Librería Excel no cargada. Recargá la página.', 'error');
        return;
    }
    const cursoNombres = [...new Set(Object.values(mapaCodigos))].sort();
    if (cursoNombres.length === 0) {
        Swal.fire('Atención', 'No hay productos cargados en el sistema.', 'warning');
        return;
    }
    const tipoOpciones = { 'CE': 'CE — Entrenamiento', 'CR': 'CR — Re-entrenamiento', 'VA': 'VA — Verificación Anual', 'VRS': 'VRS — Verif. Requerimiento Sector', 'EI': 'EI — Entrenamiento Inicial' };
    const entrenadorOpciones = ['Solange Mieres', 'Hernán Caraballo', 'Julia Bandin', 'Julia Bandin / Hernán Caraballo', 'Julia Bandin / Solange Mieres', 'Hernán Caraballo / Solange Mieres', 'Julia Bandin / Hernán Caraballo / Solange Mieres'];

    const { value: datos } = await Swal.fire({
        title: '📥 Importar Curso (Excel)',
        width: '620px',
        allowOutsideClick: false,
        showCancelButton: true,
        confirmButtonText: 'Leer archivo →',
        html: `
        <div style="text-align:left; font-size:13px;">
            <p style="color:#7f8c8d; margin-bottom:10px;">Subí el Excel de resultados de estandarización (columnas OPERADOR, PUNTAJE, %, ESTADO, fechas y P1...Pn con el detalle de cada pregunta).</p>
            <label style="font-weight:bold;">Producto</label>
            <select id="imp-est-curso" class="swal2-select" style="width:100%; margin:4px 0 10px;">${cursoNombres.map(c => `<option value="${c.replace(/"/g, '&quot;')}">${c}</option>`).join('')}</select>
            <label style="font-weight:bold;">Tipo de capacitación</label>
            <select id="imp-est-tipo" class="swal2-select" style="width:100%; margin:4px 0 10px;">${Object.entries(tipoOpciones).map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select>
            <label style="font-weight:bold;">Entrenador/a</label>
            <select id="imp-est-entrenador" class="swal2-select" style="width:100%; margin:4px 0 10px;">${entrenadorOpciones.map(e => `<option value="${e}">${e}</option>`).join('')}</select>
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-bottom:10px;">
                <div><label style="font-weight:bold;">Fecha Inicio</label><input type="date" id="imp-est-desde" class="swal2-input" style="margin:4px 0 0; width:100%;"></div>
                <div><label style="font-weight:bold;">Fecha Fin</label><input type="date" id="imp-est-hasta" class="swal2-input" style="margin:4px 0 0; width:100%;"></div>
            </div>
            <label style="font-weight:bold;">🔗 Link de Verificación (opcional)</label>
            <input type="text" id="imp-est-link" class="swal2-input" placeholder="https://..." style="margin:4px 0 10px; width:100%;">
            <label style="font-weight:bold;">Archivo Excel</label>
            <input type="file" id="imp-est-file" accept=".xlsx,.xls" style="width:100%;">
        </div>`,
        preConfirm: () => {
            const curso = document.getElementById('imp-est-curso').value;
            const tipo = document.getElementById('imp-est-tipo').value;
            const entrenador = document.getElementById('imp-est-entrenador').value;
            const desde = document.getElementById('imp-est-desde').value;
            const hasta = document.getElementById('imp-est-hasta').value;
            const link = document.getElementById('imp-est-link').value;
            const archivo = document.getElementById('imp-est-file').files[0];
            if (!archivo) { Swal.showValidationMessage('Subí el archivo Excel.'); return false; }
            if (!desde) { Swal.showValidationMessage('Completá la Fecha Inicio.'); return false; }
            if (!fechaAnioOk(desde) || !fechaAnioOk(hasta)) { Swal.showValidationMessage('La fecha ingresada no es válida (revisá el año). Volvé a seleccionarla desde el calendario.'); return false; }
            return { curso, tipo, entrenador, desde, hasta, link, archivo };
        }
    });
    if (!datos) return;

    Swal.fire({ title: 'Leyendo archivo...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });

    let data;
    try {
        data = await new Promise((res, rej) => {
            const rd = new FileReader();
            rd.onload = e => res(e.target.result);
            rd.onerror = rej;
            rd.readAsArrayBuffer(datos.archivo);
        });
    } catch (e) {
        Swal.fire('Error', 'No se pudo leer el archivo.', 'error');
        return;
    }

    const wb = XLSX.read(data, { type: 'array', cellDates: false });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const filas = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null });
    if (filas.length < 2) { Swal.fire('Error', 'El archivo no tiene filas de datos.', 'error'); return; }

    const encabezado = filas[0].map(h => (h || '').toString().trim());
    const idxCol = (nombre) => encabezado.findIndex(h => h.toLowerCase() === nombre.toLowerCase());
    const colOperador = idxCol('OPERADOR');
    const colPorcentaje = idxCol('%');
    const colFechaFin = idxCol('FECHA FINALIZACIÓN');
    const colFechaIni = idxCol('FECHA INICIO');
    const colEstado = idxCol('ESTADO');
    if (colOperador === -1) { Swal.fire('Error', 'No encontré la columna OPERADOR en el Excel.', 'error'); return; }
    const colsPreguntas = [];
    encabezado.forEach((h, i) => { if (/^P\d+$/i.test(h)) colsPreguntas.push(i); });

    // Matching de nombres: el Excel viene "NOMBRE APELLIDO" y la Matriz suele estar "APELLIDO NOMBRE",
    // así que se compara palabra por palabra sin importar el orden (sin acentos, tolerando typos leves).
    const normalizar = (s) => (s || '').toString().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[^A-Z ]/g, ' ').replace(/\s+/g, ' ').trim();
    const palabras = (s) => normalizar(s).split(' ').filter(p => p.length > 2);
    const palabrasSimilares = (a, b) => {
        if (a === b) return true;
        if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
        // distancia de edición ≤ 1 (una letra de más, de menos o cambiada)
        let i = 0, j = 0, dif = 0;
        while (i < a.length && j < b.length) {
            if (a[i] === b[j]) { i++; j++; continue; }
            if (++dif > 1) return false;
            if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
        }
        return dif + (a.length - i) + (b.length - j) <= 1;
    };
    const opsBusqueda = operadores.map(op => ({ op, norm: normalizar(op.nombre), pals: palabras(op.nombre) }));
    const mapaOperadores = {};
    opsBusqueda.forEach(o => { mapaOperadores[o.norm] = o.op; });
    const buscarOperador = (nombreExcel) => {
        const exacto = mapaOperadores[normalizar(nombreExcel)];
        if (exacto) return { op: exacto, exacto: true };
        const pe = palabras(nombreExcel);
        if (!pe.length) return null;
        // El Excel viene "NOMBRE APELLIDO": la última palabra suele ser el apellido.
        const apellidoExcel = pe[pe.length - 1];
        let mejor = null, mejorClave = null, empate = false;
        opsBusqueda.forEach(o => {
            if (!o.pals.length) return;
            const score = pe.filter(w => o.pals.some(v => palabrasSimilares(w, v))).length;
            if (!score) return;
            // Desempate: 1) más palabras en común, 2) cubre todo el nombre de la Matriz, 3) coincide el apellido, 4) activo
            const clave = [
                score,
                score / o.pals.length,
                o.pals.some(v => palabrasSimilares(apellidoExcel, v)) ? 1 : 0,
                o.op.activo === false ? 0 : 1
            ];
            let cmp = 0;
            if (mejorClave) for (let k = 0; k < clave.length && !cmp; k++) cmp = clave[k] - mejorClave[k];
            if (!mejorClave || cmp > 0) { mejor = o; mejorClave = clave; empate = false; }
            else if (cmp === 0) empate = true;
        });
        const mejorScore = mejorClave ? mejorClave[0] : 0;
        // Se exigen al menos 2 palabras en común (nombre + apellido), o todas si alguno tiene una sola palabra.
        const minimo = Math.min(2, pe.length, mejor ? mejor.pals.length : 2);
        if (!mejor || mejorScore < minimo || empate) return null;
        return { op: mejor.op, exacto: false };
    };

    const codigoReal = Object.keys(mapaCodigos).find(k => mapaCodigos[k] === datos.curso && k.startsWith(datos.tipo)) || '';
    const sid = Date.now().toString();
    const fechaHoy = new Date().toISOString().split('T')[0];

    const normalizarFecha = (v) => {
        if (!v) return '';
        let s = String(v);
        let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
        if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
        return s;
    };

    let encontrados = [];
    let noEncontrados = [];
    let aproximados = [];
    let sinCoincidencia = [];

    for (let i = 1; i < filas.length; i++) {
        const fila = filas[i];
        if (!fila || !fila[colOperador]) continue;
        const nombreExcel = fila[colOperador].toString().trim();
        const res = buscarOperador(nombreExcel);
        const op = res ? res.op : null;
        if (res && !res.exacto) aproximados.push(`${nombreExcel} → ${op.nombre}`);

        let porcentajeRaw = colPorcentaje !== -1 ? fila[colPorcentaje] : null;
        let porcentajeNum = (porcentajeRaw !== null && porcentajeRaw !== undefined) ? parseInt(String(porcentajeRaw).replace('%', '').trim(), 10) : NaN;
        let fechaFinRaw = colFechaFin !== -1 ? fila[colFechaFin] : null;
        let tieneFechaFin = fechaFinRaw && String(fechaFinRaw).toLowerCase().trim() !== 'sin registro';
        // El ESTADO manda: APROBADO / DESAPROBADO = terminó el curso (aunque la fecha de fin diga "Sin registro");
        // PENDIENTE = no terminó. Si no hay columna ESTADO, se usa la fecha de finalización.
        let estadoExcel = colEstado !== -1 ? String(fila[colEstado] || '').toUpperCase().trim() : '';
        let terminado = estadoExcel ? /^(APROBADO|DESAPROBADO)/.test(estadoExcel) : tieneFechaFin;
        let completado = !isNaN(porcentajeNum) && terminado;

        let incorrectas = [];
        colsPreguntas.forEach((c) => {
            let valor = fila[c];
            if (valor && /^INCORRECTA/i.test(String(valor).trim())) {
                let detalle = String(valor).trim().replace(/^INCORRECTA\s*\(?/i, '').replace(/\)\s*$/, '').trim();
                incorrectas.push(`${encabezado[c]}. ${detalle}`);
            }
        });

        const registroFila = {
            op,
            nombreExcel,
            fecha: normalizarFecha(tieneFechaFin ? fechaFinRaw : (fila[colFechaIni] || datos.hasta || datos.desde || fechaHoy)),
            porcentaje: completado ? String(porcentajeNum) : 'N/A',
            observacion: incorrectas.join('\n'),
            completado
        };
        if (op) encontrados.push(registroFila);
        else { noEncontrados.push(nombreExcel); sinCoincidencia.push(registroFila); }
    }

    if (encontrados.length === 0 && sinCoincidencia.length === 0) {
        Swal.fire('Sin coincidencias', 'No encontré ningún operador del Excel en el sistema. Revisá que los nombres coincidan con la Matriz.', 'warning');
        return;
    }

    const escHtml = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const nombresOrdenados = operadores.filter(o => o.activo !== false).map(o => o.nombre).sort((a, b) => a.localeCompare(b));
    const sugeridosPara = (nombreExcel) => {
        const pe = palabras(nombreExcel);
        return opsBusqueda
            .filter(o => o.op.activo !== false && pe.some(w => o.pals.some(v => palabrasSimilares(w, v))))
            .map(o => o.op.nombre).sort((a, b) => a.localeCompare(b)).slice(0, 15);
    };

    let htmlPrev = `<div style="text-align:left; font-size:12px; max-height:380px; overflow-y:auto;">
        <p><b>${encontrados.length}</b> operadores encontrados, <b>${noEncontrados.length}</b> no encontrados.</p>
        ${sinCoincidencia.length > 0 ? `<div style="background:#fdecea; border:1px solid #f5c6cb; border-radius:5px; padding:8px; margin:6px 0;">
            <p style="color:#c0392b; margin:0 0 6px;"><b>No encontrados:</b> si es alguien de la Matriz con otro nombre, elegilo en la lista; si no, dejalo en "No cargar".</p>
            ${sinCoincidencia.map((c, i) => `<div style="display:flex; align-items:center; gap:6px; margin-bottom:4px;">
                <span style="flex:1; font-weight:bold;">${escHtml(c.nombreExcel)}</span>
                <select id="imp-asig-${i}" style="flex:1.3; padding:3px; font-size:12px;">
                    <option value="">— No cargar —</option>
                    ${sugeridosPara(c.nombreExcel).length ? `<optgroup label="Sugeridos (mismo apellido o nombre)">${sugeridosPara(c.nombreExcel).map(n => `<option value="${escHtml(n)}">${escHtml(n)}</option>`).join('')}</optgroup>` : ''}
                    <optgroup label="Todos los operadores">${nombresOrdenados.map(n => `<option value="${escHtml(n)}">${escHtml(n)}</option>`).join('')}</optgroup>
                </select></div>`).join('')}
        </div>` : ''}
        ${aproximados.length > 0 ? `<details style="margin-top:6px;"><summary style="cursor:pointer; color:#2c3e50;"><b>${aproximados.length}</b> encontrados con el nombre en otro orden o con diferencias leves (revisalos)</summary><div style="color:#555; margin-top:4px;">${aproximados.join('<br>')}</div></details>` : ''}
    </div>`;

    const { isConfirmed, value: asignados } = await Swal.fire({
        title: `Importar: ${datos.curso}`,
        html: htmlPrev,
        width: '650px',
        showCancelButton: true,
        confirmButtonText: `✅ Cargar ${encontrados.length} operadores${sinCoincidencia.length ? " + los que asignes" : ""}`,
        allowOutsideClick: false,
        preConfirm: () => sinCoincidencia.map((c, i) => {
            const sel = document.getElementById(`imp-asig-${i}`);
            return sel ? sel.value : '';
        })
    });
    if (!isConfirmed) return;
    (asignados || []).forEach((nombreOp, i) => {
        if (!nombreOp) return;
        const op = operadores.find(o => o.nombre === nombreOp);
        if (!op) return;
        encontrados.push({ ...sinCoincidencia[i], op });
        noEncontrados = noEncontrados.filter(n => n !== sinCoincidencia[i].nombreExcel);
    });
    if (encontrados.length === 0) return;

    encontrados.forEach(c => {
        upsertHistorial(c.op, datos.curso, {
            tipo: datos.tipo,
            codigo: codigoReal,
            fecha: c.fecha,
            porcentaje: c.porcentaje,
            observacion: c.observacion,
            linkVerificacion: datos.link || ''
        }, sid);
    });

    sesiones.push({
        id: sid, tipo: datos.tipo, entrenador: datos.entrenador, cursos: [datos.curso],
        fechaInicio: datos.desde, fechaFin: datos.hasta || datos.desde, horaInicio: '', horaFin: '',
        linkVerificacion: datos.link || '', linkKahoot: '', linkEncuesta: '',
        convocados: encontrados.map(c => ({ nombre: c.op.nombre, estado: c.completado ? 'capacitado' : 'pendiente' })),
        activa: false, estadoReq: 'Finalizado',
        comentarios: `Importado desde Excel de curso (${encontrados.length} operadores).`
    });

    registrarAccion(`Importó curso de ${datos.curso}: ${encontrados.length} operadores`);
    guardarDatos();
    crearTabla(); renderizarSesiones(); renderizarActividades(); actualizarDashboard();

    Swal.fire({
        icon: 'success',
        title: '¡Importado!',
        html: `Se cargaron <b>${encontrados.length}</b> operadores en la Matriz (con nota y respuestas incorrectas) y se creó el requerimiento archivado en Agenda Diaria.${noEncontrados.length > 0 ? `<br><br><span style="color:#e74c3c;">${noEncontrados.length} no encontrados: ${noEncontrados.join(', ')}</span>` : ''}`
    });
}

/* ================== 📋 IMPORTAR DESDE EXCEL RE/CONTROL ================== */
async function importarDesdeExcelRE() {
    if (typeof XLSX === 'undefined') {
        Swal.fire('Error', 'Librería Excel no cargada. Recargá la página.', 'error');
        return;
    }
    const { value: archivo } = await Swal.fire({
        title: '📋 Importar desde Excel RE/Control',
        html: `<p style="font-size:13px;color:#666;margin-bottom:12px;">Subí el archivo <strong>RE_Control_de_Asistentes_y_Resultados...</strong></p>
               <input type="file" id="excel-re-input" accept=".xlsx,.xls" style="width:100%;">`,
        showCancelButton: true, confirmButtonText: 'Leer →', allowOutsideClick: false,
        preConfirm: () => {
            const f = document.getElementById('excel-re-input').files[0];
            if (!f) { Swal.showValidationMessage('Seleccioná un archivo'); return false; }
            return f;
        }
    });
    if (!archivo) return;

    Swal.fire({ title: 'Leyendo archivo...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });

    const data = await new Promise((res, rej) => {
        const rd = new FileReader();
        rd.onload = e => res(e.target.result);
        rd.onerror = rej;
        rd.readAsArrayBuffer(archivo);
    });

    const wb = XLSX.read(data, { type: 'array', cellDates: true });
    const nombreHoja = wb.SheetNames.find(n => n.toLowerCase().includes('control')) || wb.SheetNames[0];
    const ws = wb.Sheets[nombreHoja];
    if (!ws) { Swal.fire('Error', `No encontré la hoja de control. Hojas: ${wb.SheetNames.join(', ')}`, 'error'); return; }

    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null });

    // Buscar en TODAS las columnas
    const buscarFila = (keyword) => {
        for (let i = 0; i < rows.length; i++) {
            const row = rows[i]; if (!row) continue;
            for (let c = 0; c < row.length; c++) {
                const cel = row[c];
                if (cel && String(cel).toLowerCase().includes(keyword.toLowerCase())) return row;
            }
        }
        return null;
    };
    const valorDeFila = (keyword) => {
        const row = buscarFila(keyword);
        if (!row) return '';
        let keyCol = -1;
        for (let c = 0; c < row.length; c++) {
            if (row[c] && String(row[c]).toLowerCase().includes(keyword.toLowerCase())) { keyCol = c; break; }
        }
        for (let c = keyCol + 1; c < row.length; c++) {
            if (row[c] !== null && row[c] !== undefined) {
                const v = row[c];
                if (v instanceof Date) return v.toLocaleDateString('es-AR');
                const s = String(v).trim();
                if (s && s !== '0') return s;
            }
        }
        return '';
    };

    const tipoTexto    = valorDeFila('Requerimiento');
    const tema         = valorDeFila('Tema');
    const motivo       = valorDeFila('Motivo');
    const capacitadora = valorDeFila('Capacitadora');
    const fechaInicio  = valorDeFila('Fecha de inicio');
    const fechaCierre  = valorDeFila('Fecha de cierre');
    const linkVerif    = valorDeFila('Link de Verificaci');
    const linkEncuesta = valorDeFila('Link de Encuesta');

    const norm = s => s ? s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim() : '';
    const tipoMap = {
        'entrenamiento inicial':'EI','entrenamiento eventual masivo':'CE',
        'entrenamiento':'CE','reentrenamiento':'CR','re-entrenamiento':'CR',
        'verificacion de conocimientos anual':'VA','verificacion':'VA','verificacion anual':'VA'
    };
    let tipoCE = tipoMap[norm(tipoTexto)] || 'CE';
    if (norm(motivo).includes('requerimiento del sector') && tipoCE === 'VA') tipoCE = 'VRS';

    // Encontrar fila "Participantes" en cualquier columna
    let filaHeader = -1, colNombre = 1;
    for (let i = 0; i < rows.length; i++) {
        const row = rows[i]; if (!row) continue;
        for (let c = 0; c < row.length; c++) {
            const cel = row[c];
            if (cel && String(cel).trim().toLowerCase() === 'participantes') {
                filaHeader = i; colNombre = c; break;
            }
        }
        if (filaHeader !== -1) break;
    }
    if (filaHeader === -1) {
        Swal.fire('Error', 'No encontré la columna "Participantes" en el archivo.', 'error'); return;
    }

    // Mapear columnas de fecha y score desde el encabezado
    const headerRow = rows[filaHeader];
    let colFechaCE = -1, colScoreCE = -1, colFechaCR = -1, colScoreCR = -1;
    headerRow.forEach((h, i) => {
        if (!h) return;
        const hn = norm(String(h));
        if (colFechaCE === -1 && hn.includes('fecha de realizaci')) colFechaCE = i;
        if (colScoreCE === -1 && hn === 'resultado') colScoreCE = i;
        if (colFechaCR === -1 && colScoreCE !== -1 && hn.includes('fecha') && i > colScoreCE) colFechaCR = i;
        if (colScoreCR === -1 && colScoreCE !== -1 && hn.includes('resultado') && i > colScoreCE) colScoreCR = i;
    });

    const normN = s => s ? s.replace(/\xa0/g,' ').replace(/\s+/g,' ').trim().toUpperCase() : '';
    const fmtDate = v => {
        if (!v) return null;
        if (v instanceof Date) {
            const d = String(v.getDate()).padStart(2,'0');
            const m = String(v.getMonth()+1).padStart(2,'0');
            return `${d}/${m}/${v.getFullYear()}`;
        }
        const s = String(v).trim();
        const match = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (match) return `${match[3]}/${match[2]}/${match[1]}`;
        // Normalizar DD/M/YYYY → DD/MM/YYYY
        const match2 = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
        if (match2) return `${match2[1].padStart(2,'0')}/${match2[2].padStart(2,'0')}/${match2[3]}`;
        return s.split(' ')[0] || null;
    };

    const registros = [];
    for (let i = filaHeader + 1; i < rows.length; i++) {
        const row = rows[i];
        if (!row || !row[colNombre]) continue;
        const nombre = normN(String(row[colNombre]));
        if (!nombre || nombre.length < 3 || nombre === 'PARTICIPANTES') continue;
        const fechaCE = fmtDate(colFechaCE >= 0 ? row[colFechaCE] : null) || fechaCierre;
        const scoreCE = (colScoreCE >= 0) ? normScore(row[colScoreCE]) : null;
        const fechaCR = fmtDate(colFechaCR >= 0 ? row[colFechaCR] : null);
        const scoreCR = (colScoreCR >= 0) ? normScore(row[colScoreCR]) : null;
        registros.push({ nombre, fechaCE, scoreCE, fechaCR, scoreCR });
    }

    // Detectar productos (puede haber varios separados por " - ")
    const simPal = (a, b) => {
        if (a===b) return true;
        if (a.length <= 4 || b.length <= 4) return false; // palabras cortas: solo match exacto
        if (Math.abs(a.length-b.length)>2) return false;
        let m=0; for(let i=0;i<Math.min(a.length,b.length);i++) if(a[i]===b[i]) m++;
        return m/Math.max(a.length,b.length)>=0.80;
    };
    const calcMS = (a, b) => {
        const pa=norm(a).split(' ').filter(p=>p.length>2);
        const pb=norm(b).split(' ').filter(p=>p.length>2);
        return pa.filter(w=>pb.some(v=>simPal(w,v))).length;
    };
    const productosUnicos = [...new Set(Object.values(mapaCodigos))].sort();
    const temasDelExcel = tema.split(/\s*-\s*/).map(t=>t.trim()).filter(t=>t.length>2);
    const productosDetectados = temasDelExcel.map(t => {
        let mejor='', score=0;
        productosUnicos.forEach(p=>{const s=calcMS(t,p);if(s>score){score=s;mejor=p;}});
        return { temaOriginal: t, productoGIC: score>=1?mejor:'', score };
    });

    Swal.close();

    const opcionesProd = Object.fromEntries(productosUnicos.map(p => [p, p]));
    const esMultiple = temasDelExcel.length > 1;
    let productosFinal = [];

    if (esMultiple) {
        const checkboxes = productosDetectados.map((pd, i) => `
            <div style="margin-bottom:8px; padding:6px; background:#f7f9fc; border-radius:5px; border:1px solid #dde5ee;">
                <label style="font-weight:bold; font-size:12px;">Tema ${i+1}: "${pd.temaOriginal}"</label><br>
                <select id="prod-sel-${i}" style="width:100%; margin-top:4px; font-size:12px; padding:3px;">
                    ${productosUnicos.map(p=>`<option value="${p}" ${p===pd.productoGIC?'selected':''}>${p}</option>`).join('')}
                </select>
                <label style="font-size:11px; margin-top:3px; display:block;">
                    <input type="checkbox" id="prod-chk-${i}" checked> Incluir este producto
                </label>
            </div>`).join('');

        const { value: confMulti } = await Swal.fire({
            title: `${temasDelExcel.length} productos detectados`,
            html: `<p style="font-size:12px;color:#666;margin-bottom:8px;">Verificá y confirmá cada producto:</p>${checkboxes}`,
            width: '650px', showCancelButton: true, confirmButtonText: 'Siguiente →', allowOutsideClick: false,
            preConfirm: () => {
                const result = [];
                productosDetectados.forEach((_, i) => {
                    const chk = document.getElementById(`prod-chk-${i}`);
                    const sel = document.getElementById(`prod-sel-${i}`);
                    if (chk && chk.checked && sel) result.push(sel.value);
                });
                if (!result.length) { Swal.showValidationMessage('Seleccioná al menos un producto'); return false; }
                return result;
            }
        });
        if (!confMulti) return;
        productosFinal = confMulti;
    } else {
        const { value: prodConfirmado } = await Swal.fire({
            title: 'Confirmar producto',
            html: `<p style="font-size:13px;color:#666;margin-bottom:8px;">
                     Tema en Excel: <strong>"${tema||'No detectado'}"</strong><br>
                     Operadores leídos: <strong>${registros.length}</strong><br>
                     Seleccioná el producto del GIC:
                   </p>`,
            input: 'select', inputOptions: opcionesProd, inputValue: productosDetectados[0]?.productoGIC||productosUnicos[0],
            showCancelButton: true, confirmButtonText: 'Siguiente →', allowOutsideClick: false
        });
        if (!prodConfirmado) return;
        productosFinal = [prodConfirmado];
    }
    const mejorProd = productosFinal[0];

    const tipoOpciones = {'CE':'CE — Entrenamiento','CR':'CR — Re-entrenamiento','VA':'VA — Verificación Anual','VRS':'VRS — Verif. Requerimiento Sector','EI':'EI — Entrenamiento Inicial'};
    const { value: tipoConfirmado } = await Swal.fire({
        title: 'Confirmar tipo',
        html: `<p style="font-size:13px;color:#666;margin-bottom:8px;">Tipo detectado: <strong>${tipoTexto||'No detectado'}</strong></p>`,
        input: 'select', inputOptions: tipoOpciones, inputValue: tipoCE,
        showCancelButton: true, confirmButtonText: 'Siguiente →', allowOutsideClick: false
    });
    if (!tipoConfirmado) return;
    tipoCE = tipoConfirmado;

    // Cruzar con GIC
    const calcOp = (a,b) => { const pa=norm(a).split(' ').filter(p=>p.length>2); const pb=norm(b).split(' ').filter(p=>p.length>2); return pa.filter(w=>pb.some(v=>simPal(w,v))).length; };
    const cruces = registros.map(reg => {
        let mejorOp=null, ms=0;
        operadores.forEach(o=>{const s=calcOp(reg.nombre,o.nombre);if(s>ms){ms=s;mejorOp=o;}});
        const palabrasLargas = norm(reg.nombre).split(' ').filter(p=>p.length>3);
        const match1 = ms>=1 && palabrasLargas.some(w=>norm(mejorOp?.nombre||'').includes(w));
        return {...reg, op:(ms>=2||match1)?mejorOp:null, mejorMatch:mejorOp, mejorScore:ms};
    });
    const encontrados = cruces.filter(c=>c.op);
    const noEncontrados = cruces.filter(c=>!c.op);

    // #3 — chequeo de duplicados (mismo tipo + fecha + porcentaje ya en el historial)
    let regsParaChequear = [];
    productosFinal.forEach(prod => {
        encontrados.forEach(c => {
            regsParaChequear.push({ nombreOp: c.op.nombre, curso: prod, tipo: tipoCE, fecha: c.fechaCE || fechaCierre, porcentaje: c.scoreCE });
        });
    });
    const dupsRE = detectarDuplicados(regsParaChequear);
    const htmlDupsRE = dupsRE.length ? `<div style="background:#fff3cd;border:1px solid #ffc107;border-radius:5px;padding:8px;margin-bottom:8px;font-size:11px;color:#856404;"><strong>⚠️ ${dupsRE.length} posible(s) duplicado(s)</strong> (ya existe un registro igual):<br>${dupsRE.slice(0,10).join('<br>')}${dupsRE.length>10?`<br>…y ${dupsRE.length-10} más`:''}</div>` : '';

    const htmlPrev = `<div style="font-size:12px;text-align:left;max-height:330px;overflow-y:auto;">
        <p><strong>📦 Producto:</strong> ${mejorProd} &nbsp;|&nbsp; <strong>🎓 Tipo:</strong> ${tipoCE}</p>
        ${htmlDupsRE}
        <p style="margin-bottom:8px;"><strong>✅ ${encontrados.length} encontrados</strong>${noEncontrados.length?` &nbsp;|&nbsp; ⚠️ ${noEncontrados.length} no encontrados`:''}</p>
        <table style="width:100%;border-collapse:collapse;">
          <tr style="background:#f0f0f0;font-weight:bold;"><td style="padding:3px 5px;">Excel</td><td style="padding:3px 5px;">GIC</td><td style="padding:3px 5px;">Fecha</td><td style="padding:3px 5px;">Score</td></tr>
          ${encontrados.map(c=>`<tr style="border-bottom:1px solid #eee;">
            <td style="padding:3px 5px;font-size:11px;">${c.nombre}</td>
            <td style="padding:3px 5px;font-size:11px;color:#27ae60;">${c.op.nombre}</td>
            <td style="padding:3px 5px;">${c.fechaCE||fechaCierre||'-'}</td>
            <td style="padding:3px 5px;font-weight:bold;">${c.scoreCE!==null?c.scoreCE+(parseInt(c.scoreCE)>100?' pts':'%'):'N/A'}</td>
          </tr>`).join('')}
          ${noEncontrados.map(c=>`<tr style="background:#fff5f5;">
            <td style="padding:3px 5px;font-size:11px;color:#e74c3c;">${c.nombre}</td>
            <td style="padding:3px 5px;font-size:11px;color:#888;">Mejor: ${c.mejorMatch?c.mejorMatch.nombre+' ('+c.mejorScore+')':'ninguno'}</td>
            <td colspan="2" style="padding:3px 5px;color:#e74c3c;font-size:11px;">No encontrado</td>
          </tr>`).join('')}
        </table></div>`;

    const { isConfirmed } = await Swal.fire({
        title:`Importar: ${mejorProd}`, html:htmlPrev, width:'680px',
        showCancelButton:true, confirmButtonText:`✅ Cargar ${encontrados.length} operadores`, allowOutsideClick:false
    });
    if (!isConfirmed) return;

    const fechaHoy = new Date().toISOString().split('T')[0];
    for (const prod of productosFinal) {
        const codCE = Object.keys(mapaCodigos).find(k=>mapaCodigos[k]===prod&&k.startsWith(tipoCE))||'';
        const codCR = Object.keys(mapaCodigos).find(k=>mapaCodigos[k]===prod&&k.startsWith('CR'))||'';
        for (const c of encontrados) {
            const op = c.op;
            if (!op.estados) op.estados = {};
            if (!op.estados[prod]) op.estados[prod] = {estado:'rojo',historial:[]};
            if (!op.estados[prod].historial) op.estados[prod].historial = [];
            op.estados[prod].estado = 'verde';
            op.estados[prod].historial.push({
                tipo:tipoCE, codigo:codCE,
                fecha:c.fechaCE||fechaCierre||fechaHoy,
                porcentaje:c.scoreCE!==null?String(c.scoreCE):'N/A',
                linkVerificacion:(linkVerif&&linkVerif!=='N/A'?linkVerif:'') || (linkEncuesta&&linkEncuesta!=='N/A'?linkEncuesta:'')||''
            });
            if (c.fechaCR && codCR) {
                op.estados[prod].historial.push({tipo:'CR',codigo:codCR,fecha:c.fechaCR,porcentaje:c.scoreCR!==null?String(c.scoreCR):'N/A',linkVerificacion:''});
            }
        }
    }
    const sid=Date.now().toString();
    sesiones.push({id:sid,tipo:tipoCE,entrenador:capacitadora||usuarioActual,cursos:productosFinal,
        fechaInicio:fechaInicio||fechaHoy,fechaFin:fechaCierre||fechaHoy,horaInicio:'',horaFin:'',
        linkVerificacion:linkVerif&&linkVerif!=='N/A'?linkVerif:'',linkKahoot:'',
        linkEncuesta:linkEncuesta&&linkEncuesta!=='N/A'?linkEncuesta:'',
        convocados:encontrados.map(c=>({nombre:c.op.nombre,asistencia:'Pres'})),activa:false,estadoReq:'Finalizado'
    });
    actividades.push({id:'ACT-'+sid,idSesionVinculada:sid,titulo:`🎓 ${tipoCE} - ${productosFinal.join(' + ')}`,tipo:'Capacitación',
        entrenador:capacitadora||usuarioActual,estado:'Finalizado',fecha:fechaInicio||fechaHoy,fechaHasta:fechaCierre||fechaHoy,hora:''
    });
    await guardarDatos();
    registrarAccion(`Importó ${encontrados.length} registros desde Excel RE para ${productosFinal.join('+')} (${tipoCE})`);
    await Swal.fire({icon:'success',title:'✅ Importación completa',
        html:`<strong>${encontrados.length} operadores</strong> cargados en ${productosFinal.length} producto(s).${noEncontrados.length?`<br><small style="color:#e74c3c">⚠️ ${noEncontrados.length} no encontrados</small>`:''}`,
        timer:4000});
    renderizarTabla(); actualizarDashboard();
}

/* ================== 🗑️ BORRAR CARGA MASIVA ================== */
async function borrarCargaMasiva() {
    const productosUnicos = [...new Set(Object.values(mapaCodigos))].sort();
    const opcionesProd = Object.fromEntries(productosUnicos.map(p => [p, p]));
    const { value: prodElegido } = await Swal.fire({
        title: '🗑️ Borrar carga masiva',
        text: 'Seleccioná el producto del que querés eliminar registros:',
        input: 'select', inputOptions: opcionesProd,
        showCancelButton: true, confirmButtonText: 'Siguiente →', confirmButtonColor: '#c0392b', allowOutsideClick: false
    });
    if (!prodElegido) return;

    const { value: tipoElegido } = await Swal.fire({
        title: `Tipo a eliminar — ${prodElegido}`,
        input: 'select',
        inputOptions: {'TODOS':'⚠️ Todos los tipos','CE':'CE — Entrenamiento','CR':'CR — Re-entrenamiento','VA':'VA — Verificación Anual','VRS':'VRS — Verif. Requerimiento Sector','EI':'EI — Entrenamiento Inicial'},
        showCancelButton: true, confirmButtonText: 'Siguiente →', confirmButtonColor: '#c0392b', allowOutsideClick: false
    });
    if (!tipoElegido) return;

    const { value: fechaFiltro } = await Swal.fire({
        title: 'Filtrar por fecha (opcional)',
        text: 'Dejá vacío para eliminar todos los registros del tipo seleccionado:',
        input: 'text', inputPlaceholder: 'DD/MM/AAAA — opcional',
        showCancelButton: true, confirmButtonText: 'Ver afectados →', confirmButtonColor: '#c0392b', allowOutsideClick: false
    });
    if (fechaFiltro === undefined) return;

    const afectados = [];
    operadores.forEach(op => {
        if (!op.estados || !op.estados[prodElegido]) return;
        const hist = op.estados[prodElegido].historial || [];
        const cnt = hist.filter(e => {
            const matchTipo = tipoElegido === 'TODOS' || e.tipo === tipoElegido;
            const matchFecha = !fechaFiltro || (e.fecha && e.fecha.includes(fechaFiltro.trim()));
            return matchTipo && matchFecha;
        }).length;
        if (cnt > 0) afectados.push({ op, cantidad: cnt });
    });

    if (afectados.length === 0) { Swal.fire('Sin resultados', 'No se encontraron registros con ese criterio.', 'info'); return; }

    const { isConfirmed } = await Swal.fire({
        title: `Borrar: ${prodElegido} — ${tipoElegido}${fechaFiltro?' — '+fechaFiltro:''}`,
        html: `<div style="font-size:12px;text-align:left;max-height:280px;overflow-y:auto;">
            <p style="color:#c0392b;font-weight:bold;">⚠️ Se van a eliminar registros de <strong>${afectados.length} operadores</strong></p>
            <table style="width:100%;border-collapse:collapse;">
              <tr style="background:#f0f0f0;font-weight:bold;"><td style="padding:3px 6px;">Operador</td><td style="padding:3px 6px;">Registros</td></tr>
              ${afectados.map(a=>`<tr style="border-bottom:1px solid #eee;"><td style="padding:3px 6px;">${a.op.nombre}</td><td style="padding:3px 6px;color:#c0392b;font-weight:bold;">${a.cantidad}</td></tr>`).join('')}
            </table></div>`,
        icon: 'warning', showCancelButton: true,
        confirmButtonText: `🗑️ Eliminar ${afectados.reduce((t,a)=>t+a.cantidad,0)} registros`,
        confirmButtonColor: '#c0392b', allowOutsideClick: false
    });
    if (!isConfirmed) return;

    let totalBorrados = 0;
    operadores.forEach(op => {
        if (!op.estados || !op.estados[prodElegido]) return;
        const histAntes = op.estados[prodElegido].historial || [];
        const histDespues = histAntes.filter(e => {
            const matchTipo = tipoElegido === 'TODOS' || e.tipo === tipoElegido;
            const matchFecha = !fechaFiltro || (e.fecha && e.fecha.includes(fechaFiltro.trim()));
            return !(matchTipo && matchFecha);
        });
        totalBorrados += histAntes.length - histDespues.length;
        op.estados[prodElegido].historial = histDespues;
        if (histDespues.length === 0) op.estados[prodElegido].estado = 'rojo';
    });

    await guardarDatos();
    registrarAccion(`Borró masivamente ${totalBorrados} registros de ${prodElegido} (${tipoElegido}${fechaFiltro?', fecha: '+fechaFiltro:''})`);
    await Swal.fire({icon:'success',title:'✅ Borrado completo',text:`Se eliminaron ${totalBorrados} registros de ${afectados.length} operadores.`,timer:3000,showConfirmButton:false});
    renderizarTabla(); actualizarDashboard();
}

/* ================== 📁 CARPETA DE EVALUACIONES ================== */
function generarRutaOperador(nombre) {
    const toTitle = s => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
    const partes = nombre.trim().split(/\s+/);
    const apellido = toTitle(partes[0]);
    const nombreResto = partes.slice(1).map(toTitle).join(' ');
    const carpeta = apellido + (nombreResto ? ', ' + nombreResto : '');
    return `\\\\central\\GDS\\Proyectos Tecnologicos\\Call_Center\\Registros y Documentos\\08_Archivo de evaluaciones OP\\${carpeta}`;
}

async function abrirCarpetaOperador(nombre) {
    const toTitle = s => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
    const partes = nombre.trim().split(/\s+/);
    const ap = toTitle(partes[0]);
    const nom = partes.slice(1).map(toTitle).join(' ');
    const rutaDisplay = `\\\\central\\GDS\\Proyectos Tecnologicos\\Call_Center\\Registros y Documentos\\08_Archivo de evaluaciones OP\\${ap + (nom ? ', ' + nom : '')}`;

    const { isConfirmed } = await Swal.fire({
        title: `📁 Evaluaciones de ${nombre}`,
        html: `<p style="font-size:13px;color:#666;margin-bottom:8px;">Ruta de la carpeta en la red:</p>
               <div style="background:#f4f6f9;border:1px solid #ccc;border-radius:6px;padding:10px;font-family:monospace;font-size:11.5px;word-break:break-all;text-align:left;color:#2c3e50;user-select:all;">${rutaDisplay}</div>
               <p style="font-size:12px;color:#888;margin-top:8px;">Copiá la ruta y pegala en la barra de direcciones del Explorador de Windows.</p>`,
        showCancelButton: true, confirmButtonText: '📋 Copiar ruta', cancelButtonText: 'Cerrar',
        confirmButtonColor: '#2980b9', allowOutsideClick: true
    });
    if (isConfirmed) {
        const fallback = () => { const tmp=document.createElement('textarea'); tmp.value=rutaDisplay; document.body.appendChild(tmp); tmp.select(); document.execCommand('copy'); tmp.remove(); };
        try { await navigator.clipboard.writeText(rutaDisplay); } catch { fallback(); }
        showToast('✅ Ruta copiada — pegala en el Explorador (Ctrl+V en la barra de dirección)');
    }
}
