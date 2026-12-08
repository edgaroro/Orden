// =====================================================================
// Google Calendar: ver tus eventos en Orden y enviar tareas a Google
// =====================================================================
// Usa el inicio de sesión de Google desde el navegador (sin servidor propio).
// Google entrega un permiso temporal (alrededor de 1 hora); cuando vence,
// basta con tocar "Reconectar".

const ALCANCE_GOOGLE = "https://www.googleapis.com/auth/calendar.events";
const API_GOOGLE = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
const CLAVE_GTOKEN = "orden.gtoken";
const CLAVE_GVINC = "orden.gvinculado";

let gToken = null;          // { token, expira, usuario }
let eventosGoogle = [];     // eventos del rango que muestra el calendario
let gRango = "";
let gCargadoEn = 0;
let gCargando = false;
let gScript = null;

function googleConfigurado() {
  return typeof GOOGLE_CLIENT_ID === "string" && /\.apps\.googleusercontent\.com$/.test(GOOGLE_CLIENT_ID);
}
function googleVinculado() { return !!usuario && localStorage.getItem(CLAVE_GVINC) === usuario.id; }
function googleActivo() {
  return !!gToken && !!usuario && gToken.usuario === usuario.id && Date.now() < gToken.expira - 60000;
}

function prepararGoogle() {
  if (!googleConfigurado()) return;
  try {
    const t = JSON.parse(localStorage.getItem(CLAVE_GTOKEN));
    if (t && t.usuario === usuario.id && Date.now() < t.expira - 60000) gToken = t;
  } catch (e) { /* sin permiso guardado */ }
  cargarScriptGoogle().catch(() => {});
}

function olvidarGoogle() {
  gToken = null;
  eventosGoogle = [];
  gRango = "";
  localStorage.removeItem(CLAVE_GTOKEN);
}

function cargarScriptGoogle() {
  if (window.google && google.accounts && google.accounts.oauth2) return Promise.resolve();
  if (gScript) return gScript;
  gScript = new Promise((ok, mal) => {
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = () => ok();
    s.onerror = () => { gScript = null; mal(new Error("No se pudo cargar Google")); };
    document.head.append(s);
  });
  return gScript;
}

// Abre la ventana de Google. Tiene que llamarse directamente desde un toque o clic.
function pedirTokenGoogle() {
  return new Promise((ok, mal) => {
    if (!(window.google && google.accounts && google.accounts.oauth2)) {
      cargarScriptGoogle().catch(() => {});
      mal(new Error("cargando"));
      return;
    }
    const cliente = google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: ALCANCE_GOOGLE,
      callback: r => {
        if (r.error || !r.access_token) { mal(new Error(r.error || "sin-token")); return; }
        if (!google.accounts.oauth2.hasGrantedAllScopes(r, ALCANCE_GOOGLE)) { mal(new Error("permiso")); return; }
        gToken = { token: r.access_token, expira: Date.now() + Number(r.expires_in || 3600) * 1000, usuario: usuario.id };
        localStorage.setItem(CLAVE_GTOKEN, JSON.stringify(gToken));
        localStorage.setItem(CLAVE_GVINC, usuario.id);
        ok(gToken.token);
      },
      error_callback: e => mal(new Error((e && e.type) || "cancelado"))
    });
    cliente.requestAccessToken({ prompt: googleVinculado() ? "" : "consent" });
  });
}

function explicarErrorGoogle(e) {
  if (e.message === "cargando") alert("Google todavía se está cargando. Espera un segundo y vuelve a tocar el botón.");
  else if (e.message === "permiso") alert("Para conectar, hace falta marcar el permiso para ver y editar los eventos de tu calendario.");
  else if (e.message === "popup_failed_to_open") alert("El navegador bloqueó la ventana de Google. Permite las ventanas emergentes de este sitio e inténtalo de nuevo.");
  else toast("No se conectó con Google Calendar.");
}

async function conectarGoogle() {
  try {
    await pedirTokenGoogle();
    toast("✅ Google Calendar conectado");
    gRango = "";
    renderTodo();
  } catch (e) {
    explicarErrorGoogle(e);
  }
  renderGoogleUI();
}

function desconectarGoogle() {
  if (!confirm("¿Desconectar Google Calendar de Orden en este dispositivo?")) return;
  if (gToken && window.google && google.accounts && google.accounts.oauth2) {
    google.accounts.oauth2.revoke(gToken.token, () => {});
  }
  olvidarGoogle();
  localStorage.removeItem(CLAVE_GVINC);
  toast("Google Calendar desconectado");
  renderTodo();
}

