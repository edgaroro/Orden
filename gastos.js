// =====================================================================
// Gastos: personales y compartidos, gráficos, presupuesto y gastos fijos
// =====================================================================

const CATEGORIAS = [
  ["supermercado", "🛒 Supermercado"],
  ["servicios", "💡 Servicios"],
  ["alquiler", "🏠 Alquiler / expensas"],
  ["transporte", "🚌 Transporte"],
  ["salud", "💊 Salud"],
  ["educacion", "📚 Educación"],
  ["ocio", "🎬 Ocio y salidas"],
  ["hogar", "🛠️ Hogar y mantenimiento"],
  ["impuestos", "🧾 Impuestos"],
  ["otros", "📦 Otros"]
];
const NOMBRE_CATEGORIA = Object.fromEntries(CATEGORIAS);
function nombreCategoria(c) { return NOMBRE_CATEGORIA[c] || "📦 " + capitalizar(c); }

let ambitoG = "mias";
const hoyD = new Date();
let mesG = { a: hoyD.getFullYear(), m: hoyD.getMonth() }; // m: 0 a 11
let editandoGastoId = null;
let editandoFijoId = null;
let generandoFijos = false;

const formG = $("form-gasto");
const gDesc = $("g-desc");
const gMonto = $("g-monto");
const gFecha = $("g-fecha");
const gCat = $("g-cat");
const gComp = $("g-comp");
const btnGGuardar = $("btn-g-guardar");
const btnGCancelar = $("btn-g-cancelar");
const listaG = $("lista-gastos");
const panelGasto = $("panel-gasto");
const panelGastoTitulo = $("panel-gasto-titulo");
const vacioG = $("vacio-gastos");
const botonesAmbitoG = document.querySelectorAll("#g-ambitos button");

const formF = $("form-fijo");
const fDesc = $("f-desc");
const fMonto = $("f-monto");
const fDia = $("f-dia");
const fCat = $("f-cat");
const fComp = $("f-comp");
const btnFGuardar = $("btn-f-guardar");
const btnFCancelar = $("btn-f-cancelar");
const listaF = $("lista-fijos");
const panelPresu = $("panel-presu");

// Llenar los desplegables de categoría
[gCat, fCat].forEach(sel => CATEGORIAS.forEach(([v, t]) => {
  const o = el("option", "", t);
  o.value = v;
  sel.append(o);
}));
gCat.value = "supermercado";
gFecha.value = hoyISO();

// ====== Conversión fila <-> objeto ======
function deFilaGasto(r) {
  return {
    id: r.id, userId: r.user_id, descripcion: r.descripcion, monto: Number(r.monto),
    categoria: r.categoria, fecha: r.fecha, compartida: r.compartida, creada: r.creada
  };
}
function aFilaGasto(g) {
  return {
    id: g.id, descripcion: g.descripcion, monto: g.monto,
    categoria: g.categoria, fecha: g.fecha, compartida: g.compartida
  };
}
function deFilaFijo(r) {
  return {
    id: r.id, userId: r.user_id, descripcion: r.descripcion, monto: Number(r.monto),
    categoria: r.categoria, dia: r.dia, compartida: r.compartida, activo: r.activo,
    ultimoMes: r.ultimo_mes || "", creada: r.creada
  };
}
function aFilaFijo(f) {
  return {
    id: f.id, descripcion: f.descripcion, monto: f.monto, categoria: f.categoria,
    dia: f.dia, compartida: f.compartida, activo: f.activo, ultimo_mes: f.ultimoMes || ""
  };
}
function deFilaPresupuesto(r) {
  return { id: r.id, userId: r.user_id, categoria: r.categoria, monto: Number(r.monto), compartida: r.compartida };
}
function idPresupuesto(cat, compartida) {
  return compartida ? `c-${cat}` : `p-${usuario.id}-${cat}`;
}

// ====== Cálculos ======
function claveMes(a, m) { return `${a}-${pad(m + 1)}`; }

