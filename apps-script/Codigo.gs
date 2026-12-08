// Damiana Digital · Receptor del formulario de damianadigital.com
// Guarda cada envío en la hoja "Leads" y avisa por correo.
// Instalación: Extensiones → Apps Script en la hoja de leads, pega este código,
// Implementar → Nueva implementación → App web (Ejecutar como: yo; Acceso: cualquier usuario).

const AVISAR_A = 'hola@damianadigital.com';
const CAMPOS = ['nombre', 'empresa', 'telefono', 'correo', 'necesita', 'sector', 'mensaje', 'pagina'];

function doPost(e) {
  const p = (e && e.parameter) || {};
  const motivo = filtro_(p);
  if (motivo) { guardarFiltrado_(p, motivo); return salida_(); } // bots y spam: no avisa por correo
  const limpio = k => {
    const v = String(p[k] || '').slice(0, 2000);
    return /^[=+\-@]/.test(v) ? "'" + v : v; // evita fórmulas en la hoja
  };
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const libro = SpreadsheetApp.getActiveSpreadsheet();
    const hoja = libro.getSheetByName('Leads') || libro.insertSheet('Leads');
    if (hoja.getLastRow() === 0) {
      hoja.appendRow(['Fecha', 'Nombre', 'Empresa', 'Teléfono', 'Correo', 'Necesita', 'Sector', 'Mensaje', 'Página', 'Estado']);
      hoja.setFrozenRows(1);
    }
    hoja.appendRow([new Date()].concat(CAMPOS.map(limpio), ['Nuevo']));
  } finally {
    lock.releaseLock();
  }
  const cuerpo = [
    'Nuevo contacto desde damianadigital.com', '',
    'Nombre: ' + (p.nombre || ''),
    'Empresa: ' + (p.empresa || ''),
    'Teléfono: ' + (p.telefono || ''),
    'Correo: ' + (p.correo || ''),
    'Necesita: ' + (p.necesita || ''),
    'Sector: ' + (p.sector || ''), '',
    'Mensaje:', (p.mensaje || '—'), '',
    'Hoja de leads: ' + SpreadsheetApp.getActiveSpreadsheet().getUrl()
  ].join('\n');
  const correoOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.correo || '');
  MailApp.sendEmail({
    to: AVISAR_A,
    subject: 'Nuevo lead: ' + (p.nombre || 'Sin nombre') + (p.empresa ? ' · ' + p.empresa : ''),
    body: cuerpo,
    replyTo: correoOk ? p.correo : AVISAR_A,
    name: 'Sitio Damiana Digital'
  });
  return salida_();
}

function doGet() { return salida_(); }

function salida_() {
  return ContentService.createTextOutput(JSON.stringify({ ok: true })).setMimeType(ContentService.MimeType.JSON);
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
  if (/[\u0400-\u04FF\u4E00-\u9FFF]/.test(texto)) return 'alfabeto';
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
