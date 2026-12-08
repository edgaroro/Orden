// ====== Datos ======
const CLAVE = "orden.tareas";
let tareas = cargar();
let filtro = "pendientes";
let editandoId = null;

function cargar() {
  try {
    return JSON.parse(localStorage.getItem(CLAVE)) || [];
  } catch (e) {
    return [];
  }
}

function guardar() {
  localStorage.setItem(CLAVE, JSON.stringify(tareas));
}

// ====== Elementos de la página ======
const form = document.getElementById("form-tarea");
const inputTitulo = document.getElementById("titulo");
const inputFecha = document.getElementById("fecha");
const selPrioridad = document.getElementById("prioridad");
const btnGuardar = document.getElementById("btn-guardar");
const btnCancelar = document.getElementById("btn-cancelar");
const lista = document.getElementById("lista");
const vacio = document.getElementById("vacio");
const resumen = document.getElementById("resumen");
const botonesFiltro = document.querySelectorAll("#filtros button");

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

const ORDEN_PRIORIDAD = { alta: 0, media: 1, baja: 2 };

// ====== Dibujar la lista ======
function render() {
  const hoy = hoyISO();

  let visibles = tareas.filter(t => {
    if (filtro === "pendientes") return !t.hecha;
    if (filtro === "hechas") return t.hecha;
    return true;
  });

  // Orden: pendientes primero, luego por fecha (las que no tienen fecha al final) y prioridad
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

  const pendientes = tareas.filter(t => !t.hecha).length;
  const vencidas = tareas.filter(t => !t.hecha && t.fecha && t.fecha < hoy).length;
  resumen.textContent =
    `${pendientes} pendiente${pendientes === 1 ? "" : "s"}` +
    (vencidas ? ` · ${vencidas} vencida${vencidas === 1 ? "" : "s"}` : "");

  botonesFiltro.forEach(b => b.classList.toggle("activo", b.dataset.filtro === filtro));
}

// ====== Acciones ======
function alternar(id) {
  const t = tareas.find(x => x.id === id);
  if (t) t.hecha = !t.hecha;
  guardar();
  render();
}

function borrar(id) {
  const t = tareas.find(x => x.id === id);
  if (!t) return;
  if (!confirm(`¿Borrar la tarea "${t.titulo}"?`)) return;
  tareas = tareas.filter(x => x.id !== id);
  if (editandoId === id) terminarEdicion();
  guardar();
  render();
}

function empezarEdicion(id) {
  const t = tareas.find(x => x.id === id);
  if (!t) return;
  editandoId = id;
  inputTitulo.value = t.titulo;
  inputFecha.value = t.fecha || "";
  selPrioridad.value = t.prioridad;
  btnGuardar.textContent = "Guardar cambios";
  btnCancelar.hidden = false;
  inputTitulo.focus();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function terminarEdicion() {
  editandoId = null;
  form.reset();
  selPrioridad.value = "media";
  btnGuardar.textContent = "Agregar";
  btnCancelar.hidden = true;
}

form.addEventListener("submit", e => {
  e.preventDefault();
  const titulo = inputTitulo.value.trim();
  if (!titulo) return;

  if (editandoId) {
    const t = tareas.find(x => x.id === editandoId);
    t.titulo = titulo;
    t.fecha = inputFecha.value;
    t.prioridad = selPrioridad.value;
  } else {
    tareas.push({
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      titulo,
      fecha: inputFecha.value,
      prioridad: selPrioridad.value,
      hecha: false,
      creada: new Date().toISOString()
    });
  }
  guardar();
  terminarEdicion();
  render();
});

btnCancelar.addEventListener("click", terminarEdicion);

botonesFiltro.forEach(b =>
  b.addEventListener("click", () => {
    filtro = b.dataset.filtro;
    render();
  })
);

// ====== Copia de seguridad ======
const btnExportar = document.getElementById("btn-exportar");
const btnImportar = document.getElementById("btn-importar");
const archivoImportar = document.getElementById("archivo-importar");

btnExportar.addEventListener("click", () => {
  const datos = { app: "orden", version: 1, exportado: new Date().toISOString(), tareas };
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

archivoImportar.addEventListener("change", async () => {
  const archivo = archivoImportar.files[0];
  archivoImportar.value = "";
  if (!archivo) return;
  try {
    const datos = JSON.parse(await archivo.text());
    const entrantes = Array.isArray(datos) ? datos : datos.tareas;
    if (!Array.isArray(entrantes)) throw new Error("formato");

    const validas = entrantes.filter(t => t && typeof t.id === "string" && typeof t.titulo === "string")
      .map(t => ({
        id: t.id,
        titulo: t.titulo.slice(0, 120),
        fecha: typeof t.fecha === "string" ? t.fecha : "",
        prioridad: ["alta", "media", "baja"].includes(t.prioridad) ? t.prioridad : "media",
        hecha: !!t.hecha,
        creada: t.creada || new Date().toISOString()
      }));

    if (!confirm(`Se van a importar ${validas.length} tareas. Si alguna ya existe, se reemplaza por la del archivo. ¿Continuar?`)) return;

    const porId = new Map(tareas.map(t => [t.id, t]));
    validas.forEach(t => porId.set(t.id, t));
    tareas = [...porId.values()];
    guardar();
    render();
    alert("Listo, las tareas se importaron.");
  } catch (e) {
    alert("No se pudo leer el archivo. Asegurate de elegir un respaldo de Orden (.json).");
  }
});

// ====== Inicio ======
render();

// Registrar el service worker (necesario para instalarla como app).
// Solo funciona desde localhost o desde una dirección https.
if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
  navigator.serviceWorker.register("sw.js").catch(err => console.log("SW no registrado:", err));
}