function gastosDelMes(a, m) {
  const clave = claveMes(a, m);
  return gastos.filter(g => enAmbito(g, ambitoG) && g.fecha.startsWith(clave));
}

function totalesPorCategoria(lista) {
  const t = {};
  lista.forEach(g => { t[g.categoria] = (t[g.categoria] || 0) + g.monto; });
  return t;
}

function presupuestoDe(cat) {
  const p = presupuestos.find(x => x.id === idPresupuesto(cat, ambitoG === "compartidas"));
  return p ? p.monto : 0;
}

// ====== Dibujar ======
function renderGastos() {
  if (!usuario) return;
  const { a, m } = mesG;
  $("g-mes-titulo").textContent = capitalizar(new Date(a, m, 1).toLocaleDateString("es-AR", { month: "long", year: "numeric" }));
  botonesAmbitoG.forEach(b => b.classList.toggle("activo", b.dataset.ambito === ambitoG));

  const delMes = gastosDelMes(a, m);
  const porCat = totalesPorCategoria(delMes);
  const total = delMes.reduce((s, g) => s + g.monto, 0);
  $("g-total").textContent = monto(total);

  // Categorías (con barra y tope del presupuesto)
  const cats = new Set(Object.keys(porCat));
  CATEGORIAS.forEach(([c]) => { if (presupuestoDe(c) > 0) cats.add(c); });
  const filas = [...cats].map(c => ({ c, gasto: porCat[c] || 0, tope: presupuestoDe(c) }))
    .sort((x, y) => y.gasto - x.gasto);
  const maximo = Math.max(1, ...filas.map(f => Math.max(f.gasto, f.tope)));

  const contCat = $("g-categorias");
  contCat.innerHTML = "";
  if (!filas.length) contCat.append(el("p", "nota", "Todavía no hay gastos este mes."));
  const pasados = [], cerca = [];
  filas.forEach(f => {
    const fila = el("div", "cat-fila");
    const sup = el("div", "cat-sup");
    sup.append(el("span", "", nombreCategoria(f.c)));
    sup.append(el("span", "cat-monto", monto(f.gasto) + (f.tope ? ` / ${monto(f.tope)}` : "")));
    const barra = el("div", "barra-fondo");
    const relleno = el("div", "barra-relleno");
    relleno.style.width = (f.gasto / maximo * 100) + "%";
    if (f.tope) {
      const ratio = f.gasto / f.tope;
      if (ratio > 1) { relleno.classList.add("excedido"); pasados.push(nombreCategoria(f.c)); }
      else if (ratio >= 0.8) { relleno.classList.add("cerca"); cerca.push(nombreCategoria(f.c)); }
      const limite = el("div", "barra-limite");
      limite.style.left = (f.tope / maximo * 100) + "%";
      barra.append(limite);
    }
    barra.prepend(relleno);
    fila.append(sup, barra);
    contCat.append(fila);
  });

  const aviso = $("g-aviso");
  const msgs = [];
  if (pasados.length) msgs.push("⚠️ Te pasaste del presupuesto en: " + pasados.join(", ") + ".");
  if (cerca.length) msgs.push("🟠 Cerca del límite: " + cerca.join(", ") + ".");
  aviso.textContent = msgs.join(" ");
  aviso.hidden = !msgs.length;

  // Últimos 6 meses
  const hist = $("g-historial");
  hist.innerHTML = "";
  const meses = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(a, m - i, 1);
    const t = gastosDelMes(d.getFullYear(), d.getMonth()).reduce((s, g) => s + g.monto, 0);
    meses.push({ d, t, actual: i === 0 });
  }
  const maxH = Math.max(1, ...meses.map(x => x.t));
  meses.forEach(x => {
    const col = el("div", "hist-col" + (x.actual ? " actual" : ""));
    col.append(el("div", "hist-valor", x.t ? formatoCorto.format(x.t) : "–"));
    const barra = el("div", "hist-barra");
    barra.style.height = Math.max(3, x.t / maxH * 90) + "px";
    col.append(barra, el("div", "hist-mes", x.d.toLocaleDateString("es-AR", { month: "short" }).replace(".", "")));
    hist.append(col);
  });

  // Lista de gastos del mes
  const ordenados = [...delMes].sort((x, y) => y.fecha.localeCompare(x.fecha) || String(y.creada).localeCompare(String(x.creada)));
  listaG.innerHTML = "";
  ordenados.forEach(g => {
    const li = el("li", "gasto");
    const cont = el("div", "contenido");
    cont.append(el("div", "titulo", g.descripcion));
    const partes = [formatearFecha(g.fecha), nombreCategoria(g.categoria)];
    if (g.id.startsWith("fijo-")) partes.push("🔁 fijo");
    if (g.compartida) partes.push(g.userId === usuario.id ? "Lo cargaste tú" : `Lo cargó ${nombreDe(g.userId)}`);
    cont.append(el("div", "meta", partes.join(" · ")));
    const importe = el("div", "importe", monto(g.monto));
    const acciones = el("div", "acciones");
    const bEditar = el("button", "", "✏️");
    bEditar.title = "Editar";
    bEditar.addEventListener("click", () => empezarEdicionGasto(g.id));
    const bBorrar = el("button", "", "🗑️");
    bBorrar.title = "Borrar";
    bBorrar.addEventListener("click", () => borrarGasto(g.id));
    acciones.append(bEditar, bBorrar);
    li.append(cont, importe, acciones);
    listaG.append(li);
  });
  vacioG.hidden = ordenados.length > 0;

  renderFijos();
  if (!panelPresu.open) renderPresupuestos();
}

