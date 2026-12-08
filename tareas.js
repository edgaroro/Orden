// =====================================================================
// Tareas: personales y compartidas, con notas, hora, repetición y avisos
// =====================================================================

let ambitoT = "mias";          // "mias" | "compartidas"
let filtroT = "pendientes";    // "pendientes" | "todas" | "hechas"
let editandoTareaId = null;
const tareasAbiertas = new Set(); // tareas con las notas desplegadas

const formT = $("form-tarea");
const inputTitulo = $("titulo");
const inputNotas = $("notas");
const inputFechaT = $("fecha");
const inputHoraT = $("hora");
const selPrioridad = $("prioridad");
const selRepetir = $("repetir");
const chkCompartidaT = $("compartida");
const btnGuardarT = $("btn-guardar");
const btnCancelarT = $("btn-cancelar");
const listaT = $("lista");
const vacioT = $("vacio");
const botonesFiltroT = document.querySelectorAll("#t-filtros button");
const botonesAmbitoT = document.querySelectorAll("#t-ambitos button");

const ORDEN_PRIORIDAD = { alta: 0, media: 1, baja: 2 };
const TEXTO_REPETIR = { diaria: "todos los días", semanal: "todas las semanas", mensual: "todos los meses" };

// Fila de la base de datos <-> objeto de la app
function deFilaTarea(r) {
  return {
    id: r.id,
    userId: r.user_id,
    titulo: r.titulo,
    notas: r.notas || "",
    fecha: r.fecha || "",
    hora: (r.hora || "").slice(0, 5),
    prioridad: r.prioridad,
    hecha: r.hecha,
    compartida: r.compartida,
    repetir: r.repetir || "",
    googleId: r.google_id || "",
    googleDe: r.google_de || "",
    creada: r.creada
  };
}

function aFilaTarea(t) {
  return {
    id: t.id,
    titulo: t.titulo,
    notas: t.notas || "",
    fecha: t.fecha || null,
    hora: t.hora || null,
    prioridad: t.prioridad,
    hecha: t.hecha,
    compartida: t.compartida,
    repetir: t.repetir || ""
  };
}

// Próxima fecha de una tarea que se repite (siempre posterior a hoy)
function proximaFecha(iso, tipo) {
  const hoy = deISO(hoyISO());
  let d = deISO(iso);
  const diaOriginal = d.getDate();
  let vueltas = 0;
  do {
    if (tipo === "diaria") d.setDate(d.getDate() + 1);
    else if (tipo === "semanal") d.setDate(d.getDate() + 7);
    else {
      const y = d.getFullYear();
      const m = d.getMonth() + 1; // mes siguiente
      d = new Date(y, m, Math.min(diaOriginal, ultimoDiaMes(y, m)));
    }
    vueltas++;
  } while (d <= hoy && vueltas < 1000);
  return aISO(d);
}

