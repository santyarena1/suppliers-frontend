/**
 * Qué hay de nuevo en NODO, para los comercios. Cada cambio que ven los
 * usuarios suma una entrada ARRIBA de todo y sube APP_VERSION:
 * - nueva función → sube el segundo número (2.7.0 → 2.8.0)
 * - solo arreglos o ajustes → sube el tercero (2.7.0 → 2.7.1)
 * El modal "Qué hay de nuevo" se abre una vez por versión nueva.
 * Solo lo que el comercio nota: nada de cambios internos ni del superadmin.
 */

export type ChangeKind = "new" | "improved" | "fixed";

export interface ChangelogEntry {
  version: string;
  /** YYYY-MM-DD */
  date: string;
  /** Lo más importante de la versión, en una línea. */
  title: string;
  changes: { kind: ChangeKind; text: string }[];
}

export const CHANGE_KIND_LABEL: Record<ChangeKind, string> = {
  new: "Nuevo",
  improved: "Mejora",
  fixed: "Arreglo",
};

export const CHANGELOG: ChangelogEntry[] = [
  {
    version: "2.41.3",
    date: "2026-12-29",
    title: "Las búsquedas por la API vuelven a ser al instante",
    changes: [
      { kind: "fixed", text: "Los sistemas conectados a NODO (como AcuStock) ya no esperan 15 a 30 segundos en la primera búsqueda: el catálogo se actualiza por detrás mientras se responde al instante. El carrito y los pedidos siguen usando siempre los precios al día." },
    ],
  },
  {
    version: "2.41.2",
    date: "2026-12-29",
    title: "Carritos más rápidos y percepciones bien calculadas",
    changes: [
      { kind: "improved", text: "Los carritos de los distribuidores se arman más rápido: el mismo carrito ya no se cotiza varias veces seguidas en cada pestaña o computadora." },
      { kind: "improved", text: "New Bytes ya no espera a bajar su catálogo completo para mostrarte el carrito." },
      { kind: "fixed", text: "Si Invid rechaza un producto por falta de stock, NODO marca ese solo y cotiza el resto. Antes se caía toda la cotización." },
      { kind: "fixed", text: "Un corte de conexión con Invid ya no aparece como producto sin stock." },
      { kind: "fixed", text: "El % de percepción de IIBB que NODO toma del carrito ya no se infla con el envío (por ejemplo 7,7% en lugar de 7%)." },
      { kind: "fixed", text: "Si el catálogo de New Bytes se corta al actualizar, NODO conserva el que tenías en vez de reemplazarlo por una lista incompleta." },
    ],
  },
  {
    version: "2.41.1",
    date: "2026-12-09",
    title: "Pedidos a Air más firmes",
    changes: [
      { kind: "fixed", text: "Si Air corta la conexión mientras se cargan la sucursal o el vendedor del pedido, NODO reintenta solo en vez de dejar el pedido como fallido." },
    ],
  },
  {
    version: "2.41.0",
    date: "2026-12-07",
    title: "Categorías ordenadas y fichas más completas",
    changes: [
      { kind: "new", text: "Las categorías de búsqueda ahora son las mismas para todos los distribuidores: «Componentes de PC › Placas de video», «Periféricos › Mouses»… Elegís una rama y ves todo lo que cuelga de ella, venga de quien venga." },
      { kind: "improved", text: "Cada producto muestra su categoría ordenada en la tarjeta y en la ficha; tocándola ves el resto de esa categoría." },
      { kind: "improved", text: "Miles de productos suman descripción y especificaciones técnicas que el distribuidor no traía, revisadas contra la página del fabricante." },
    ],
  },
  {
    version: "2.40.2",
    date: "2026-12-05",
    title: "Proveedores con la conexión rechazada, siempre a la vista",
    changes: [
      { kind: "fixed", text: "Un distribuidor que rechazó la cuenta ya no desaparece: sigue en el menú con un punto ámbar, en «Agregar proveedor» como «Conectados que necesitan revisión» y en el inicio, para corregir los datos." },
      { kind: "fixed", text: "Masnet: las medidas en pulgadas (110\") ya no salen con comillas dobles." },
    ],
  },
  {
    version: "2.40.1",
    date: "2026-12-05",
    title: "Masnet e Invid: conexión corregida",
    changes: [
      { kind: "fixed", text: "Masnet ya trae el catálogo aunque el User ID se haya cargado solo con los números (sin «api-»)." },
      { kind: "improved", text: "Si Invid no acepta la cuenta, NODO avisa que el usuario tiene que ser el CUIT (11 números, sin guiones) en vez de un error técnico." },
    ],
  },
  {
    version: "2.40.0",
    date: "2026-12-04",
    title: "Espacios de marca con su estética y catálogo completo",
    changes: [
      { kind: "new", text: "Las marcas pueden importar su catálogo: cada producto con descripción, especificaciones, links a la ficha oficial y fecha de llegada, vinculado solo con sus distribuidores." },
      { kind: "improved", text: "El espacio de cada marca toma sus colores y su tipografía en toda la página, y su catálogo se ve por categoría con la ficha de cada producto." },
    ],
  },
  {
    version: "2.39.0",
    date: "2026-12-03",
    title: "Sistemas de gestión comprobados",
    changes: [
      { kind: "new", text: "En «Conectá tu sistema de gestión» ahora ves los sistemas que ya funcionan con NODO. Arrancamos con AcuStock: tocá «Consultar» y te lo conectamos, o «Conocer AcuStock» para ver de qué se trata." },
    ],
  },
  {
    version: "2.38.3",
    date: "2026-12-03",
    title: "Armador de PC más claro",
    changes: [
      { kind: "improved", text: "Botones con nombres claros: «Abrir guardado», «Guardar armado», «Guardar como plantilla» y «Armado nuevo», que ahora te pregunta antes de borrar lo que elegiste." },
      { kind: "improved", text: "«Ver resumen» siempre a mano al lado de los pasos. En el resumen ves qué piezas te faltan elegir y vas a cada una con un clic." },
      { kind: "improved", text: "Nombre del armado y cliente con su título, cuántas piezas llevás elegidas, y los botones de abajo te dicen a qué paso vas." },
    ],
  },
  {
    version: "2.38.2",
    date: "2026-12-03",
    title: "Armador de PC: sacar una pieza con un clic",
    changes: [
      { kind: "fixed", text: "Ya podés sacar una pieza que elegiste: con la X al lado de cada pieza en «Tu armado» y en la revisión, o con «Quitar del armado» en la tarjeta del producto. En la revisión también sacás los extras y las líneas libres." },
    ],
  },
  {
    version: "2.38.1",
    date: "2026-12-03",
    title: "Armador de PC: el armado automático, en pausa",
    changes: [
      { kind: "improved", text: "Sacamos por ahora el armado automático por gama del Armador de PC mientras lo mejoramos. Armar pieza por pieza, el chequeo de compatibilidad y el presupuesto en PDF siguen igual." },
    ],
  },
  {
    version: "2.38.0",
    date: "2026-12-02",
    title: "Pedidos por WhatsApp al vendedor del distribuidor",
    changes: [
      { kind: "new", text: "Con los distribuidores que toman pedidos por WhatsApp, al confirmar el pedido elegís a qué vendedor mandárselo y se abre WhatsApp con el mensaje listo. NODO recuerda el último que elegiste." },
      { kind: "improved", text: "Un código de un distribuidor que todavía no aparece en NODO ahora te lo suma a tus proveedores con su lista de precios." },
    ],
  },
  {
    version: "2.37.0",
    date: "2026-12-02",
    title: "El dólar oficial, siempre a la vista",
    changes: [
      { kind: "new", text: "Abajo del menú ves el dólar oficial del Banco Nación (venta) y a qué hora se actualizó. Si pasás tus precios con otro dólar, también te muestra cuál y a cuánto. Tocándolo vas a Configuración para cambiarlo." },
    ],
  },
  {
    version: "2.36.5",
    date: "2026-12-02",
    title: "Locales de venta sin «0 con stock»",
    changes: [
      { kind: "fixed", text: "En tu lista de proveedores, los locales de venta ya no muestran «0 con stock»: NODO no conoce su stock real, solo lo que publican." },
    ],
  },
  {
    version: "2.36.4",
    date: "2026-12-02",
    title: "Locales de venta claros en tu lista de proveedores",
    changes: [
      { kind: "fixed", text: "Un local de venta recién sumado ya no dice «apliques una lista» ni muestra «Subir lista»: avisa que está trayendo sus productos y después queda «Se actualiza solo», con el botón «Tu descuento»." },
    ],
  },
  {
    version: "2.36.3",
    date: "2026-12-02",
    title: "Textos más claros en proveedores",
    changes: [
      { kind: "improved", text: "Al sumar un proveedor por lista ya no aparece el campo «Markup», que no cambiaba ningún precio: tus márgenes se arman en «Márgenes de venta»." },
      { kind: "improved", text: "Donde decía «sync» ahora dice «actualización», y se explica en palabras simples la diferencia entre un proveedor automático y uno por lista." },
    ],
  },
  {
    version: "2.36.2",
    date: "2026-12-01",
    title: "Proveedores por lista: abren donde corresponde",
    changes: [
      {
        kind: "fixed",
        text: "Los proveedores por lista y los locales de venta ya no abren en «Configuración» como si faltara cargar una cuenta: abren en su lista o en «Tu descuento».",
      },
    ],
  },
  {
    version: "2.36.1",
    date: "2026-12-01",
    title: "Locales de venta más claros",
    changes: [
      {
        kind: "improved",
        text: "Al sumar un local de venta (como The Gamer Shop o Compra Gamer) te avisamos mientras traemos sus productos, que la primera vez tarda unos minutos. La pantalla se actualiza sola.",
      },
      {
        kind: "improved",
        text: "La pestaña «Tu descuento» explica para qué es: si el local te vende más barato que lo que publica, cargás cuánto y ves tu precio real. Si no te hace descuento, no hace falta tocar nada.",
      },
      {
        kind: "fixed",
        text: "En un local de venta ya no aparecen «Con stock», «Lista de precios», «Listas» ni «Pedidos», que no aplicaban.",
      },
    ],
  },
  {
    version: "2.36.0",
    date: "2026-12-01",
    title: "El plan se activa solo al pagar con Mercado Pago",
    changes: [
      {
        kind: "new",
        text: "Cuando pagás el plan con Mercado Pago, se registra solo y tu cuenta queda activa apenas se aprueba el pago. No hace falta tocar «Ya pagué» ni esperar a que lo confirmemos.",
      },
      {
        kind: "improved",
        text: "Si pagaste con Mercado Pago y cargás el número de operación en «Ya pagué», lo buscamos al momento y, si está aprobado, el plan se activa ahí mismo.",
      },
    ],
  },
  {
    version: "2.35.5",
    date: "2026-11-30",
    title: "El recorrido deja el carrito limpio",
    changes: [
      {
        kind: "fixed",
        text: "Al terminar el recorrido guiado se borra de verdad el producto de prueba del carrito, también en las otras PCs y pestañas del local.",
      },
      {
        kind: "fixed",
        text: "Si reabrís el recorrido con «Qué hay de nuevo» abierto, se cierra y no tapa los pasos.",
      },
    ],
  },
  {
    version: "2.35.4",
    date: "2026-11-30",
    title: "Textos más claros en el alta y el recorrido",
    changes: [
      {
        kind: "improved",
        text: "Los avisos de la prueba gratis hablan de la prueba: ya no te piden «regularizar el pago» si todavía no terminó.",
      },
      {
        kind: "improved",
        text: "«Terminar el recorrido» desde Primeros pasos avisa antes que se borran los datos de ejemplo, igual que «Salir del recorrido».",
      },
      {
        kind: "improved",
        text: "Pantalla del código, alta del comercio y pasos del recorrido con textos más claros, y el camino correcto para repetirlo: Configuración → Ayuda y recorrido.",
      },
    ],
  },
  {
    version: "2.35.3",
    date: "2026-11-30",
    title: "Primeros pasos más prolijos",
    changes: [
      {
        kind: "fixed",
        text: "Al terminar el recorrido guiado, el carrito queda vacío: ya no quedan productos de los distribuidores de prueba.",
      },
      {
        kind: "fixed",
        text: "Los días de prueba que quedan son los mismos en el aviso de arriba y en Plan y facturación.",
      },
      {
        kind: "improved",
        text: "Pagar con Mercado Pago aclara que se abre la suscripción mensual con débito automático y que el importe en pesos lo ves ahí antes de confirmar.",
      },
    ],
  },
  {
    version: "2.35.2",
    date: "2026-11-30",
    title: "Recorrido guiado con productos de prueba",
    changes: [
      {
        kind: "fixed",
        text: "En el recorrido guiado de un comercio nuevo, la búsqueda podía no traer ningún producto de los distribuidores de prueba y no se podía seguir al paso del carrito.",
      },
    ],
  },
  {
    version: "2.35.1",
    date: "2026-11-30",
    title: "Registrarse con otra sesión abierta",
    changes: [
      {
        kind: "fixed",
        text: "Si te registrabas en un navegador donde ya había otra cuenta abierta, en vez de pedirte el código te llevaba a la cuenta anterior. Ahora el formulario avisa que esa sesión se va a cerrar y te deja confirmar el mail de la cuenta nueva.",
      },
    ],
  },
  {
    version: "2.35.0",
    date: "2026-11-30",
    title: "Registrarse y pagar el plan, más claro",
    changes: [
      {
        kind: "improved",
        text: "Si al registrarte escribiste mal el mail, lo corregís desde la pantalla del código con tu usuario y contraseña, sin perder el nombre de usuario. Los errores del formulario dicen exactamente qué hay que cambiar, y el botón para reenviar el código muestra cuánto falta.",
      },
      {
        kind: "improved",
        text: "Durante la prueba gratis de NODO Pro ves cuántos días te quedan. Al volver de Mercado Pago te mostramos si el pago se aprobó, quedó pendiente o falló, y avisamos al equipo de NODO sin que tengas que tocar «Ya pagué».",
      },
      {
        kind: "fixed",
        text: "Si el link de pago es el genérico de Mercado Pago, se muestra el importe exacto a pagar. Si entrás sin haber confirmado el mail, te llega un código nuevo al momento.",
      },
    ],
  },
  {
    version: "2.34.0",
    date: "2026-11-30",
    title: "New Bytes: garantías, números de serie y tu vendedor",
    changes: [
      {
        kind: "new",
        text: "En la cuenta de New Bytes hay una pestaña Garantías con tus gestiones de postventa: estado, devolución y, en Ver más, cada producto con su número de serie, la falla, el diagnóstico y la resolución.",
      },
      {
        kind: "new",
        text: "En Mis pedidos de New Bytes, Ver más muestra los números de serie de cada producto entregado.",
      },
      {
        kind: "new",
        text: "Arriba de la cuenta de New Bytes aparece tu vendedor asignado, con WhatsApp, mail y teléfono.",
      },
      {
        kind: "improved",
        text: "En el carrito de New Bytes, al tildar Drop se ve cuánto suma New Bytes por el servicio de dropshipping antes de confirmar.",
      },
    ],
  },
  {
    version: "2.33.0",
    date: "2026-11-26",
    title: "El carrito recuerda las opciones de tu último pedido",
    changes: [
      {
        kind: "new",
        text: "Al confirmar en Air, Elit, Invid, New Bytes, Polytech, Distecna, Solution Box, New Tree o Grupo Núcleo, el próximo pedido a ese distribuidor ya viene con lo mismo elegido: vendedor, sucursal, depósito, dirección, forma de pago, entrega, transporte y observaciones. Si alguna opción ya no existe en el portal, queda la que propone el distribuidor.",
      },
    ],
  },
  {
    version: "2.32.0",
    date: "2026-11-26",
    title: "Solo precios confirmados: lo desactualizado deja de mostrarse",
    changes: [
      {
        kind: "improved",
        text: "Un producto de un distribuidor cuyo precio no se confirmó en las últimas sincronizaciones (portal caído, cuenta pausada, sincronización cortada) deja de mostrarse hasta que vuelva a llegar. Como mucho espera 48 horas, y nunca menos de 12 para cubrir la noche.",
      },
      {
        kind: "improved",
        text: "Los locales sumados como proveedor solo muestran lo que el local publicó en las últimas 24 horas, igual que la búsqueda de locales.",
      },
    ],
  },
  {
    version: "2.31.2",
    date: "2026-11-26",
    title: "Compra Gamer: solo lo que está publicado hoy",
    changes: [
      {
        kind: "fixed",
        text: "Los productos que Compra Gamer dejó de vender ya no aparecen. Quedaban con precio viejo, sin foto, y con ellos en el carrito no salía el botón «Armar carrito en Compra Gamer».",
      },
    ],
  },
  {
    version: "2.31.1",
    date: "2026-11-25",
    title: "Los locales sumados muestran su logo en todo NODO",
    changes: [
      {
        kind: "fixed",
        text: "El logo de un local sumado como proveedor ahora se ve también en tu lista de proveedores, la búsqueda y el carrito.",
      },
    ],
  },
  {
    version: "2.31.0",
    date: "2026-11-25",
    title: "Armar carrito en Compra Gamer queda como pedido en NODO",
    changes: [
      {
        kind: "new",
        text: "En el carrito, «Armar carrito en Compra Gamer» guarda el pedido en NODO y abre su web con los productos cargados. Lo ves en Pedidos como cualquier otro.",
      },
      {
        kind: "fixed",
        text: "Los precios de los locales se muestran como los publican, con el IVA adentro: no cambian al ver precios con o sin IVA y dicen «IVA incl.».",
      },
    ],
  },
  {
    version: "2.30.4",
    date: "2026-11-25",
    title: "Se guarda el envío del proveedor y los locales tienen logo",
    changes: [
      {
        kind: "fixed",
        text: "Guardar la configuración de un proveedor con formas de envío cargadas daba «Error de validación». Ya se guarda.",
      },
      {
        kind: "improved",
        text: "Los locales de venta muestran su logo al sumarlos y en tus proveedores.",
      },
    ],
  },
  {
    version: "2.30.3",
    date: "2026-11-25",
    title: "Los locales de venta, también en «Agregar proveedor»",
    changes: [
      {
        kind: "improved",
        text: "En «Agregar proveedor» ahora aparecen los locales de venta (los de HardGamers y Compra Gamer), marcados como «Local» para que no se confundan con un distribuidor. Los sumás desde ahí y te lleva a cargarle el descuento.",
      },
    ],
  },
  {
    version: "2.30.2",
    date: "2026-11-25",
    title: "Compra Gamer con fotos",
    changes: [
      {
        kind: "fixed",
        text: "Los productos de Compra Gamer ahora muestran su foto en la búsqueda y en la ficha.",
      },
    ],
  },
  {
    version: "2.30.1",
    date: "2026-11-25",
    title: "Los locales sumados muestran todo su catálogo",
    changes: [
      {
        kind: "fixed",
        text: "Al sumar un local, sus productos ya no quedan ocultos por «sin stock» (los locales solo publican lo que tienen) y la pantalla no te deja esperando: el catálogo se copia en un par de minutos.",
      },
    ],
  },
  {
    version: "2.30.0",
    date: "2026-11-25",
    title: "Sumá locales como proveedores, con tus descuentos",
    changes: [
      {
        kind: "new",
        text: "En Proveedores → «Sumar un local» elegís cualquiera de los locales que NODO lee (HardGamers, Compra Gamer y más) y aparece como un proveedor: lo ves en la búsqueda, en comparar precios y en el carrito.",
      },
      {
        kind: "new",
        text: "Descuentos por proveedor de lista o local: uno general y los que quieras por marca o por categoría (gana el de la marca, después el de la categoría). Están en la pestaña «Descuentos» de cada proveedor.",
      },
      {
        kind: "new",
        text: "Compra Gamer: desde el carrito de NODO abrís su carrito con los productos ya cargados; entrás con tu cuenta y pagás ahí.",
      },
    ],
  },
  {
    version: "2.29.6",
    date: "2026-11-24",
    title: "Los pedidos a Invid vuelven a funcionar",
    changes: [
      {
        kind: "fixed",
        text: "Invid cambió la forma de cargar productos en su carrito y NODO no podía armar ni confirmar pedidos. Ya se adaptó: podés verificar y confirmar pedidos a Invid como siempre.",
      },
    ],
  },
  {
    version: "2.29.5",
    date: "2026-11-19",
    title: "NODO Pro baja a USD 30 por mes",
    changes: [
      { kind: "improved", text: "NODO Pro pasa a costar USD 30 por mes y NODO Custom arranca desde USD 55 por mes." },
    ],
  },
  {
    version: "2.29.4",
    date: "2026-11-19",
    title: "Invid: el saldo dice si es deuda o a favor",
    changes: [
      { kind: "fixed", text: "Invid: el saldo de la cuenta corriente ya no aparece en rojo cuando es a tu favor. Ahora dice «Le debés a Invid» o «Saldo a favor», igual que en el portal." },
    ],
  },
  {
    version: "2.29.3",
    date: "2026-11-19",
    title: "Cuentas de los distribuidores más prolijas",
    changes: [
      { kind: "fixed", text: "«Desde NODO», en todos los distribuidores: el estado de cada pedido en castellano y con su color (Enviando, Esperando firma, Falló…), el total en dólares con formato y la fecha sin segundos." },
      { kind: "fixed", text: "Fechas en el mismo formato en todas las cuentas (16/11/2026): notas de venta de Elit, comprobantes y pedidos de New Bytes, New Tree, Solution Box, Invid y Polytech." },
      { kind: "fixed", text: "Air: los importes del estado de cuenta y de los pendientes se muestran en pesos con formato argentino (antes «311,471.04») y aparecen siempre las columnas Debe y Haber." },
      { kind: "fixed", text: "Invid: importes de la cuenta corriente, de los pedidos y de cada producto con formato (antes «US$ 1234.50»)." },
      { kind: "fixed", text: "Polytech: el IVA de cada producto como «10,5%», precio unitario en el detalle y la moneda de cada pedido; la cotización se muestra como «Dólar $ 1.530,00» en Elit, Solution Box y Polytech." },
    ],
  },
  {
    version: "2.29.2",
    date: "2026-11-19",
    title: "Cuenta de Air: saldo, movimientos y pendientes",
    changes: [
      { kind: "fixed", text: "Air: la cuenta corriente vuelve a mostrar el estado de cuenta (debe, haber y saldo de cada comprobante) y los comprobantes pendientes, que el portal nuevo de Air dejó de mandar como tabla." },
      { kind: "improved", text: "Air: el saldo dice si le debés o si tenés saldo a favor." },
      { kind: "fixed", text: "Elit, informes de pago: los importes se muestran en pesos (antes decía US$), con la fecha y la hora legibles y el estado en castellano (Acreditado, Acreditado en parte…), y cuánto se acreditó de cada uno." },
      { kind: "new", text: "Elit: pestaña «Facturas» con las facturas y notas de crédito de la cuenta corriente, cada una con su PDF." },
    ],
  },
  {
    version: "2.29.1",
    date: "2026-11-19",
    title: "Facturas y remitos con nombre prolijo al descargar",
    changes: [
      { kind: "improved", text: "Las facturas, notas de crédito, remitos y notas de venta que bajás desde la cuenta de cada distribuidor se guardan con un nombre ordenado: distribuidor, tipo, número y fecha (por ejemplo «ELIT-FA-2000240284-2026-11-17.pdf»)." },
    ],
  },
  {
    version: "2.29.0",
    date: "2026-11-19",
    title: "Proveedores más claros: estado real y pedidos con su etapa",
    changes: [
      { kind: "improved", text: "La ficha de cada distribuidor ya no dice «Al día» si la última actualización falló o los precios tienen más de dos días: muestra «Con error» o «Desactualizado»." },
      { kind: "improved", text: "En Proveedores, un distribuidor cuyas dos últimas actualizaciones fallaron aparece en «Necesita atención» con el motivo." },
      { kind: "new", text: "El resumen de cada distribuidor muestra en qué etapa está cada pedido: confirmado, facturado, despachado o entregado." },
      { kind: "improved", text: "La pestaña de pedidos y cuenta corriente se llama igual en todos los distribuidores: «Pedidos y cuenta»." },
      { kind: "fixed", text: "Air: el saldo de la cuenta corriente se lee bien (Air escribe los importes con coma de miles) y la pestaña Facturas trae cada factura con su PDF." },
    ],
  },
  {
    version: "2.28.2",
    date: "2026-11-16",
    title: "IVA correcto en la API de catálogo",
    changes: [
      { kind: "fixed", text: "La API de catálogo ya no informa alícuotas de IVA que no existen (como un 400 % leído de Invid): usa la del producto o la general, igual que el carrito." },
    ],
  },
  {
    version: "2.28.0",
    date: "2026-11-16",
    title: "Aula, IROK y ATK con ficha completa y más fotos",
    changes: [
      { kind: "new", text: "Los productos de Aula, IROK y ATK muestran la descripción y la tabla de especificaciones de la tienda oficial de cada marca, con todas las fotos de su color." },
      { kind: "improved", text: "Más productos de Aula con la foto de su color: también los que vienen sin link en la lista y los que la tienda nombra con un color de más (por ejemplo «Black Pink Degradé» para «Black-Pink»)." },
    ],
  },
  {
    version: "2.27.1",
    date: "2026-11-16",
    title: "Pedidos de Invid con los importes bien",
    changes: [
      {
        kind: "fixed",
        text: "En el detalle de un pedido de Invid, una línea con varias unidades mostraba el total de la línea como precio unitario y el «Total sin imp.» salía inflado. Ahora el precio unitario, el total de cada línea y el neto coinciden con el pedido.",
      },
      {
        kind: "fixed",
        text: "La aclaración del tipo de cambio ya no aparece dos veces.",
      },
    ],
  },
  {
    version: "2.27.0",
    date: "2026-11-16",
    title: "Errores que se entienden",
    changes: [
      {
        kind: "improved",
        text: "Cuando un proveedor falla, NODO te dice qué pasó y qué hacer: por ejemplo «New Bytes tardó demasiado en responder, probá de nuevo en unos minutos» en vez de «timeout of 30000ms exceeded». Vale para envíos, carritos, pedidos y sincronizaciones.",
      },
      {
        kind: "improved",
        text: "Si se corta tu internet o NODO no responde, también te lo avisa con un mensaje claro.",
      },
    ],
  },
  {
    version: "2.26.3",
    date: "2026-11-12",
    title: "Más fotos de Aula",
    changes: [
      {
        kind: "improved",
        text: "Cuando la tienda de Aula en Argentina no tiene un color, NODO lo busca en las tiendas oficiales de AULA de afuera y toma la foto de ese mismo modelo y color.",
      },
    ],
  },
  {
    version: "2.26.2",
    date: "2026-11-12",
    title: "Fotos oficiales de Aula, IROK y ATK",
    changes: [
      {
        kind: "improved",
        text: "Los productos de Aula, IROK y ATK toman la foto de su tienda oficial, del color exacto. Si no hay certeza, quedan sin foto antes que con la de otro color.",
      },
    ],
  },
  {
    version: "2.26.1",
    date: "2026-11-12",
    title: "Aula aparece en «Agregar proveedor»",
    changes: [
      {
        kind: "fixed",
        text: "Aula aparece al buscarlo en «Agregar proveedor» aunque nadie haya subido su lista todavía.",
      },
      {
        kind: "improved",
        text: "Si buscás un proveedor que ya tenés, «Agregar proveedor» te lo muestra con un botón para ir a él.",
      },
    ],
  },
  {
    version: "2.26.0",
    date: "2026-11-11",
    title: "Listas de Aula, IROK y ATK",
    changes: [
      {
        kind: "new",
        text: "Aula ya está en NODO: buscalo en «Agregar proveedor», tocá «Conectar por lista» y subí tu lista gremio.",
      },
      {
        kind: "new",
        text: "La lista gremio de Aula se carga sola: NODO reconoce sus columnas (precio en dólares sin IVA, IVA de cada producto, stock y link a la ficha) sin que tengas que configurar nada.",
      },
      {
        kind: "improved",
        text: "En las listas por Excel, «Ingresando» cuenta como sin stock por ahora y «Últimas unidades» como disponible.",
      },
      {
        kind: "improved",
        text: "Las fichas de Aula, IROK y ATK toman las fotos de la tienda oficial, del color exacto de cada producto.",
      },
    ],
  },
  {
    version: "2.25.0",
    date: "2026-11-11",
    title: "¿Cuándo lo compré?",
    changes: [
      {
        kind: "new",
        text: "En Pedidos y en el Carrito podés buscar un producto (por ejemplo «5600G») y ver cuándo lo compraste, a qué distribuidor, cuántas unidades y a qué precio.",
      },
      {
        kind: "new",
        text: "En el buscador, los productos que ya compraste muestran la fecha de la última compra.",
      },
    ],
  },
  {
    version: "2.24.0",
    date: "2026-11-06",
    title: "Tutoriales en video en cada módulo",
    changes: [
      { kind: "new", text: "Arriba de cada módulo hay un botón «Ver tutorial» que abre su video ahí mismo." },
    ],
  },
  {
    version: "2.23.1",
    date: "2026-11-05",
    title: "New Bytes: productos agotados en el carrito",
    changes: [
      { kind: "fixed", text: "New Bytes: un producto agotado hacía rechazar el pedido entero sin decir cuál era. Ahora el carrito controla el stock real antes de confirmar, te marca qué producto no hay y lo deja afuera del pedido." },
    ],
  },
  {
    version: "2.23.0",
    date: "2026-11-04",
    title: "Invid: comprobantes de pago",
    changes: [
      { kind: "fixed", text: "Invid: al adjuntar un comprobante, los bancos aparecían con el nombre cambiado. Ahora Macro y Galicia se ven y se envían bien." },
      { kind: "fixed", text: "Invid: si Invid rechaza el comprobante, NODO te muestra el motivo en vez de darlo por enviado." },
      { kind: "new", text: "Invid: los pedidos muestran «Comprobante cargado» cuando lo subís desde NODO, y podés adjuntar otro si hace falta." },
    ],
  },
  {
    version: "2.22.3",
    date: "2026-11-04",
    title: "Invid: carrito y pedidos con su página nueva",
    changes: [
      { kind: "fixed", text: "Invid cambió su página de carrito y NODO no podía cotizar ni confirmar pedidos. Ya funciona con el checkout nuevo: precios, IVA, impuestos internos, percepciones y envío salen directo de la cotización de Invid." },
      { kind: "fixed", text: "Invid: si pedís más de lo que hay, el carrito te dice qué producto y cuántas unidades tiene." },
      { kind: "fixed", text: "Invid: Mis pedidos y el seguimiento vuelven a reconocer los pedidos con el listado nuevo." },
    ],
  },
  {
    version: "2.22.2",
    date: "2026-11-04",
    title: "New Bytes: stock real al pedir más de una unidad",
    changes: [
      { kind: "fixed", text: "New Bytes: al pedir más de una unidad, el carrito avisaba poco stock en productos que figuraban con «10 o más», y el pedido salía rechazado. Ahora NODO lee bien el carrito de New Bytes y muestra cuántas unidades te deja comprar de verdad, con «Dejar N» para ajustar." },
      { kind: "fixed", text: "New Bytes: si una cantidad supera lo que New Bytes tiene, el pedido no se manda y te dice qué producto y cuántas unidades hay, en vez del error genérico del portal." },
      { kind: "fixed", text: "Carrito: al cambiar una cantidad de New Bytes ya no queda el aviso de stock de la cotización anterior mientras se vuelve a cotizar." },
    ],
  },
  {
    version: "2.22.1",
    date: "2026-11-03",
    title: "Recorrido de bienvenida al día",
    changes: [
      { kind: "improved", text: "El recorrido de bienvenida muestra lo nuevo: la lista compacta en la búsqueda, todos los distribuidores integrados en «Agregar proveedor», el seguimiento de pedidos con avisos, el Armador de PC y cómo pagar tu plan." },
      { kind: "fixed", text: "Recorrido: el paso «Tu cuenta en el distribuidor» ahora señala la sección «Cuenta y conexión»." },
    ],
  },
  {
    version: "2.22.0",
    date: "2026-11-03",
    title: "Pagá tu plan con Mercado Pago",
    changes: [
      { kind: "new", text: "En «Plan y facturación» podés pagar tu plan con Mercado Pago (tarjeta, débito o dinero en cuenta). Después tocá «Ya pagué» con el número de operación y lo registramos. También está en el aviso de vencimiento." },
    ],
  },
  {
    version: "2.21.6",
    date: "2026-11-03",
    title: "El carrito ya no pierde productos y el IVA de Invid queda bien",
    changes: [
      { kind: "fixed", text: "Carrito: si lo tenés abierto en varias pestañas o PCs, o lo usa más de una persona del equipo, ya no se pisan entre sí. Antes, al agregar algo desde una pestaña vieja, desaparecían productos o volvían otros que ya habías pedido. Ahora se juntan los cambios de todos." },
      { kind: "fixed", text: "Carrito: al volver a la pestaña después de un rato, o si se cortó internet, se pone al día solo con lo último, y los distribuidores se vuelven a cotizar." },
      { kind: "fixed", text: "Invid: el IVA ya no puede salir con porcentajes que no existen (como 400 %). Solo se usan las alícuotas reales (21 %, 10,5 %, etc.)." },
      { kind: "fixed", text: "Si una pantalla tiene un error, ahora se puede reintentar sin perder lo que tenías, en vez de quedar en blanco." },
    ],
  },
  {
    version: "2.21.5",
    date: "2026-10-30",
    title: "Más distribuidores para sumar y la lista compacta arreglada",
    changes: [
      { kind: "fixed", text: "«Agregar proveedor» muestra todos los distribuidores integrados con NODO, aunque todavía nadie se haya conectado a ellos (por ejemplo, Microglobal). Lo sumás, cargás tu cuenta y lo configurás." },
      { kind: "fixed", text: "Búsqueda: la vista «Lista compacta» ya no se desarma en pantallas de computadora medianas." },
    ],
  },
  {
    version: "2.21.4",
    date: "2026-10-30",
    title: "Arreglos en presupuestos, pedidos, comparador y avisos",
    changes: [
      { kind: "fixed", text: "Presupuestos: el primer presupuesto se abre en el editor apenas lo creás, sin tener que recargar." },
      { kind: "fixed", text: "Rechazar un pedido que espera tu firma pide el motivo, y queda a la vista en el pedido." },
      { kind: "fixed", text: "Comparador: el margen contra los locales se calcula sobre el mismo costo que ves (con o sin impuestos), igual que en la ficha del producto." },
      { kind: "fixed", text: "Notificaciones: los avisos de listas vencidas, listas en revisión, sincronización pausada y equipo llevan a la pantalla que corresponde." },
      { kind: "fixed", text: "Distribuidores: en Pedidos y en la ficha de cada cliente los estados se leen en castellano («Esperando firma», «Enviado al portal», «Por mensaje»)." },
      { kind: "fixed", text: "Códigos de vinculación: «Imprimir» en el QR abre la hoja para imprimir, y los de marca dicen que se canjean en Marcas." },
      { kind: "fixed", text: "Publicidad: «Activar» funciona en el Hero de Noticias." },
      { kind: "improved", text: "Anular un código, borrar un material, quitar un producto de marca o aplicar la plantilla de la landing piden confirmación antes." },
    ],
  },
  {
    version: "2.21.3",
    date: "2026-10-29",
    title: "Seguimiento de pedidos revisado contra los portales",
    changes: [
      { kind: "fixed", text: "Elit: un pedido sin factura ni remito ya no figura como despachado." },
      { kind: "fixed", text: "New Bytes: las órdenes «Armado Finalizado» figuran como confirmadas (no despachadas) y se siguen también las que no entran en la lista del portal." },
      { kind: "fixed", text: "Invid: «Cerrado» figura como confirmado, porque Invid no informa la factura en su lista de pedidos." },
    ],
  },
  {
    version: "2.21.2",
    date: "2026-10-29",
    title: "Seguimiento de pedidos: estados corregidos",
    changes: [
      { kind: "fixed", text: "«No preparado» de Elit ya no figura como confirmado, «Armado Finalizado» de New Bytes figura como confirmado (no entregado) y «Cerrado» de Invid como facturado." },
      { kind: "fixed", text: "Al leer por primera vez pedidos viejos ya no llegan avisos de golpe: toman su estado en silencio y avisan solo lo que cambie de ahora en adelante." },
      { kind: "improved", text: "Si un pedido no aparece en la lista del portal (por ser viejo), la tarjeta lo aclara en vez de quedar en Enviado sin explicación." },
    ],
  },
  {
    version: "2.21.1",
    date: "2026-10-29",
    title: "Seguimiento de pedidos: más pedidos y sin esperas",
    changes: [
      { kind: "fixed", text: "El seguimiento ahora toma los pedidos de los últimos 90 días y revisa los portales apenas se actualiza NODO, sin esperar 15 minutos." },
    ],
  },
  {
    version: "2.21.0",
    date: "2026-10-29",
    title: "Seguimiento de pedidos con avisos",
    changes: [
      { kind: "new", text: "Cada pedido muestra su recorrido: Enviado, Confirmado, Facturado, Despachado y Entregado. NODO lo mira en el portal de New Bytes, Elit, Invid, New Tree, Solution Box y Polytech cada 15 minutos, con la factura y el número de envío cuando el distribuidor los carga." },
      { kind: "new", text: "Cuando un pedido avanza te aparece un aviso («Elit facturó tu pedido»), queda en Avisos y, si lo activás en Pedidos, también te avisa el navegador aunque estés en otra pestaña." },
      { kind: "improved", text: "Pedidos tiene «Actualizar estados» para mirar los portales en el momento, y las tarjetas En curso y Entregados." },
    ],
  },
  {
    version: "2.20.2",
    date: "2026-10-29",
    title: "Ir al producto en Diapstore y HDC",
    changes: [
      { kind: "improved", text: "En la ficha de un producto de Diapstore, «Ver el producto en Diapstore» abre ese producto en su tienda." },
      { kind: "improved", text: "En los productos de HDC, «Buscarlo en HDC» abre el buscador de hdcsa.com.ar con el código del producto." },
    ],
  },
  {
    version: "2.20.1",
    date: "2026-10-29",
    title: "Demo nueva en la página de NODO",
    changes: [
      { kind: "improved", text: "El video de la página de inicio ahora muestra todo el recorrido, más pausado: buscar, comparar, el carrito, el armador de PC y cómo vender tu stock a otros comercios en NODO." },
    ],
  },
  {
    version: "2.20.0",
    date: "2026-10-29",
    title: "Agregar proveedor: todo en un lugar",
    changes: [
      { kind: "new", text: "«Agregar proveedor» ahora muestra los distribuidores de NODO con los que todavía no trabajás y los locales que venden en NODO: buscás por nombre y lo sumás con un clic." },
      { kind: "new", text: "En el mismo lugar pegás el código de acceso de un distribuidor o el link de la tienda privada de un local, y te muestra de quién es antes de sumarlo." },
    ],
  },
  {
    version: "2.19.2",
    date: "2026-10-28",
    title: "Precios de locales: solo los vigentes",
    changes: [
      { kind: "fixed", text: "La búsqueda de locales ya no muestra productos que no aparecieron en el local en las últimas 24 horas (cada local se consulta varias veces por día), ni los que el local dejó de publicar." },
    ],
  },
  {
    version: "2.19.1",
    date: "2026-10-28",
    title: "Los precios de los locales vuelven a actualizarse",
    changes: [
      { kind: "fixed", text: "HardGamers cambió su página y NODO dejó de traer los productos de los locales que salen de ahí (Venex, Maximus, Mexx, Full H4rd y otros). Ya los vuelve a leer: los precios y el stock se ponen al día en las próximas pasadas." },
    ],
  },
  {
    version: "2.19.0",
    date: "2026-10-28",
    title: "Armador de PC: presupuesto en PDF con tu ganancia, y una pantalla más limpia",
    changes: [
      { kind: "new", text: "Al terminar el armado, «Presupuesto en PDF» crea el presupuesto y abre el PDF listo para mandar. Elegí la ganancia: el margen de venta que ya tenés configurado en el sistema, o un porcentaje propio sobre el costo (te muestra el precio de venta antes de armarlo)." },
      { kind: "improved", text: "Pantalla del armador más limpia, con el mismo estilo que la búsqueda: usa todo el ancho, los filtros son desplegables en una fila, las tarjetas son más chicas y los pasos van como pestañas." },
      { kind: "improved", text: "En «Tu armado» solo se ven los chequeos que hay que revisar; los que están bien quedan plegados." },
    ],
  },
  {
    version: "2.18.0",
    date: "2026-10-28",
    title: "Armador de PC: armado automático por gama",
    changes: [
      { kind: "new", text: "Elegí la gama (Oficina, Gamer entrada, media o alta, Diseño y streaming) y cada pieza sale de lo que corresponde a esa gama, con stock y al mejor precio. Por ejemplo, una de oficina va con mother A620/H610 y gabinete kit con fuente; una gamer alta, con mother B650/B850 y fuente Gold." },
      { kind: "new", text: "«Gamer según presupuesto»: cargá cuánto querés gastar y NODO arma la gama gamer más alta que entra." },
      { kind: "improved", text: "Si de una pieza no hay nada de esa gama con stock, te lo dice en vez de poner cualquier cosa. Las marcas reconocidas se eligen cuando cuestan casi lo mismo; si no, va la opción económica." },
      { kind: "improved", text: "El armado automático ocupa una sola fila y no tapa el resto del armador." },
    ],
  },
  {
    version: "2.17.2",
    date: "2026-10-28",
    title: "Armador de PC: menos avisos de «revisar» en placa de video y gabinete",
    changes: [
      { kind: "improved", text: "Si la ficha de la placa de video no trae el largo, el armador usa el largo típico de una placa así (según su gama y cuántos ventiladores tiene). Solo avisa si con ese largo podría no entrar en el gabinete." },
      { kind: "improved", text: "Pasá el mouse por un paso marcado en amarillo o rojo para ver qué hay que revisar." },
    ],
  },
  {
    version: "2.17.1",
    date: "2026-10-28",
    title: "Armador de PC: solo distribuidores activos y calidad en todos los usos",
    changes: [
      { kind: "fixed", text: "El armador muestra los mismos distribuidores que la búsqueda: ya no aparecen productos de distribuidores pausados, sin configurar o con la actualización caída." },
      { kind: "improved", text: "Armado automático: fuente, gabinete y cooler de marca y fuente 80 Plus Bronze o más también en las PCs de oficina; memorias y discos de marca reconocida en todos los perfiles." },
    ],
  },
  {
    version: "2.17.0",
    date: "2026-10-28",
    title: "Armador de PC: el armado automático arma PCs parejas y de calidad",
    changes: [
      { kind: "improved", text: "PCs parejas: sin presupuesto, NODO elige primero la pieza que marca el nivel (la placa de video en una gamer, el procesador en las demás) y arma el resto a esa altura. Ya no junta una placa de gama alta con una fuente o un gabinete de entrada." },
      { kind: "improved", text: "Calidad: fuentes de marca reconocida y 80 Plus Bronze o más (Gold con placas de gama alta), gabinetes y coolers de marca, y mothers con chipset B en las gamer y de diseño. Nunca elige artículos golpeados, usados ni de outlet." },
      { kind: "improved", text: "Con presupuesto, lo que no da rendimiento va a la opción de calidad más barata y lo que sobra mejora la placa de video. El procesador acompaña a la placa sin pasarse: no pone un Ryzen 9 para jugar." },
      { kind: "improved", text: "Mínimos por uso: gamer y diseño con disco NVMe de 1 TB; oficina con 16 GB de RAM y disco de 480 GB o más. En gamer y diseño no elige procesadores con video integrado." },
    ],
  },
  {
    version: "2.16.4",
    date: "2026-10-28",
    title: "Armador de PC: el armado automático gamer queda balanceado",
    changes: [
      { kind: "improved", text: "Armado automático gamer: elige primero la placa de video y después un procesador a su altura, para que no la frene (antes podía juntar una RX 9070 XT con un Ryzen 5 4500). Entre memorias de precio parecido, prefiere el kit de dos módulos." },
    ],
  },
  {
    version: "2.16.3",
    date: "2026-10-28",
    title: "Armador de PC: «Recomendados» muestra primero lo que más rinde por su precio",
    changes: [
      { kind: "improved", text: "En procesadores, placas de video, memorias y discos, «Recomendados» ordena por rendimiento según el precio: ya no aparecen primero las placas más viejas solo por ser baratas. En el resto de los pasos sigue primero lo más barato." },
    ],
  },
  {
    version: "2.16.2",
    date: "2026-10-28",
    title: "Armador de PC: mejores elecciones en el armado automático",
    changes: [
      { kind: "improved", text: "Armado automático: en una gamer ya no elige procesadores con video integrado (como el Ryzen 8500G), que rinden menos con placa de video; prefiere memorias en kit de dos módulos (doble canal) y, para procesadores de hasta 105 W, un cooler de aire en vez de una refrigeración líquida." },
      { kind: "improved", text: "Coolers: si la ficha no trae los sockets, la altura o el radiador, se dan por compatibles en vez de pedir que lo verifiques. Solo avisa cuando los datos dicen que no va." },
    ],
  },
  {
    version: "2.16.1",
    date: "2026-10-28",
    title: "New Bytes: los pedidos ya no fallan por «carrito vacío»",
    changes: [
      { kind: "fixed", text: "New Bytes: al confirmar un pedido mientras NODO cotizaba el carrito, a veces salía «El carrito está vacío» o avisaba poco stock porque se sumaban las cantidades. Ahora cada consulta espera a la anterior y, si New Bytes igual encuentra el carrito vacío, NODO lo vuelve a cargar y reintenta solo." },
      { kind: "fixed", text: "New Bytes: ya no aparecen como «cargados en el portal» productos de carritos anteriores que había puesto NODO." },
    ],
  },
  {
    version: "2.16.0",
    date: "2026-10-27",
    title: "Armador de PC: arma la PC solo, guarda armados y chequea mucho más",
    changes: [
      { kind: "new", text: "Armado automático: elegí si la PC es gamer, de oficina o para diseño y, si querés, cuánto gastar. NODO la arma con lo que tiene stock en tus distribuidores, compatible y aprovechando el presupuesto. Si ya elegiste algunas piezas, completa solo lo que falta." },
      { kind: "new", text: "Armados guardados: guardá cada armado y retomalo desde cualquier compu, con los precios y el stock del día. El dueño puede guardar plantillas («Gamer 1080p», «Oficina») para que todo el equipo arranque desde ahí." },
      { kind: "new", text: "Comparar: marcá dos o tres productos de un paso y miralos lado a lado, con las diferencias resaltadas." },
      { kind: "new", text: "Lo que cobrás por armar: cargalo una vez (Armados guardados) y se suma solo a cada presupuesto del armador. Se puede sacar en cada armado." },
      { kind: "improved", text: "Más chequeos: BIOS a actualizar (por ejemplo Ryzen 5000 en B450), cantidad de memorias y discos contra las ranuras, puertos SATA, bahías, formato de la fuente, cables de la placa de video, grosor de la placa, PCI Express y ventilación del gabinete. El consumo ahora suma todas las piezas." },
      { kind: "improved", text: "Fichas más completas: cada producto dice si su ficha está verificada o si tiene datos estimados, y los «Recomendados» muestran primero lo compatible y con la ficha completa. Las fichas se actualizan solas todos los días." },
      { kind: "fixed", text: "El presupuesto del armador se crea de una sola vez (no queda a medias), cambiar entre «Más barato» y «Menos distribuidores» ya no borra el distribuidor que elegiste a mano, y cada persona tiene su propio borrador aunque compartan la compu." },
    ],
  },
  {
    version: "2.15.3",
    date: "2026-10-27",
    title: "Elit: el carrito ya no muestra como propio lo que cargó NODO",
    changes: [
      { kind: "fixed", text: "Después de cotizar un pedido de Elit pendiente de aprobación, el carrito ya no muestra esos productos como cargados a mano en Elit ni avisa que Elit perdió los tuyos." },
    ],
  },
  {
    version: "2.15.2",
    date: "2026-10-27",
    title: "New Bytes: el carrito ya no muestra como propio lo que cargó NODO",
    changes: [
      { kind: "fixed", text: "Después de cotizar un pedido pendiente de aprobación de New Bytes, el carrito ya no muestra esos productos como si estuvieran cargados a mano en New Bytes." },
    ],
  },
  {
    version: "2.15.1",
    date: "2026-10-26",
    title: "Los distribuidores pausados en NODO no aparecen en ningún lado",
    changes: [
      { kind: "fixed", text: "Un distribuidor que NODO tiene pausado ya no aparece para conectarse, ni en «Mismo producto en otros distribuidores», noticias, publicidad, chat, el mapa de las marcas ni las tiendas de otros locales." },
    ],
  },
  {
    version: "2.15.0",
    date: "2026-10-26",
    title: "Air: elegí de qué depósito ves el stock",
    changes: [
      { kind: "new", text: "En Configuración de Air elegís qué depósitos ves (Lugano, Rosario, Córdoba, Mendoza). El stock es solo el de esos depósitos, ya descontado lo reservado, y se actualiza al guardar." },
      { kind: "fixed", text: "Air: un depósito con más unidades reservadas que físicas ya no le resta stock a los demás." },
      { kind: "fixed", text: "New Bytes: el stock es el mismo que muestra su sitio. Antes NODO mostraba menos unidades, y cuando New Bytes dice «10 o más» ahora se ve así." },
      { kind: "fixed", text: "New Bytes: lo que NODO había cargado en una cotización anterior ya no aparece como «cargado en New Bytes» al volver al carrito. Solo se avisa lo que agregaste o cambiaste en el portal." },
    ],
  },
  {
    version: "2.14.2",
    date: "2026-10-26",
    title: "Presupuestos: el total coincide en pantalla, PDF y WhatsApp",
    changes: [
      { kind: "fixed", text: "Si agregás varios productos al mismo presupuesto muy rápido (o desde dos pestañas), ya no se pierde ninguno." },
      { kind: "fixed", text: "El total del presupuesto en pesos es el mismo en la pantalla, el PDF, el mensaje de WhatsApp y la lista." },
      { kind: "fixed", text: "Los teléfonos escritos como 011 15-… o +54 sin el 9 abren bien el WhatsApp desde presupuestos, tiendas y la bandeja." },
      { kind: "fixed", text: "En las planillas de tu tienda, la moneda escrita como U$S, $ o Pesos se reconoce bien." },
    ],
  },
  {
    version: "2.14.1",
    date: "2026-10-24",
    title: "Elit: notas de venta separadas entre NODO y el portal",
    changes: [
      { kind: "improved", text: "En Pedidos de Elit, las notas de venta se filtran por origen: las que confirmaste desde el carrito de NODO (con la marca NODO) y las que hiciste directo en elit.com.ar." },
      { kind: "fixed", text: "Masnet: si su servidor corta o tarda, la actualización de precios reintenta sola antes de marcar error." },
    ],
  },
  {
    version: "2.14.0",
    date: "2026-10-24",
    title: "Proveedores: resumen de cada distribuidor y catálogo con filtros",
    changes: [
      { kind: "new", text: "Proveedores muestra arriba cuántos distribuidores están al día, cuántos productos tenés con stock, cuánto compraste en 90 días y a quién le comprás más." },
      { kind: "new", text: "Cada distribuidor abre en Resumen: tu cuenta, cómo le comprás, los últimos pedidos desde NODO y cómo salieron las actualizaciones de las últimas 48 horas." },
      { kind: "improved", text: "Arriba de cada distribuidor: su estado, de cuándo son los precios, y los botones para hablar con el vendedor, abrir el portal y actualizar precios." },
      { kind: "improved", text: "El catálogo de cada distribuidor se filtra por categoría y marca, se ordena por precio o stock, tiene paginado y un botón para mandar al carrito." },
      { kind: "improved", text: "Actualizaciones: todas, con productos nuevos o con error, con paginado para ver las anteriores." },
    ],
  },
  {
    version: "2.13.1",
    date: "2026-10-23",
    title: "Armador de PC: filtros encadenados y fuente certificada",
    changes: [
      { kind: "improved", text: "Filtros a la izquierda que se encadenan: si elegís AMD, en Socket quedan AM4 y AM5. Hay filtros por categoría sacados de la ficha: línea, video integrado, X3D, serie G o F, cooler incluido, núcleos, chipset, formato, WiFi, capacidad, frecuencia, certificación, largo de placa y más." },
      { kind: "improved", text: "Con placa de video dedicada solo se ofrecen fuentes certificadas (80 Plus o superior)." },
      { kind: "improved", text: "Cuando a una ficha le falta un dato, el aviso dice a qué producto y qué dato le falta, y lo que sí se sabe (por ejemplo, hasta cuántos mm admite el gabinete)." },
    ],
  },
  {
    version: "2.13.0",
    date: "2026-10-23",
    title: "Armador de PC en Presupuestos",
    changes: [
      { kind: "new", text: "Presupuestos → Armar PC: elegís paso a paso procesador, mother, memoria, placa de video, disco, fuente, gabinete y refrigeración. En cada paso ves solo lo compatible con lo que ya elegiste (socket, memoria, formato, largo de la placa, altura del cooler, potencia), con foto, datos clave y el precio de cada distribuidor." },
      { kind: "new", text: "En cada pieza ves los distribuidores que la tienen con su logo, stock y precio, y la cambiás con un clic. A la derecha, la compra por distribuidor y todos los chequeos de compatibilidad." },
      { kind: "new", text: "Sumás cualquier producto del catálogo (monitor, teclado, mouse…) y líneas libres como el armado. Al final elegís de qué distribuidor sale cada pieza (más barato o menos distribuidores) y lo pasás a un presupuesto o al carrito." },
    ],
  },
  {
    version: "2.12.1",
    date: "2026-10-23",
    title: "Carrito más compacto",
    changes: [
      { kind: "improved", text: "Cada producto del carrito muestra la foto a la altura de toda la línea, y la marca, el código, quién lo agregó y los botones de offline y esquema van en una sola fila." },
    ],
  },
  {
    version: "2.12.0",
    date: "2026-10-22",
    title: "Masnet, Microglobal y PC Arts, y Solution Box por su API",
    changes: [
      { kind: "new", text: "Nuevos distribuidores: Masnet, Microglobal y PC Arts. Cargá tu cuenta en Proveedores y NODO trae su catálogo con precio neto, IVA, impuestos internos y stock, actualizado como mucho cada 2 horas. Los pedidos se siguen haciendo en el portal de cada uno." },
      { kind: "new", text: "Solution Box: si te dieron usuario y contraseña de su API, cargalos en Configuración → Cuenta. El catálogo sale de la API, con los impuestos internos, y se puede actualizar cada 1 hora en vez de cada 12. Pedidos y facturas siguen con el mail y la contraseña del sitio." },
      { kind: "new", text: "Air: los productos van sumando foto, descripción y garantía de la ficha del portal, de a tandas en cada actualización." },
      { kind: "fixed", text: "Air: los monitores importados muestran los impuestos internos (10,5 %) aparte del IVA; el neto ya no los trae adentro y el IVA no se calcula sobre ellos." },
      { kind: "fixed", text: "Polytech: si el portal pide esperar, la actualización espera y reintenta en vez de cortarse." },
    ],
  },
  {
    version: "2.11.1",
    date: "2026-10-22",
    title: "Una 5060 Ti ya no pasa por una 5060",
    changes: [
      { kind: "improved", text: "Pedidos y cuenta de Invid, New Tree y Solution Box: filtro Todas / Desde NODO / Hechas en el portal, con la marca NODO en el número. En New Bytes, en las órdenes de compra." },
      { kind: "fixed", text: "En la ficha, “Tu tienda” y los locales distinguen las variantes del mismo número: Ti, Super, XT. Una RTX 5060 ya no se compara con la 5060 Ti de tu web." },
    ],
  },
  {
    version: "2.11.0",
    date: "2026-10-22",
    title: "Proveedores renovado y toda la configuración en un solo lugar",
    changes: [
      { kind: "new", text: "Proveedores: arriba, los distribuidores que necesitan atención y qué hacer. Abajo, todos en una lista con estado, productos, cuándo se actualizó, buscador, filtros y orden." },
      { kind: "improved", text: "En cada distribuidor, Configuración junta todo: cuenta, impuestos, pago, envío, offline y esquema, actualización automática, stock, márgenes y zona de peligro, con un índice al costado." },
      { kind: "improved", text: "La pestaña de sincronización ahora se llama Actualizaciones." },
    ],
  },
  {
    version: "2.10.3",
    date: "2026-10-22",
    title: "Invid: los impuestos internos ya no se cobran dos veces",
    changes: [
      { kind: "fixed", text: "Invid: en productos con impuestos internos (monitores, por ejemplo) el IVA de la cotización traía los internos adentro y se sumaban otra vez. Ahora el IVA es el 21 % o 10,5 % que corresponde y los internos van una sola vez." },
    ],
  },
  {
    version: "2.10.2",
    date: "2026-10-22",
    title: "Carrito más claro, con los impuestos a la vista",
    changes: [
      { kind: "improved", text: "Cada producto del carrito muestra el nombre completo y, debajo, neto, IVA, internos, percepción y unitario final, también en el celular." },
      { kind: "improved", text: "Cada distribuidor cierra con su subtotal: neto, IVA, internos, percepciones, envío y total. Si el portal cobra una diferencia, figura con nombre." },
      { kind: "improved", text: "En la compu, el resumen del carrito queda a la derecha mientras recorrés los productos." },
      { kind: "improved", text: "New Bytes: las órdenes de compra se separan en las que salieron de NODO y las que se hicieron directo en el portal." },
    ],
  },
  {
    version: "2.10.1",
    date: "2026-10-22",
    title: "Locales en la ficha: el mismo producto primero",
    changes: [
      { kind: "fixed", text: "La búsqueda en locales usa la marca y el modelo completos: una Windforce ya no aparece igual que una Eagle, y otra serie del mismo chip pasa a parecidas." },
      { kind: "fixed", text: "En la ficha, los locales vuelven a separar las publicaciones del mismo producto de las parecidas, con el nombre completo de cada una. Las parecidas se abren aparte." },
    ],
  },
  {
    version: "2.10.0",
    date: "2026-10-22",
    title: "Ficha de producto renovada",
    changes: [
      { kind: "new", text: "El mismo producto en tus otros distribuidores, con su precio y stock, para elegir dónde comprar sin salir de la ficha." },
      { kind: "improved", text: "Foto más grande, los datos clave en una fila y la compra a un costado: online, offline o esquema con su precio y desglose." },
      { kind: "improved", text: "Precio, locales, descripción, especificaciones y datos del distribuidor ordenados con accesos rápidos." },
    ],
  },
  {
    version: "2.9.0",
    date: "2026-10-21",
    title: "Fichas de producto más completas",
    changes: [
      { kind: "new", text: "Miles de productos suman varias fotos, una descripción ordenada y la tabla de especificaciones." },
      { kind: "improved", text: "La misma ficha completa se ve en todos los distribuidores que venden ese producto." },
    ],
  },
  {
    version: "2.8.1",
    date: "2026-10-19",
    title: "Vender en NODO, más simple",
    changes: [
      { kind: "improved", text: "Arriba de todo ves si tu tienda se ve, qué falta y el botón para lo que sigue, en todas las pestañas." },
      { kind: "improved", text: "Los pasos para que te vean, numerados y con el que toca resaltado." },
      { kind: "improved", text: "Productos arranca eligiendo cómo cargarlos: Google Sheets, Excel o de a uno." },
      { kind: "improved", text: "En Configuración, «Quién ve tu tienda» va primero." },
    ],
  },
  {
    version: "2.8.0",
    date: "2026-10-19",
    title: "Vender en NODO: elegí la hoja y mirá qué falta para que te vean",
    changes: [
      { kind: "new", text: "Google Sheets con varias pestañas: elegís cuál tiene los productos, y NODO te dice cuál está leyendo." },
      { kind: "new", text: "Excel con varias hojas: al subirlo ves qué hoja se leyó y la cambiás ahí mismo." },
      { kind: "new", text: "«Qué falta para que otros comercios vean tu tienda»: cada paso con su estado y un botón a donde se arregla." },
      { kind: "fixed", text: "Si todos tus productos tienen stock 0, ahora te lo dice: antes la tienda no se veía y no había motivo." },
      { kind: "improved", text: "Cada pestaña de Vender en NODO explica qué se hace ahí, y Productos dice de dónde salen tus productos." },
    ],
  },
  {
    version: "2.7.0",
    date: "2026-10-19",
    title: "Presupuestos para trabajar con miles, y pedidos más prolijos",
    changes: [
      { kind: "new", text: "Presupuestos con nombre de referencia («Oficina Pérez, 3 PCs»): se busca por nombre y sale en el PDF." },
      { kind: "new", text: "Filtros de presupuestos por estado (también vencidos), fechas, quién lo armó y orden, con páginas de a 30." },
      { kind: "new", text: "Vista previa del PDF desde la lista, sin abrir el presupuesto, y qué productos tiene cada uno a la vista." },
      { kind: "improved", text: "PDF nuevo: el total arriba, la tabla con su encabezado en cada hoja, líneas numeradas y menos hojas." },
      { kind: "new", text: "«Agregar proveedor» → «Quiero sumar un distribuidor que no está en la lista»: nos avisás y lo integramos." },
      { kind: "new", text: "«Conectá tu sistema»: si usás un ERP o sistema de gestión, pedí el relevamiento sin cargo de NODO Custom." },
      { kind: "fixed", text: "Los pedidos confirmados ya no quedan para siempre arriba del carrito; los que esperan aprobación se actualizan solos." },
      { kind: "improved", text: "NODO Pro pasa a US$ 35 por mes." },
    ],
  },
  {
    version: "2.6.0",
    date: "2026-10-15",
    title: "Presupuestos con tu plantilla y estados",
    changes: [
      { kind: "new", text: "Plantilla del PDF con tu logo, colores, datos del comercio y condiciones." },
      { kind: "new", text: "Estados del presupuesto: borrador, enviado, aceptado, rechazado y vencido." },
      { kind: "new", text: "Tiendas de otros comercios en Proveedores y fotos de internet para tus productos." },
      { kind: "fixed", text: "El total de la lista de presupuestos es el mismo que el del PDF." },
    ],
  },
  {
    version: "2.5.0",
    date: "2026-10-14",
    title: "Vender en NODO: tu tienda para otros comercios",
    changes: [
      { kind: "new", text: "Vender en NODO: abrí tu tienda para que otros comercios te compren, con perfil, condiciones y quién la ve." },
      { kind: "new", text: "Cargá tus productos desde Google Sheets y se actualizan solos." },
      { kind: "new", text: "La ficha de un producto te lleva al proveedor: al producto, al portal o al WhatsApp del local." },
      { kind: "new", text: "Si recién empezás, ves con qué distribuidores conectarte." },
    ],
  },
  {
    version: "2.4.0",
    date: "2026-10-09",
    title: "Más claro el precio y el estado de cada distribuidor",
    changes: [
      { kind: "new", text: "La ficha del producto muestra cómo se arma el precio offline y el de esquema." },
      { kind: "new", text: "Aviso cuando un distribuidor quedó fuera de la búsqueda, y por qué." },
      { kind: "fixed", text: "Las estadísticas de compras cuentan también los pedidos sin notas." },
    ],
  },
  {
    version: "2.3.0",
    date: "2026-10-08",
    title: "Buscá por código y márgenes por subcategoría",
    changes: [
      { kind: "new", text: "El buscador encuentra productos por SKU, part number, EAN o código del distribuidor." },
      { kind: "new", text: "Márgenes de venta por subcategoría del distribuidor." },
      { kind: "improved", text: "Al cargar la cuenta de un distribuidor, la sincronización queda prendida sola." },
    ],
  },
];