function renderFijos() {
  listaF.innerHTML = "";
  gastosFijos.filter(f => enAmbito(f, ambitoG)).forEach(f => {
    const li = el("li", "gasto");
    const cont = el("div", "contenido");
    cont.append(el("div", "titulo", f.descripcion));
    cont.append(el("div", "meta", `Día ${f.dia} de cada mes · ${nombreCategoria(f.categoria)}`));
    const importe = el("div", "importe", monto(f.monto));
    const acciones = el("div", "acciones");
    const bEditar = el("button", "", "✏️");
    bEditar.addEventListener("click", () => empezarEdicionFijo(f.id));
    const bBorrar = el("button", "", "🗑️");
    bBorrar.addEventListener("click", () => borrarFijo(f.id));
    acciones.append(bEditar, bBorrar);
    li.append(cont, importe, acciones);
    listaF.append(li);
  });
}

function renderPresupuestos() {
  const cont = $("lista-presupuestos");
  cont.innerHTML = "";
  CATEGORIAS.forEach(([c, nombre]) => {
    const fila = el("label", "presu-fila");
    fila.append(el("span", "", nombre));
    const input = el("input");
    input.type = "number";
    input.min = "0";
    input.step = "0.01";
    input.inputMode = "decimal";
    input.placeholder = "Sin tope";
    input.dataset.cat = c;
    const actual = presupuestoDe(c);
    if (actual > 0) input.value = actual;
    fila.append(input);
    cont.append(fila);
  });
}

panelPresu.addEventListener("toggle", () => { if (panelPresu.open) renderPresupuestos(); });

$("btn-presu-guardar").addEventListener("click", async () => {
  const comp = ambitoG === "compartidas";
  const filas = [], aBorrar = [];
  document.querySelectorAll("#lista-presupuestos input").forEach(inp => {
    const cat = inp.dataset.cat;
    const v = parseFloat(inp.value);
    const id = idPresupuesto(cat, comp);
    if (v > 0) filas.push({ id, categoria: cat, monto: v, compartida: comp, actualizada: new Date().toISOString() });
    else if (presupuestos.some(p => p.id === id)) aBorrar.push(id);
  });
  if (filas.length && !await ejecutar(db.from("presupuestos").upsert(filas), "No se pudieron guardar los presupuestos")) return;
  if (aBorrar.length && !await ejecutar(db.from("presupuestos").delete().in("id", aBorrar), "No se pudieron quitar algunos presupuestos")) return;
  toast("Presupuestos guardados");
  await cargarTodo();
  renderPresupuestos();
});

