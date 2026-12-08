// Damiana Digital · Receptor del formulario de damianadigital.com
// Guarda cada envío en la hoja "Leads" y avisa por correo.
// Instalación: Extensiones → Apps Script en la hoja de leads, pega este código,
// Implementar → Nueva implementación → App web (Ejecutar como: yo; Acceso: cualquier usuario).

const AVISAR_A = 'hola@damianadigital.com';
const CAMPOS = ['nombre', 'empresa', 'telefono', 'correo', 'necesita', 'sector', 'mensaje', 'pagina'];

function doPost(e) {
  const p = (e && e.parameter) || {};
  if (p.website) return salida_(); // trampa para bots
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