// ====== Dibujar ======
function renderTareas() {
  if (!usuario) return;
  const hoy = hoyISO();

  const visibles = tareas
    .filter(t => enAmbito(t, ambitoT))
    .filter(t => filtroT === "pendientes" ? !t.hecha : filtroT === "hechas" ? t.hecha : true);

  // Orden: pendientes primero, luego por fecha y hora (sin fecha al final) y prioridad
  visibles.sort((a, b) => {
    if (a.hecha !== b.hecha) return a.hecha ? 1 : -1;
    const fa = (a.fecha || "9999-99-99") + (a.hora || "");
    const fb = (b.fecha || "9999-99-99") + (b.hora || "");
    if (fa !== fb) return fa < fb ? -1 : 1;
    return ORDEN_PRIORIDAD[a.prioridad] - ORDEN_PRIORIDAD[b.prioridad];
  });

  listaT.innerHTML = "";
  visibles.forEach(t => {
    const li = el("li", t.prioridad + (t.hecha ? " hecha" : ""));
    const vencida = t.fecha && !t.hecha && t.fecha < hoy;
    if (vencida) li.classList.add("vencida");
    if (tareasAbiertas.has(t.id)) li.classList.add("abierta");

    const check = el("input");
    check.type = "checkbox";
    check.checked = t.hecha;
    check.setAttribute("aria-label", "Marcar como hecha");
    check.addEventListener("change", () => alternar(t.id));

    const cont = el("div", "contenido");
    cont.append(el("div", "titulo", t.titulo)); // textContent: nunca se interpreta como HTML
    if (t.notas) {
      cont.classList.add("con-notas");
      cont.append(el("div", "notas", t.notas));
      cont.title = "Toca para ver u ocultar los detalles";
      cont.addEventListener("click", () => {
        if (tareasAbiertas.has(t.id)) tareasAbiertas.delete(t.id); else tareasAbiertas.add(t.id);
        li.classList.toggle("abierta");
      });
    }
    const partes = [`Prioridad ${t.prioridad}`];
    if (t.fecha) partes.push((vencida ? "Vencida: " : "Para el ") + formatearFecha(t.fecha) + (t.hora ? ` a las ${t.hora}` : ""));
    if (t.repetir) partes.push("🔁 " + TEXTO_REPETIR[t.repetir]);
    if (t.compartida) partes.push(t.userId === usuario.id ? "La creaste tú" : `La creó ${nombreDe(t.userId)}`);
    cont.append(el("div", "meta", partes.join(" · ")));

    const acciones = el("div", "acciones");
    if (t.fecha && !t.hecha) {
      const enGoogle = t.googleId && t.googleDe === usuario.id;
      const bCal = el("button", enGoogle ? "en-google" : "", "📅");
      bCal.title = enGoogle ? "Ya está en tu Google Calendar (toca para actualizarla)" : "Enviar a Google Calendar";
      bCal.addEventListener("click", () => enviarAGoogle(t));
      acciones.append(bCal);
    }
    const bEditar = el("button", "", "✏️");
    bEditar.title = "Editar";
    bEditar.addEventListener("click", () => empezarEdicionTarea(t.id));
    const bBorrar = el("button", "", "🗑️");
    bBorrar.title = "Borrar";
    bBorrar.addEventListener("click", () => borrarTarea(t.id));
    acciones.append(bEditar, bBorrar);

    li.append(check, cont, acciones);
    listaT.appendChild(li);
  });

  vacioT.hidden = visibles.length > 0;
  botonesFiltroT.forEach(b => b.classList.toggle("activo", b.dataset.filtro === filtroT));
  botonesAmbitoT.forEach(b => b.classList.toggle("activo", b.dataset.ambito === ambitoT));
}

// ====== Acciones ======
async function alternar(id) {
  const t = tareas.find(x => x.id === id);
  if (!t) return;
  let cambios;
  if (!t.hecha && t.repetir) {
    // Tarea que se repite: en vez de quedar "hecha", pasa a su próxima fecha
    const prox = proximaFecha(t.fecha || hoyISO(), t.repetir);
    t.fecha = prox;
    cambios = { fecha: prox, hecha: false };
    toast(`🔁 Listo. Se repite: próxima vez el ${formatearFecha(prox)}`);
  } else {
    t.hecha = !t.hecha;
    cambios = { hecha: t.hecha };
  }
  renderTodo();
  await ejecutar(
    db.from("tareas").update({ ...cambios, actualizada: new Date().toISOString() }).eq("id", id),
    "No se pudo actualizar la tarea"
  );
  cargarTodo();
}

async function borrarTarea(id) {
  const t = tareas.find(x => x.id === id);
  if (!t) return;
  if (!confirm(`¿Borrar la tarea "${t.titulo}"?`)) return;
  await borrarDeGoogle(t);
  tareas = tareas.filter(x => x.id !== id);
  if (editandoTareaId === id) terminarEdicionTarea();
  renderTodo();
  await ejecutar(db.from("tareas").delete().eq("id", id), "No se pudo borrar la tarea");
  cargarTodo();
}

// ====== Panel para crear / editar ======
const hojaT = $("hoja-tarea");
const hojaTitulo = $("hoja-titulo");

function abrirHojaTarea(titulo) {
  hojaTitulo.textContent = titulo;
  if (hojaT.hidden) {
    hojaT.hidden = false;
    document.body.classList.add("sin-scroll");
    history.pushState({ hoja: true }, ""); // así el botón "atrás" del celu cierra el panel
  }
  setTimeout(() => inputTitulo.focus(), 50);
}

function cerrarHojaTarea(desdeAtras) {
  if (hojaT.hidden) return;
  hojaT.hidden = true;
  document.body.classList.remove("sin-scroll");
  terminarEdicionTarea();
  if (!desdeAtras && history.state && history.state.hoja) history.back();
}