// ====== Acciones: gastos ======
formG.addEventListener("submit", async e => {
  e.preventDefault();
  const descripcion = gDesc.value.trim();
  const importe = parseFloat(gMonto.value);
  if (!descripcion || !(importe > 0) || !gFecha.value) return;
  btnGGuardar.disabled = true;

  if (editandoGastoId) {
    const g = gastoPorId(editandoGastoId);
    const cambios = {
      descripcion, monto: importe, categoria: gCat.value, fecha: gFecha.value,
      actualizada: new Date().toISOString()
    };
    if (g.userId === usuario.id) cambios.compartida = gComp.checked;
    Object.assign(g, { descripcion, monto: importe, categoria: cambios.categoria, fecha: cambios.fecha });
    if ("compartida" in cambios) g.compartida = cambios.compartida;
    const id = editandoGastoId;
    terminarEdicionGasto();
    panelGasto.open = false;
    renderTodo();
    await ejecutar(db.from("gastos").update(cambios).eq("id", id), "No se pudo guardar el cambio");
  } else {
    const g = {
      id: nuevoId(), userId: usuario.id, descripcion, monto: importe,
      categoria: gCat.value, fecha: gFecha.value, compartida: gComp.checked,
      creada: new Date().toISOString()
    };
    gastos.push(g);
    ambitoG = g.compartida ? "compartidas" : "mias";
    mesG = { a: Number(g.fecha.slice(0, 4)), m: Number(g.fecha.slice(5, 7)) - 1 }; // ir al mes del gasto
    terminarEdicionGasto();
    renderTodo();
    await ejecutar(db.from("gastos").insert(aFilaGasto(g)), "No se pudo guardar el gasto");
  }
  btnGGuardar.disabled = false;
  cargarTodo();
});

function gastoPorId(id) { return gastos.find(x => x.id === id); }

function empezarEdicionGasto(id) {
  const g = gastoPorId(id);
  if (!g) return;
  editandoGastoId = id;
  gDesc.value = g.descripcion;
  gMonto.value = g.monto;
  gFecha.value = g.fecha;
  gCat.value = g.categoria;
  gComp.checked = g.compartida;
  gComp.disabled = g.userId !== usuario.id;
  btnGGuardar.textContent = "Guardar cambios";
  btnGCancelar.hidden = false;
  panelGastoTitulo.textContent = "✏️ Editar gasto";
  panelGasto.open = true;
  formG.scrollIntoView({ behavior: "smooth", block: "center" });
  gDesc.focus();
}

function terminarEdicionGasto() {
  editandoGastoId = null;
  formG.reset();
  gCat.value = "supermercado";
  gFecha.value = hoyISO();
  gComp.disabled = false;
  gComp.checked = ambitoG === "compartidas";
  btnGGuardar.textContent = "Agregar gasto";
  btnGCancelar.hidden = true;
  panelGastoTitulo.textContent = "➕ Agregar gasto";
}

async function borrarGasto(id) {
  const g = gastoPorId(id);
  if (!g) return;
  if (!confirm(`¿Borrar el gasto "${g.descripcion}" (${monto(g.monto)})?`)) return;
  gastos = gastos.filter(x => x.id !== id);
  if (editandoGastoId === id) terminarEdicionGasto();
  renderTodo();
  await ejecutar(db.from("gastos").delete().eq("id", id), "No se pudo borrar el gasto");
  cargarTodo();
}

btnGCancelar.addEventListener("click", () => { terminarEdicionGasto(); panelGasto.open = false; });

