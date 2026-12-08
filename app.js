// =====================================================================
// Orden - tareas conectadas a Supabase (inicio de sesión + nube)
// =====================================================================

const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const CLAVE_LOCAL_VIEJA = "orden.tareas";          // datos de la versión sin nube
const CLAVE_CACHE = "orden.cache";                 // copia para ver algo sin conexión

let usuario = null;      // usuario que inició sesión
let tareas = [];         // tareas visibles (propias + compartidas)
let ambito = "mias";     // "mias" | "compartidas"
let filtro = "pendientes";
let editandoId = null;
let canal = null;        // suscripción a cambios en vivo
let temporizador = null;

// ====== Elementos de la página ======
const $ = id => document.getElementById(id);
const vistaLogin = $("vista-login");
const vistaApp = $("vista-app");
const formLogin = $("form-login");
const loginEmail = $("login-email");
const loginClave = $("login-clave");
const loginError = $("login-error");
const btnEntrar = $("btn-entrar");
const btnSalir = $("btn-salir");
const estado = $("estado");

const form = $("form-tarea");
const inputTitulo = $("titulo");
const inputFecha = $("fecha");
const selPrioridad = $("prioridad");
const chkCompartida = $("compartida");
const btnGuardar = $("btn-guardar");
const btnCancelar = $("btn-cancelar");
const lista = $("lista");
const vacio = $("vacio");
const resumen = $("resumen");
const botonesFiltro = document.querySelectorAll("#filtros button");
const botonesAmbito = document.querySelectorAll("#ambitos button");

