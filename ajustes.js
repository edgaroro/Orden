// =====================================================================
// Ajustes: nombre, tema de colores y modo claro / oscuro
// =====================================================================

const TEMAS = [
  ["azul", "Azul", "#2563eb"],
  ["violeta", "Violeta", "#7c3aed"],
  ["rosa", "Rosa", "#db2777"],
  ["rojo", "Rojo", "#dc2626"],
  ["naranja", "Naranja", "#ea580c"],
  ["verde", "Verde", "#15803d"],
  ["turquesa", "Turquesa", "#0d9488"],
  ["grafito", "Grafito", "#475569"]
];
const CLAVE_TEMA = "orden.tema";

let temaActual = { tema: "azul", modo: "auto" };
try {
  const t = JSON.parse(localStorage.getItem(CLAVE_TEMA));
  if (t) temaActual = { tema: t.tema || "azul", modo: t.modo || "auto" };
} catch (e) { /* sin tema guardado */ }

function colorDe(tema) { return (TEMAS.find(x => x[0] === tema) || TEMAS[0])[2]; }

function aplicarTema(tema, modo) {
  temaActual = { tema, modo };
  const color = colorDe(tema);
  document.documentElement.style.setProperty("--acento", color);
  document.documentElement.dataset.modo = modo;
  document.querySelector('meta[name="theme-color"]').setAttribute("content", color);
  localStorage.setItem(CLAVE_TEMA, JSON.stringify({ tema, modo, color }));
  marcarTemaUI();
}

// ====== Selector de colores y de modo ======
const contTemas = $("temas");
TEMAS.forEach(([id, nombre, color]) => {
  const b = el("button", "tema");
  b.type = "button";
  b.dataset.tema = id;
  b.title = nombre;
  b.setAttribute("aria-label", "Color " + nombre);
  b.style.background = color;
  b.addEventListener("click", () => {
    aplicarTema(id, temaActual.modo);
    guardarPerfil({ tema: id });
  });
  contTemas.append(b);
});

const botonesModoTema = document.querySelectorAll("#modos button");
botonesModoTema.forEach(b => b.addEventListener("click", () => {
  aplicarTema(temaActual.tema, b.dataset.modo);
  guardarPerfil({ modo: b.dataset.modo });
}));

function marcarTemaUI() {
  contTemas.querySelectorAll(".tema").forEach(b => b.classList.toggle("activo", b.dataset.tema === temaActual.tema));
  botonesModoTema.forEach(b => b.classList.toggle("activo", b.dataset.modo === temaActual.modo));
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