botonesAmbitoG.forEach(b => b.addEventListener("click", () => {
  ambitoG = b.dataset.ambito;
  if (!editandoGastoId) gComp.checked = ambitoG === "compartidas";
  if (!editandoFijoId) fComp.checked = ambitoG === "compartidas";
  renderGastos();
  renderPresupuestos();
}));

function moverMes(delta) {
  const d = new Date(mesG.a, mesG.m + delta, 1);
  mesG = { a: d.getFullYear(), m: d.getMonth() };
  renderGastos();
}
$("g-prev").addEventListener("click", () => moverMes(-1));
$("g-sig").addEventListener("click", () => moverMes(1));

// ====== Acciones: gastos fijos ======
formF.addEventListener("submit", async e => {
  e.preventDefault();
  const descripcion = fDesc.value.trim();
  const importe = parseFloat(fMonto.value);
  const dia = parseInt(fDia.value, 10);
  if (!descripcion || !(importe > 0) || !(dia >= 1 && dia <= 31)) return;
  btnFGuardar.disabled = true;

  if (editandoFijoId) {
    const f = gastosFijos.find(x => x.id === editandoFijoId);
    const cambios = { descripcion, monto: importe, categoria: fCat.value, dia };
    if (f.userId === usuario.id) cambios.compartida = fComp.checked;
    Object.assign(f, { descripcion, monto: importe, categoria: cambios.categoria, dia });
    if ("compartida" in cambios) f.compartida = cambios.compartida;
    const id = editandoFijoId;
    terminarEdicionFijo();
    renderTodo();
    await ejecutar(db.from("gastos_fijos").update(cambios).eq("id", id), "No se pudo guardar el gasto fijo");
  } else {
    const f = {
      id: nuevoId(), userId: usuario.id, descripcion, monto: importe, categoria: fCat.value,
      dia, compartida: fComp.checked, activo: true, ultimoMes: "", creada: new Date().toISOString()
    };
    gastosFijos.push(f);
    ambitoG = f.compartida ? "compartidas" : "mias";
    terminarEdicionFijo();
    renderTodo();
    await ejecutar(db.from("gastos_fijos").insert(aFilaFijo(f)), "No se pudo guardar el gasto fijo");
  }
  btnFGuardar.disabled = false;
  await cargarTodo();
});

function empezarEdicionFijo(id) {
  const f = gastosFijos.find(x => x.id === id);
  if (!f) return;
  editandoFijoId = id;
  fDesc.value = f.descripcion;
  fMonto.value = f.monto;
  fDia.value = f.dia;
  fCat.value = f.categoria;
  fComp.checked = f.compartida;
  fComp.disabled = f.userId !== usuario.id;
  btnFGuardar.textContent = "Guardar cambios";
  btnFCancelar.hidden = false;
  fDesc.focus();
}

function terminarEdicionFijo() {
  editandoFijoId = null;
  formF.reset();
  fCat.value = "supermercado";
  fComp.disabled = false;
  fComp.checked = ambitoG === "compartidas";
  btnFGuardar.textContent = "Agregar gasto fijo";
  btnFCancelar.hidden = true;
}

async function borrarFijo(id) {
  const f = gastosFijos.find(x => x.id === id);
  if (!f) return;
  if (!confirm(`¿Dejar de cargar "${f.descripcion}" todos los meses? (Los gastos ya cargados no se borran)`)) return;
  gastosFijos = gastosFijos.filter(x => x.id !== id);
  if (editandoFijoId === id) terminarEdicionFijo();
  renderTodo();
  await ejecutar(db.from("gastos_fijos").delete().eq("id", id), "No se pudo borrar el gasto fijo");
  cargarTodo();
}

btnFCancelar.addEventListener("click", terminarEdicionFijo);