// ====== Utilidades ======
function hoyISO() {
  const d = new Date();
  const mes = String(d.getMonth() + 1).padStart(2, "0");
  const dia = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mes}-${dia}`;
}

function formatearFecha(iso) {
  const [a, m, d] = iso.split("-");
  return `${d}/${m}/${a}`;
}

function nuevoId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

const ORDEN_PRIORIDAD = { alta: 0, media: 1, baja: 2 };

// Fila de la base de datos <-> objeto de la app
function deFila(r) {
  return {
    id: r.id,
    userId: r.user_id,
    titulo: r.titulo,
    fecha: r.fecha || "",
    prioridad: r.prioridad,
    hecha: r.hecha,
    compartida: r.compartida,
    creada: r.creada
  };
}

function aFila(t) {
  return {
    id: t.id,
    titulo: t.titulo,
    fecha: t.fecha || null,
    prioridad: t.prioridad,
    hecha: t.hecha,
    compartida: t.compartida
  };
}

function mostrarEstado(texto) {
  estado.textContent = texto || "";
  estado.hidden = !texto;
}

// Ejecuta una operación de la base y avisa si falla
async function ejecutar(operacion, mensaje) {
  const { error } = await operacion;
  if (error) {
    console.error(error);
    alert(`${mensaje}. Revisá tu conexión e intentá de nuevo.`);
    await cargarTareas();
    return false;
  }
  return true;
}

// ====== Pantallas ======
function mostrarLogin() {
  vistaApp.hidden = true;
  vistaLogin.hidden = false;
  btnSalir.hidden = true;
  resumen.textContent = "";
}

function mostrarApp() {
  vistaLogin.hidden = true;
  vistaApp.hidden = false;
  btnSalir.hidden = false;
}

// ====== Inicio de sesión ======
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
      : "No se pudo iniciar sesión. Revisá tu conexión e intentá de nuevo.";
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
  usuario = null;
  tareas = [];
  editandoId = null;
  localStorage.removeItem(CLAVE_CACHE);
  mostrarLogin();
}

async function entrar(user) {
  usuario = user;
  mostrarApp();

  // Mostrar enseguida lo último que se guardó, mientras llegan los datos nuevos
  try {
    const cache = JSON.parse(localStorage.getItem(CLAVE_CACHE));
    if (cache && cache.usuario === user.id && Array.isArray(cache.tareas)) tareas = cache.tareas;
  } catch (e) { /* sin copia, no pasa nada */ }
  render();

  await cargarTareas();
  suscribirse();
  migrarLocales();
}

// ====== Leer datos ======
async function cargarTareas() {
  if (!usuario) return;
  const { data, error } = await db.from("tareas").select("*").order("creada", { ascending: true });
  if (error) {
    console.error(error);
    mostrarEstado("Sin conexión: mostrando los últimos datos guardados.");
    render();
    return;
  }
  mostrarEstado("");
  tareas = data.map(deFila);
  localStorage.setItem(CLAVE_CACHE, JSON.stringify({ usuario: usuario.id, tareas }));
  render();
}

// Cambios en vivo (por ejemplo, lo que cargue tu esposa en las compartidas)
function suscribirse() {
  if (canal) return;
  canal = db.channel("tareas-cambios")
    .on("postgres_changes", { event: "*", schema: "public", table: "tareas" }, () => {
      clearTimeout(temporizador);
      temporizador = setTimeout(cargarTareas, 300);
    })
    .subscribe();
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && usuario) cargarTareas();
});
window.addEventListener("online", () => { if (usuario) cargarTareas(); });

// ====== Dibujar la lista ======
function render() {
  if (!usuario) return;
  const hoy = hoyISO();
  const esMia = t => !t.compartida && t.userId === usuario.id;

  const delAmbito = tareas.filter(t => (ambito === "mias" ? esMia(t) : t.compartida));

  const visibles = delAmbito.filter(t => {
    if (filtro === "pendientes") return !t.hecha;
    if (filtro === "hechas") return t.hecha;
    return true;
  });

  // Orden: pendientes primero, luego por fecha (sin fecha al final) y prioridad
  visibles.sort((a, b) => {
    if (a.hecha !== b.hecha) return a.hecha ? 1 : -1;
    const fa = a.fecha || "9999-99-99";
    const fb = b.fecha || "9999-99-99";
    if (fa !== fb) return fa < fb ? -1 : 1;
    return ORDEN_PRIORIDAD[a.prioridad] - ORDEN_PRIORIDAD[b.prioridad];
  });

  lista.innerHTML = "";
  visibles.forEach(t => {
    const li = document.createElement("li");
    li.className = t.prioridad + (t.hecha ? " hecha" : "");
    const vencida = t.fecha && !t.hecha && t.fecha < hoy;
    if (vencida) li.classList.add("vencida");

    const check = document.createElement("input");
    check.type = "checkbox";
    check.checked = t.hecha;
    check.addEventListener("change", () => alternar(t.id));

    const cont = document.createElement("div");
    cont.className = "contenido";
    const titulo = document.createElement("div");
    titulo.className = "titulo";
    titulo.textContent = t.titulo; // textContent evita que se interprete HTML
    const meta = document.createElement("div");
    meta.className = "meta";
    const partes = [`Prioridad ${t.prioridad}`];
    if (t.fecha) partes.push((vencida ? "Vencida: " : "Para el ") + formatearFecha(t.fecha));
    if (t.compartida) partes.push(t.userId === usuario.id ? "La creaste vos" : "La creó la otra persona");
    meta.textContent = partes.join(" · ");
    cont.append(titulo, meta);

    const acciones = document.createElement("div");
    acciones.className = "acciones";
    const btnEditar = document.createElement("button");
    btnEditar.textContent = "✏️";
    btnEditar.title = "Editar";
    btnEditar.addEventListener("click", () => empezarEdicion(t.id));
    const btnBorrar = document.createElement("button");
    btnBorrar.textContent = "🗑️";
    btnBorrar.title = "Borrar";
    btnBorrar.addEventListener("click", () => borrar(t.id));
    acciones.append(btnEditar, btnBorrar);

    li.append(check, cont, acciones);
    lista.appendChild(li);
  });

  vacio.hidden = visibles.length > 0;

  const pendMias = tareas.filter(t => esMia(t) && !t.hecha).length;
  const pendComp = tareas.filter(t => t.compartida && !t.hecha).length;
  const vencidas = tareas.filter(t => !t.hecha && t.fecha && t.fecha < hoy && (t.compartida || esMia(t))).length;
  resumen.textContent =
    `${pendMias} tuya${pendMias === 1 ? "" : "s"} · ${pendComp} compartida${pendComp === 1 ? "" : "s"}` +
    (vencidas ? ` · ${vencidas} vencida${vencidas === 1 ? "" : "s"}` : "");

  botonesFiltro.forEach(b => b.classList.toggle("activo", b.dataset.filtro === filtro));
  botonesAmbito.forEach(b => b.classList.toggle("activo", b.dataset.ambito === ambito));
}

// ====== Acciones ======
async function alternar(id) {
  const t = tareas.find(x => x.id === id);
  if (!t) return;
  t.hecha = !t.hecha;
  render();
  await ejecutar(
    db.from("tareas").update({ hecha: t.hecha, actualizada: new Date().toISOString() }).eq("id", id),
    "No se pudo actualizar la tarea"
  );
  cargarTareas();
}

async function borrar(id) {
  const t = tareas.find(x => x.id === id);
  if (!t) return;
  if (!confirm(`¿Borrar la tarea "${t.titulo}"?`)) return;
  tareas = tareas.filter(x => x.id !== id);
  if (editandoId === id) terminarEdicion();
  render();
  await ejecutar(db.from("tareas").delete().eq("id", id), "No se pudo borrar la tarea");
  cargarTareas();
}

function empezarEdicion(id) {
  const t = tareas.find(x => x.id === id);
  if (!t) return;
  editandoId = id;
  inputTitulo.value = t.titulo;
  inputFecha.value = t.fecha || "";
  selPrioridad.value = t.prioridad;
  chkCompartida.checked = t.compartida;
  // Solo quien creó la tarea puede cambiarla de personal a compartida
  chkCompartida.disabled = t.userId !== usuario.id;
  btnGuardar.textContent = "Guardar cambios";
  btnCancelar.hidden = false;
  inputTitulo.focus();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function terminarEdicion() {
  editandoId = null;
  form.reset();
  selPrioridad.value = "media";
  chkCompartida.disabled = false;
  chkCompartida.checked = ambito === "compartidas";
  btnGuardar.textContent = "Agregar";
  btnCancelar.hidden = true;
}

form.addEventListener("submit", async e => {
  e.preventDefault();
  const titulo = inputTitulo.value.trim();
  if (!titulo) return;
  btnGuardar.disabled = true;

  if (editandoId) {
    const t = tareas.find(x => x.id === editandoId);
    const cambios = {
      titulo,
      fecha: inputFecha.value || null,
      prioridad: selPrioridad.value,
      actualizada: new Date().toISOString()
    };
    if (t.userId === usuario.id) cambios.compartida = chkCompartida.checked;
    Object.assign(t, { titulo, fecha: cambios.fecha || "", prioridad: cambios.prioridad });
    if ("compartida" in cambios) t.compartida = cambios.compartida;
    const id = editandoId;
    terminarEdicion();
    render();
    await ejecutar(db.from("tareas").update(cambios).eq("id", id), "No se pudo guardar el cambio");
  } else {
    const t = {
      id: nuevoId(),
      userId: usuario.id,
      titulo,
      fecha: inputFecha.value,
      prioridad: selPrioridad.value,
      hecha: false,
      compartida: chkCompartida.checked,
      creada: new Date().toISOString()
    };
    tareas.push(t);
    // Si se creó en el otro ámbito, mostrarlo
    ambito = t.compartida ? "compartidas" : "mias";
    terminarEdicion();
    render();
    await ejecutar(db.from("tareas").insert(aFila(t)), "No se pudo guardar la tarea");
  }
  btnGuardar.disabled = false;
  cargarTareas();
});

btnCancelar.addEventListener("click", () => { terminarEdicion(); });

botonesFiltro.forEach(b =>
  b.addEventListener("click", () => { filtro = b.dataset.filtro; render(); })
);

botonesAmbito.forEach(b =>
  b.addEventListener("click", () => {
    ambito = b.dataset.ambito;
    if (!editandoId) chkCompartida.checked = ambito === "compartidas";
    render();
  })
);

// ====== Copia de seguridad ======
const btnExportar = $("btn-exportar");
const btnImportar = $("btn-importar");
const archivoImportar = $("archivo-importar");

btnExportar.addEventListener("click", () => {
  const datos = {
    app: "orden",
    version: 2,
    exportado: new Date().toISOString(),
    tareas: tareas.map(t => ({ ...aFila(t), fecha: t.fecha || "", creada: t.creada }))
  };
  const blob = new Blob([JSON.stringify(datos, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `orden-respaldo-${hoyISO()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
});