function nuevaTarea(fechaISO) {
  terminarEdicionTarea();
  if (fechaISO) inputFechaT.value = fechaISO;
  abrirHojaTarea("Nueva tarea");
}

$("btn-nueva-tarea").addEventListener("click", () => nuevaTarea());
$("hoja-cerrar").addEventListener("click", () => cerrarHojaTarea());
hojaT.querySelector(".hoja-fondo").addEventListener("click", () => cerrarHojaTarea());
window.addEventListener("popstate", () => { if (!hojaT.hidden) cerrarHojaTarea(true); });
document.addEventListener("keydown", e => { if (e.key === "Escape" && !hojaT.hidden) cerrarHojaTarea(); });

function empezarEdicionTarea(id) {
  const t = tareas.find(x => x.id === id);
  if (!t) return;
  editandoTareaId = id;
  inputTitulo.value = t.titulo;
  inputNotas.value = t.notas || "";
  inputFechaT.value = t.fecha || "";
  inputHoraT.value = t.hora || "";
  selPrioridad.value = t.prioridad;
  selRepetir.value = t.repetir || "";
  chkCompartidaT.checked = t.compartida;
  // Solo quien creó la tarea puede cambiarla entre personal y compartida
  chkCompartidaT.disabled = t.userId !== usuario.id;
  btnGuardarT.textContent = "Guardar cambios";
  cambiarVista("tareas");
  abrirHojaTarea("Editar tarea");
}

function terminarEdicionTarea() {
  editandoTareaId = null;
  formT.reset();
  selPrioridad.value = "media";
  chkCompartidaT.disabled = false;
  chkCompartidaT.checked = ambitoT === "compartidas";
  btnGuardarT.textContent = "Agregar";
}

formT.addEventListener("submit", async e => {
  e.preventDefault();
  const titulo = inputTitulo.value.trim();
  const notas = inputNotas.value.trim();
  if (!titulo) return;
  if ((inputHoraT.value || selRepetir.value) && !inputFechaT.value) {
    alert("Para usar hora o repetición, elige también una fecha.");
    return;
  }
  btnGuardarT.disabled = true;

  if (editandoTareaId) {
    const t = tareas.find(x => x.id === editandoTareaId);
    const cambios = {
      titulo,
      notas,
      fecha: inputFechaT.value || null,
      hora: inputHoraT.value || null,
      prioridad: selPrioridad.value,
      repetir: selRepetir.value,
      actualizada: new Date().toISOString()
    };
    if (t.userId === usuario.id) cambios.compartida = chkCompartidaT.checked;
    Object.assign(t, {
      titulo, notas, fecha: cambios.fecha || "", hora: cambios.hora || "",
      prioridad: cambios.prioridad, repetir: cambios.repetir
    });
    if ("compartida" in cambios) t.compartida = cambios.compartida;
    const id = editandoTareaId;
    cerrarHojaTarea();
    renderTodo();
    const ok = await ejecutar(db.from("tareas").update(cambios).eq("id", id), "No se pudo guardar el cambio");
    if (ok) actualizarEnGoogle(t);
  } else {
    const t = {
      id: nuevoId(),
      userId: usuario.id,
      titulo,
      notas,
      fecha: inputFechaT.value,
      hora: inputHoraT.value,
      prioridad: selPrioridad.value,
      hecha: false,
      compartida: chkCompartidaT.checked,
      repetir: selRepetir.value,
      googleId: "",
      googleDe: "",
      creada: new Date().toISOString()
    };
    tareas.push(t);
    ambitoT = t.compartida ? "compartidas" : "mias"; // mostrarla donde corresponde
    cerrarHojaTarea();
    renderTodo();
    await ejecutar(db.from("tareas").insert(aFilaTarea(t)), "No se pudo guardar la tarea");
  }
  btnGuardarT.disabled = false;
  cargarTodo();
});

btnCancelarT.addEventListener("click", () => cerrarHojaTarea());

botonesFiltroT.forEach(b =>
  b.addEventListener("click", () => { filtroT = b.dataset.filtro; renderTareas(); }));

botonesAmbitoT.forEach(b =>
  b.addEventListener("click", () => {
    ambitoT = b.dataset.ambito;
    if (!editandoTareaId) chkCompartidaT.checked = ambitoT === "compartidas";
    renderTareas();
  }));

