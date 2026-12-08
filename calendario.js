// =====================================================================
// Calendario: vista de mes y de semana
// (tareas, eventos de Google Calendar, vencimientos de gastos fijos y gastos)
// =====================================================================

let calModo = "mes";            // "mes" | "semana"
let calRef = new Date();        // día de referencia (define el mes o la semana mostrada)
let calSel = hoyISO();          // día seleccionado en la vista de mes

const NOMBRES_DIA = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"];
const botonesModo = document.querySelectorAll("#cal-modos button[data-modo]");

function lunesDe(fecha) {
  const d = new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate());
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}

// Eventos de Google que ya son tareas de Orden (para no mostrarlos dos veces)
function idsGoogleDeTareas() {
  return new Set(tareas.filter(t => t.googleId).map(t => t.googleId));
}

// Todo lo que ocurre un día
function itemsDelDia(iso, idsTareas) {
  const d = deISO(iso);
  const ym = iso.slice(0, 7);
  const t = tareas.filter(x => x.fecha === iso && (x.compartida || x.userId === usuario.id))
    .sort((x, y) => (x.hora || "99:99").localeCompare(y.hora || "99:99"));
  const g = gastos.filter(x => x.fecha === iso);
  // Gastos fijos que vencen ese día y todavía no se cargaron como gasto
  const f = gastosFijos.filter(x =>
    x.activo &&
    Math.min(x.dia, ultimoDiaMes(d.getFullYear(), d.getMonth())) === d.getDate() &&
    ym >= aISO(new Date(x.creada)).slice(0, 7) &&
    !gastos.some(y => y.id === `fijo-${x.id}-${ym}`));
  const ids = idsTareas || idsGoogleDeTareas();
  const e = eventosGoogle
    .filter(x => x.fechas.includes(iso) && !ids.has(x.origen) && !ids.has(x.id))
    .sort((x, y) => (x.hora || "").localeCompare(y.hora || ""));
  return { t, g, f, e };
}

function renderCalendario() {
  if (!usuario) return;
  botonesModo.forEach(b => b.classList.toggle("activo", b.dataset.modo === calModo));
  const grid = $("cal-grid");
  const detalle = $("cal-detalle");
  grid.innerHTML = "";
  detalle.innerHTML = "";
  grid.className = calModo === "mes" ? "cal-grid" : "cal-semana";
  const ids = idsGoogleDeTareas();
  let desde, hasta;

  if (calModo === "mes") {
    const a = calRef.getFullYear(), m = calRef.getMonth();
    $("cal-titulo").textContent = capitalizar(new Date(a, m, 1).toLocaleDateString("es-AR", { month: "long", year: "numeric" }));

    NOMBRES_DIA.forEach(n => grid.append(el("div", "cal-dia-nombre", n)));
    const desfase = (new Date(a, m, 1).getDay() + 6) % 7;
    const semanas = Math.ceil((desfase + ultimoDiaMes(a, m)) / 7);
    const hoy = hoyISO();
    desde = aISO(new Date(a, m, 1 - desfase));
    hasta = aISO(new Date(a, m, semanas * 7 - desfase));

    for (let i = 0; i < semanas * 7; i++) {
      const d = new Date(a, m, 1 - desfase + i);
      const iso = aISO(d);
      const { t, f, g, e } = itemsDelDia(iso, ids);
      const celda = el("button", "cal-celda");
      celda.type = "button";
      if (d.getMonth() !== m) celda.classList.add("otro-mes");
      if (iso === hoy) celda.classList.add("hoy");
      if (iso === calSel) celda.classList.add("sel");
      celda.append(el("span", "num", String(d.getDate())));

      const puntos = el("span", "puntos");
      t.slice(0, 3).forEach(x => puntos.append(el("i", x.hecha ? "p-hecha" : "p-" + x.prioridad)));
      if (t.length > 3) puntos.append(el("small", "", "+" + (t.length - 3)));
      if (e.length) puntos.append(el("i", "p-google"));
      if (f.length || g.length) puntos.append(el("small", "", "💲"));
      celda.append(puntos);

      celda.addEventListener("click", () => { calSel = iso; renderCalendario(); });
      grid.append(celda);
    }
    detalle.append(construirDia(calSel, ids));
  } else {
    const lunes = lunesDe(calRef);
    const domingo = new Date(lunes.getFullYear(), lunes.getMonth(), lunes.getDate() + 6);
    const corto = d => d.toLocaleDateString("es-AR", { day: "numeric", month: "short" }).replace(".", "");
    $("cal-titulo").textContent = `${corto(lunes)} – ${corto(domingo)} ${domingo.getFullYear()}`;
    desde = aISO(lunes);
    hasta = aISO(domingo);
    for (let i = 0; i < 7; i++) {
      const d = new Date(lunes.getFullYear(), lunes.getMonth(), lunes.getDate() + i);
      grid.append(construirDia(aISO(d), ids));
    }
  }

  renderGoogleUI();
  solicitarEventosGoogle(desde, hasta);
}