btnImportar.addEventListener("click", () => archivoImportar.click());

// Valida y limpia una lista de tareas que viene de un archivo
function normalizar(entrantes) {
  return entrantes
    .filter(t => t && typeof t.id === "string" && typeof t.titulo === "string" && t.titulo.trim())
    .map(t => ({
      id: t.id,
      titulo: t.titulo.slice(0, 120),
      fecha: /^\d{4}-\d{2}-\d{2}$/.test(t.fecha || "") ? t.fecha : null,
      prioridad: ["alta", "media", "baja"].includes(t.prioridad) ? t.prioridad : "media",
      hecha: !!t.hecha,
      compartida: !!t.compartida
    }));
}

archivoImportar.addEventListener("change", async () => {
  const archivo = archivoImportar.files[0];
  archivoImportar.value = "";
  if (!archivo) return;
  try {
    const datos = JSON.parse(await archivo.text());
    const entrantes = Array.isArray(datos) ? datos : datos.tareas;
    if (!Array.isArray(entrantes)) throw new Error("formato");
    const filas = normalizar(entrantes);
    if (!filas.length) throw new Error("vacío");

    if (!confirm(`Se van a importar ${filas.length} tareas a tu cuenta. Si alguna ya existe, se reemplaza por la del archivo. ¿Continuar?`)) return;

    const ok = await ejecutar(db.from("tareas").upsert(filas), "No se pudieron importar las tareas");
    if (ok) {
      await cargarTareas();
      alert("Listo, las tareas se importaron.");
    }
  } catch (e) {
    alert("No se pudo leer el archivo. Asegurate de elegir un respaldo de Orden (.json).");
  }
});