// ====== Enlace a Google Calendar (cuando la conexión directa no está configurada) ======
function urlGoogleCalendar(t) {
  const f = t.fecha.replaceAll("-", "");
  let fechas;
  if (t.hora) {
    const ini = new Date(`${t.fecha}T${t.hora}`);
    const fin = new Date(ini.getTime() + 30 * 60000);
    const fmt = d => `${aISO(d).replaceAll("-", "")}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
    fechas = `${fmt(ini)}/${fmt(fin)}`;
  } else {
    const sig = deISO(t.fecha);
    sig.setDate(sig.getDate() + 1);
    fechas = `${f}/${aISO(sig).replaceAll("-", "")}`; // evento de todo el día
  }
  const detalles = (t.notas ? t.notas + "\n\n" : "") + "Creado desde Orden";
  const p = new URLSearchParams({ action: "TEMPLATE", text: t.titulo, dates: fechas, details: detalles });
  const regla = { diaria: "DAILY", semanal: "WEEKLY", mensual: "MONTHLY" }[t.repetir];
  if (regla) p.set("recur", "RRULE:FREQ=" + regla);
  return "https://calendar.google.com/calendar/render?" + p.toString();
}

// ====== Avisos (notificaciones) ======
// Funcionan mientras la app está abierta o en segundo plano.
// Con la app cerrada, el aviso lo da Google Calendar (botón 📅 de cada tarea).
const CLAVE_AVISADOS = "orden.avisados";
const btnAvisos = $("btn-avisos");
const textoAvisos = $("avisos-estado");

function actualizarAvisosUI() {
  if (!("Notification" in window)) {
    textoAvisos.textContent = "Este navegador no permite notificaciones.";
    btnAvisos.hidden = true;
  } else if (Notification.permission === "granted") {
    textoAvisos.textContent = "Avisos activados: te aviso de las tareas con fecha y hora mientras la app esté abierta o en segundo plano. Con la app cerrada, envía la tarea a Google Calendar con el botón 📅 y te avisará él.";
    btnAvisos.hidden = true;
  } else if (Notification.permission === "denied") {
    textoAvisos.textContent = "Los avisos están bloqueados. Para activarlos, habilita las notificaciones de este sitio en los ajustes del navegador.";
    btnAvisos.hidden = true;
  } else {
    textoAvisos.textContent = "Activa los avisos para que te recuerde las tareas que tienen fecha y hora.";
    btnAvisos.hidden = false;
  }
}

btnAvisos.addEventListener("click", async () => {
  await Notification.requestPermission();
  actualizarAvisosUI();
  revisarAvisos();
});

async function notificar(titulo, cuerpo, etiqueta) {
  try {
    const reg = await navigator.serviceWorker.ready;
    await reg.showNotification(titulo, {
      body: cuerpo, icon: "icons/icon-192.png", badge: "icons/icon-192.png", tag: etiqueta
    });
  } catch (e) {
    try { new Notification(titulo, { body: cuerpo, icon: "icons/icon-192.png" }); } catch (e2) { /* sin soporte */ }
  }
}

function revisarAvisos() {
  if (!usuario || !("Notification" in window) || Notification.permission !== "granted") return;
  let avisados = [];
  try { avisados = JSON.parse(localStorage.getItem(CLAVE_AVISADOS)) || []; } catch (e) { /* vacío */ }
  const ahora = Date.now();
  let cambio = false;

  tareas.filter(t => !t.hecha && t.fecha && t.hora).forEach(t => {
    const cuando = new Date(`${t.fecha}T${t.hora}`).getTime();
    const clave = `${t.id}|${t.fecha}|${t.hora}`;
    // Avisar si ya llegó la hora (y no pasaron más de 12 horas)
    if (cuando <= ahora && ahora - cuando < 12 * 3600 * 1000 && !avisados.includes(clave)) {
      const extra = t.notas ? " · " + t.notas.slice(0, 80) : "";
      notificar("⏰ " + t.titulo, `Hoy a las ${t.hora}${t.compartida ? " · compartida" : ""}${extra}`, clave);
      avisados.push(clave);
      cambio = true;
    }
  });
  if (cambio) localStorage.setItem(CLAVE_AVISADOS, JSON.stringify(avisados.slice(-200)));
}

setInterval(revisarAvisos, 30000);
actualizarAvisosUI();