// Crea los gastos de los meses que ya llegaron. El identificador es fijo
// (fijo-<id>-<mes>), así que aunque lo dispare cada uno de los dos nunca se duplica.
async function generarGastosFijos() {
  if (generandoFijos || !usuario) return;
  generandoFijos = true;
  try {
    const hoy = hoyISO();
    const hoyD2 = deISO(hoy);
    const filas = [];
    const marcas = [];

    gastosFijos.filter(f => f.activo).forEach(f => {
      let a, m;
      if (f.ultimoMes) {
        [a, m] = f.ultimoMes.split("-").map(Number); // el mes (base 1) coincide con el índice (base 0) del mes siguiente
      } else {
        const c = new Date(f.creada);
        a = c.getFullYear(); m = c.getMonth();
      }
      let ultimo = "";
      for (let i = 0; i < 36; i++) {
        const d = new Date(a, m + i, 1);
        if (d > hoyD2) break;
        const dia = Math.min(f.dia, ultimoDiaMes(d.getFullYear(), d.getMonth()));
        const ym = claveMes(d.getFullYear(), d.getMonth());
        const fecha = `${ym}-${pad(dia)}`;
        if (fecha > hoy) break;
        filas.push({
          id: `fijo-${f.id}-${ym}`, descripcion: f.descripcion, monto: f.monto,
          categoria: f.categoria, fecha, compartida: f.compartida
        });
        ultimo = ym;
      }
      if (ultimo) marcas.push({ id: f.id, ultimo_mes: ultimo });
    });

    if (!filas.length) return;
    const { error } = await db.from("gastos").upsert(filas, { onConflict: "id", ignoreDuplicates: true });
    if (error) { console.error(error); return; }
    for (const mk of marcas) {
      await db.from("gastos_fijos").update({ ultimo_mes: mk.ultimo_mes }).eq("id", mk.id);
    }
    toast(`🔁 Se cargaron ${filas.length} gasto${filas.length === 1 ? "" : "s"} fijo${filas.length === 1 ? "" : "s"}`);
    const [g, f] = await Promise.all([
      db.from("gastos").select("*").order("fecha", { ascending: false }),
      db.from("gastos_fijos").select("*").order("creada", { ascending: true })
    ]);
    if (!g.error) gastos = g.data.map(deFilaGasto);
    if (!f.error) gastosFijos = f.data.map(deFilaFijo);
    renderTodo();
  } finally {
    generandoFijos = false;
  }
}

// ====== Exportar a Excel (CSV) ======
function celdaCSV(v) {
  let s = String(v ?? "");
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // evita que Excel interprete fórmulas
  return '"' + s.replace(/"/g, '""') + '"';
}

$("btn-csv").addEventListener("click", () => {
  const lista = gastos.filter(g => enAmbito(g, ambitoG)).sort((x, y) => x.fecha.localeCompare(y.fecha));
  if (!lista.length) { alert("Todavía no hay gastos para exportar."); return; }
  const filas = [["Fecha", "Descripción", "Categoría", "Monto", "Tipo", "Fijo", "Cargado por"].map(celdaCSV).join(";")];
  lista.forEach(g => {
    filas.push([
      celdaCSV(formatearFecha(g.fecha)),
      celdaCSV(g.descripcion),
      celdaCSV(nombreCategoria(g.categoria).replace(/^\S+\s/, "")),
      g.monto.toFixed(2).replace(".", ","),
      celdaCSV(g.compartida ? "Compartido" : "Personal"),
      celdaCSV(g.id.startsWith("fijo-") ? "Sí" : "No"),
      celdaCSV(nombreDe(g.userId))
    ].join(";"));
  });
  // El "﻿" del principio hace que Excel muestre bien las tildes
  const blob = new Blob(["﻿" + filas.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = el("a");
  a.href = url;
  a.download = `orden-gastos-${ambitoG === "mias" ? "personales" : "compartidos"}-${hoyISO()}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
});

fComp.checked = false;

panelGasto.addEventListener("toggle", () => {
  if (!panelGasto.open && editandoGastoId) terminarEdicionGasto();
  if (panelGasto.open && !editandoGastoId) setTimeout(() => gDesc.focus(), 50);
});