export const APP_VERSION = CHANGELOG[0].version;

/** -1 si a < b, 0 si son iguales, 1 si a > b ("2.10.0" > "2.9.3"). */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map((n) => Number(n) || 0);
  const pb = b.split(".").map((n) => Number(n) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d > 0 ? 1 : -1;
  }
  return 0;
}

/** Las versiones posteriores a la última que vio el usuario (o solo la última, si nunca vio ninguna). */
export function unseenEntries(seen: string | null): ChangelogEntry[] {
  if (!seen) return CHANGELOG.slice(0, 1);
  return CHANGELOG.filter((e) => compareVersions(e.version, seen) > 0);
}

export function changelogDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("es-AR", { day: "numeric", month: "long", year: "numeric" });
}

const seenKey = (userId: string | null | undefined) => `nodo_changelog_seen:${userId ?? "anon"}`;

export function readSeenVersion(userId: string | null | undefined): string | null {
  try {
    return localStorage.getItem(seenKey(userId));
  } catch {
    return APP_VERSION;
  }
}

export function markVersionSeen(userId: string | null | undefined) {
  try {
    localStorage.setItem(seenKey(userId), APP_VERSION);
    window.dispatchEvent(new Event("nodo:changelog-seen"));
  } catch {
    /* sin almacenamiento: el modal no vuelve a molestar en esta sesión igual */
  }
}
