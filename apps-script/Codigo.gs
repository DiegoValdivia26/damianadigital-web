// Damiana Digital · Receptor del formulario de damianadigital.com
// Guarda cada envío en la hoja "Leads", avisa por correo y filtra bots/spam.
// Para actualizar: pega este código, guarda y ve a Implementar → Administrar implementaciones →
// lápiz → Versión: Nueva versión → Implementar (así la URL no cambia). Autoriza los permisos que pida.

const AVISAR_A = 'hola@damianadigital.com';
const CAMPOS = ['nombre', 'empresa', 'telefono', 'correo', 'necesita', 'sector', 'mensaje', 'pagina'];
const ENCABEZADOS = ['Fecha', 'Nombre', 'Empresa', 'Teléfono', 'Correo', 'Necesita', 'Sector', 'Mensaje', 'Página', 'Estado', 'WhatsApp', 'Revisión'];

function doPost(e) {
  const p = (e && e.parameter) || {};
  const motivo = filtro_(p);
  if (motivo) { guardarFiltrado_(p, motivo); return salida_(); } // bots y spam: no avisa por correo

  const digitos = String(p.telefono || '').replace(/\D/g, '');
  const correoFormato = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.correo || '');
  const correoReal = correoFormato && dominioRecibeCorreo_(String(p.correo).split('@').pop());
  const telOk = digitos.length >= 8 && digitos.length <= 15;
  const notas = [];
  if (p.correo && !correoReal) notas.push('Correo: el dominio no recibe correo, revisar');
  if (p.telefono && !telOk) notas.push('Teléfono incompleto');
  if (!notas.length) notas.push('OK');
  // Sin un solo dato de contacto que funcione: no vale como lead
  if (!telOk && !correoReal) { guardarFiltrado_(p, 'sin contacto real'); return salida_(); }

  const limpio = k => {
    const v = String(p[k] || '').slice(0, 2000);
    return /^[=+\-@]/.test(v) ? "'" + v : v; // evita fórmulas en la hoja
  };
  const wa = telOk ? '=HYPERLINK("https://wa.me/' + digitos + '";"Abrir chat")' : '';
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const libro = SpreadsheetApp.getActiveSpreadsheet();
    const hoja = libro.getSheetByName('Leads') || libro.insertSheet('Leads');
    if (hoja.getLastRow() === 0) { hoja.appendRow(ENCABEZADOS); hoja.setFrozenRows(1); }
    else if (hoja.getRange(1, 11).getValue() === '') hoja.getRange(1, 11, 1, 2).setValues([['WhatsApp', 'Revisión']]);
    hoja.appendRow([new Date()].concat(CAMPOS.map(limpio), ['Nuevo', wa, notas.join(' · ')]));
  } finally {
    lock.releaseLock();
  }
  const cuerpo = [
    'Nuevo contacto desde damianadigital.com', '',
    'Nombre: ' + (p.nombre || ''),
    'Empresa: ' + (p.empresa || ''),
    'Teléfono: ' + (p.telefono || '') + (telOk ? '  →  https://wa.me/' + digitos : ''),
    'Correo: ' + (p.correo || '') + (p.correo && !correoReal ? '  (ojo: ese dominio no recibe correo)' : ''),
    'Necesita: ' + (p.necesita || ''),
    'Sector: ' + (p.sector || ''), '',
    'Mensaje:', (p.mensaje || '—'), '',
    'Hoja de leads: ' + SpreadsheetApp.getActiveSpreadsheet().getUrl()
  ].join('\n');
  MailApp.sendEmail({
    to: AVISAR_A,
    subject: 'Nuevo lead: ' + (p.nombre || 'Sin nombre') + (p.empresa ? ' · ' + p.empresa : ''),
    body: cuerpo,
    replyTo: correoReal ? p.correo : AVISAR_A,
    name: 'Sitio Damiana Digital'
  });
  return salida_();
}

function doGet() { return salida_(); }

function salida_() {
  return ContentService.createTextOutput(JSON.stringify({ ok: true })).setMimeType(ContentService.MimeType.JSON);
}

// ¿El dominio del correo tiene servidores de correo (registros MX)? Consulta DNS pública de Google.
function dominioRecibeCorreo_(dominio) {
  dominio = String(dominio || '').toLowerCase().trim();
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(dominio)) return false;
  const cache = CacheService.getScriptCache(), clave = 'mx_' + dominio, guardado = cache.get(clave);
  if (guardado) return guardado === '1';
  let ok = true; // si la consulta falla, no castigamos al lead
  try {
    const r = UrlFetchApp.fetch('https://dns.google/resolve?type=MX&name=' + encodeURIComponent(dominio), { muteHttpExceptions: true });
    if (r.getResponseCode() === 200) {
      const j = JSON.parse(r.getContentText());
      ok = j.Status === 0 && (j.Answer || []).some(a => a.type === 15);
    }
  } catch (x) {}
  cache.put(clave, ok ? '1' : '0', 21600);
  return ok;
}

// ---------- Protección contra bots y spam ----------
function filtro_(p) {
  if (p.website) return 'trampa';
  if (p.tk !== 'dd-web-1') return 'sin token';
  if (Number(p.t || 0) < 3) return 'muy rápido';
  const nombre = String(p.nombre || '').trim();
  if (nombre.length < 2 || nombre.length > 80) return 'nombre';
  const digitos = String(p.telefono || '').replace(/\D/g, '');
  const correoOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.correo || '');
  if (!correoOk && digitos.length < 8) return 'sin contacto válido';
  const texto = [p.nombre, p.empresa, p.mensaje].join(' ');
  if ((texto.match(/https?:\/\/|www\./gi) || []).length > 1) return 'enlaces';
  if (/[Ѐ-ӿ一-鿿]/.test(texto)) return 'alfabeto';
  const cache = CacheService.getScriptCache();
  const clave = 'c_' + (digitos || String(p.correo).toLowerCase());
  if (cache.get(clave)) return 'repetido';
  cache.put(clave, '1', 600); // mismo contacto: 1 envío cada 10 min
  const hora = 'h_' + Utilities.formatDate(new Date(), 'GMT', 'yyyyMMddHH');
  const n = Number(cache.get(hora) || 0) + 1;
  cache.put(hora, String(n), 3600);
  if (n > 30) return 'demasiados por hora';
  return '';
}

function guardarFiltrado_(p, motivo) {
  const libro = SpreadsheetApp.getActiveSpreadsheet();
  const hoja = libro.getSheetByName('Filtrados') || libro.insertSheet('Filtrados');
  if (hoja.getLastRow() === 0) hoja.appendRow(['Fecha', 'Motivo', 'Nombre', 'Teléfono', 'Correo', 'Mensaje']);
  if (hoja.getLastRow() > 2000) return;
  const v = x => { x = String(x || '').slice(0, 500); return /^[=+\-@]/.test(x) ? "'" + x : x; };
  hoja.appendRow([new Date(), motivo, v(p.nombre), v(p.telefono), v(p.correo), v(p.mensaje)]);
}
