// =====================================================================
// Ajustes: nombre, tema de colores y modo claro / oscuro
// =====================================================================

// Colores lisos: [id, nombre, color]
// Degradados:    [id, nombre, color de inicio, color de fin, color de acento]
// (el acento se usa en textos, bordes y casillas; conviene que sea el más vivo de los dos)
const TEMAS_LISOS = [
  ["azul", "Azul", "#2563eb"],
  ["violeta", "Violeta", "#7c3aed"],
  ["rosa", "Rosa", "#db2777"],
  ["rojo", "Rojo", "#dc2626"],
  ["naranja", "Naranja", "#ea580c"],
  ["verde", "Verde", "#15803d"],
  ["turquesa", "Turquesa", "#0d9488"],
  ["grafito", "Grafito", "#475569"]
];
const TEMAS_DEGRADADOS = [
  ["atardecer", "Atardecer", "#f97316", "#db2777", "#ea580c"],
  ["oceano", "Océano", "#0284c7", "#4f46e5", "#2563eb"],
  ["aurora", "Aurora", "#059669", "#2563eb", "#0d9488"],
  ["uva", "Uva", "#7c3aed", "#db2777", "#9333ea"],
  ["fuego", "Fuego", "#dc2626", "#d97706", "#dc2626"],
  ["bosque", "Bosque", "#166534", "#65a30d", "#16a34a"],
  ["lavanda", "Lavanda", "#8b5cf6", "#2563eb", "#7c3aed"],
  ["menta", "Menta", "#0d9488", "#16a34a", "#0d9488"],
  ["coral", "Coral", "#e11d48", "#ea580c", "#e11d48"],
  ["medianoche", "Medianoche", "#1e3a8a", "#7c3aed", "#6d28d9"],
  ["cereza", "Cereza", "#be123c", "#7e22ce", "#be123c"],
  ["caribe", "Caribe", "#0891b2", "#0d9488", "#0891b2"]
];
const CLAVE_TEMA = "orden.tema";

// Oscurece un color (para el degradado de los temas lisos)
function oscurecer(hex, cuanto) {
  const n = parseInt(hex.slice(1), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.round(v * (1 - cuanto)));
  return "#" + c.map(v => v.toString(16).padStart(2, "0")).join("");
}

// Devuelve { acento, grad1, grad2 } de un tema
function coloresDe(tema) {
  const d = TEMAS_DEGRADADOS.find(x => x[0] === tema);
  if (d) return { acento: d[4], grad1: d[2], grad2: d[3] };
  const l = TEMAS_LISOS.find(x => x[0] === tema) || TEMAS_LISOS[0];
  return { acento: l[2], grad1: l[2], grad2: oscurecer(l[2], 0.3) };
}

let temaActual = { tema: "azul", modo: "auto" };
try {
  const t = JSON.parse(localStorage.getItem(CLAVE_TEMA));
  if (t) temaActual = { tema: t.tema || "azul", modo: t.modo || "auto" };
} catch (e) { /* sin tema guardado */ }

function aplicarTema(tema, modo) {
  temaActual = { tema, modo };
  const c = coloresDe(tema);
  const raiz = document.documentElement.style;
  raiz.setProperty("--acento", c.acento);
  raiz.setProperty("--grad-1", c.grad1);
  raiz.setProperty("--grad-2", c.grad2);
  document.documentElement.dataset.modo = modo;
  // La barra de la ventana no admite degradados: usa el color de inicio
  document.querySelector('meta[name="theme-color"]').setAttribute("content", c.grad1);
  localStorage.setItem(CLAVE_TEMA, JSON.stringify({ tema, modo, color: c.acento, grad1: c.grad1, grad2: c.grad2 }));
  marcarTemaUI();
}

// ====== Selector de colores y de modo ======
const contTemas = $("temas");
const contDegradados = $("temas-degradados");

function botonTema(id, nombre, fondo, contenedor) {
  const b = el("button", "tema");
  b.type = "button";
  b.dataset.tema = id;
  b.title = nombre;
  b.setAttribute("aria-label", "Tema " + nombre);
  b.style.background = fondo;
  b.addEventListener("click", () => {
    aplicarTema(id, temaActual.modo);
    guardarPerfil({ tema: id });
  });
  contenedor.append(b);
}

TEMAS_LISOS.forEach(([id, nombre, color]) => botonTema(id, nombre, color, contTemas));
TEMAS_DEGRADADOS.forEach(([id, nombre, c1, c2]) =>
  botonTema(id, nombre, `linear-gradient(135deg, ${c1}, ${c2})`, contDegradados));

const botonesModoTema = document.querySelectorAll("#modos button");
botonesModoTema.forEach(b => b.addEventListener("click", () => {
  aplicarTema(temaActual.tema, b.dataset.modo);
  guardarPerfil({ modo: b.dataset.modo });
}));

function marcarTemaUI() {
  document.querySelectorAll(".temas .tema").forEach(b => b.classList.toggle("activo", b.dataset.tema === temaActual.tema));
  botonesModoTema.forEach(b => b.classList.toggle("activo", b.dataset.modo === temaActual.modo));
  const actual = [...TEMAS_LISOS, ...TEMAS_DEGRADADOS].find(x => x[0] === temaActual.tema);
  const nombre = $("tema-nombre");
  if (nombre) nombre.textContent = actual ? actual[1] : "";
}

// ====== Perfil (se guarda en la nube: el tema te sigue en la PC y en el celu) ======
function miPerfil() { return usuario ? perfiles.find(p => p.id === usuario.id) : null; }

function aplicarPerfil() {
  const p = miPerfil();
  if (p && (p.tema !== temaActual.tema || p.modo !== temaActual.modo)) aplicarTema(p.tema || "azul", p.modo || "auto");
}

async function guardarPerfil(cambios) {
  if (!usuario) return false;
  let p = miPerfil();
  if (!p) {
    p = { id: usuario.id, nombre: nombrePorDefecto(), tema: temaActual.tema, modo: temaActual.modo };
    perfiles.push(p);
  }
  Object.assign(p, cambios);
  const { error } = await db.from("perfiles").upsert({
    id: p.id, nombre: p.nombre, tema: p.tema, modo: p.modo, actualizada: new Date().toISOString()
  });
  if (error) {
    console.error(error);
    toast("No se pudo guardar en tu perfil. Revisa tu conexión.");
    return false;
  }
  return true;
}

const formPerfil = $("form-perfil");
const inputNombre = $("perfil-nombre");

formPerfil.addEventListener("submit", async e => {
  e.preventDefault();
  const nombre = inputNombre.value.trim().slice(0, 40);
  if (!nombre) return;
  inputNombre.blur();
  if (await guardarPerfil({ nombre })) toast("Nombre guardado");
  renderTodo();
});

function renderAjustes() {
  if (!usuario) return;
  if (document.activeElement !== inputNombre) inputNombre.value = nombreDe(usuario.id);
  $("perfil-email").textContent = "Cuenta: " + (usuario.email || "");
  marcarTemaUI();
  renderGoogleUI();
  actualizarAvisosUI();
}

// Aplicar el tema guardado al abrir la app (incluye el color de la barra de la ventana)
aplicarTema(temaActual.tema, temaActual.modo);
