// =====================================================================
// Copia de seguridad (exportar / importar) y pase de datos de la versión vieja
// =====================================================================

const btnExportar = $("btn-exportar");
const btnImportar = $("btn-importar");
const archivoImportar = $("archivo-importar");

btnExportar.addEventListener("click", () => {
  const datos = {
    app: "orden",
    version: 4,
    exportado: new Date().toISOString(),
    tareas: tareas.map(t => ({ ...aFilaTarea(t), fecha: t.fecha || "", hora: t.hora || "" })),
    gastos: gastos.map(aFilaGasto),
    gastos_fijos: gastosFijos.map(aFilaFijo),
    presupuestos: presupuestos.map(p => ({ id: p.id, categoria: p.categoria, monto: p.monto, compartida: p.compartida }))
  };
  const blob = new Blob([JSON.stringify(datos, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = el("a");
  a.href = url;
  a.download = `orden-respaldo-${hoyISO()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
});

btnImportar.addEventListener("click", () => archivoImportar.click());

// ----- Validación: solo se aceptan datos con la forma esperada -----
const esTexto = (v, max) => typeof v === "string" && v.trim() !== "" && v.length <= max;
const esFecha = v => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

function normalizarTareas(lista) {
  return lista
    .filter(t => t && esTexto(t.id, 80) && esTexto(t.titulo, 500))
    .map(t => ({
      id: t.id,
      titulo: t.titulo.slice(0, 120),
      notas: typeof t.notas === "string" ? t.notas.slice(0, 2000) : "",
      fecha: esFecha(t.fecha) ? t.fecha : null,
      hora: esFecha(t.fecha) && /^\d{2}:\d{2}/.test(t.hora || "") ? t.hora.slice(0, 5) : null,
      prioridad: ["alta", "media", "baja"].includes(t.prioridad) ? t.prioridad : "media",
      hecha: !!t.hecha,
      compartida: !!t.compartida,
      repetir: esFecha(t.fecha) && ["diaria", "semanal", "mensual"].includes(t.repetir) ? t.repetir : ""
    }));
}

function normalizarGastos(lista) {
  return lista
    .filter(g => g && esTexto(g.id, 80) && esTexto(g.descripcion, 500) && Number.isFinite(Number(g.monto)) && Number(g.monto) > 0)
    .map(g => ({
      id: g.id,
      descripcion: g.descripcion.slice(0, 120),
      monto: Number(g.monto),
      categoria: esTexto(g.categoria, 40) ? g.categoria : "otros",
      fecha: esFecha(g.fecha) ? g.fecha : hoyISO(),
      compartida: !!g.compartida
    }));
}

function normalizarFijos(lista) {
  return lista
    .filter(f => f && esTexto(f.id, 80) && esTexto(f.descripcion, 500) && Number.isFinite(Number(f.monto)) && Number(f.monto) > 0)
    .map(f => ({
      id: f.id,
      descripcion: f.descripcion.slice(0, 120),
      monto: Number(f.monto),
      categoria: esTexto(f.categoria, 40) ? f.categoria : "otros",
      dia: Math.min(31, Math.max(1, parseInt(f.dia, 10) || 1)),
      compartida: !!f.compartida,
      activo: f.activo !== false,
      ultimo_mes: /^\d{4}-\d{2}$/.test(f.ultimo_mes || "") ? f.ultimo_mes : ""
    }));
}

function normalizarPresupuestos(lista) {
  return lista
    .filter(p => p && esTexto(p.id, 120) && esTexto(p.categoria, 40) && Number.isFinite(Number(p.monto)) && Number(p.monto) > 0)
    .map(p => ({ id: p.id, categoria: p.categoria, monto: Number(p.monto), compartida: !!p.compartida }));
}

async function subirTodo(datos) {
  const pasos = [
    ["tareas", datos.tareas],
    ["gastos", datos.gastos],
    ["gastos_fijos", datos.gastos_fijos],
    ["presupuestos", datos.presupuestos]
  ];
  for (const [tabla, filas] of pasos) {
    if (!filas.length) continue;
    if (!await ejecutar(db.from(tabla).upsert(filas), `No se pudieron importar los datos de ${tabla}`)) return false;
  }
  return true;
}

archivoImportar.addEventListener("change", async () => {
  const archivo = archivoImportar.files[0];
  archivoImportar.value = "";
  if (!archivo) return;
  try {
    const crudo = JSON.parse(await archivo.text());
    const datos = {
      tareas: normalizarTareas(Array.isArray(crudo) ? crudo : (Array.isArray(crudo.tareas) ? crudo.tareas : [])),
      gastos: normalizarGastos(Array.isArray(crudo.gastos) ? crudo.gastos : []),
      gastos_fijos: normalizarFijos(Array.isArray(crudo.gastos_fijos) ? crudo.gastos_fijos : []),
      presupuestos: normalizarPresupuestos(Array.isArray(crudo.presupuestos) ? crudo.presupuestos : [])
    };
    const n = datos.tareas.length + datos.gastos.length + datos.gastos_fijos.length + datos.presupuestos.length;
    if (!n) throw new Error("vacío");

    if (!confirm(`Se van a importar ${datos.tareas.length} tareas, ${datos.gastos.length} gastos, ${datos.gastos_fijos.length} gastos fijos y ${datos.presupuestos.length} presupuestos a tu cuenta. Si alguno ya existe, se reemplaza por el del archivo. ¿Continuar?`)) return;

    if (await subirTodo(datos)) {
      await cargarTodo();
      alert("Listo, los datos se importaron.");
    }
  } catch (e) {
    alert("No se pudo leer el archivo. Asegúrate de elegir un respaldo de Orden (.json).");
  }
});

// ====== Pasar a la nube las tareas guardadas antes en este dispositivo ======
async function migrarLocales() {
  const crudo = localStorage.getItem(CLAVE_LOCAL_VIEJA);
  if (!crudo) return;
  let locales;
  try { locales = JSON.parse(crudo); } catch (e) { return; }
  if (!Array.isArray(locales)) return;
  const filas = normalizarTareas(locales);
  if (!filas.length) { localStorage.removeItem(CLAVE_LOCAL_VIEJA); return; }

  if (!confirm(`Encontré ${filas.length} tarea(s) guardadas solo en este dispositivo. ¿Quieres subirlas a tu cuenta como tareas personales?`)) return;

  const ok = await ejecutar(db.from("tareas").upsert(filas), "No se pudieron subir las tareas");
  if (ok) {
    // Se conserva una copia por las dudas, con otro nombre
    localStorage.setItem(CLAVE_LOCAL_VIEJA + ".migrado", crudo);
    localStorage.removeItem(CLAVE_LOCAL_VIEJA);
    await cargarTodo();
  }
}
