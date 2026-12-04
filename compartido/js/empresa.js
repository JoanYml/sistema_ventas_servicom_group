// ============================================================
//  Datos de la empresa
//  Reemplaza todo lo que está entre [corchetes] con tus datos reales.
//  Se usan en el pie de página, en el checkout y en la página legal.
//
//  Las direcciones y horarios de las sucursales donde se recoge
//  un pedido se editan en el panel: Pedidos → Envíos y recojo.
// ============================================================
const EMPRESA={
  nombreComercial:"Servicom Group",
  razonSocial:"[RAZÓN SOCIAL]",
  ruc:"[RUC]",
  domicilioFiscal:"[DIRECCIÓN DEL DOMICILIO FISCAL]",
  telefono:"[TELÉFONO]",
  // Número de WhatsApp con código de país, solo dígitos. Ej.: "51987654321"
  whatsapp:"[WHATSAPP]",
  correo:"[CORREO DE ATENCIÓN]",
  horario:"[HORARIO DE ATENCIÓN]",
  // Enlace que te da Indecopi al registrarte en "Tu Libro de Reclamaciones":
  // https://consumidor.indecopi.gob.pe/tulibro
  libroReclamaciones:"[ENLACE DEL LIBRO DE RECLAMACIONES]",
  // Plazo de entrega a domicilio que muestras al cliente
  plazoEntrega:"[1 a 3 días hábiles]",
  // Código de inscripción del banco de datos de clientes ante la Autoridad
  // Nacional de Protección de Datos Personales (Ley 29733)
  registroBancoDatos:"[CÓDIGO DE INSCRIPCIÓN]",
  // Plazos de tu política de cambios y garantías
  diasCambio:"[7]",
  mesesGarantia:"[12]",
  // Fecha de la última actualización de los textos legales
  actualizacionLegal:"[FECHA]"
};

// true cuando el dato todavía es un marcador sin reemplazar
function empresaPendiente(valor){return !valor||/^\[.*\]$/.test(String(valor).trim())}