// ====== Pasar a la nube las tareas guardadas antes en este dispositivo ======
async function migrarLocales() {
  const crudo = localStorage.getItem(CLAVE_LOCAL_VIEJA);
  if (!crudo) return;
  let locales;
  try { locales = JSON.parse(crudo); } catch (e) { return; }
  if (!Array.isArray(locales)) return;
  const filas = normalizar(locales);
  if (!filas.length) { localStorage.removeItem(CLAVE_LOCAL_VIEJA); return; }

  if (!confirm(`Encontré ${filas.length} tarea(s) guardadas solo en este dispositivo. ¿Querés subirlas a tu cuenta como tareas personales?`)) return;

  const ok = await ejecutar(db.from("tareas").upsert(filas), "No se pudieron subir las tareas");
  if (ok) {
    // Se conserva una copia por las dudas, con otro nombre
    localStorage.setItem(CLAVE_LOCAL_VIEJA + ".migrado", crudo);
    localStorage.removeItem(CLAVE_LOCAL_VIEJA);
    await cargarTareas();
  }
}

// ====== Inicio ======
async function iniciar() {
  const { data } = await db.auth.getSession();
  if (data.session) entrar(data.session.user);
  else mostrarLogin();

  db.auth.onAuthStateChange(evento => {
    // Si la sesión se cierra o vence, volver a la pantalla de ingreso
    if (evento === "SIGNED_OUT" && usuario) salida();
  });
}
iniciar();

// Registrar el service worker (necesario para instalarla como app).
// Solo funciona desde localhost o desde una dirección https.
if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
  navigator.serviceWorker.register("sw.js").catch(err => console.log("SW no registrado:", err));
}