// Llamada a la API de Google Calendar
async function gFetch(url, opciones = {}) {
  if (!googleActivo()) throw new Error("sin-token");
  const r = await fetch(url, {
    ...opciones,
    headers: { Authorization: "Bearer " + gToken.token, "Content-Type": "application/json" }
  });
  if (r.status === 401) {
    gToken = null;
    localStorage.removeItem(CLAVE_GTOKEN);
    renderGoogleUI();
    throw new Error("sin-token");
  }
  if (r.status === 404 || r.status === 410) throw new Error("no-existe");
  if (!r.ok) throw new Error("google-" + r.status);
  return r.status === 204 ? null : r.json();
}

// ====== Leer eventos de Google para el calendario ======
function convertirEvento(e) {
  const fechas = [];
  let hora = "";
  if (e.start.date) {
    // Evento de todo el día (puede durar varios días; la fecha de fin no se incluye)
    const d = deISO(e.start.date);
    const fin = deISO((e.end && e.end.date) || e.start.date);
    do { fechas.push(aISO(d)); d.setDate(d.getDate() + 1); } while (d < fin && fechas.length < 62);
  } else {
    const ini = new Date(e.start.dateTime);
    fechas.push(aISO(ini));
    hora = `${pad(ini.getHours())}:${pad(ini.getMinutes())}`;
  }
  return {
    id: e.id,
    origen: e.recurringEventId || e.id,
    titulo: e.summary || "(Sin título)",
    fechas,
    hora,
    link: e.htmlLink || ""
  };
}

async function solicitarEventosGoogle(desde, hasta, forzar = false) {
  if (!googleConfigurado() || !googleActivo() || gCargando) return;
  const clave = desde + "|" + hasta;
  if (!forzar && clave === gRango && Date.now() - gCargadoEn < 5 * 60000) return;
  gCargando = true;
  gRango = clave;
  gCargadoEn = Date.now();
  try {
    const p = new URLSearchParams({
      timeMin: new Date(desde + "T00:00:00").toISOString(),
      timeMax: new Date(hasta + "T23:59:59").toISOString(),
      singleEvents: "true",
      orderBy: "startTime",
      maxResults: "250"
    });
    const datos = await gFetch(API_GOOGLE + "?" + p.toString());
    eventosGoogle = (datos.items || []).filter(e => e.status !== "cancelled" && e.start).map(convertirEvento);
  } catch (e) {
    console.warn("Google Calendar:", e.message);
    if (e.message !== "sin-token") toast("No se pudieron leer los eventos de Google Calendar.");
  } finally {
    gCargando = false;
  }
  renderCalendario();
}

// ====== Enviar tareas a Google ======
function eventoDeTarea(t) {
  const zona = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const ev = {
    summary: t.titulo,
    description: (t.notas ? t.notas + "\n\n" : "") + "Creado desde Orden"
  };
  if (t.hora) {
    const ini = new Date(`${t.fecha}T${t.hora}`);
    const fin = new Date(ini.getTime() + 30 * 60000);
    const local = d => `${aISO(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`;
    ev.start = { dateTime: local(ini), timeZone: zona };
    ev.end = { dateTime: local(fin), timeZone: zona };
    // Que Google avise justo a la hora de la tarea
    ev.reminders = { useDefault: false, overrides: [{ method: "popup", minutes: 0 }] };
  } else {
    const sig = deISO(t.fecha);
    sig.setDate(sig.getDate() + 1);
    ev.start = { date: t.fecha };
    ev.end = { date: aISO(sig) };
  }
  const regla = { diaria: "DAILY", semanal: "WEEKLY", mensual: "MONTHLY" }[t.repetir];
  if (regla) ev.recurrence = ["RRULE:FREQ=" + regla];
  return ev;
}

async function enviarAGoogle(t) {
  if (!t.fecha) return;
  if (!googleConfigurado()) {
    window.open(urlGoogleCalendar(t), "_blank", "noopener");
    return;
  }
  if (!googleActivo()) {
    try { await pedirTokenGoogle(); }
    catch (e) {
      if (e.message === "cargando") window.open(urlGoogleCalendar(t), "_blank", "noopener");
      else explicarErrorGoogle(e);
      return;
    }
  }
  // Si la tarea ya fue enviada por la otra persona, se agrega a tu calendario sin tocar el vínculo de ella
  const vinculoPropio = !t.googleId || t.googleDe === usuario.id;
  try {
    let ev = null;
    if (t.googleId && t.googleDe === usuario.id) {
      try {
        ev = await gFetch(`${API_GOOGLE}/${encodeURIComponent(t.googleId)}`, { method: "PUT", body: JSON.stringify(eventoDeTarea(t)) });
      } catch (e) {
        if (e.message !== "no-existe") throw e; // si lo borraste en Google, se vuelve a crear
      }
    }
    const actualizado = !!ev;
    if (!ev) ev = await gFetch(API_GOOGLE, { method: "POST", body: JSON.stringify(eventoDeTarea(t)) });
    if (vinculoPropio && ev.id !== t.googleId) {
      t.googleId = ev.id;
      t.googleDe = usuario.id;
      await ejecutar(db.from("tareas").update({ google_id: ev.id, google_de: usuario.id }).eq("id", t.id),
        "No se pudo guardar el vínculo con Google Calendar");
    }
    toast(actualizado ? "📅 Actualizada en tu Google Calendar" : "📅 Listo, está en tu Google Calendar");
    gRango = "";
    renderTodo();
  } catch (e) {
    console.error(e);
    if (e.message === "sin-token") toast("La conexión con Google venció. Toca 📅 de nuevo para reconectar.");
    else toast("No se pudo enviar a Google Calendar.");
  }
}

