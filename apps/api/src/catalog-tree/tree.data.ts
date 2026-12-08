/**
 * Árbol de categorías de NODO: vista del comercio. Nunca reemplaza la categoría del distribuidor.
 * Generado desde AcuStock (includes/data/categorias_arbol_tgs.json y fichas_plantillas.php).
 * No editar a mano: se regenera con el script de importación del árbol.
 */
import type { TreeNode } from "./tree.types";

export const TREE_NODES: readonly TreeNode[] = [
  {
    "code": "pcs",
    "label": "PCs y Notebooks",
    "parent": null,
    "order": 1
  },
  {
    "code": "pcs.gamer",
    "label": "PCs Gamer",
    "parent": "pcs",
    "order": 1
  },
  {
    "code": "pcs.oficina",
    "label": "PCs Hogar y Oficina",
    "parent": "pcs",
    "order": 2
  },
  {
    "code": "pcs.notebooks",
    "label": "Notebooks",
    "parent": "pcs",
    "order": 3
  },
  {
    "code": "pcs.aio",
    "label": "All in One y Mini PC",
    "parent": "pcs",
    "order": 4
  },
  {
    "code": "pcs.tablets",
    "label": "Tablets",
    "parent": "pcs",
    "order": 5
  },
  {
    "code": "pcs.servidores",
    "label": "Servidores",
    "parent": "pcs",
    "order": 6
  },
  {
    "code": "comp",
    "label": "Componentes de PC",
    "parent": null,
    "order": 2
  },
  {
    "code": "comp.cpu",
    "label": "Procesadores",
    "parent": "comp",
    "order": 1
  },
  {
    "code": "comp.gpu",
    "label": "Placas de video",
    "parent": "comp",
    "order": 2
  },
  {
    "code": "comp.mobo",
    "label": "Motherboards",
    "parent": "comp",
    "order": 3
  },
  {
    "code": "comp.combos",
    "label": "Combos mother + procesador",
    "parent": "comp",
    "order": 4
  },
  {
    "code": "comp.ram",
    "label": "Memorias RAM",
    "parent": "comp",
    "order": 5
  },
  {
    "code": "comp.ram.pc",
    "label": "Memorias para PC",
    "parent": "comp.ram",
    "order": 1
  },
  {
    "code": "comp.ram.notebook",
    "label": "Memorias para notebook",
    "parent": "comp.ram",
    "order": 2
  },
  {
    "code": "comp.alm",
    "label": "Almacenamiento",
    "parent": "comp",
    "order": 6
  },
  {
    "code": "comp.alm.ssd",
    "label": "Discos SSD",
    "parent": "comp.alm",
    "order": 1
  },
  {
    "code": "comp.alm.hdd",
    "label": "Discos rígidos (HDD)",
    "parent": "comp.alm",
    "order": 2
  },
  {
    "code": "comp.alm.externo",
    "label": "Discos externos y NAS",
    "parent": "comp.alm",
    "order": 3
  },
  {
    "code": "comp.alm.pendrive",
    "label": "Pendrives y memorias",
    "parent": "comp.alm",
    "order": 4
  },
  {
    "code": "comp.psu",
    "label": "Fuentes de poder",
    "parent": "comp",
    "order": 7
  },
  {
    "code": "comp.case",
    "label": "Gabinetes",
    "parent": "comp",
    "order": 8
  },
  {
    "code": "comp.refri",
    "label": "Refrigeración",
    "parent": "comp",
    "order": 9
  },
  {
    "code": "comp.refri.cpu",
    "label": "Coolers de procesador",
    "parent": "comp.refri",
    "order": 1
  },
  {
    "code": "comp.refri.agua",
    "label": "Refrigeración líquida",
    "parent": "comp.refri",
    "order": 2
  },
  {
    "code": "comp.refri.fan",
    "label": "Ventiladores de gabinete",
    "parent": "comp.refri",
    "order": 3
  },
  {
    "code": "comp.refri.pasta",
    "label": "Pasta térmica",
    "parent": "comp.refri",
    "order": 4
  },
  {
    "code": "comp.otros",
    "label": "Lectoras, grabadoras y capturadoras",
    "parent": "comp",
    "order": 10
  },
  {
    "code": "mon",
    "label": "Monitores",
    "parent": null,
    "order": 3
  },
  {
    "code": "mon.gamer",
    "label": "Monitores gamer",
    "parent": "mon",
    "order": 1
  },
  {
    "code": "mon.oficina",
    "label": "Monitores para oficina",
    "parent": "mon",
    "order": 2
  },
  {
    "code": "mon.proyectores",
    "label": "Proyectores",
    "parent": "mon",
    "order": 3
  },
  {
    "code": "mon.soportes",
    "label": "Soportes de monitor y TV",
    "parent": "mon",
    "order": 4
  },
  {
    "code": "peri",
    "label": "Periféricos",
    "parent": null,
    "order": 4
  },
  {
    "code": "peri.mouse",
    "label": "Mouse",
    "parent": "peri",
    "order": 1
  },
  {
    "code": "peri.teclados",
    "label": "Teclados",
    "parent": "peri",
    "order": 2
  },
  {
    "code": "peri.combos",
    "label": "Combos teclado y mouse",
    "parent": "peri",
    "order": 3
  },
  {
    "code": "peri.pads",
    "label": "Mouse pads",
    "parent": "peri",
    "order": 4
  },
  {
    "code": "peri.auriculares",
    "label": "Auriculares",
    "parent": "peri",
    "order": 5
  },
  {
    "code": "peri.microfonos",
    "label": "Micrófonos y streaming",
    "parent": "peri",
    "order": 6
  },
  {
    "code": "peri.webcams",
    "label": "Webcams",
    "parent": "peri",
    "order": 7
  },
  {
    "code": "peri.parlantes",
    "label": "Parlantes y audio",
    "parent": "peri",
    "order": 8
  },
  {
    "code": "peri.joysticks",
    "label": "Joysticks y gamepads",
    "parent": "peri",
    "order": 9
  },
  {
    "code": "peri.simuladores",
    "label": "Volantes y simuladores",
    "parent": "peri",
    "order": 10
  },
  {
    "code": "peri.sillas",
    "label": "Sillas y escritorios gamer",
    "parent": "peri",
    "order": 11
  },
  {
    "code": "acc",
    "label": "Accesorios",
    "parent": null,
    "order": 5
  },
  {
    "code": "acc.cables",
    "label": "Cables y adaptadores",
    "parent": "acc",
    "order": 1
  },
  {
    "code": "acc.hubs",
    "label": "Hubs y docking",
    "parent": "acc",
    "order": 2
  },
  {
    "code": "acc.cargadores",
    "label": "Cargadores y power banks",
    "parent": "acc",
    "order": 3
  },
  {
    "code": "acc.mochilas",
    "label": "Mochilas, fundas y maletines",
    "parent": "acc",
    "order": 4
  },
  {
    "code": "acc.notebook",
    "label": "Bases y soportes para notebook",
    "parent": "acc",
    "order": 5
  },
  {
    "code": "acc.limpieza",
    "label": "Limpieza y mantenimiento",
    "parent": "acc",
    "order": 6
  },
  {
    "code": "acc.varios",
    "label": "Otros accesorios",
    "parent": "acc",
    "order": 7
  },
  {
    "code": "red",
    "label": "Redes y Conectividad",
    "parent": null,
    "order": 6
  },
  {
    "code": "red.routers",
    "label": "Routers y mesh",
    "parent": "red",
    "order": 1
  },
  {
    "code": "red.ap",
    "label": "Access points y extensores",
    "parent": "red",
    "order": 2
  },
  {
    "code": "red.switches",
    "label": "Switches",
    "parent": "red",
    "order": 3
  },
  {
    "code": "red.placas",
    "label": "Placas y adaptadores de red",
    "parent": "red",
    "order": 4
  },
  {
    "code": "red.racks",
    "label": "Cableado de red y racks",
    "parent": "red",
    "order": 5
  },
  {
    "code": "imp",
    "label": "Impresión y Oficina",
    "parent": null,
    "order": 7
  },
  {
    "code": "imp.impresoras",
    "label": "Impresoras y multifunción",
    "parent": "imp",
    "order": 1
  },
  {
    "code": "imp.insumos",
    "label": "Tintas y tóners",
    "parent": "imp",
    "order": 2
  },
  {
    "code": "imp.papel",
    "label": "Papel y rotuladoras",
    "parent": "imp",
    "order": 3
  },
  {
    "code": "imp.comercio",
    "label": "Equipos para comercio y oficina",
    "parent": "imp",
    "order": 4
  },
  {
    "code": "hogar",
    "label": "Hogar y Seguridad",
    "parent": null,
    "order": 8
  },
  {
    "code": "hogar.camaras",
    "label": "Cámaras de seguridad",
    "parent": "hogar",
    "order": 1
  },
  {
    "code": "hogar.smart",
    "label": "Casa inteligente",
    "parent": "hogar",
    "order": 2
  },
  {
    "code": "hogar.tv",
    "label": "Televisores y streaming",
    "parent": "hogar",
    "order": 3
  },
  {
    "code": "hogar.consolas",
    "label": "Consolas y videojuegos",
    "parent": "hogar",
    "order": 4
  },
  {
    "code": "hogar.celulares",
    "label": "Celulares, smartwatch y tablets",
    "parent": "hogar",
    "order": 5
  },
  {
    "code": "hogar.energia",
    "label": "UPS y estabilizadores",
    "parent": "hogar",
    "order": 6
  },
  {
    "code": "hogar.otros",
    "label": "Electro y bazar",
    "parent": "hogar",
    "order": 7
  },
  {
    "code": "serv",
    "label": "Servicios y Licencias",
    "parent": null,
    "order": 9
  },
  {
    "code": "serv.software",
    "label": "Software y licencias",
    "parent": "serv",
    "order": 1
  },
  {
    "code": "serv.servicios",
    "label": "Servicios técnicos",
    "parent": "serv",
    "order": 2
  }
];

