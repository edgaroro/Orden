// =====================================================================
// Arranque de la app
// =====================================================================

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