// Tras editar una tarea: actualizar su evento en Google (si lo tiene)
async function actualizarEnGoogle(t) {
  if (!t.googleId || t.googleDe !== usuario.id || !googleConfigurado()) return;
  if (!t.fecha) { // le quitaste la fecha: se quita también de Google
    if (await borrarDeGoogle(t)) {
      t.googleId = ""; t.googleDe = "";
      db.from("tareas").update({ google_id: null, google_de: null }).eq("id", t.id).then(() => {});
    }
    return;
  }
  if (!googleActivo()) {
    toast("Para actualizar el evento en Google Calendar, toca 📅 en la tarea.");
    return;
  }
  try {
    await gFetch(`${API_GOOGLE}/${encodeURIComponent(t.googleId)}`, { method: "PUT", body: JSON.stringify(eventoDeTarea(t)) });
    gRango = "";
    renderCalendario();
  } catch (e) {
    toast("No se pudo actualizar el evento en Google Calendar.");
  }
}

// Al borrar una tarea: quitar su evento de Google. Devuelve true si ya no queda en Google.
async function borrarDeGoogle(t) {
  if (!t.googleId || t.googleDe !== usuario.id || !googleConfigurado()) return true;
  if (!googleActivo()) {
    toast("El evento sigue en tu Google Calendar. Bórralo desde ahí, o reconecta Google antes de borrar.");
    return false;
  }
  try {
    await gFetch(`${API_GOOGLE}/${encodeURIComponent(t.googleId)}`, { method: "DELETE" });
  } catch (e) {
    if (e.message !== "no-existe") { toast("No se pudo borrar el evento de Google Calendar."); return false; }
  }
  gRango = "";
  return true;
}

// ====== Estado visible (Ajustes y barra del calendario) ======
const btnGoogle = $("btn-google");
const btnGoogleSalir = $("btn-google-salir");
const textoGoogle = $("google-estado");

btnGoogle.addEventListener("click", conectarGoogle);
btnGoogleSalir.addEventListener("click", desconectarGoogle);

function renderGoogleUI() {
  if (!usuario) return;
  const barraCal = $("cal-google");
  barraCal.innerHTML = "";
  barraCal.hidden = true;

  if (!googleConfigurado()) {
    textoGoogle.textContent = "La conexión con Google Calendar todavía no está configurada. Mientras tanto, el botón 📅 de cada tarea abre Google Calendar con la tarea lista para guardar.";
    btnGoogle.hidden = true;
    btnGoogleSalir.hidden = true;
    return;
  }

  if (googleActivo()) {
    textoGoogle.textContent = "✅ Conectado. Tus eventos de Google aparecen en el calendario de Orden, y con el botón 📅 de cada tarea la envías a tu Google Calendar (que además te avisa a la hora).";
    btnGoogle.hidden = true;
    btnGoogleSalir.hidden = false;
    barraCal.append(el("span", "", "🗓️ Mostrando tu Google Calendar"));
    const b = el("button", "icono-mini secundario", "↻ Actualizar");
    b.type = "button";
    b.addEventListener("click", () => { gRango = ""; renderCalendario(); });
    barraCal.append(b);
    barraCal.hidden = false;
  } else if (googleVinculado()) {
    textoGoogle.textContent = "Por seguridad, Google pide confirmar la conexión cada tanto. Toca Reconectar para volver a ver tus eventos.";
    btnGoogle.textContent = "🔄 Reconectar";
    btnGoogle.hidden = false;
    btnGoogleSalir.hidden = false;
    const b = el("button", "icono-mini", "🔄 Ver mis eventos de Google");
    b.type = "button";
    b.addEventListener("click", conectarGoogle);
    barraCal.append(b);
    barraCal.hidden = false;
  } else {
    textoGoogle.textContent = "Conecta tu cuenta de Google para ver tus eventos en el calendario de Orden y enviar tus tareas a Google Calendar.";
    btnGoogle.textContent = "Conectar con Google";
    btnGoogle.hidden = false;
    btnGoogleSalir.hidden = true;
  }
}

// Revisar cada minuto si el permiso de Google venció
setInterval(() => {
  if (gToken && !googleActivo()) { gToken = null; eventosGoogle = []; renderGoogleUI(); renderCalendario(); }
}, 60000);