/** Rol del armador de PC → categorías del árbol. */
export const PC_BUILDER_CODES: Readonly<Record<string, readonly string[]>> = {
  "cpu": [
    "comp.cpu"
  ],
  "gpu": [
    "comp.gpu"
  ],
  "motherboard": [
    "comp.mobo"
  ],
  "ram": [
    "comp.ram.pc"
  ],
  "ssd": [
    "comp.alm.ssd"
  ],
  "hdd": [
    "comp.alm.hdd"
  ],
  "psu": [
    "comp.psu"
  ],
  "cooler": [
    "comp.refri.cpu",
    "comp.refri.agua"
  ],
  "fans": [
    "comp.refri.fan"
  ],
  "case": [
    "comp.case"
  ],
  "monitor": [
    "mon.gamer",
    "mon.oficina"
  ],
  "teclado": [
    "peri.teclados",
    "peri.combos"
  ],
  "mouse": [
    "peri.mouse",
    "peri.combos"
  ],
  "mousepad": [
    "peri.pads"
  ],
  "auriculares": [
    "peri.auriculares"
  ],
  "parlantes": [
    "peri.parlantes"
  ],
  "microfono": [
    "peri.microfonos"
  ],
  "webcam": [
    "peri.webcams"
  ],
  "joystick": [
    "peri.joysticks"
  ],
  "wifi": [
    "red.placas"
  ],
  "red": [
    "red.placas"
  ],
  "ups": [
    "hogar.energia"
  ],
  "leds": [],
  "sistema_operativo": [
    "serv.software"
  ]
};