// Bloque con todo lo de un día
function construirDia(iso, ids) {
  const caja = el("div", "cal-dia" + (iso === hoyISO() ? " es-hoy" : ""));
  const cab = el("div", "cal-dia-cab");
  const titulo = capitalizar(deISO(iso).toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long" }));
  cab.append(el("strong", "", titulo));
  const bMas = el("button", "icono-mini", "＋ Tarea");
  bMas.type = "button";
  bMas.addEventListener("click", () => agregarTareaEn(iso));
  cab.append(bMas);
  caja.append(cab);

  const { t, f, g, e } = itemsDelDia(iso, ids);
  if (!t.length && !f.length && !g.length && !e.length) {
    caja.append(el("p", "nota", "Nada para este día."));
    return caja;
  }

  t.forEach(x => {
    const fila = el("div", "cal-item" + (x.hecha ? " hecha" : ""));
    const check = el("input");
    check.type = "checkbox";
    check.checked = x.hecha;
    check.setAttribute("aria-label", "Marcar como hecha");
    check.addEventListener("change", () => alternar(x.id));
    const texto = el("span", "", (x.hora ? x.hora + " · " : "") + x.titulo +
      (x.notas ? " 📝" : "") + (x.repetir ? " 🔁" : "") + (x.compartida ? " 👥" : ""));
    if (x.notas) texto.title = x.notas;
    fila.append(check, texto);
    caja.append(fila);
  });
  e.forEach(x => {
    const enlace = el("a", "cal-item google", `🗓️ ${x.hora ? x.hora + " · " : ""}${x.titulo}`);
    if (x.link) { enlace.href = x.link; enlace.target = "_blank"; enlace.rel = "noopener"; }
    enlace.title = "Evento de tu Google Calendar";
    caja.append(enlace);
  });
  f.forEach(x => caja.append(el("div", "cal-item aviso-gasto", `💲 Vence: ${x.descripcion} · ${monto(x.monto)}${x.compartida ? " 👥" : ""}`)));
  g.forEach(x => caja.append(el("div", "cal-item", `🧾 ${x.descripcion} · ${monto(x.monto)}${x.compartida ? " 👥" : ""}`)));
  return caja;
}

function agregarTareaEn(iso) {
  nuevaTarea(iso);
}

// ====== Navegación ======
function moverCalendario(delta) {
  if (calModo === "mes") {
    calRef = new Date(calRef.getFullYear(), calRef.getMonth() + delta, 1);
    const hoy = new Date();
    const hoyEnEsteMes = hoy.getFullYear() === calRef.getFullYear() && hoy.getMonth() === calRef.getMonth();
    calSel = hoyEnEsteMes ? hoyISO() : aISO(calRef);
  } else {
    calRef = new Date(calRef.getFullYear(), calRef.getMonth(), calRef.getDate() + delta * 7);
  }
  renderCalendario();
}

$("cal-prev").addEventListener("click", () => moverCalendario(-1));
$("cal-sig").addEventListener("click", () => moverCalendario(1));
$("cal-hoy").addEventListener("click", () => {
  calRef = new Date();
  calSel = hoyISO();
  renderCalendario();
  // Llevar la vista al día de hoy y resaltarlo un momento
  const destino = calModo === "mes" ? $("cal-detalle").firstElementChild : document.querySelector("#cal-grid .es-hoy");
  const celda = document.querySelector("#cal-grid .cal-celda.hoy");
  if (destino) {
    destino.scrollIntoView({ behavior: "smooth", block: "center" });
    [destino, celda].forEach(x => {
      if (!x) return;
      x.classList.remove("destello");
      void x.offsetWidth; // reinicia la animación
      x.classList.add("destello");
    });
  }
});
botonesModo.forEach(b => b.addEventListener("click", () => {
  calModo = b.dataset.modo;
  renderCalendario();
}));
