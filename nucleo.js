// =====================================================================
// Núcleo: conexión con Supabase, sesión, datos compartidos y navegación
// =====================================================================

const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const CLAVE_LOCAL_VIEJA = "orden.tareas";   // datos de la primera versión (sin nube)
const CLAVE_CACHE = "orden.cache2";         // copia para ver algo sin conexión

const $ = id => document.getElementById(id);

// Datos en memoria (lo que ve el usuario: lo propio + lo compartido)
let usuario = null;
let tareas = [];
let gastos = [];
let gastosFijos = [];
let presupuestos = [];
let perfiles = [];

let canal = null;
let temporizador = null;
let temporizadorToast = null;

// ====== Utilidades ======
function el(tag, clase, texto) {
  const e = document.createElement(tag);
  if (clase) e.className = clase;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

function pad(n) { return String(n).padStart(2, "0"); }
function aISO(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function hoyISO() { return aISO(new Date()); }
function deISO(iso) { const [a, m, d] = iso.split("-").map(Number); return new Date(a, m - 1, d); }
function formatearFecha(iso) { const [a, m, d] = iso.split("-"); return `${d}/${m}/${a}`; }
function ultimoDiaMes(a, m) { return new Date(a, m + 1, 0).getDate(); } // m: 0 a 11
function capitalizar(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
function nuevoId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

const formatoMonto = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" });
const formatoCorto = new Intl.NumberFormat("es-AR", { notation: "compact", maximumFractionDigits: 1 });
function monto(n) { return formatoMonto.format(n); }

// ¿Es algo personal mío? ¿O compartido?
function esMio(x) { return !x.compartida && x.userId === usuario.id; }
function enAmbito(x, ambito) { return ambito === "mias" ? esMio(x) : x.compartida; }

// Nombres de los usuarios
function nombrePorDefecto() {
  const base = (usuario && usuario.email ? usuario.email.split("@")[0] : "").replace(/[._-]+/g, " ").trim();
  return base ? capitalizar(base) : "Yo";
}
function nombreDe(uid) {
  const p = perfiles.find(x => x.id === uid);
  if (p && p.nombre) return p.nombre;
  if (usuario && uid === usuario.id) return nombrePorDefecto();
  return "la otra persona";
}

function mostrarEstado(texto) {
  const e = $("estado");
  e.textContent = texto || "";
  e.hidden = !texto;
}

function toast(texto) {
  const t = $("toast");
  t.textContent = texto;
  t.hidden = false;
  clearTimeout(temporizadorToast);
  temporizadorToast = setTimeout(() => { t.hidden = true; }, 4000);
}

// Ejecuta una operación de la base y avisa si falla
async function ejecutar(operacion, mensaje) {
  const { error } = await operacion;
  if (error) {
    console.error(error);
    alert(`${mensaje}. Revisa tu conexión e inténtalo de nuevo.`);
    await cargarTodo();
    return false;
  }
  return true;
}

// ====== Navegación entre secciones ======
const VISTAS = ["tareas", "gastos", "calendario", "ajustes"];

function cambiarVista(vista) {
  VISTAS.forEach(n => { $("sec-" + n).hidden = n !== vista; });
  document.querySelectorAll("#barra button").forEach(b =>
    b.classList.toggle("activo", b.dataset.vista === vista));
  window.scrollTo({ top: 0 });
}

document.querySelectorAll("#barra button").forEach(b =>
  b.addEventListener("click", () => cambiarVista(b.dataset.vista)));

// ====== Pantallas de sesión ======
const vistaLogin = $("vista-login");
const vistaApp = $("vista-app");
const formLogin = $("form-login");
const loginEmail = $("login-email");
const loginClave = $("login-clave");
const loginError = $("login-error");
const btnEntrar = $("btn-entrar");
const btnSalir = $("btn-salir");
const barra = $("barra");

function mostrarLogin() {
  vistaApp.hidden = true;
  vistaLogin.hidden = false;
  barra.hidden = true;
  $("resumen").textContent = "";
}

function mostrarApp() {
  vistaLogin.hidden = true;
  vistaApp.hidden = false;
  barra.hidden = false;
}

formLogin.addEventListener("submit", async e => {
  e.preventDefault();
  loginError.hidden = true;
  btnEntrar.disabled = true;
  btnEntrar.textContent = "Entrando...";
  const { data, error } = await db.auth.signInWithPassword({
    email: loginEmail.value.trim(),
    password: loginClave.value
  });
  btnEntrar.disabled = false;
  btnEntrar.textContent = "Entrar";
  if (error) {
    loginError.textContent = /invalid login/i.test(error.message)
      ? "Correo o contraseña incorrectos."
      : "No se pudo iniciar sesión. Revisa tu conexión e inténtalo de nuevo.";
    loginError.hidden = false;
    return;
  }
  loginClave.value = "";
  entrar(data.user);
});

btnSalir.addEventListener("click", async () => {
  if (!confirm("¿Cerrar sesión?")) return;
  await db.auth.signOut();
  salida();
});

function salida() {
  if (canal) { db.removeChannel(canal); canal = null; }
  olvidarGoogle();
  usuario = null;
  tareas = []; gastos = []; gastosFijos = []; presupuestos = []; perfiles = [];
  localStorage.removeItem(CLAVE_CACHE);
  cambiarVista("tareas");
  mostrarLogin();
}

async function entrar(user) {
  usuario = user;
  mostrarApp();
  prepararGoogle();

  // Mostrar enseguida lo último guardado, mientras llegan los datos nuevos
  try {
    const c = JSON.parse(localStorage.getItem(CLAVE_CACHE));
    if (c && c.usuario === user.id) {
      tareas = c.tareas || [];
      gastos = c.gastos || [];
      gastosFijos = c.gastosFijos || [];
      presupuestos = c.presupuestos || [];
      perfiles = c.perfiles || [];
    }
  } catch (e) { /* sin copia, no pasa nada */ }
  renderTodo();

  await cargarTodo();
  suscribirse();
  migrarLocales();
}

// ====== Leer datos ======
async function cargarTodo() {
  if (!usuario) return;
  const [t, g, f, p, pe] = await Promise.all([
    db.from("tareas").select("*").order("creada", { ascending: true }),
    db.from("gastos").select("*").order("fecha", { ascending: false }),
    db.from("gastos_fijos").select("*").order("creada", { ascending: true }),
    db.from("presupuestos").select("*"),
    db.from("perfiles").select("*")
  ]);
  if (!usuario) return; // se cerró la sesión mientras cargaba

  const fallos = [];
  if (t.error) fallos.push("tareas"); else tareas = t.data.map(deFilaTarea);
  if (g.error) fallos.push("gastos"); else gastos = g.data.map(deFilaGasto);
  if (f.error) fallos.push("gastos fijos"); else gastosFijos = f.data.map(deFilaFijo);
  if (p.error) fallos.push("presupuestos"); else presupuestos = p.data.map(deFilaPresupuesto);

  if (pe.error) {
    console.warn("Perfiles no disponibles:", pe.error.message);
  } else {
    perfiles = pe.data;
    if (!perfiles.some(x => x.id === usuario.id)) guardarPerfil({}); // primer ingreso: crear el perfil
    aplicarPerfil();
  }

  if (fallos.length) {
    console.error("Fallaron:", fallos, t.error || g.error || f.error || p.error);
    mostrarEstado("No se pudieron actualizar: " + fallos.join(", ") +
      ". Mostrando los últimos datos guardados (¿sin conexión?).");
  } else {
    mostrarEstado("");
  }

  localStorage.setItem(CLAVE_CACHE, JSON.stringify({ usuario: usuario.id, tareas, gastos, gastosFijos, presupuestos, perfiles }));
  renderTodo();
  revisarAvisos();
  if (!fallos.length) generarGastosFijos();
}

function programarRecarga() {
  clearTimeout(temporizador);
  temporizador = setTimeout(cargarTodo, 300);
}

// Cambios en vivo (por ejemplo, lo que cargue la otra persona en lo compartido)
function suscribirse() {
  if (canal) return;
  canal = db.channel("orden-cambios");
  ["tareas", "gastos", "gastos_fijos", "presupuestos", "perfiles"].forEach(tabla =>
    canal.on("postgres_changes", { event: "*", schema: "public", table: tabla }, programarRecarga));
  canal.subscribe();
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && usuario) cargarTodo();
});
window.addEventListener("online", () => { if (usuario) cargarTodo(); });

// ====== Dibujar todo ======
function renderTodo() {
  if (!usuario) return;
  renderTareas();
  renderGastos();
  renderCalendario();
  renderAjustes();
  renderResumen();
}

function renderResumen() {
  $("resumen").textContent = `Hola, ${nombreDe(usuario.id)} 👋`;
}
