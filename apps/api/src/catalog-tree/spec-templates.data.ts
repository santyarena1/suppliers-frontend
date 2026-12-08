/**
 * Fichas técnicas por categoría del árbol: qué atributos lleva cada producto.
 * Generado desde AcuStock (includes/data/categorias_arbol_tgs.json y fichas_plantillas.php).
 * No editar a mano: se regenera con el script de importación del árbol.
 */
import type { SpecTemplate } from "./tree.types";

export const SPEC_TEMPLATES: readonly SpecTemplate[] = [
  {
    "key": "cpu",
    "label": "Procesador",
    "codes": [
      "comp.cpu"
    ],
    "fields": [
      {
        "key": "fabricante",
        "label": "Fabricante",
        "type": "enum",
        "options": [
          "Intel",
          "AMD"
        ],
        "filter": true,
        "compare": true,
        "builder": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "linea",
        "label": "Línea",
        "type": "text",
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "General",
        "help": "Ej.: Core i5, Core Ultra 7, Ryzen 5"
      },
      {
        "key": "modelo",
        "label": "Modelo",
        "type": "text",
        "compare": true,
        "inTitle": true,
        "group": "General",
        "help": "Ej.: 12400F, 7600X"
      },
      {
        "key": "generacion",
        "label": "Generación / serie",
        "type": "text",
        "compare": true,
        "group": "General",
        "help": "Ej.: 14.ª gen (Raptor Lake), Serie 7000"
      },
      {
        "key": "socket",
        "label": "Socket",
        "type": "enum",
        "options": [
          "AM4",
          "AM5",
          "LGA1700",
          "LGA1851",
          "LGA1200",
          "LGA1151",
          "LGA1150",
          "LGA1155",
          "LGA1366",
          "LGA2011",
          "AM3+",
          "AM1",
          "FM2+",
          "sTR5"
        ],
        "filter": true,
        "compare": true,
        "builder": true,
        "required": true,
        "group": "Compatibilidad"
      },
      {
        "key": "memoria_soportada",
        "label": "Memoria soportada",
        "type": "multi",
        "options": [
          "DDR3",
          "DDR4",
          "DDR5"
        ],
        "filter": true,
        "compare": true,
        "builder": true,
        "group": "Compatibilidad"
      },
      {
        "key": "nucleos",
        "label": "Núcleos",
        "type": "integer",
        "filter": true,
        "compare": true,
        "group": "Rendimiento"
      },
      {
        "key": "hilos",
        "label": "Hilos",
        "type": "integer",
        "compare": true,
        "group": "Rendimiento"
      },
      {
        "key": "frecuencia_base",
        "label": "Frecuencia base",
        "type": "number",
        "unit": "GHz",
        "compare": true,
        "group": "Rendimiento"
      },
      {
        "key": "frecuencia_turbo",
        "label": "Frecuencia turbo",
        "type": "number",
        "unit": "GHz",
        "compare": true,
        "group": "Rendimiento"
      },
      {
        "key": "cache_l3",
        "label": "Caché L3",
        "type": "number",
        "unit": "MB",
        "compare": true,
        "group": "Rendimiento"
      },
      {
        "key": "tdp",
        "label": "TDP",
        "type": "integer",
        "unit": "W",
        "compare": true,
        "builder": true,
        "group": "Consumo",
        "help": "Potencia térmica: define cooler y fuente"
      },
      {
        "key": "graficos_integrados",
        "label": "Gráficos integrados",
        "type": "bool",
        "filter": true,
        "compare": true,
        "builder": true,
        "group": "Video",
        "help": "Sin gráficos integrados (modelos F/KF, Ryzen sin G) necesita placa de video"
      },
      {
        "key": "modelo_graficos",
        "label": "Modelo de gráficos",
        "type": "text",
        "compare": true,
        "group": "Video"
      },
      {
        "key": "incluye_cooler",
        "label": "Incluye cooler",
        "type": "bool",
        "filter": true,
        "compare": true,
        "builder": true,
        "group": "Presentación"
      },
      {
        "key": "presentacion",
        "label": "Presentación",
        "type": "enum",
        "options": [
          "Box",
          "Tray (OEM)"
        ],
        "filter": true,
        "compare": true,
        "group": "Presentación"
      }
    ]
  },
  {
    "key": "mobo",
    "label": "Motherboard",
    "codes": [
      "comp.mobo"
    ],
    "fields": [
      {
        "key": "socket",
        "label": "Socket",
        "type": "enum",
        "options": [
          "AM4",
          "AM5",
          "LGA1700",
          "LGA1851",
          "LGA1200",
          "LGA1151",
          "LGA1150",
          "LGA1155",
          "LGA1366",
          "LGA2011",
          "AM3+",
          "AM1",
          "FM2+",
          "sTR5"
        ],
        "filter": true,
        "compare": true,
        "builder": true,
        "required": true,
        "inTitle": true,
        "group": "Compatibilidad"
      },
      {
        "key": "chipset",
        "label": "Chipset",
        "type": "text",
        "filter": true,
        "compare": true,
        "builder": true,
        "inTitle": true,
        "group": "Compatibilidad",
        "help": "Ej.: B650, B760, A520"
      },
      {
        "key": "formato",
        "label": "Formato",
        "type": "enum",
        "options": [
          "E-ATX",
          "ATX",
          "Micro-ATX",
          "Mini-ITX"
        ],
        "filter": true,
        "compare": true,
        "builder": true,
        "required": true,
        "group": "Compatibilidad"
      },
      {
        "key": "tipo_memoria",
        "label": "Tipo de memoria",
        "type": "enum",
        "options": [
          "DDR3",
          "DDR4",
          "DDR5"
        ],
        "filter": true,
        "compare": true,
        "builder": true,
        "required": true,
        "inTitle": true,
        "group": "Memoria"
      },
      {
        "key": "ranuras_memoria",
        "label": "Ranuras de memoria",
        "type": "integer",
        "compare": true,
        "builder": true,
        "group": "Memoria"
      },
      {
        "key": "memoria_maxima",
        "label": "Memoria máxima",
        "type": "integer",
        "unit": "GB",
        "compare": true,
        "builder": true,
        "group": "Memoria"
      },
      {
        "key": "frecuencia_memoria_max",
        "label": "Frecuencia de memoria máxima",
        "type": "integer",
        "unit": "MHz",
        "compare": true,
        "group": "Memoria"
      },
      {
        "key": "slots_m2",
        "label": "Ranuras M.2",
        "type": "integer",
        "filter": true,
        "compare": true,
        "builder": true,
        "group": "Almacenamiento"
      },
      {
        "key": "puertos_sata",
        "label": "Puertos SATA",
        "type": "integer",
        "compare": true,
        "builder": true,
        "group": "Almacenamiento"
      },
      {
        "key": "pcie_version",
        "label": "Versión PCIe (x16)",
        "type": "enum",
        "options": [
          "3.0",
          "4.0",
          "5.0"
        ],
        "compare": true,
        "group": "Expansión"
      },
      {
        "key": "slots_pcie_x16",
        "label": "Ranuras PCIe x16",
        "type": "integer",
        "compare": true,
        "group": "Expansión"
      },
      {
        "key": "wifi",
        "label": "WiFi integrado",
        "type": "bool",
        "filter": true,
        "compare": true,
        "builder": true,
        "inTitle": true,
        "group": "Conectividad"
      },
      {
        "key": "wifi_version",
        "label": "Versión WiFi",
        "type": "enum",
        "options": [
          "WiFi 5",
          "WiFi 6",
          "WiFi 6E",
          "WiFi 7"
        ],
        "compare": true,
        "group": "Conectividad"
      },
      {
        "key": "bluetooth",
        "label": "Bluetooth",
        "type": "bool",
        "compare": true,
        "group": "Conectividad"
      },
      {
        "key": "lan",
        "label": "Red cableada",
        "type": "enum",
        "options": [
          "1 Gb",
          "2.5 Gb",
          "5 Gb",
          "10 Gb"
        ],
        "compare": true,
        "group": "Conectividad"
      },
      {
        "key": "salidas_video",
        "label": "Salidas de video",
        "type": "multi",
        "options": [
          "HDMI",
          "DisplayPort",
          "VGA",
          "DVI",
          "USB-C"
        ],
        "compare": true,
        "builder": true,
        "group": "Conectividad",
        "help": "Solo funcionan con procesador con gráficos integrados"
      },
      {
        "key": "usb_c",
        "label": "USB-C trasero",
        "type": "bool",
        "compare": true,
        "group": "Conectividad"
      },
      {
        "key": "headers_argb",
        "label": "Conector ARGB",
        "type": "bool",
        "compare": true,
        "group": "Extras"
      }
    ]
  },
  {
    "key": "gpu",
    "label": "Placa de video",
    "codes": [
      "comp.gpu"
    ],
    "fields": [
      {
        "key": "fabricante_chip",
        "label": "Fabricante del chip",
        "type": "enum",
        "options": [
          "NVIDIA",
          "AMD",
          "Intel"
        ],
        "filter": true,
        "compare": true,
        "builder": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "chip",
        "label": "Modelo de chip",
        "type": "text",
        "filter": true,
        "compare": true,
        "builder": true,
        "required": true,
        "inTitle": true,
        "group": "General",
        "help": "Ej.: GeForce RTX 4060, Radeon RX 7600"
      },
      {
        "key": "serie_ensamblador",
        "label": "Serie del ensamblador",
        "type": "text",
        "compare": true,
        "inTitle": true,
        "group": "General",
        "help": "Ej.: Gaming OC, Dual, Ventus 2X"
      },
      {
        "key": "vram",
        "label": "Memoria",
        "type": "integer",
        "unit": "GB",
        "filter": true,
        "compare": true,
        "builder": true,
        "required": true,
        "inTitle": true,
        "group": "Memoria"
      },
      {
        "key": "tipo_vram",
        "label": "Tipo de memoria",
        "type": "enum",
        "options": [
          "GDDR5",
          "GDDR6",
          "GDDR6X",
          "GDDR7",
          "DDR3",
          "DDR4"
        ],
        "compare": true,
        "group": "Memoria"
      },
      {
        "key": "bus",
        "label": "Bus de memoria",
        "type": "integer",
        "unit": "bits",
        "compare": true,
        "group": "Memoria"
      },
      {
        "key": "frecuencia_boost",
        "label": "Frecuencia boost",
        "type": "integer",
        "unit": "MHz",
        "compare": true,
        "group": "Rendimiento"
      },
      {
        "key": "interfaz",
        "label": "Interfaz",
        "type": "enum",
        "options": [
          "PCIe 2.0 x16",
          "PCIe 3.0 x16",
          "PCIe 3.0 x4",
          "PCIe 3.0 x8",
          "PCIe 4.0 x16",
          "PCIe 4.0 x8",
          "PCIe 5.0 x16",
          "PCIe 5.0 x8"
        ],
        "compare": true,
        "group": "Compatibilidad"
      },
      {
        "key": "largo",
        "label": "Largo",
        "type": "integer",
        "unit": "mm",
        "compare": true,
        "builder": true,
        "group": "Compatibilidad",
        "help": "Se compara con el largo máximo del gabinete"
      },
      {
        "key": "slots",
        "label": "Ranuras que ocupa",
        "type": "number",
        "compare": true,
        "builder": true,
        "group": "Compatibilidad"
      },
      {
        "key": "consumo",
        "label": "Consumo (TGP)",
        "type": "integer",
        "unit": "W",
        "compare": true,
        "builder": true,
        "group": "Consumo"
      },
      {
        "key": "fuente_recomendada",
        "label": "Fuente recomendada",
        "type": "integer",
        "unit": "W",
        "compare": true,
        "builder": true,
        "group": "Consumo"
      },
      {
        "key": "conectores_alimentacion",
        "label": "Conectores de alimentación",
        "type": "text",
        "compare": true,
        "builder": true,
        "group": "Consumo",
        "help": "Ej.: 1x 8 pines, 12VHPWR"
      },
      {
        "key": "salidas_video",
        "label": "Salidas de video",
        "type": "multi",
        "options": [
          "HDMI",
          "DisplayPort",
          "DVI",
          "VGA",
          "USB-C"
        ],
        "compare": true,
        "group": "Conectividad"
      },
      {
        "key": "ventiladores",
        "label": "Ventiladores",
        "type": "integer",
        "compare": true,
        "group": "Diseño"
      },
      {
        "key": "perfil_bajo",
        "label": "Perfil bajo",
        "type": "bool",
        "filter": true,
        "compare": true,
        "builder": true,
        "group": "Diseño"
      },
      {
        "key": "iluminacion",
        "label": "Iluminación",
        "type": "enum",
        "options": [
          "Sin iluminación",
          "Color fijo",
          "RGB",
          "ARGB"
        ],
        "compare": true,
        "group": "Diseño"
      }
    ]
  },
  {
    "key": "ram_pc",
    "label": "Memoria RAM para PC",
    "codes": [
      "comp.ram.pc"
    ],
    "fields": [
      {
        "key": "tipo",
        "label": "Tipo",
        "type": "enum",
        "options": [
          "DDR3",
          "DDR4",
          "DDR5"
        ],
        "filter": true,
        "compare": true,
        "builder": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "capacidad_total",
        "label": "Capacidad total",
        "type": "integer",
        "unit": "GB",
        "filter": true,
        "compare": true,
        "builder": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "modulos",
        "label": "Módulos",
        "type": "integer",
        "filter": true,
        "compare": true,
        "builder": true,
        "inTitle": true,
        "group": "General",
        "help": "1 = un módulo, 2 = kit de 2"
      },
      {
        "key": "frecuencia",
        "label": "Frecuencia",
        "type": "integer",
        "unit": "MHz",
        "filter": true,
        "compare": true,
        "builder": true,
        "inTitle": true,
        "group": "Rendimiento"
      },
      {
        "key": "latencia",
        "label": "Latencia (CL)",
        "type": "integer",
        "compare": true,
        "group": "Rendimiento"
      },
      {
        "key": "voltaje",
        "label": "Voltaje",
        "type": "number",
        "unit": "V",
        "compare": true,
        "group": "Rendimiento"
      },
      {
        "key": "perfil",
        "label": "Perfil de overclock",
        "type": "multi",
        "options": [
          "XMP",
          "EXPO",
          "Sin perfil (JEDEC)"
        ],
        "compare": true,
        "group": "Rendimiento"
      },
      {
        "key": "disipador",
        "label": "Disipador",
        "type": "bool",
        "compare": true,
        "group": "Diseño"
      },
      {
        "key": "iluminacion",
        "label": "Iluminación",
        "type": "enum",
        "options": [
          "Sin iluminación",
          "Color fijo",
          "RGB",
          "ARGB"
        ],
        "filter": true,
        "compare": true,
        "group": "Diseño"
      },
      {
        "key": "color",
        "label": "Color",
        "type": "enum",
        "options": [
          "Negro",
          "Blanco",
          "Gris",
          "Plateado",
          "Rojo",
          "Azul",
          "Verde",
          "Rosa",
          "Violeta",
          "Amarillo",
          "Naranja",
          "Celeste",
          "Multicolor",
          "Dorado",
          "Marrón",
          "Beige",
          "Madera"
        ],
        "filter": true,
        "compare": true,
        "group": "Diseño"
      }
    ]
  },
  {
    "key": "ram_nb",
    "label": "Memoria RAM para notebook",
    "codes": [
      "comp.ram.notebook"
    ],
    "fields": [
      {
        "key": "tipo",
        "label": "Tipo",
        "type": "enum",
        "options": [
          "DDR3",
          "DDR3L",
          "DDR4",
          "DDR5",
          "LPDDR5"
        ],
        "filter": true,
        "compare": true,
        "builder": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "capacidad_total",
        "label": "Capacidad",
        "type": "integer",
        "unit": "GB",
        "filter": true,
        "compare": true,
        "builder": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "modulos",
        "label": "Módulos",
        "type": "integer",
        "compare": true,
        "group": "General"
      },
      {
        "key": "frecuencia",
        "label": "Frecuencia",
        "type": "integer",
        "unit": "MHz",
        "filter": true,
        "compare": true,
        "builder": true,
        "inTitle": true,
        "group": "Rendimiento"
      },
      {
        "key": "latencia",
        "label": "Latencia (CL)",
        "type": "integer",
        "compare": true,
        "group": "Rendimiento"
      },
      {
        "key": "voltaje",
        "label": "Voltaje",
        "type": "number",
        "unit": "V",
        "compare": true,
        "group": "Rendimiento"
      }
    ]
  },
  {
    "key": "ssd",
    "label": "Disco SSD",
    "codes": [
      "comp.alm.ssd"
    ],
    "fields": [
      {
        "key": "capacidad",
        "label": "Capacidad",
        "type": "integer",
        "unit": "GB",
        "filter": true,
        "compare": true,
        "builder": true,
        "required": true,
        "inTitle": true,
        "group": "General",
        "help": "1 TB = 1000 GB"
      },
      {
        "key": "formato",
        "label": "Formato",
        "type": "enum",
        "options": [
          "M.2 2280",
          "M.2 2242",
          "M.2 2230",
          "2.5\"",
          "mSATA"
        ],
        "filter": true,
        "compare": true,
        "builder": true,
        "required": true,
        "inTitle": true,
        "group": "Compatibilidad"
      },
      {
        "key": "interfaz",
        "label": "Interfaz",
        "type": "enum",
        "options": [
          "SATA III",
          "NVMe PCIe 3.0",
          "NVMe PCIe 4.0",
          "NVMe PCIe 5.0"
        ],
        "filter": true,
        "compare": true,
        "builder": true,
        "required": true,
        "inTitle": true,
        "group": "Compatibilidad"
      },
      {
        "key": "lectura",
        "label": "Lectura secuencial",
        "type": "integer",
        "unit": "MB/s",
        "filter": true,
        "compare": true,
        "group": "Rendimiento"
      },
      {
        "key": "escritura",
        "label": "Escritura secuencial",
        "type": "integer",
        "unit": "MB/s",
        "compare": true,
        "group": "Rendimiento"
      },
      {
        "key": "tbw",
        "label": "Durabilidad (TBW)",
        "type": "integer",
        "unit": "TB",
        "compare": true,
        "group": "Rendimiento"
      },
      {
        "key": "nand",
        "label": "Tipo de memoria",
        "type": "enum",
        "options": [
          "TLC",
          "QLC",
          "MLC"
        ],
        "compare": true,
        "group": "Rendimiento"
      },
      {
        "key": "dram",
        "label": "Caché DRAM",
        "type": "bool",
        "compare": true,
        "group": "Rendimiento"
      },
      {
        "key": "disipador",
        "label": "Disipador",
        "type": "bool",
        "filter": true,
        "compare": true,
        "group": "Diseño",
        "help": "Recomendado para PS5 y PCIe 4.0/5.0"
      }
    ]
  },
  {
    "key": "hdd",
    "label": "Disco rígido",
    "codes": [
      "comp.alm.hdd"
    ],
    "fields": [
      {
        "key": "capacidad",
        "label": "Capacidad",
        "type": "integer",
        "unit": "GB",
        "filter": true,
        "compare": true,
        "builder": true,
        "required": true,
        "inTitle": true,
        "group": "General",
        "help": "1 TB = 1000 GB"
      },
      {
        "key": "formato",
        "label": "Formato",
        "type": "enum",
        "options": [
          "3.5\"",
          "2.5\""
        ],
        "filter": true,
        "compare": true,
        "builder": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "uso",
        "label": "Uso",
        "type": "enum",
        "options": [
          "Escritorio",
          "NAS",
          "Vigilancia",
          "Servidor",
          "Notebook"
        ],
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "rpm",
        "label": "Velocidad",
        "type": "integer",
        "unit": "RPM",
        "filter": true,
        "compare": true,
        "group": "Rendimiento"
      },
      {
        "key": "cache",
        "label": "Caché",
        "type": "integer",
        "unit": "MB",
        "compare": true,
        "group": "Rendimiento"
      },
      {
        "key": "interfaz",
        "label": "Interfaz",
        "type": "enum",
        "options": [
          "SATA III",
          "SAS"
        ],
        "compare": true,
        "group": "Compatibilidad"
      }
    ]
  },
  {
    "key": "alm_externo",
    "label": "Disco externo / NAS",
    "codes": [
      "comp.alm.externo"
    ],
    "fields": [
      {
        "key": "tipo",
        "label": "Tipo",
        "type": "enum",
        "options": [
          "Disco externo HDD",
          "Disco externo SSD",
          "NAS",
          "Carry / gabinete"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "capacidad",
        "label": "Capacidad",
        "type": "integer",
        "unit": "GB",
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "interfaz",
        "label": "Conexión",
        "type": "enum",
        "options": [
          "USB 3.2",
          "USB-C",
          "USB 3.2 + USB-C",
          "Thunderbolt",
          "Red (Ethernet)"
        ],
        "filter": true,
        "compare": true,
        "group": "Conectividad"
      },
      {
        "key": "bahias",
        "label": "Bahías (NAS)",
        "type": "integer",
        "compare": true,
        "group": "General"
      },
      {
        "key": "lectura",
        "label": "Lectura",
        "type": "integer",
        "unit": "MB/s",
        "compare": true,
        "group": "Rendimiento"
      },
      {
        "key": "color",
        "label": "Color",
        "type": "enum",
        "options": [
          "Negro",
          "Blanco",
          "Gris",
          "Plateado",
          "Rojo",
          "Azul",
          "Verde",
          "Rosa",
          "Violeta",
          "Amarillo",
          "Naranja",
          "Celeste",
          "Multicolor",
          "Dorado",
          "Marrón",
          "Beige",
          "Madera"
        ],
        "filter": true,
        "compare": true,
        "group": "Diseño"
      }
    ]
  },
  {
    "key": "pendrive",
    "label": "Pendrive / tarjeta de memoria",
    "codes": [
      "comp.alm.pendrive"
    ],
    "fields": [
      {
        "key": "tipo",
        "label": "Tipo",
        "type": "enum",
        "options": [
          "Pendrive",
          "MicroSD",
          "SD"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "capacidad",
        "label": "Capacidad",
        "type": "integer",
        "unit": "GB",
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "interfaz",
        "label": "Interfaz / clase",
        "type": "enum",
        "options": [
          "USB 2.0",
          "USB 3.2",
          "USB-C",
          "USB-A + USB-C",
          "Clase 10 / U1",
          "U3 / V30",
          "U3 / V30 / A2"
        ],
        "filter": true,
        "compare": true,
        "group": "Rendimiento"
      },
      {
        "key": "lectura",
        "label": "Lectura",
        "type": "integer",
        "unit": "MB/s",
        "compare": true,
        "group": "Rendimiento"
      },
      {
        "key": "adaptador",
        "label": "Incluye adaptador SD",
        "type": "bool",
        "compare": true,
        "group": "General"
      },
      {
        "key": "color",
        "label": "Color",
        "type": "enum",
        "options": [
          "Negro",
          "Blanco",
          "Gris",
          "Plateado",
          "Rojo",
          "Azul",
          "Verde",
          "Rosa",
          "Violeta",
          "Amarillo",
          "Naranja",
          "Celeste",
          "Multicolor",
          "Dorado",
          "Marrón",
          "Beige",
          "Madera"
        ],
        "compare": true,
        "group": "Diseño"
      }
    ]
  },
  {
    "key": "psu",
    "label": "Fuente de poder",
    "codes": [
      "comp.psu"
    ],
    "fields": [
      {
        "key": "potencia",
        "label": "Potencia",
        "type": "integer",
        "unit": "W",
        "filter": true,
        "compare": true,
        "builder": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "certificacion",
        "label": "Certificación",
        "type": "enum",
        "options": [
          "Sin certificación",
          "80 Plus",
          "80 Plus Bronze",
          "80 Plus Silver",
          "80 Plus Gold",
          "80 Plus Platinum",
          "80 Plus Titanium",
          "Cybenetics Bronze",
          "Cybenetics Silver",
          "Cybenetics Gold",
          "Cybenetics Platinum",
          "Cybenetics Titanium"
        ],
        "filter": true,
        "compare": true,
        "builder": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "modular",
        "label": "Modular",
        "type": "enum",
        "options": [
          "No modular",
          "Semi modular",
          "Full modular"
        ],
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "formato",
        "label": "Formato",
        "type": "enum",
        "options": [
          "ATX",
          "SFX",
          "SFX-L",
          "TFX"
        ],
        "filter": true,
        "compare": true,
        "builder": true,
        "group": "Compatibilidad"
      },
      {
        "key": "atx3",
        "label": "ATX 3.0 / 3.1",
        "type": "bool",
        "filter": true,
        "compare": true,
        "builder": true,
        "group": "Compatibilidad"
      },
      {
        "key": "conector_12vhpwr",
        "label": "Conector 12VHPWR / 12V-2x6",
        "type": "bool",
        "compare": true,
        "builder": true,
        "group": "Compatibilidad",
        "help": "Para placas de video RTX 40/50 sin adaptador"
      },
      {
        "key": "conectores_pcie",
        "label": "Conectores PCIe (6+2)",
        "type": "integer",
        "compare": true,
        "builder": true,
        "group": "Compatibilidad"
      },
      {
        "key": "pfc_activo",
        "label": "PFC activo",
        "type": "bool",
        "compare": true,
        "group": "General"
      },
      {
        "key": "ventilador",
        "label": "Ventilador",
        "type": "integer",
        "unit": "mm",
        "compare": true,
        "group": "Diseño"
      },
      {
        "key": "color",
        "label": "Color",
        "type": "enum",
        "options": [
          "Negro",
          "Blanco",
          "Gris",
          "Plateado",
          "Rojo",
          "Azul",
          "Verde",
          "Rosa",
          "Violeta",
          "Amarillo",
          "Naranja",
          "Celeste",
          "Multicolor",
          "Dorado",
          "Marrón",
          "Beige",
          "Madera"
        ],
        "filter": true,
        "compare": true,
        "group": "Diseño"
      }
    ]
  },
  {
    "key": "case",
    "label": "Gabinete",
    "codes": [
      "comp.case"
    ],
    "fields": [
      {
        "key": "tipo",
        "label": "Tipo",
        "type": "enum",
        "options": [
          "Full Tower",
          "Mid Tower",
          "Mini Tower",
          "Mini-ITX",
          "Desktop / Slim"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "formatos_mobo",
        "label": "Motherboards soportadas",
        "type": "multi",
        "options": [
          "E-ATX",
          "ATX",
          "Micro-ATX",
          "Mini-ITX"
        ],
        "filter": true,
        "compare": true,
        "builder": true,
        "required": true,
        "group": "Compatibilidad"
      },
      {
        "key": "largo_max_gpu",
        "label": "Largo máximo de placa de video",
        "type": "integer",
        "unit": "mm",
        "compare": true,
        "builder": true,
        "group": "Compatibilidad"
      },
      {
        "key": "altura_max_cooler",
        "label": "Altura máxima de cooler",
        "type": "integer",
        "unit": "mm",
        "compare": true,
        "builder": true,
        "group": "Compatibilidad"
      },
      {
        "key": "radiador_max",
        "label": "Radiador máximo",
        "type": "enum",
        "options": [
          "No soporta",
          "120 mm",
          "240 mm",
          "280 mm",
          "360 mm",
          "420 mm"
        ],
        "filter": true,
        "compare": true,
        "builder": true,
        "group": "Compatibilidad"
      },
      {
        "key": "incluye_fuente",
        "label": "Incluye fuente",
        "type": "bool",
        "filter": true,
        "compare": true,
        "builder": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "potencia_fuente",
        "label": "Potencia de la fuente incluida",
        "type": "integer",
        "unit": "W",
        "compare": true,
        "group": "General"
      },
      {
        "key": "bahias_35",
        "label": "Bahías de 3,5\"",
        "type": "integer",
        "compare": true,
        "builder": true,
        "group": "Compatibilidad",
        "help": "Para discos rígidos de 3,5\" (0 si no tiene)"
      },
      {
        "key": "bahias_25",
        "label": "Bahías de 2,5\"",
        "type": "integer",
        "compare": true,
        "builder": true,
        "group": "Compatibilidad",
        "help": "Para SSD/HDD de 2,5\" (sin contar las de 3,5\" combinadas)"
      },
      {
        "key": "formatos_fuente",
        "label": "Formatos de fuente soportados",
        "type": "multi",
        "options": [
          "ATX",
          "SFX",
          "SFX-L"
        ],
        "compare": true,
        "builder": true,
        "group": "Compatibilidad"
      },
      {
        "key": "ranuras_expansion",
        "label": "Ranuras de expansión",
        "type": "integer",
        "compare": true,
        "builder": true,
        "group": "Compatibilidad",
        "help": "Slots traseros: define el grosor máximo de la placa de video"
      },
      {
        "key": "ventiladores_incluidos",
        "label": "Ventiladores incluidos",
        "type": "integer",
        "filter": true,
        "compare": true,
        "group": "Refrigeración"
      },
      {
        "key": "iluminacion",
        "label": "Iluminación",
        "type": "enum",
        "options": [
          "Sin iluminación",
          "Color fijo",
          "RGB",
          "ARGB"
        ],
        "filter": true,
        "compare": true,
        "group": "Diseño"
      },
      {
        "key": "panel_lateral",
        "label": "Panel lateral",
        "type": "enum",
        "options": [
          "Vidrio templado",
          "Acrílico",
          "Malla",
          "Chapa"
        ],
        "filter": true,
        "compare": true,
        "group": "Diseño"
      },
      {
        "key": "usb_frontal",
        "label": "USB frontales",
        "type": "text",
        "compare": true,
        "group": "Conectividad",
        "help": "Ej.: 2x USB 3.0 + 1x USB-C"
      },
      {
        "key": "color",
        "label": "Color",
        "type": "enum",
        "options": [
          "Negro",
          "Blanco",
          "Gris",
          "Plateado",
          "Rojo",
          "Azul",
          "Verde",
          "Rosa",
          "Violeta",
          "Amarillo",
          "Naranja",
          "Celeste",
          "Multicolor",
          "Dorado",
          "Marrón",
          "Beige",
          "Madera"
        ],
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "Diseño"
      }
    ]
  },
  {
    "key": "combo_mobo_cpu",
    "label": "Kit / combo de PC",
    "codes": [
      "comp.combos"
    ],
    "fields": [
      {
        "key": "incluye",
        "label": "Incluye",
        "type": "multi",
        "options": [
          "Procesador",
          "Motherboard",
          "Memoria RAM",
          "Almacenamiento",
          "Placa de video",
          "Fuente",
          "Gabinete",
          "Cooler",
          "Monitor",
          "Teclado",
          "Mouse",
          "Auriculares",
          "Parlantes"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "Componentes"
      },
      {
        "key": "procesador",
        "label": "Procesador",
        "type": "text",
        "compare": true,
        "inTitle": true,
        "group": "Componentes"
      },
      {
        "key": "motherboard",
        "label": "Motherboard",
        "type": "text",
        "compare": true,
        "inTitle": true,
        "group": "Componentes"
      },
      {
        "key": "detalle",
        "label": "Otros componentes",
        "type": "text",
        "compare": true,
        "group": "Componentes",
        "help": "Ej.: Monitor Gigabyte GS25F2 24.5\" 200 Hz"
      },
      {
        "key": "socket",
        "label": "Socket",
        "type": "enum",
        "options": [
          "AM4",
          "AM5",
          "LGA1700",
          "LGA1851",
          "LGA1200",
          "LGA1151",
          "LGA1150",
          "LGA1155",
          "LGA1366",
          "LGA2011",
          "AM3+",
          "AM1",
          "FM2+",
          "sTR5"
        ],
        "filter": true,
        "compare": true,
        "builder": true,
        "group": "Compatibilidad"
      },
      {
        "key": "tipo_memoria",
        "label": "Tipo de memoria",
        "type": "enum",
        "options": [
          "DDR3",
          "DDR4",
          "DDR5"
        ],
        "filter": true,
        "compare": true,
        "builder": true,
        "group": "Compatibilidad"
      },
      {
        "key": "graficos_integrados",
        "label": "Gráficos integrados",
        "type": "bool",
        "filter": true,
        "compare": true,
        "builder": true,
        "group": "Compatibilidad"
      },
      {
        "key": "formato",
        "label": "Formato de la mother",
        "type": "enum",
        "options": [
          "E-ATX",
          "ATX",
          "Micro-ATX",
          "Mini-ITX"
        ],
        "compare": true,
        "builder": true,
        "group": "Compatibilidad"
      }
    ]
  },
  {
    "key": "lectora",
    "label": "Lectora / capturadora",
    "codes": [
      "comp.otros"
    ],
    "fields": [
      {
        "key": "tipo",
        "label": "Tipo",
        "type": "enum",
        "options": [
          "Grabadora DVD",
          "Lectora Blu-ray",
          "Capturadora de video",
          "Otro"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "conexion",
        "label": "Conexión",
        "type": "enum",
        "options": [
          "SATA",
          "USB",
          "PCIe",
          "HDMI"
        ],
        "filter": true,
        "compare": true,
        "group": "General"
      },
      {
        "key": "interno",
        "label": "Interno",
        "type": "bool",
        "compare": true,
        "group": "General"
      }
    ]
  },
  {
    "key": "cooler_aire",
    "label": "Cooler de procesador",
    "codes": [
      "comp.refri.cpu"
    ],
    "fields": [
      {
        "key": "sockets",
        "label": "Sockets compatibles",
        "type": "multi",
        "options": [
          "AM4",
          "AM5",
          "LGA1700",
          "LGA1851",
          "LGA1200",
          "LGA1151",
          "LGA1150",
          "LGA1155",
          "LGA1366",
          "LGA2011",
          "AM3+",
          "AM1",
          "FM2+",
          "sTR5"
        ],
        "filter": true,
        "compare": true,
        "builder": true,
        "required": true,
        "group": "Compatibilidad"
      },
      {
        "key": "altura",
        "label": "Altura",
        "type": "integer",
        "unit": "mm",
        "compare": true,
        "builder": true,
        "group": "Compatibilidad",
        "help": "Se compara con la altura máxima del gabinete"
      },
      {
        "key": "tdp_soportado",
        "label": "TDP soportado",
        "type": "integer",
        "unit": "W",
        "compare": true,
        "builder": true,
        "group": "Rendimiento"
      },
      {
        "key": "heatpipes",
        "label": "Heatpipes",
        "type": "integer",
        "compare": true,
        "group": "Rendimiento"
      },
      {
        "key": "ventiladores",
        "label": "Ventiladores",
        "type": "integer",
        "compare": true,
        "group": "Rendimiento"
      },
      {
        "key": "tamano_ventilador",
        "label": "Tamaño de ventilador",
        "type": "integer",
        "unit": "mm",
        "compare": true,
        "group": "Rendimiento"
      },
      {
        "key": "rpm_max",
        "label": "Velocidad máxima",
        "type": "integer",
        "unit": "RPM",
        "compare": true,
        "group": "Rendimiento"
      },
      {
        "key": "iluminacion",
        "label": "Iluminación",
        "type": "enum",
        "options": [
          "Sin iluminación",
          "Color fijo",
          "RGB",
          "ARGB"
        ],
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "Diseño"
      },
      {
        "key": "color",
        "label": "Color",
        "type": "enum",
        "options": [
          "Negro",
          "Blanco",
          "Gris",
          "Plateado",
          "Rojo",
          "Azul",
          "Verde",
          "Rosa",
          "Violeta",
          "Amarillo",
          "Naranja",
          "Celeste",
          "Multicolor",
          "Dorado",
          "Marrón",
          "Beige",
          "Madera"
        ],
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "Diseño"
      }
    ]
  },
  {
    "key": "refri_liquida",
    "label": "Refrigeración líquida",
    "codes": [
      "comp.refri.agua"
    ],
    "fields": [
      {
        "key": "radiador",
        "label": "Radiador",
        "type": "enum",
        "options": [
          "120 mm",
          "240 mm",
          "280 mm",
          "360 mm",
          "420 mm"
        ],
        "filter": true,
        "compare": true,
        "builder": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "sockets",
        "label": "Sockets compatibles",
        "type": "multi",
        "options": [
          "AM4",
          "AM5",
          "LGA1700",
          "LGA1851",
          "LGA1200",
          "LGA1151",
          "LGA1150",
          "LGA1155",
          "LGA1366",
          "LGA2011",
          "AM3+",
          "AM1",
          "FM2+",
          "sTR5"
        ],
        "filter": true,
        "compare": true,
        "builder": true,
        "required": true,
        "group": "Compatibilidad"
      },
      {
        "key": "tdp_soportado",
        "label": "TDP soportado",
        "type": "integer",
        "unit": "W",
        "compare": true,
        "builder": true,
        "group": "Rendimiento"
      },
      {
        "key": "ventiladores",
        "label": "Ventiladores",
        "type": "integer",
        "compare": true,
        "group": "Rendimiento"
      },
      {
        "key": "tamano_ventilador",
        "label": "Tamaño de ventilador",
        "type": "integer",
        "unit": "mm",
        "compare": true,
        "group": "Rendimiento"
      },
      {
        "key": "pantalla",
        "label": "Pantalla LCD",
        "type": "bool",
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "Diseño"
      },
      {
        "key": "iluminacion",
        "label": "Iluminación",
        "type": "enum",
        "options": [
          "Sin iluminación",
          "Color fijo",
          "RGB",
          "ARGB"
        ],
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "Diseño"
      },
      {
        "key": "color",
        "label": "Color",
        "type": "enum",
        "options": [
          "Negro",
          "Blanco",
          "Gris",
          "Plateado",
          "Rojo",
          "Azul",
          "Verde",
          "Rosa",
          "Violeta",
          "Amarillo",
          "Naranja",
          "Celeste",
          "Multicolor",
          "Dorado",
          "Marrón",
          "Beige",
          "Madera"
        ],
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "Diseño"
      }
    ]
  },
  {
    "key": "fan",
    "label": "Ventilador de gabinete",
    "codes": [
      "comp.refri.fan"
    ],
    "fields": [
      {
        "key": "tamano",
        "label": "Tamaño",
        "type": "integer",
        "unit": "mm",
        "filter": true,
        "compare": true,
        "builder": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "cantidad",
        "label": "Cantidad en el pack",
        "type": "integer",
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "conector",
        "label": "Conector",
        "type": "enum",
        "options": [
          "3 pines",
          "4 pines PWM",
          "Molex",
          "Propietario"
        ],
        "compare": true,
        "group": "Compatibilidad"
      },
      {
        "key": "rpm_max",
        "label": "Velocidad máxima",
        "type": "integer",
        "unit": "RPM",
        "compare": true,
        "group": "Rendimiento"
      },
      {
        "key": "iluminacion",
        "label": "Iluminación",
        "type": "enum",
        "options": [
          "Sin iluminación",
          "Color fijo",
          "RGB",
          "ARGB"
        ],
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "Diseño"
      },
      {
        "key": "color",
        "label": "Color",
        "type": "enum",
        "options": [
          "Negro",
          "Blanco",
          "Gris",
          "Plateado",
          "Rojo",
          "Azul",
          "Verde",
          "Rosa",
          "Violeta",
          "Amarillo",
          "Naranja",
          "Celeste",
          "Multicolor",
          "Dorado",
          "Marrón",
          "Beige",
          "Madera"
        ],
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "Diseño"
      },
      {
        "key": "controladora",
        "label": "Incluye controladora",
        "type": "bool",
        "compare": true,
        "group": "General"
      }
    ]
  },
  {
    "key": "pasta",
    "label": "Pasta térmica",
    "codes": [
      "comp.refri.pasta"
    ],
    "fields": [
      {
        "key": "tipo",
        "label": "Tipo",
        "type": "enum",
        "options": [
          "Pasta",
          "Pad térmico",
          "Metal líquido"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "conductividad",
        "label": "Conductividad",
        "type": "number",
        "unit": "W/mK",
        "filter": true,
        "compare": true,
        "group": "Rendimiento"
      },
      {
        "key": "cantidad",
        "label": "Cantidad",
        "type": "number",
        "unit": "g",
        "compare": true,
        "inTitle": true,
        "group": "General"
      }
    ]
  },
  {
    "key": "monitor",
    "label": "Monitor",
    "codes": [
      "mon.gamer",
      "mon.oficina"
    ],
    "fields": [
      {
        "key": "tamano",
        "label": "Tamaño",
        "type": "number",
        "unit": "pulgadas",
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "Pantalla"
      },
      {
        "key": "resolucion",
        "label": "Resolución",
        "type": "enum",
        "options": [
          "1366x768 (HD)",
          "1600x900 (HD+)",
          "1920x1080 (Full HD)",
          "2560x1080 (UW Full HD)",
          "2560x1440 (QHD)",
          "3440x1440 (UW QHD)",
          "3840x2160 (4K)",
          "5120x1440 (DQHD)",
          "2560x2880 (DualUp)",
          "5120x2160 (5K2K)"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "Pantalla"
      },
      {
        "key": "panel",
        "label": "Panel",
        "type": "enum",
        "options": [
          "IPS",
          "VA",
          "TN",
          "OLED",
          "Mini LED"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "Pantalla"
      },
      {
        "key": "frecuencia",
        "label": "Frecuencia",
        "type": "integer",
        "unit": "Hz",
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "Pantalla"
      },
      {
        "key": "tiempo_respuesta",
        "label": "Tiempo de respuesta",
        "type": "number",
        "unit": "ms",
        "compare": true,
        "group": "Pantalla"
      },
      {
        "key": "curvo",
        "label": "Curvo",
        "type": "bool",
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "Pantalla"
      },
      {
        "key": "hdr",
        "label": "HDR",
        "type": "bool",
        "filter": true,
        "compare": true,
        "group": "Pantalla"
      },
      {
        "key": "sincronizacion",
        "label": "Sincronización",
        "type": "multi",
        "options": [
          "FreeSync",
          "G-Sync compatible",
          "G-Sync",
          "Adaptive Sync"
        ],
        "filter": true,
        "compare": true,
        "group": "Pantalla"
      },
      {
        "key": "entradas",
        "label": "Entradas",
        "type": "multi",
        "options": [
          "HDMI",
          "DisplayPort",
          "VGA",
          "DVI",
          "USB-C"
        ],
        "filter": true,
        "compare": true,
        "group": "Conectividad"
      },
      {
        "key": "parlantes",
        "label": "Parlantes integrados",
        "type": "bool",
        "compare": true,
        "group": "Extras"
      },
      {
        "key": "altura_ajustable",
        "label": "Altura ajustable",
        "type": "bool",
        "filter": true,
        "compare": true,
        "group": "Ergonomía"
      },
      {
        "key": "vesa",
        "label": "Montaje VESA",
        "type": "bool",
        "filter": true,
        "compare": true,
        "group": "Ergonomía"
      }
    ]
  },
  {
    "key": "proyector",
    "label": "Proyector",
    "codes": [
      "mon.proyectores"
    ],
    "fields": [
      {
        "key": "tipo",
        "label": "Tipo",
        "type": "enum",
        "options": [
          "Proyector",
          "Accesorio de proyector"
        ],
        "filter": true,
        "compare": true,
        "group": "General"
      },
      {
        "key": "tecnologia",
        "label": "Tecnología",
        "type": "enum",
        "options": [
          "LCD",
          "DLP",
          "LED",
          "Láser"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "Imagen"
      },
      {
        "key": "resolucion_nativa",
        "label": "Resolución nativa",
        "type": "enum",
        "options": [
          "800x480",
          "854x480 (WVGA)",
          "1280x720 (HD)",
          "1280x800 (WXGA)",
          "1920x1080 (Full HD)",
          "1920x1200 (WUXGA)",
          "3840x2160 (4K)"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "Imagen"
      },
      {
        "key": "lumenes",
        "label": "Brillo",
        "type": "integer",
        "unit": "lúmenes",
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "Imagen"
      },
      {
        "key": "contraste",
        "label": "Contraste",
        "type": "text",
        "compare": true,
        "group": "Imagen",
        "help": "Ej.: 15.000:1"
      },
      {
        "key": "tamano_max",
        "label": "Imagen máxima",
        "type": "integer",
        "unit": "pulgadas",
        "compare": true,
        "group": "Imagen"
      },
      {
        "key": "entradas",
        "label": "Entradas",
        "type": "multi",
        "options": [
          "HDMI",
          "VGA",
          "USB",
          "WiFi",
          "Bluetooth"
        ],
        "filter": true,
        "compare": true,
        "group": "Conectividad"
      },
      {
        "key": "smart",
        "label": "Smart / Android",
        "type": "bool",
        "filter": true,
        "compare": true,
        "group": "Extras"
      },
      {
        "key": "parlante",
        "label": "Parlante integrado",
        "type": "bool",
        "compare": true,
        "group": "Extras"
      },
      {
        "key": "uso",
        "label": "Uso",
        "type": "enum",
        "options": [
          "Hogar",
          "Oficina / educación",
          "Portátil"
        ],
        "filter": true,
        "compare": true,
        "group": "General"
      },
      {
        "key": "compatible",
        "label": "Compatible con",
        "type": "text",
        "compare": true,
        "group": "General",
        "help": "Ej.: BenQ InstaShow WDC10"
      }
    ]
  },
  {
    "key": "soporte",
    "label": "Soporte de monitor / TV",
    "codes": [
      "mon.soportes"
    ],
    "fields": [
      {
        "key": "tipo",
        "label": "Tipo",
        "type": "enum",
        "options": [
          "Fijo a pared",
          "Inclinable a pared",
          "Articulado a pared",
          "Brazo de escritorio",
          "Doble brazo de escritorio",
          "Techo",
          "Pie / atril",
          "Elevador de escritorio",
          "Adaptador / extensor VESA"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "tamano_min",
        "label": "Pantalla desde",
        "type": "integer",
        "unit": "pulgadas",
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "Compatibilidad"
      },
      {
        "key": "tamano_max",
        "label": "Pantalla hasta",
        "type": "integer",
        "unit": "pulgadas",
        "filter": true,
        "compare": true,
        "builder": true,
        "inTitle": true,
        "group": "Compatibilidad"
      },
      {
        "key": "peso_max",
        "label": "Peso máximo",
        "type": "number",
        "unit": "kg",
        "filter": true,
        "compare": true,
        "group": "Compatibilidad"
      },
      {
        "key": "vesa",
        "label": "VESA",
        "type": "text",
        "compare": true,
        "group": "Compatibilidad",
        "help": "Ej.: 75x75 a 400x400"
      },
      {
        "key": "pantallas",
        "label": "Cantidad de pantallas",
        "type": "integer",
        "filter": true,
        "compare": true,
        "group": "General"
      },
      {
        "key": "piston",
        "label": "Pistón a gas",
        "type": "bool",
        "compare": true,
        "group": "General"
      }
    ]
  },
  {
    "key": "placa_red",
    "label": "Placa / adaptador de red",
    "codes": [
      "red.placas"
    ],
    "fields": [
      {
        "key": "tipo",
        "label": "Tipo",
        "type": "enum",
        "options": [
          "WiFi USB",
          "WiFi PCIe",
          "Bluetooth USB",
          "Ethernet USB",
          "Ethernet PCIe"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "estandar",
        "label": "Estándar WiFi",
        "type": "enum",
        "options": [
          "WiFi 4 (N)",
          "WiFi 5 (AC)",
          "WiFi 6 (AX)",
          "WiFi 6E",
          "WiFi 7"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "velocidad",
        "label": "Velocidad máxima",
        "type": "integer",
        "unit": "Mbps",
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "bluetooth",
        "label": "Bluetooth incluido",
        "type": "bool",
        "filter": true,
        "compare": true,
        "group": "General"
      },
      {
        "key": "antenas",
        "label": "Antenas",
        "type": "enum",
        "options": [
          "Internas",
          "Externas"
        ],
        "compare": true,
        "group": "General"
      },
      {
        "key": "banda",
        "label": "Banda",
        "type": "enum",
        "options": [
          "2.4 GHz",
          "5 GHz",
          "Doble banda",
          "Tri banda"
        ],
        "filter": true,
        "compare": true,
        "group": "General"
      }
    ]
  },
  {
    "key": "router",
    "label": "Router / access point",
    "codes": [
      "red.routers",
      "red.ap"
    ],
    "fields": [
      {
        "key": "tipo",
        "label": "Tipo",
        "type": "enum",
        "options": [
          "Router",
          "Sistema mesh",
          "Access point",
          "Extensor de rango",
          "Router 4G/5G",
          "Adaptador PLC",
          "Controlador de red",
          "ONT / módem de fibra"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "estandar",
        "label": "Estándar WiFi",
        "type": "enum",
        "options": [
          "WiFi 4 (N)",
          "WiFi 5 (AC)",
          "WiFi 6 (AX)",
          "WiFi 6E",
          "WiFi 7"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "velocidad",
        "label": "Velocidad total",
        "type": "integer",
        "unit": "Mbps",
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "General",
        "help": "Ej.: AX3000 = 3000"
      },
      {
        "key": "banda",
        "label": "Banda",
        "type": "enum",
        "options": [
          "2.4 GHz",
          "5 GHz",
          "Doble banda",
          "Tri banda"
        ],
        "filter": true,
        "compare": true,
        "group": "General"
      },
      {
        "key": "puertos_lan",
        "label": "Puertos LAN",
        "type": "integer",
        "compare": true,
        "group": "Conectividad"
      },
      {
        "key": "gigabit",
        "label": "Puertos gigabit",
        "type": "bool",
        "filter": true,
        "compare": true,
        "group": "Conectividad"
      },
      {
        "key": "pack",
        "label": "Unidades en el pack",
        "type": "integer",
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "poe",
        "label": "Alimentación PoE",
        "type": "bool",
        "filter": true,
        "compare": true,
        "group": "Conectividad"
      }
    ]
  },
  {
    "key": "ups",
    "label": "UPS / estabilizador",
    "codes": [
      "hogar.energia"
    ],
    "fields": [
      {
        "key": "tipo",
        "label": "Tipo",
        "type": "enum",
        "options": [
          "UPS interactiva",
          "UPS online",
          "UPS standby",
          "Estabilizador",
          "Zapatilla / protector",
          "Batería / pila",
          "Accesorio de UPS",
          "Generador",
          "Panel solar / estación de energía"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "potencia_va",
        "label": "Potencia",
        "type": "integer",
        "unit": "VA",
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "potencia_w",
        "label": "Potencia real",
        "type": "integer",
        "unit": "W",
        "filter": true,
        "compare": true,
        "group": "General"
      },
      {
        "key": "tomas",
        "label": "Tomas",
        "type": "integer",
        "filter": true,
        "compare": true,
        "group": "General"
      },
      {
        "key": "autonomia",
        "label": "Autonomía",
        "type": "text",
        "compare": true,
        "group": "General",
        "help": "Ej.: 10 min a media carga"
      },
      {
        "key": "onda",
        "label": "Forma de onda",
        "type": "enum",
        "options": [
          "Senoidal pura",
          "Senoidal simulada"
        ],
        "filter": true,
        "compare": true,
        "group": "General"
      },
      {
        "key": "usb",
        "label": "Puerto USB / software",
        "type": "bool",
        "compare": true,
        "group": "General"
      },
      {
        "key": "formato_bateria",
        "label": "Formato",
        "type": "enum",
        "options": [
          "AA",
          "AAA",
          "CR2032",
          "9V",
          "Batería sellada 12 V",
          "Pack de baterías",
          "Otro"
        ],
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "Batería"
      },
      {
        "key": "quimica",
        "label": "Tipo de celda",
        "type": "enum",
        "options": [
          "Alcalina",
          "Litio",
          "NiMH recargable",
          "Litio recargable",
          "Plomo-ácido (VRLA)",
          "Litio LiFePO4"
        ],
        "filter": true,
        "compare": true,
        "group": "Batería"
      },
      {
        "key": "voltaje",
        "label": "Voltaje",
        "type": "number",
        "unit": "V",
        "filter": true,
        "compare": true,
        "group": "Batería"
      },
      {
        "key": "capacidad_ah",
        "label": "Capacidad",
        "type": "number",
        "unit": "Ah",
        "filter": true,
        "compare": true,
        "group": "Batería"
      },
      {
        "key": "cantidad",
        "label": "Unidades en el pack",
        "type": "integer",
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "Batería"
      },
      {
        "key": "capacidad_wh",
        "label": "Capacidad de la batería",
        "type": "integer",
        "unit": "Wh",
        "filter": true,
        "compare": true,
        "group": "Generador"
      },
      {
        "key": "compatible",
        "label": "Compatible con",
        "type": "text",
        "compare": true,
        "group": "General",
        "help": "Ej.: UPS online 6-10 kVA, generador Forza Titan"
      }
    ]
  },
  {
    "key": "notebook",
    "label": "Notebook",
    "codes": [
      "pcs.notebooks"
    ],
    "fields": [
      {
        "key": "procesador",
        "label": "Procesador",
        "type": "text",
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "Rendimiento",
        "help": "Ej.: Intel Core i5-13420H, AMD Ryzen 7 7735HS"
      },
      {
        "key": "familia_procesador",
        "label": "Familia de procesador",
        "type": "enum",
        "options": [
          "Intel Celeron / Pentium",
          "Intel Core i3",
          "Intel Core i5",
          "Intel Core i7",
          "Intel Core i9",
          "Intel Core 3",
          "Intel Core 5",
          "Intel Core 7",
          "Intel Core Ultra 5",
          "Intel Core Ultra 7",
          "Intel Core Ultra 9",
          "AMD Athlon",
          "AMD Ryzen 3",
          "AMD Ryzen 5",
          "AMD Ryzen 7",
          "AMD Ryzen 9",
          "Apple M",
          "Snapdragon / ARM"
        ],
        "filter": true,
        "compare": true,
        "group": "Rendimiento"
      },
      {
        "key": "ram",
        "label": "Memoria RAM",
        "type": "integer",
        "unit": "GB",
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "Rendimiento"
      },
      {
        "key": "ram_tipo",
        "label": "Tipo de RAM",
        "type": "enum",
        "options": [
          "DDR4",
          "DDR5",
          "LPDDR4X",
          "LPDDR5",
          "LPDDR5X"
        ],
        "compare": true,
        "group": "Rendimiento"
      },
      {
        "key": "ram_ampliable",
        "label": "RAM ampliable (slot libre)",
        "type": "bool",
        "compare": true,
        "group": "Rendimiento"
      },
      {
        "key": "almacenamiento",
        "label": "Almacenamiento",
        "type": "integer",
        "unit": "GB",
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "Rendimiento"
      },
      {
        "key": "almacenamiento_tipo",
        "label": "Tipo de almacenamiento",
        "type": "enum",
        "options": [
          "SSD NVMe",
          "SSD SATA",
          "eMMC",
          "HDD"
        ],
        "compare": true,
        "group": "Rendimiento"
      },
      {
        "key": "pantalla",
        "label": "Pantalla",
        "type": "number",
        "unit": "pulgadas",
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "Pantalla"
      },
      {
        "key": "resolucion",
        "label": "Resolución",
        "type": "enum",
        "options": [
          "1366x768 (HD)",
          "1920x1080 (Full HD)",
          "1920x1200 (WUXGA)",
          "2560x1440 (QHD)",
          "2560x1600 (WQXGA)",
          "2880x1800",
          "3840x2160 (4K)"
        ],
        "filter": true,
        "compare": true,
        "group": "Pantalla"
      },
      {
        "key": "frecuencia_pantalla",
        "label": "Frecuencia de pantalla",
        "type": "integer",
        "unit": "Hz",
        "filter": true,
        "compare": true,
        "group": "Pantalla"
      },
      {
        "key": "tactil",
        "label": "Pantalla táctil",
        "type": "bool",
        "filter": true,
        "compare": true,
        "group": "Pantalla"
      },
      {
        "key": "gpu",
        "label": "Placa de video",
        "type": "text",
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "Video",
        "help": "Ej.: NVIDIA RTX 4050 6 GB o «Integrada»"
      },
      {
        "key": "gpu_dedicada",
        "label": "Video dedicado",
        "type": "bool",
        "filter": true,
        "compare": true,
        "group": "Video"
      },
      {
        "key": "sistema_operativo",
        "label": "Sistema operativo",
        "type": "enum",
        "options": [
          "Windows 11 Home",
          "Windows 11 Pro",
          "Windows 10",
          "FreeDOS / sin sistema",
          "Linux",
          "macOS",
          "ChromeOS"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "Software"
      },
      {
        "key": "teclado_espanol",
        "label": "Teclado en español",
        "type": "bool",
        "filter": true,
        "compare": true,
        "group": "Extras"
      },
      {
        "key": "teclado_numerico",
        "label": "Teclado numérico",
        "type": "bool",
        "compare": true,
        "group": "Extras"
      },
      {
        "key": "peso",
        "label": "Peso",
        "type": "number",
        "unit": "kg",
        "compare": true,
        "group": "Extras"
      },
      {
        "key": "color",
        "label": "Color",
        "type": "enum",
        "options": [
          "Negro",
          "Blanco",
          "Gris",
          "Plateado",
          "Rojo",
          "Azul",
          "Verde",
          "Rosa",
          "Violeta",
          "Amarillo",
          "Naranja",
          "Celeste",
          "Multicolor",
          "Dorado",
          "Marrón",
          "Beige",
          "Madera"
        ],
        "filter": true,
        "compare": true,
        "group": "Diseño"
      }
    ]
  },
  {
    "key": "pc",
    "label": "PC armada",
    "codes": [
      "pcs.gamer",
      "pcs.oficina",
      "pcs.servidores"
    ],
    "fields": [
      {
        "key": "procesador",
        "label": "Procesador",
        "type": "text",
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "Rendimiento"
      },
      {
        "key": "ram",
        "label": "Memoria RAM",
        "type": "integer",
        "unit": "GB",
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "Rendimiento"
      },
      {
        "key": "almacenamiento",
        "label": "Almacenamiento",
        "type": "integer",
        "unit": "GB",
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "Rendimiento"
      },
      {
        "key": "almacenamiento_tipo",
        "label": "Tipo de almacenamiento",
        "type": "enum",
        "options": [
          "SSD NVMe",
          "SSD SATA",
          "HDD",
          "SSD + HDD"
        ],
        "compare": true,
        "group": "Rendimiento"
      },
      {
        "key": "gpu",
        "label": "Placa de video",
        "type": "text",
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "Video",
        "help": "Modelo o «Integrada»"
      },
      {
        "key": "gpu_dedicada",
        "label": "Video dedicado",
        "type": "bool",
        "filter": true,
        "compare": true,
        "group": "Video"
      },
      {
        "key": "vram",
        "label": "Memoria de video",
        "type": "integer",
        "unit": "GB",
        "compare": true,
        "group": "Video"
      },
      {
        "key": "ram_tipo",
        "label": "Tipo de memoria",
        "type": "enum",
        "options": [
          "DDR3",
          "DDR4",
          "DDR5"
        ],
        "filter": true,
        "compare": true,
        "group": "Rendimiento"
      },
      {
        "key": "motherboard",
        "label": "Motherboard",
        "type": "text",
        "compare": true,
        "group": "Componentes"
      },
      {
        "key": "fuente",
        "label": "Fuente",
        "type": "text",
        "compare": true,
        "group": "Componentes"
      },
      {
        "key": "gabinete",
        "label": "Gabinete",
        "type": "text",
        "compare": true,
        "group": "Componentes"
      },
      {
        "key": "refrigeracion",
        "label": "Refrigeración",
        "type": "text",
        "compare": true,
        "group": "Componentes"
      },
      {
        "key": "sistema_operativo",
        "label": "Sistema operativo",
        "type": "enum",
        "options": [
          "Windows 11 Home",
          "Windows 11 Pro",
          "Windows 10",
          "FreeDOS / sin sistema",
          "Linux"
        ],
        "filter": true,
        "compare": true,
        "group": "Software"
      },
      {
        "key": "wifi",
        "label": "WiFi",
        "type": "bool",
        "compare": true,
        "group": "Conectividad"
      },
      {
        "key": "incluye_monitor",
        "label": "Incluye monitor",
        "type": "bool",
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "Extras"
      },
      {
        "key": "incluye_perifericos",
        "label": "Incluye teclado y mouse",
        "type": "bool",
        "compare": true,
        "group": "Extras"
      }
    ]
  },
  {
    "key": "aio",
    "label": "All in One / Mini PC",
    "codes": [
      "pcs.aio"
    ],
    "fields": [
      {
        "key": "tipo",
        "label": "Tipo",
        "type": "enum",
        "options": [
          "All in One",
          "Mini PC",
          "Barebone"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "procesador",
        "label": "Procesador",
        "type": "text",
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "Rendimiento"
      },
      {
        "key": "ram",
        "label": "Memoria RAM",
        "type": "integer",
        "unit": "GB",
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "Rendimiento"
      },
      {
        "key": "almacenamiento",
        "label": "Almacenamiento",
        "type": "integer",
        "unit": "GB",
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "Rendimiento"
      },
      {
        "key": "pantalla",
        "label": "Pantalla",
        "type": "number",
        "unit": "pulgadas",
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "Pantalla"
      },
      {
        "key": "sistema_operativo",
        "label": "Sistema operativo",
        "type": "enum",
        "options": [
          "Windows 11 Home",
          "Windows 11 Pro",
          "FreeDOS / sin sistema",
          "Linux"
        ],
        "filter": true,
        "compare": true,
        "group": "Software"
      },
      {
        "key": "wifi",
        "label": "WiFi",
        "type": "bool",
        "compare": true,
        "group": "Conectividad"
      }
    ]
  },
  {
    "key": "teclado",
    "label": "Teclado",
    "codes": [
      "peri.teclados"
    ],
    "fields": [
      {
        "key": "tipo",
        "label": "Tipo",
        "type": "enum",
        "options": [
          "Mecánico",
          "Membrana",
          "Semi-mecánico",
          "Óptico",
          "Magnético (Hall Effect)",
          "Keycaps",
          "Switches (kit)"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "switch",
        "label": "Switch",
        "type": "text",
        "filter": true,
        "compare": true,
        "group": "General",
        "help": "Ej.: Red, Blue, Brown, Outemu Red"
      },
      {
        "key": "formato",
        "label": "Formato",
        "type": "enum",
        "options": [
          "Full size (100 %)",
          "TKL (80 %)",
          "75 %",
          "65 %",
          "60 %",
          "Compacto"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "idioma",
        "label": "Distribución",
        "type": "enum",
        "options": [
          "Español (con Ñ)",
          "Español Latinoamérica",
          "Inglés (US)",
          "Otro"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "conexion",
        "label": "Conexión",
        "type": "enum",
        "options": [
          "Cable USB",
          "Cable USB-C",
          "Inalámbrico 2.4 GHz",
          "Bluetooth",
          "Inalámbrico 2.4 GHz + Bluetooth",
          "Cable + inalámbrico",
          "Trimodo (cable + 2.4 GHz + Bluetooth)"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "Conectividad"
      },
      {
        "key": "iluminacion",
        "label": "Iluminación",
        "type": "enum",
        "options": [
          "Sin iluminación",
          "Color fijo",
          "RGB",
          "ARGB"
        ],
        "filter": true,
        "compare": true,
        "group": "Diseño"
      },
      {
        "key": "gamer",
        "label": "Gamer",
        "type": "bool",
        "filter": true,
        "compare": true,
        "group": "General"
      },
      {
        "key": "color",
        "label": "Color",
        "type": "enum",
        "options": [
          "Negro",
          "Blanco",
          "Gris",
          "Plateado",
          "Rojo",
          "Azul",
          "Verde",
          "Rosa",
          "Violeta",
          "Amarillo",
          "Naranja",
          "Celeste",
          "Multicolor",
          "Dorado",
          "Marrón",
          "Beige",
          "Madera"
        ],
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "Diseño"
      },
      {
        "key": "cantidad",
        "label": "Unidades en el set",
        "type": "integer",
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "Keycaps / switches"
      },
      {
        "key": "perfil_keycap",
        "label": "Perfil de keycap",
        "type": "enum",
        "options": [
          "OEM",
          "Cherry",
          "SA",
          "XDA",
          "DSA",
          "MDA",
          "Otro"
        ],
        "filter": true,
        "compare": true,
        "group": "Keycaps / switches"
      },
      {
        "key": "material_keycap",
        "label": "Material de keycap",
        "type": "enum",
        "options": [
          "ABS",
          "PBT",
          "Goma / silicona"
        ],
        "filter": true,
        "compare": true,
        "group": "Keycaps / switches"
      },
      {
        "key": "tipo_switch",
        "label": "Tipo de switch",
        "type": "enum",
        "options": [
          "Lineal",
          "Táctil",
          "Clicky"
        ],
        "filter": true,
        "compare": true,
        "group": "Keycaps / switches"
      },
      {
        "key": "fuerza",
        "label": "Fuerza de actuación",
        "type": "integer",
        "unit": "gf",
        "compare": true,
        "group": "Keycaps / switches"
      },
      {
        "key": "compatibilidad",
        "label": "Compatible con",
        "type": "text",
        "compare": true,
        "group": "Keycaps / switches",
        "help": "Ej.: switches MX (cruz), hot-swap 3 o 5 pines"
      }
    ]
  },
  {
    "key": "mouse",
    "label": "Mouse",
    "codes": [
      "peri.mouse"
    ],
    "fields": [
      {
        "key": "conexion",
        "label": "Conexión",
        "type": "enum",
        "options": [
          "Cable USB",
          "Cable USB-C",
          "Inalámbrico 2.4 GHz",
          "Bluetooth",
          "Inalámbrico 2.4 GHz + Bluetooth",
          "Cable + inalámbrico",
          "Trimodo (cable + 2.4 GHz + Bluetooth)"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "Conectividad"
      },
      {
        "key": "dpi",
        "label": "DPI máximo",
        "type": "integer",
        "unit": "DPI",
        "filter": true,
        "compare": true,
        "group": "Rendimiento"
      },
      {
        "key": "sensor",
        "label": "Sensor",
        "type": "text",
        "compare": true,
        "group": "Rendimiento"
      },
      {
        "key": "botones",
        "label": "Botones",
        "type": "integer",
        "compare": true,
        "group": "Diseño"
      },
      {
        "key": "peso",
        "label": "Peso",
        "type": "integer",
        "unit": "g",
        "compare": true,
        "group": "Diseño"
      },
      {
        "key": "gamer",
        "label": "Gamer",
        "type": "bool",
        "filter": true,
        "compare": true,
        "group": "General"
      },
      {
        "key": "silencioso",
        "label": "Clic silencioso",
        "type": "bool",
        "filter": true,
        "compare": true,
        "group": "Diseño"
      },
      {
        "key": "ergonomico",
        "label": "Ergonómico / vertical",
        "type": "bool",
        "filter": true,
        "compare": true,
        "group": "Diseño"
      },
      {
        "key": "iluminacion",
        "label": "Iluminación",
        "type": "enum",
        "options": [
          "Sin iluminación",
          "Color fijo",
          "RGB",
          "ARGB"
        ],
        "filter": true,
        "compare": true,
        "group": "Diseño"
      },
      {
        "key": "color",
        "label": "Color",
        "type": "enum",
        "options": [
          "Negro",
          "Blanco",
          "Gris",
          "Plateado",
          "Rojo",
          "Azul",
          "Verde",
          "Rosa",
          "Violeta",
          "Amarillo",
          "Naranja",
          "Celeste",
          "Multicolor",
          "Dorado",
          "Marrón",
          "Beige",
          "Madera"
        ],
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "Diseño"
      }
    ]
  },
  {
    "key": "combo_tm",
    "label": "Combo teclado y mouse",
    "codes": [
      "peri.combos"
    ],
    "fields": [
      {
        "key": "conexion",
        "label": "Conexión",
        "type": "enum",
        "options": [
          "Cable USB",
          "Cable USB-C",
          "Inalámbrico 2.4 GHz",
          "Bluetooth",
          "Inalámbrico 2.4 GHz + Bluetooth",
          "Cable + inalámbrico",
          "Trimodo (cable + 2.4 GHz + Bluetooth)"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "Conectividad"
      },
      {
        "key": "idioma",
        "label": "Distribución",
        "type": "enum",
        "options": [
          "Español (con Ñ)",
          "Español Latinoamérica",
          "Inglés (US)",
          "Otro"
        ],
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "gamer",
        "label": "Gamer",
        "type": "bool",
        "filter": true,
        "compare": true,
        "group": "General"
      },
      {
        "key": "incluye",
        "label": "Incluye",
        "type": "multi",
        "options": [
          "Teclado",
          "Mouse",
          "Auriculares",
          "Mouse pad"
        ],
        "compare": true,
        "group": "General"
      },
      {
        "key": "iluminacion",
        "label": "Iluminación",
        "type": "enum",
        "options": [
          "Sin iluminación",
          "Color fijo",
          "RGB",
          "ARGB"
        ],
        "filter": true,
        "compare": true,
        "group": "Diseño"
      },
      {
        "key": "color",
        "label": "Color",
        "type": "enum",
        "options": [
          "Negro",
          "Blanco",
          "Gris",
          "Plateado",
          "Rojo",
          "Azul",
          "Verde",
          "Rosa",
          "Violeta",
          "Amarillo",
          "Naranja",
          "Celeste",
          "Multicolor",
          "Dorado",
          "Marrón",
          "Beige",
          "Madera"
        ],
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "Diseño"
      }
    ]
  },
  {
    "key": "auriculares",
    "label": "Auriculares",
    "codes": [
      "peri.auriculares"
    ],
    "fields": [
      {
        "key": "tipo",
        "label": "Tipo",
        "type": "enum",
        "options": [
          "Vincha (over-ear)",
          "Vincha (on-ear)",
          "In-ear",
          "True Wireless (TWS)",
          "Manos libres"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "conexion",
        "label": "Conexión",
        "type": "enum",
        "options": [
          "Jack 3.5 mm",
          "USB",
          "USB-C",
          "Inalámbrico 2.4 GHz",
          "Bluetooth",
          "Inalámbrico 2.4 GHz + Bluetooth"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "Conectividad"
      },
      {
        "key": "microfono",
        "label": "Micrófono",
        "type": "bool",
        "filter": true,
        "compare": true,
        "group": "General"
      },
      {
        "key": "sonido",
        "label": "Sonido",
        "type": "enum",
        "options": [
          "Estéreo",
          "Virtual 7.1",
          "Surround 7.1"
        ],
        "filter": true,
        "compare": true,
        "group": "Audio"
      },
      {
        "key": "cancelacion_ruido",
        "label": "Cancelación de ruido",
        "type": "bool",
        "filter": true,
        "compare": true,
        "group": "Audio"
      },
      {
        "key": "plataformas",
        "label": "Compatible con",
        "type": "multi",
        "options": [
          "PC",
          "PlayStation",
          "Xbox",
          "Nintendo Switch",
          "Celular"
        ],
        "filter": true,
        "compare": true,
        "group": "Compatibilidad"
      },
      {
        "key": "gamer",
        "label": "Gamer",
        "type": "bool",
        "filter": true,
        "compare": true,
        "group": "General"
      },
      {
        "key": "iluminacion",
        "label": "Iluminación",
        "type": "enum",
        "options": [
          "Sin iluminación",
          "Color fijo",
          "RGB",
          "ARGB"
        ],
        "filter": true,
        "compare": true,
        "group": "Diseño"
      },
      {
        "key": "color",
        "label": "Color",
        "type": "enum",
        "options": [
          "Negro",
          "Blanco",
          "Gris",
          "Plateado",
          "Rojo",
          "Azul",
          "Verde",
          "Rosa",
          "Violeta",
          "Amarillo",
          "Naranja",
          "Celeste",
          "Multicolor",
          "Dorado",
          "Marrón",
          "Beige",
          "Madera"
        ],
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "Diseño"
      }
    ]
  },
  {
    "key": "mousepad",
    "label": "Mouse pad",
    "codes": [
      "peri.pads"
    ],
    "fields": [
      {
        "key": "tamano",
        "label": "Tamaño",
        "type": "enum",
        "options": [
          "Chico",
          "Mediano",
          "Grande",
          "Extendido (XL)",
          "Escritorio (XXL)"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "medidas",
        "label": "Medidas",
        "type": "text",
        "compare": true,
        "inTitle": true,
        "group": "General",
        "help": "Ej.: 900 x 400 mm"
      },
      {
        "key": "superficie",
        "label": "Superficie",
        "type": "enum",
        "options": [
          "Tela - velocidad",
          "Tela - control",
          "Rígida",
          "Vidrio"
        ],
        "filter": true,
        "compare": true,
        "group": "General"
      },
      {
        "key": "iluminacion",
        "label": "Iluminación",
        "type": "enum",
        "options": [
          "Sin iluminación",
          "Color fijo",
          "RGB",
          "ARGB"
        ],
        "filter": true,
        "compare": true,
        "group": "Diseño"
      },
      {
        "key": "color",
        "label": "Color",
        "type": "enum",
        "options": [
          "Negro",
          "Blanco",
          "Gris",
          "Plateado",
          "Rojo",
          "Azul",
          "Verde",
          "Rosa",
          "Violeta",
          "Amarillo",
          "Naranja",
          "Celeste",
          "Multicolor",
          "Dorado",
          "Marrón",
          "Beige",
          "Madera"
        ],
        "filter": true,
        "compare": true,
        "group": "Diseño"
      }
    ]
  },
  {
    "key": "webcam",
    "label": "Webcam",
    "codes": [
      "peri.webcams"
    ],
    "fields": [
      {
        "key": "resolucion",
        "label": "Resolución",
        "type": "enum",
        "options": [
          "720p",
          "1080p",
          "2K",
          "4K"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "fps",
        "label": "Cuadros por segundo",
        "type": "integer",
        "unit": "fps",
        "compare": true,
        "group": "General"
      },
      {
        "key": "microfono",
        "label": "Micrófono",
        "type": "bool",
        "filter": true,
        "compare": true,
        "group": "General"
      },
      {
        "key": "enfoque",
        "label": "Enfoque",
        "type": "enum",
        "options": [
          "Fijo",
          "Automático"
        ],
        "compare": true,
        "group": "General"
      },
      {
        "key": "conexion",
        "label": "Conexión",
        "type": "enum",
        "options": [
          "USB",
          "USB-C"
        ],
        "compare": true,
        "group": "Conectividad"
      }
    ]
  },
  {
    "key": "microfono",
    "label": "Micrófono",
    "codes": [
      "peri.microfonos"
    ],
    "fields": [
      {
        "key": "tipo",
        "label": "Tipo",
        "type": "enum",
        "options": [
          "Condensador",
          "Dinámico",
          "Corbatero",
          "Inalámbrico",
          "Controlador de streaming",
          "Luz de streaming"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "conexion",
        "label": "Conexión",
        "type": "enum",
        "options": [
          "USB",
          "USB-C",
          "XLR",
          "XLR + USB",
          "Jack 3.5 mm",
          "Inalámbrico"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "Conectividad"
      },
      {
        "key": "patron",
        "label": "Patrón polar",
        "type": "text",
        "compare": true,
        "group": "Audio"
      },
      {
        "key": "soporte",
        "label": "Incluye soporte / brazo",
        "type": "bool",
        "compare": true,
        "group": "Extras"
      },
      {
        "key": "iluminacion",
        "label": "Iluminación",
        "type": "enum",
        "options": [
          "Sin iluminación",
          "Color fijo",
          "RGB",
          "ARGB"
        ],
        "filter": true,
        "compare": true,
        "group": "Diseño"
      },
      {
        "key": "teclas",
        "label": "Teclas / controles",
        "type": "text",
        "compare": true,
        "group": "Streaming",
        "help": "Ej.: 8 teclas LCD + 4 diales"
      },
      {
        "key": "brillo",
        "label": "Brillo",
        "type": "integer",
        "unit": "lúmenes",
        "compare": true,
        "group": "Streaming"
      },
      {
        "key": "temperatura_color",
        "label": "Temperatura de color",
        "type": "text",
        "compare": true,
        "group": "Streaming",
        "help": "Ej.: 2700-6500 K"
      }
    ]
  },
  {
    "key": "parlantes",
    "label": "Parlantes",
    "codes": [
      "peri.parlantes"
    ],
    "fields": [
      {
        "key": "tipo",
        "label": "Tipo",
        "type": "enum",
        "options": [
          "2.0",
          "2.1",
          "Barra de sonido",
          "Portátil",
          "Minicomponente",
          "Despertador / radio",
          "Luz / accesorio de audio"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "potencia",
        "label": "Potencia",
        "type": "integer",
        "unit": "W",
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "Audio"
      },
      {
        "key": "conexion",
        "label": "Conexión",
        "type": "multi",
        "options": [
          "Jack 3.5 mm",
          "USB",
          "Bluetooth",
          "Óptica",
          "HDMI ARC"
        ],
        "filter": true,
        "compare": true,
        "group": "Conectividad"
      },
      {
        "key": "alimentacion",
        "label": "Alimentación",
        "type": "enum",
        "options": [
          "USB",
          "220V",
          "Batería"
        ],
        "compare": true,
        "group": "General"
      },
      {
        "key": "iluminacion",
        "label": "Iluminación",
        "type": "enum",
        "options": [
          "Sin iluminación",
          "Color fijo",
          "RGB",
          "ARGB"
        ],
        "filter": true,
        "compare": true,
        "group": "Diseño"
      },
      {
        "key": "color",
        "label": "Color",
        "type": "enum",
        "options": [
          "Negro",
          "Blanco",
          "Gris",
          "Plateado",
          "Rojo",
          "Azul",
          "Verde",
          "Rosa",
          "Violeta",
          "Amarillo",
          "Naranja",
          "Celeste",
          "Multicolor",
          "Dorado",
          "Marrón",
          "Beige",
          "Madera"
        ],
        "filter": true,
        "compare": true,
        "group": "Diseño"
      }
    ]
  },
  {
    "key": "joystick",
    "label": "Joystick / gamepad",
    "codes": [
      "peri.joysticks"
    ],
    "fields": [
      {
        "key": "plataformas",
        "label": "Compatible con",
        "type": "multi",
        "options": [
          "PC",
          "PlayStation 4",
          "PlayStation 5",
          "Xbox",
          "Nintendo Switch",
          "Celular"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "Compatibilidad"
      },
      {
        "key": "conexion",
        "label": "Conexión",
        "type": "enum",
        "options": [
          "Cable USB",
          "Cable USB-C",
          "Inalámbrico 2.4 GHz",
          "Bluetooth",
          "Inalámbrico 2.4 GHz + Bluetooth",
          "Cable + inalámbrico",
          "Trimodo (cable + 2.4 GHz + Bluetooth)"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "Conectividad"
      },
      {
        "key": "vibracion",
        "label": "Vibración",
        "type": "bool",
        "compare": true,
        "group": "General"
      },
      {
        "key": "color",
        "label": "Color",
        "type": "enum",
        "options": [
          "Negro",
          "Blanco",
          "Gris",
          "Plateado",
          "Rojo",
          "Azul",
          "Verde",
          "Rosa",
          "Violeta",
          "Amarillo",
          "Naranja",
          "Celeste",
          "Multicolor",
          "Dorado",
          "Marrón",
          "Beige",
          "Madera"
        ],
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "Diseño"
      }
    ]
  },
  {
    "key": "silla",
    "label": "Silla / escritorio gamer",
    "codes": [
      "peri.sillas"
    ],
    "fields": [
      {
        "key": "tipo",
        "label": "Tipo",
        "type": "enum",
        "options": [
          "Silla gamer",
          "Silla de oficina",
          "Escritorio gamer",
          "Alfombra / accesorio"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "peso_max",
        "label": "Peso máximo",
        "type": "integer",
        "unit": "kg",
        "filter": true,
        "compare": true,
        "group": "General"
      },
      {
        "key": "reclinable",
        "label": "Reclinable",
        "type": "bool",
        "filter": true,
        "compare": true,
        "group": "Ergonomía"
      },
      {
        "key": "angulo",
        "label": "Ángulo de reclinación",
        "type": "integer",
        "unit": "°",
        "compare": true,
        "group": "Ergonomía"
      },
      {
        "key": "apoyabrazos",
        "label": "Apoyabrazos",
        "type": "enum",
        "options": [
          "Fijos",
          "2D",
          "3D",
          "4D",
          "Rebatibles"
        ],
        "filter": true,
        "compare": true,
        "group": "Ergonomía"
      },
      {
        "key": "material",
        "label": "Material",
        "type": "enum",
        "options": [
          "Cuero sintético",
          "Tela",
          "Malla"
        ],
        "filter": true,
        "compare": true,
        "group": "Diseño"
      },
      {
        "key": "color",
        "label": "Color",
        "type": "enum",
        "options": [
          "Negro",
          "Blanco",
          "Gris",
          "Plateado",
          "Rojo",
          "Azul",
          "Verde",
          "Rosa",
          "Violeta",
          "Amarillo",
          "Naranja",
          "Celeste",
          "Multicolor",
          "Dorado",
          "Marrón",
          "Beige",
          "Madera"
        ],
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "Diseño"
      },
      {
        "key": "medidas",
        "label": "Medidas",
        "type": "text",
        "compare": true,
        "group": "General",
        "help": "Ej.: 120 x 90 cm"
      }
    ]
  },
  {
    "key": "impresora",
    "label": "Impresora / multifunción",
    "codes": [
      "imp.impresoras"
    ],
    "fields": [
      {
        "key": "tipo",
        "label": "Tipo",
        "type": "enum",
        "options": [
          "Impresora",
          "Multifunción",
          "Multifunción con fax",
          "Impresora fotográfica",
          "Impresora de etiquetas",
          "Impresora matricial",
          "Plotter",
          "Escáner"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "tecnologia",
        "label": "Tecnología",
        "type": "enum",
        "options": [
          "Tanque de tinta",
          "Chorro de tinta (cartuchos)",
          "Láser",
          "Láser con tanque de tóner",
          "Térmica",
          "Matriz de puntos"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General",
        "help": "Tanque de tinta = EcoTank, Smart Tank, Ink Tank, serie T de Brother"
      },
      {
        "key": "impresion_color",
        "label": "Impresión",
        "type": "enum",
        "options": [
          "Color",
          "Monocromática (blanco y negro)"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "modelo",
        "label": "Modelo",
        "type": "text",
        "compare": true,
        "inTitle": true,
        "group": "General",
        "help": "Ej.: L3250, LaserJet M111w, DCP-T530DW"
      },
      {
        "key": "funciones",
        "label": "Funciones",
        "type": "multi",
        "options": [
          "Imprimir",
          "Copiar",
          "Escanear",
          "Fax"
        ],
        "filter": true,
        "compare": true,
        "group": "Funciones"
      },
      {
        "key": "wifi",
        "label": "WiFi",
        "type": "bool",
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "Conectividad"
      },
      {
        "key": "conectividad",
        "label": "Conectividad",
        "type": "multi",
        "options": [
          "USB",
          "WiFi",
          "WiFi Direct",
          "Ethernet",
          "Bluetooth",
          "App móvil"
        ],
        "filter": true,
        "compare": true,
        "group": "Conectividad"
      },
      {
        "key": "duplex",
        "label": "Impresión doble faz",
        "type": "enum",
        "options": [
          "No",
          "Manual",
          "Automática"
        ],
        "filter": true,
        "compare": true,
        "group": "Funciones"
      },
      {
        "key": "adf",
        "label": "Alimentador automático (ADF)",
        "type": "bool",
        "compare": true,
        "group": "Funciones",
        "help": "Para copiar o escanear varias hojas seguidas"
      },
      {
        "key": "formato_max",
        "label": "Tamaño máximo de papel",
        "type": "enum",
        "options": [
          "A4 / Oficio",
          "A3",
          "A3+",
          "Rollo 24\"",
          "Rollo 36\""
        ],
        "filter": true,
        "compare": true,
        "group": "Papel"
      },
      {
        "key": "bandeja",
        "label": "Bandeja de entrada",
        "type": "integer",
        "unit": "hojas",
        "compare": true,
        "group": "Papel"
      },
      {
        "key": "velocidad_negro",
        "label": "Velocidad en negro",
        "type": "integer",
        "unit": "ppm",
        "compare": true,
        "group": "Rendimiento"
      },
      {
        "key": "velocidad_color",
        "label": "Velocidad en color",
        "type": "integer",
        "unit": "ppm",
        "compare": true,
        "group": "Rendimiento"
      },
      {
        "key": "resolucion",
        "label": "Resolución",
        "type": "text",
        "compare": true,
        "group": "Rendimiento",
        "help": "Ej.: 5760 x 1440 dpi"
      },
      {
        "key": "ciclo_mensual",
        "label": "Ciclo mensual recomendado",
        "type": "integer",
        "unit": "páginas",
        "compare": true,
        "group": "Rendimiento"
      },
      {
        "key": "insumos",
        "label": "Insumos que usa",
        "type": "text",
        "compare": true,
        "group": "Insumos",
        "help": "Ej.: botellas Epson 544, tóner TN-1060"
      },
      {
        "key": "rendimiento_insumo",
        "label": "Rendimiento del insumo negro",
        "type": "integer",
        "unit": "páginas",
        "compare": true,
        "group": "Insumos"
      },
      {
        "key": "pantalla",
        "label": "Pantalla",
        "type": "bool",
        "compare": true,
        "group": "Extras"
      }
    ]
  },
  {
    "key": "insumo_impresion",
    "label": "Tinta / tóner",
    "codes": [
      "imp.insumos"
    ],
    "fields": [
      {
        "key": "tipo",
        "label": "Tipo",
        "type": "enum",
        "options": [
          "Botella de tinta",
          "Cartucho de tinta",
          "Tóner",
          "Drum / unidad de imagen",
          "Cabezal",
          "Kit de mantenimiento",
          "Cinta"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "marca_impresora",
        "label": "Para impresoras",
        "type": "enum",
        "options": [
          "Epson",
          "HP",
          "Brother",
          "Canon",
          "Samsung",
          "Lexmark",
          "Ricoh",
          "Xerox",
          "Pantum",
          "Kyocera"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "codigo",
        "label": "Código / modelo",
        "type": "text",
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General",
        "help": "Ej.: 544, 664, 667XL, TN-1060, CF283A"
      },
      {
        "key": "color_tinta",
        "label": "Color",
        "type": "enum",
        "options": [
          "Negro",
          "Cian",
          "Magenta",
          "Cian claro",
          "Magenta claro",
          "Amarillo",
          "Tricolor",
          "Gris",
          "Negro fotográfico",
          "Negro mate",
          "Rojo",
          "Azul",
          "Pack de colores"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "original",
        "label": "Origen",
        "type": "enum",
        "options": [
          "Original",
          "Alternativo / compatible"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "capacidad",
        "label": "Capacidad",
        "type": "enum",
        "options": [
          "Estándar",
          "Alta capacidad (XL)",
          "Extra alta capacidad (XXL)"
        ],
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "Rendimiento"
      },
      {
        "key": "rendimiento",
        "label": "Rendimiento",
        "type": "integer",
        "unit": "páginas",
        "compare": true,
        "group": "Rendimiento"
      },
      {
        "key": "contenido",
        "label": "Contenido",
        "type": "number",
        "unit": "ml",
        "compare": true,
        "group": "Rendimiento"
      },
      {
        "key": "plotter",
        "label": "Para plotter",
        "type": "bool",
        "filter": true,
        "compare": true,
        "group": "Compatibilidad"
      },
      {
        "key": "compatibles",
        "label": "Impresoras compatibles",
        "type": "text",
        "compare": true,
        "group": "Compatibilidad",
        "help": "Ej.: L3110, L3150, L3250"
      }
    ]
  },
  {
    "key": "tablet",
    "label": "Tablet",
    "codes": [
      "pcs.tablets"
    ],
    "fields": [
      {
        "key": "modelo",
        "label": "Modelo",
        "type": "text",
        "compare": true,
        "inTitle": true,
        "group": "General",
        "help": "Ej.: Idea Tab 11, Galaxy Tab A11+"
      },
      {
        "key": "pantalla",
        "label": "Pantalla",
        "type": "number",
        "unit": "pulgadas",
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "Pantalla"
      },
      {
        "key": "resolucion",
        "label": "Resolución",
        "type": "text",
        "compare": true,
        "group": "Pantalla",
        "help": "Ej.: 2.5K (2560x1600), WUXGA"
      },
      {
        "key": "panel",
        "label": "Panel",
        "type": "enum",
        "options": [
          "IPS",
          "TFT",
          "LCD",
          "OLED / AMOLED",
          "NXTPAPER"
        ],
        "compare": true,
        "group": "Pantalla"
      },
      {
        "key": "frecuencia_pantalla",
        "label": "Frecuencia de pantalla",
        "type": "integer",
        "unit": "Hz",
        "filter": true,
        "compare": true,
        "group": "Pantalla"
      },
      {
        "key": "procesador",
        "label": "Procesador",
        "type": "text",
        "compare": true,
        "group": "Rendimiento",
        "help": "Ej.: MediaTek Helio G99, octa-core"
      },
      {
        "key": "ram",
        "label": "Memoria RAM",
        "type": "integer",
        "unit": "GB",
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "Rendimiento"
      },
      {
        "key": "almacenamiento",
        "label": "Almacenamiento",
        "type": "integer",
        "unit": "GB",
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "Rendimiento"
      },
      {
        "key": "microsd",
        "label": "Ranura microSD",
        "type": "bool",
        "compare": true,
        "group": "Rendimiento"
      },
      {
        "key": "sistema_operativo",
        "label": "Sistema operativo",
        "type": "enum",
        "options": [
          "Android",
          "iPadOS",
          "Windows",
          "HarmonyOS"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "group": "Software"
      },
      {
        "key": "version_so",
        "label": "Versión del sistema",
        "type": "text",
        "compare": true,
        "group": "Software",
        "help": "Ej.: Android 14"
      },
      {
        "key": "conectividad",
        "label": "Conectividad",
        "type": "enum",
        "options": [
          "WiFi",
          "WiFi + 4G/LTE",
          "WiFi + 5G"
        ],
        "filter": true,
        "compare": true,
        "group": "Conectividad"
      },
      {
        "key": "camara_trasera",
        "label": "Cámara trasera",
        "type": "integer",
        "unit": "MP",
        "compare": true,
        "group": "Cámaras"
      },
      {
        "key": "camara_frontal",
        "label": "Cámara frontal",
        "type": "integer",
        "unit": "MP",
        "compare": true,
        "group": "Cámaras"
      },
      {
        "key": "bateria",
        "label": "Batería",
        "type": "integer",
        "unit": "mAh",
        "compare": true,
        "group": "General"
      },
      {
        "key": "incluye",
        "label": "Incluye",
        "type": "multi",
        "options": [
          "Lápiz",
          "Teclado",
          "Funda / folio",
          "Auriculares",
          "Cargador"
        ],
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "Extras"
      },
      {
        "key": "infantil",
        "label": "Para chicos",
        "type": "bool",
        "filter": true,
        "compare": true,
        "group": "Extras"
      },
      {
        "key": "color",
        "label": "Color",
        "type": "enum",
        "options": [
          "Negro",
          "Blanco",
          "Gris",
          "Plateado",
          "Rojo",
          "Azul",
          "Verde",
          "Rosa",
          "Violeta",
          "Amarillo",
          "Naranja",
          "Celeste",
          "Multicolor",
          "Dorado",
          "Marrón",
          "Beige",
          "Madera"
        ],
        "filter": true,
        "compare": true,
        "group": "Diseño"
      }
    ]
  },
  {
    "key": "celular",
    "label": "Celular / smartwatch",
    "codes": [
      "hogar.celulares"
    ],
    "fields": [
      {
        "key": "tipo",
        "label": "Tipo",
        "type": "enum",
        "options": [
          "Celular",
          "Smartwatch",
          "Smartband / pulsera"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "modelo",
        "label": "Modelo",
        "type": "text",
        "compare": true,
        "inTitle": true,
        "group": "General",
        "help": "Ej.: Galaxy A17, Galaxy Fit3"
      },
      {
        "key": "pantalla",
        "label": "Pantalla",
        "type": "number",
        "unit": "pulgadas",
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "Pantalla"
      },
      {
        "key": "panel",
        "label": "Panel",
        "type": "enum",
        "options": [
          "LCD / IPS",
          "TFT",
          "AMOLED",
          "Super AMOLED",
          "Dynamic AMOLED",
          "OLED"
        ],
        "compare": true,
        "group": "Pantalla"
      },
      {
        "key": "frecuencia_pantalla",
        "label": "Frecuencia de pantalla",
        "type": "integer",
        "unit": "Hz",
        "filter": true,
        "compare": true,
        "group": "Pantalla"
      },
      {
        "key": "ram",
        "label": "Memoria RAM",
        "type": "integer",
        "unit": "GB",
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "Rendimiento"
      },
      {
        "key": "almacenamiento",
        "label": "Almacenamiento",
        "type": "integer",
        "unit": "GB",
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "Rendimiento"
      },
      {
        "key": "procesador",
        "label": "Procesador",
        "type": "text",
        "compare": true,
        "group": "Rendimiento"
      },
      {
        "key": "red",
        "label": "Red móvil",
        "type": "enum",
        "options": [
          "4G",
          "5G"
        ],
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "Conectividad"
      },
      {
        "key": "camara_principal",
        "label": "Cámara principal",
        "type": "integer",
        "unit": "MP",
        "filter": true,
        "compare": true,
        "group": "Cámaras"
      },
      {
        "key": "camara_frontal",
        "label": "Cámara frontal",
        "type": "integer",
        "unit": "MP",
        "compare": true,
        "group": "Cámaras"
      },
      {
        "key": "bateria",
        "label": "Batería",
        "type": "integer",
        "unit": "mAh",
        "compare": true,
        "group": "General"
      },
      {
        "key": "sistema_operativo",
        "label": "Sistema operativo",
        "type": "enum",
        "options": [
          "Android",
          "iOS",
          "Wear OS",
          "Propietario"
        ],
        "filter": true,
        "compare": true,
        "group": "Software"
      },
      {
        "key": "compatibilidad",
        "label": "Compatible con",
        "type": "multi",
        "options": [
          "Android",
          "iOS"
        ],
        "filter": true,
        "compare": true,
        "group": "Compatibilidad"
      },
      {
        "key": "sensores",
        "label": "Sensores",
        "type": "multi",
        "options": [
          "Ritmo cardíaco",
          "Oxígeno en sangre (SpO2)",
          "GPS",
          "Podómetro",
          "Sueño",
          "Presión"
        ],
        "compare": true,
        "group": "Salud"
      },
      {
        "key": "resistencia_agua",
        "label": "Resistencia al agua",
        "type": "enum",
        "options": [
          "No",
          "IP54",
          "IP67",
          "IP68",
          "5 ATM"
        ],
        "compare": true,
        "group": "General"
      },
      {
        "key": "color",
        "label": "Color",
        "type": "enum",
        "options": [
          "Negro",
          "Blanco",
          "Gris",
          "Plateado",
          "Rojo",
          "Azul",
          "Verde",
          "Rosa",
          "Violeta",
          "Amarillo",
          "Naranja",
          "Celeste",
          "Multicolor",
          "Dorado",
          "Marrón",
          "Beige",
          "Madera"
        ],
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "Diseño"
      }
    ]
  },
  {
    "key": "consola",
    "label": "Consola / videojuego",
    "codes": [
      "hogar.consolas"
    ],
    "fields": [
      {
        "key": "tipo",
        "label": "Tipo",
        "type": "enum",
        "options": [
          "Consola de sobremesa",
          "Consola portátil",
          "Consola híbrida",
          "Videojuego",
          "Accesorio de consola",
          "Tarjeta / suscripción"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "plataforma",
        "label": "Plataforma",
        "type": "enum",
        "options": [
          "PlayStation 5",
          "PlayStation 4",
          "Xbox Series X|S",
          "Xbox One",
          "Nintendo Switch 2",
          "Nintendo Switch",
          "PC / Windows",
          "Otra"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "modelo",
        "label": "Modelo / versión",
        "type": "text",
        "compare": true,
        "inTitle": true,
        "group": "General",
        "help": "Ej.: Slim, Pro, OLED, Legion Go S"
      },
      {
        "key": "edicion",
        "label": "Edición",
        "type": "enum",
        "options": [
          "Con lectora (disco)",
          "Digital"
        ],
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "almacenamiento",
        "label": "Almacenamiento",
        "type": "integer",
        "unit": "GB",
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "Rendimiento"
      },
      {
        "key": "juego_incluido",
        "label": "Juego incluido",
        "type": "text",
        "compare": true,
        "inTitle": true,
        "group": "Contenido"
      },
      {
        "key": "joysticks",
        "label": "Joysticks incluidos",
        "type": "integer",
        "compare": true,
        "group": "Contenido"
      },
      {
        "key": "resolucion_max",
        "label": "Resolución máxima",
        "type": "enum",
        "options": [
          "720p",
          "1080p",
          "1440p",
          "4K",
          "8K"
        ],
        "compare": true,
        "group": "Rendimiento"
      },
      {
        "key": "pantalla",
        "label": "Pantalla",
        "type": "number",
        "unit": "pulgadas",
        "compare": true,
        "group": "Rendimiento"
      },
      {
        "key": "procesador",
        "label": "Procesador",
        "type": "text",
        "compare": true,
        "group": "Rendimiento"
      },
      {
        "key": "ram",
        "label": "Memoria RAM",
        "type": "integer",
        "unit": "GB",
        "compare": true,
        "group": "Rendimiento"
      },
      {
        "key": "formato_juego",
        "label": "Formato del juego",
        "type": "enum",
        "options": [
          "Físico",
          "Digital"
        ],
        "filter": true,
        "compare": true,
        "group": "Videojuego"
      },
      {
        "key": "genero",
        "label": "Género",
        "type": "text",
        "filter": true,
        "compare": true,
        "group": "Videojuego"
      },
      {
        "key": "clasificacion",
        "label": "Clasificación",
        "type": "enum",
        "options": [
          "ATP",
          "+7",
          "+12",
          "+16",
          "+18"
        ],
        "compare": true,
        "group": "Videojuego"
      },
      {
        "key": "color",
        "label": "Color",
        "type": "enum",
        "options": [
          "Negro",
          "Blanco",
          "Gris",
          "Plateado",
          "Rojo",
          "Azul",
          "Verde",
          "Rosa",
          "Violeta",
          "Amarillo",
          "Naranja",
          "Celeste",
          "Multicolor",
          "Dorado",
          "Marrón",
          "Beige",
          "Madera"
        ],
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "Diseño"
      }
    ]
  },
  {
    "key": "simulador",
    "label": "Volante / simulador",
    "codes": [
      "peri.simuladores"
    ],
    "fields": [
      {
        "key": "tipo",
        "label": "Tipo",
        "type": "enum",
        "options": [
          "Volante",
          "Volante + pedalera",
          "Base direct drive",
          "Aro / volante intercambiable",
          "Pedalera",
          "Palanca de cambios / freno de mano",
          "Cockpit / estructura",
          "Asiento / butaca",
          "Sistema de movimiento",
          "Accesorio"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "plataformas",
        "label": "Compatible con",
        "type": "multi",
        "options": [
          "PC",
          "PlayStation 5",
          "PlayStation 4",
          "PlayStation 3",
          "Xbox Series X|S",
          "Xbox One",
          "Nintendo Switch"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "Compatibilidad"
      },
      {
        "key": "modelo",
        "label": "Modelo",
        "type": "text",
        "compare": true,
        "inTitle": true,
        "group": "General",
        "help": "Ej.: G29, G923, RS50, GR500"
      },
      {
        "key": "force_feedback",
        "label": "Force feedback",
        "type": "enum",
        "options": [
          "Sin force feedback",
          "Vibración",
          "Engranajes",
          "Correa",
          "Direct drive"
        ],
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "Volante"
      },
      {
        "key": "torque",
        "label": "Torque",
        "type": "number",
        "unit": "Nm",
        "filter": true,
        "compare": true,
        "group": "Volante"
      },
      {
        "key": "rotacion",
        "label": "Rotación",
        "type": "integer",
        "unit": "°",
        "filter": true,
        "compare": true,
        "group": "Volante"
      },
      {
        "key": "diametro",
        "label": "Diámetro del aro",
        "type": "integer",
        "unit": "mm",
        "compare": true,
        "group": "Volante"
      },
      {
        "key": "palanca_incluida",
        "label": "Incluye palanca de cambios",
        "type": "bool",
        "filter": true,
        "compare": true,
        "group": "Volante"
      },
      {
        "key": "pedales",
        "label": "Pedales",
        "type": "integer",
        "filter": true,
        "compare": true,
        "group": "Pedalera"
      },
      {
        "key": "celda_carga",
        "label": "Freno con celda de carga",
        "type": "bool",
        "filter": true,
        "compare": true,
        "group": "Pedalera"
      },
      {
        "key": "compatible_con",
        "label": "Compatible con equipos",
        "type": "text",
        "compare": true,
        "group": "Compatibilidad",
        "help": "Ej.: Logitech G29/G920/G923, bases Thrustmaster"
      },
      {
        "key": "ajustable",
        "label": "Regulable",
        "type": "bool",
        "compare": true,
        "group": "Estructura"
      },
      {
        "key": "iluminacion",
        "label": "Iluminación",
        "type": "enum",
        "options": [
          "Sin iluminación",
          "Color fijo",
          "RGB",
          "ARGB"
        ],
        "compare": true,
        "group": "Diseño"
      }
    ]
  },
  {
    "key": "switch_red",
    "label": "Switch de red",
    "codes": [
      "red.switches"
    ],
    "fields": [
      {
        "key": "tipo",
        "label": "Gestión",
        "type": "enum",
        "options": [
          "No administrable",
          "Easy Smart (web)",
          "Administrable L2",
          "Administrable L2+",
          "Administrable L3",
          "OLT GPON",
          "Accesorio"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "puertos",
        "label": "Puertos",
        "type": "integer",
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General",
        "help": "Puertos RJ45 (sin contar SFP)"
      },
      {
        "key": "velocidad",
        "label": "Velocidad",
        "type": "enum",
        "options": [
          "10/100 Mbps",
          "Gigabit",
          "2.5 Gigabit",
          "10 Gigabit"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "poe",
        "label": "PoE",
        "type": "bool",
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "PoE"
      },
      {
        "key": "puertos_poe",
        "label": "Puertos PoE",
        "type": "integer",
        "compare": true,
        "group": "PoE"
      },
      {
        "key": "presupuesto_poe",
        "label": "Potencia PoE total",
        "type": "integer",
        "unit": "W",
        "compare": true,
        "group": "PoE"
      },
      {
        "key": "sfp",
        "label": "Puertos SFP / SFP+",
        "type": "integer",
        "filter": true,
        "compare": true,
        "group": "General"
      },
      {
        "key": "uplink_10g",
        "label": "Uplink 10G",
        "type": "bool",
        "compare": true,
        "group": "General"
      },
      {
        "key": "formato",
        "label": "Formato",
        "type": "enum",
        "options": [
          "Escritorio",
          "Rack 19\"",
          "Riel DIN"
        ],
        "filter": true,
        "compare": true,
        "group": "General"
      },
      {
        "key": "nube",
        "label": "Gestión en la nube (Omada / app)",
        "type": "bool",
        "compare": true,
        "group": "General"
      }
    ]
  },
  {
    "key": "cableado_red",
    "label": "Cableado de red / fibra",
    "codes": [
      "red.racks"
    ],
    "fields": [
      {
        "key": "tipo",
        "label": "Tipo",
        "type": "enum",
        "options": [
          "Cable de red armado (patchcord)",
          "Bobina / rollo UTP",
          "Fichas RJ45",
          "Módulo SFP / SFP+",
          "Conversor de medios",
          "Rack / bandeja",
          "Patchera",
          "Herramienta",
          "Otro"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "categoria",
        "label": "Categoría",
        "type": "enum",
        "options": [
          "Cat 5e",
          "Cat 6",
          "Cat 6A",
          "Cat 7"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "largo",
        "label": "Largo",
        "type": "number",
        "unit": "m",
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "uso",
        "label": "Uso",
        "type": "enum",
        "options": [
          "Interior",
          "Exterior"
        ],
        "filter": true,
        "compare": true,
        "group": "General"
      },
      {
        "key": "material",
        "label": "Conductor",
        "type": "enum",
        "options": [
          "Cobre",
          "CCA (cobre-aluminio)"
        ],
        "filter": true,
        "compare": true,
        "group": "General"
      },
      {
        "key": "cantidad",
        "label": "Unidades en el pack",
        "type": "integer",
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "velocidad",
        "label": "Velocidad",
        "type": "enum",
        "options": [
          "100 Mbps",
          "1 Gbps",
          "2.5 Gbps",
          "10 Gbps"
        ],
        "filter": true,
        "compare": true,
        "group": "Fibra / SFP"
      },
      {
        "key": "fibra",
        "label": "Fibra",
        "type": "enum",
        "options": [
          "Monomodo",
          "Multimodo"
        ],
        "filter": true,
        "compare": true,
        "group": "Fibra / SFP"
      },
      {
        "key": "distancia",
        "label": "Distancia",
        "type": "number",
        "unit": "km",
        "compare": true,
        "group": "Fibra / SFP"
      },
      {
        "key": "unidades_rack",
        "label": "Unidades de rack",
        "type": "integer",
        "unit": "U",
        "compare": true,
        "group": "Rack"
      }
    ]
  },
  {
    "key": "camara_seguridad",
    "label": "Cámara de seguridad",
    "codes": [
      "hogar.camaras"
    ],
    "fields": [
      {
        "key": "tipo",
        "label": "Tipo",
        "type": "enum",
        "options": [
          "Cámara IP WiFi",
          "Cámara IP PoE",
          "Cámara a batería",
          "Cámara analógica (Turbo HD)",
          "Timbre con video",
          "Dashcam (auto)",
          "Grabador DVR / NVR",
          "Accesorio (soporte / panel solar)"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "formato",
        "label": "Formato",
        "type": "enum",
        "options": [
          "Domo",
          "Bullet",
          "Turret",
          "Cubo / fija interior",
          "Motorizada (PTZ / 360°)",
          "Doble lente",
          "Floodlight (con reflector)"
        ],
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "modelo",
        "label": "Modelo",
        "type": "text",
        "compare": true,
        "inTitle": true,
        "group": "General",
        "help": "Ej.: Tapo C200, VIGI C340"
      },
      {
        "key": "resolucion",
        "label": "Resolución",
        "type": "enum",
        "options": [
          "720p (1 MP)",
          "1080p (2 MP)",
          "2K (3 MP)",
          "2K+ (4 MP)",
          "3K (5 MP)",
          "4K (8 MP)"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "Imagen"
      },
      {
        "key": "uso",
        "label": "Ubicación",
        "type": "enum",
        "options": [
          "Interior",
          "Exterior",
          "Interior / exterior"
        ],
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "vision_nocturna",
        "label": "Visión nocturna",
        "type": "enum",
        "options": [
          "Infrarroja (blanco y negro)",
          "A color",
          "Sin visión nocturna"
        ],
        "filter": true,
        "compare": true,
        "group": "Imagen"
      },
      {
        "key": "lente",
        "label": "Lente",
        "type": "number",
        "unit": "mm",
        "compare": true,
        "group": "Imagen"
      },
      {
        "key": "audio",
        "label": "Audio",
        "type": "enum",
        "options": [
          "Sin audio",
          "Micrófono",
          "Audio bidireccional"
        ],
        "filter": true,
        "compare": true,
        "group": "Funciones"
      },
      {
        "key": "deteccion",
        "label": "Detección",
        "type": "multi",
        "options": [
          "Movimiento",
          "Personas (IA)",
          "Vehículos (IA)",
          "Seguimiento automático",
          "Sirena / alarma"
        ],
        "compare": true,
        "group": "Funciones"
      },
      {
        "key": "grabacion",
        "label": "Grabación",
        "type": "multi",
        "options": [
          "MicroSD",
          "Nube",
          "DVR / NVR",
          "Disco rígido"
        ],
        "compare": true,
        "group": "Funciones"
      },
      {
        "key": "alimentacion",
        "label": "Alimentación",
        "type": "enum",
        "options": [
          "Fuente 12V / 220V",
          "PoE",
          "USB",
          "Batería",
          "Batería + panel solar"
        ],
        "filter": true,
        "compare": true,
        "group": "General"
      },
      {
        "key": "canales",
        "label": "Canales",
        "type": "integer",
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "Grabador"
      },
      {
        "key": "puertos_poe",
        "label": "Puertos PoE",
        "type": "integer",
        "compare": true,
        "group": "Grabador"
      },
      {
        "key": "bahias",
        "label": "Bahías de disco",
        "type": "integer",
        "compare": true,
        "group": "Grabador"
      },
      {
        "key": "app",
        "label": "App",
        "type": "text",
        "compare": true,
        "group": "General",
        "help": "Ej.: Tapo, Ezviz, Hik-Connect, VIGI"
      }
    ]
  },
  {
    "key": "tv",
    "label": "Televisor / streaming",
    "codes": [
      "hogar.tv"
    ],
    "fields": [
      {
        "key": "tipo",
        "label": "Tipo",
        "type": "enum",
        "options": [
          "Televisor",
          "Reproductor / stick de streaming"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "tamano",
        "label": "Tamaño",
        "type": "integer",
        "unit": "pulgadas",
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "Pantalla"
      },
      {
        "key": "resolucion",
        "label": "Resolución",
        "type": "enum",
        "options": [
          "HD (720p)",
          "Full HD (1080p)",
          "4K UHD",
          "8K"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "Pantalla"
      },
      {
        "key": "panel",
        "label": "Panel",
        "type": "enum",
        "options": [
          "LED",
          "QLED",
          "OLED",
          "Mini LED",
          "NanoCell"
        ],
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "Pantalla"
      },
      {
        "key": "frecuencia",
        "label": "Frecuencia",
        "type": "integer",
        "unit": "Hz",
        "compare": true,
        "group": "Pantalla"
      },
      {
        "key": "hdr",
        "label": "HDR",
        "type": "multi",
        "options": [
          "HDR10",
          "HDR10+",
          "Dolby Vision",
          "HLG"
        ],
        "compare": true,
        "group": "Pantalla"
      },
      {
        "key": "smart",
        "label": "Smart TV",
        "type": "bool",
        "filter": true,
        "compare": true,
        "group": "Software"
      },
      {
        "key": "sistema",
        "label": "Sistema",
        "type": "enum",
        "options": [
          "Google TV",
          "Android TV",
          "Tizen",
          "webOS",
          "Fire TV",
          "Roku",
          "VIDAA",
          "Titan OS",
          "Otro"
        ],
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "Software"
      },
      {
        "key": "hdmi",
        "label": "Entradas HDMI",
        "type": "integer",
        "compare": true,
        "group": "Conectividad"
      },
      {
        "key": "usb",
        "label": "Puertos USB",
        "type": "integer",
        "compare": true,
        "group": "Conectividad"
      },
      {
        "key": "wifi",
        "label": "WiFi",
        "type": "bool",
        "compare": true,
        "group": "Conectividad"
      },
      {
        "key": "bluetooth",
        "label": "Bluetooth",
        "type": "bool",
        "compare": true,
        "group": "Conectividad"
      },
      {
        "key": "modelo",
        "label": "Modelo",
        "type": "text",
        "compare": true,
        "group": "General"
      }
    ]
  },
  {
    "key": "smart_home",
    "label": "Casa inteligente",
    "codes": [
      "hogar.smart"
    ],
    "fields": [
      {
        "key": "tipo",
        "label": "Tipo",
        "type": "enum",
        "options": [
          "Lámpara",
          "Tira de luz LED",
          "Enchufe / tomacorriente",
          "Tecla / interruptor",
          "Sensor",
          "Hub / bridge",
          "Control remoto / IR",
          "Cerradura",
          "Aspiradora robot",
          "Otro"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "protocolo",
        "label": "Conexión",
        "type": "multi",
        "options": [
          "WiFi",
          "Bluetooth",
          "Zigbee",
          "Matter",
          "Thread",
          "IR"
        ],
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "Conectividad"
      },
      {
        "key": "requiere_hub",
        "label": "Requiere hub",
        "type": "bool",
        "filter": true,
        "compare": true,
        "group": "Conectividad"
      },
      {
        "key": "asistentes",
        "label": "Asistentes compatibles",
        "type": "multi",
        "options": [
          "Google Home",
          "Alexa",
          "Apple Home",
          "SmartThings"
        ],
        "filter": true,
        "compare": true,
        "group": "Conectividad"
      },
      {
        "key": "app",
        "label": "App",
        "type": "text",
        "compare": true,
        "group": "Conectividad",
        "help": "Ej.: Tapo, WiZ, Philips Hue"
      },
      {
        "key": "color_luz",
        "label": "Luz",
        "type": "enum",
        "options": [
          "Blanco fijo",
          "Blanco regulable (TW)",
          "RGB / multicolor"
        ],
        "filter": true,
        "compare": true,
        "group": "Iluminación"
      },
      {
        "key": "potencia",
        "label": "Potencia",
        "type": "integer",
        "unit": "W",
        "compare": true,
        "group": "Iluminación"
      },
      {
        "key": "rosca",
        "label": "Rosca",
        "type": "enum",
        "options": [
          "E27",
          "E14",
          "GU10",
          "Otra"
        ],
        "filter": true,
        "compare": true,
        "group": "Iluminación"
      },
      {
        "key": "largo",
        "label": "Largo",
        "type": "number",
        "unit": "m",
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "Iluminación"
      },
      {
        "key": "canales",
        "label": "Teclas / canales",
        "type": "integer",
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "color",
        "label": "Color",
        "type": "enum",
        "options": [
          "Negro",
          "Blanco",
          "Gris",
          "Plateado",
          "Rojo",
          "Azul",
          "Verde",
          "Rosa",
          "Violeta",
          "Amarillo",
          "Naranja",
          "Celeste",
          "Multicolor",
          "Dorado",
          "Marrón",
          "Beige",
          "Madera"
        ],
        "filter": true,
        "compare": true,
        "group": "Diseño"
      }
    ]
  },
  {
    "key": "cable",
    "label": "Cable / adaptador",
    "codes": [
      "acc.cables"
    ],
    "fields": [
      {
        "key": "tipo",
        "label": "Tipo",
        "type": "enum",
        "options": [
          "Cable",
          "Adaptador",
          "Splitter / divisor",
          "Extensión"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "conector_a",
        "label": "Conector A",
        "type": "enum",
        "options": [
          "HDMI",
          "Mini HDMI",
          "Micro HDMI",
          "DisplayPort",
          "Mini DisplayPort",
          "VGA",
          "DVI",
          "USB-A",
          "USB-C",
          "Micro USB",
          "Lightning",
          "Jack 3.5 mm",
          "RCA",
          "RJ45",
          "SATA",
          "Molex",
          "Alimentación PCIe / 12V-2x6",
          "Interno de PC (ARGB / ventiladores)",
          "Toma 220V",
          "Óptico (Toslink)"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "Conectores"
      },
      {
        "key": "conector_b",
        "label": "Conector B",
        "type": "enum",
        "options": [
          "HDMI",
          "Mini HDMI",
          "Micro HDMI",
          "DisplayPort",
          "Mini DisplayPort",
          "VGA",
          "DVI",
          "USB-A",
          "USB-C",
          "Micro USB",
          "Lightning",
          "Jack 3.5 mm",
          "RCA",
          "RJ45",
          "SATA",
          "Molex",
          "Alimentación PCIe / 12V-2x6",
          "Interno de PC (ARGB / ventiladores)",
          "Toma 220V",
          "Óptico (Toslink)"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "Conectores"
      },
      {
        "key": "largo",
        "label": "Largo",
        "type": "number",
        "unit": "m",
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "resolucion_max",
        "label": "Resolución máxima",
        "type": "enum",
        "options": [
          "1080p",
          "4K 30 Hz",
          "4K 60 Hz",
          "8K"
        ],
        "filter": true,
        "compare": true,
        "group": "Video"
      },
      {
        "key": "version",
        "label": "Versión / norma",
        "type": "text",
        "compare": true,
        "group": "General",
        "help": "Ej.: HDMI 2.1, USB 3.2, PCIe 4.0"
      },
      {
        "key": "potencia",
        "label": "Potencia de carga",
        "type": "integer",
        "unit": "W",
        "compare": true,
        "group": "Carga"
      },
      {
        "key": "mallado",
        "label": "Mallado",
        "type": "bool",
        "compare": true,
        "group": "Diseño"
      },
      {
        "key": "color",
        "label": "Color",
        "type": "enum",
        "options": [
          "Negro",
          "Blanco",
          "Gris",
          "Plateado",
          "Rojo",
          "Azul",
          "Verde",
          "Rosa",
          "Violeta",
          "Amarillo",
          "Naranja",
          "Celeste",
          "Multicolor",
          "Dorado",
          "Marrón",
          "Beige",
          "Madera"
        ],
        "compare": true,
        "group": "Diseño"
      }
    ]
  },
  {
    "key": "cargador",
    "label": "Cargador / power bank",
    "codes": [
      "acc.cargadores"
    ],
    "fields": [
      {
        "key": "tipo",
        "label": "Tipo",
        "type": "enum",
        "options": [
          "Cargador de pared",
          "Cargador para auto",
          "Cargador inalámbrico",
          "Power bank",
          "Cargador de notebook",
          "Base de carga de joystick",
          "Transformador / fuente"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "potencia",
        "label": "Potencia",
        "type": "integer",
        "unit": "W",
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "capacidad",
        "label": "Capacidad",
        "type": "integer",
        "unit": "mAh",
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "puertos",
        "label": "Salidas",
        "type": "multi",
        "options": [
          "USB-A",
          "USB-C",
          "Lightning",
          "Micro USB",
          "Inalámbrico (Qi)",
          "Magnética"
        ],
        "filter": true,
        "compare": true,
        "group": "Conectividad"
      },
      {
        "key": "carga_rapida",
        "label": "Carga rápida",
        "type": "multi",
        "options": [
          "Power Delivery (PD)",
          "Quick Charge",
          "Super Fast Charging"
        ],
        "compare": true,
        "group": "General"
      },
      {
        "key": "cable_incluido",
        "label": "Cable incluido",
        "type": "bool",
        "compare": true,
        "group": "General"
      },
      {
        "key": "voltaje",
        "label": "Voltaje de salida",
        "type": "number",
        "unit": "V",
        "compare": true,
        "group": "General"
      },
      {
        "key": "compatible",
        "label": "Compatible con",
        "type": "text",
        "compare": true,
        "group": "Compatibilidad",
        "help": "Ej.: Lenovo IdeaPad, joystick PS5"
      },
      {
        "key": "color",
        "label": "Color",
        "type": "enum",
        "options": [
          "Negro",
          "Blanco",
          "Gris",
          "Plateado",
          "Rojo",
          "Azul",
          "Verde",
          "Rosa",
          "Violeta",
          "Amarillo",
          "Naranja",
          "Celeste",
          "Multicolor",
          "Dorado",
          "Marrón",
          "Beige",
          "Madera"
        ],
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "Diseño"
      }
    ]
  },
  {
    "key": "mochila",
    "label": "Mochila / funda / maletín",
    "codes": [
      "acc.mochilas"
    ],
    "fields": [
      {
        "key": "tipo",
        "label": "Tipo",
        "type": "enum",
        "options": [
          "Mochila",
          "Maletín",
          "Funda / sleeve",
          "Valija",
          "Estuche de consola",
          "Funda de joystick",
          "Funda / estuche"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "tamano",
        "label": "Notebook hasta",
        "type": "number",
        "unit": "pulgadas",
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "compatible",
        "label": "Para",
        "type": "text",
        "compare": true,
        "inTitle": true,
        "group": "General",
        "help": "Ej.: Nintendo Switch 2, joystick PS5"
      },
      {
        "key": "gamer",
        "label": "Gamer",
        "type": "bool",
        "filter": true,
        "compare": true,
        "group": "General"
      },
      {
        "key": "impermeable",
        "label": "Impermeable",
        "type": "bool",
        "filter": true,
        "compare": true,
        "group": "Características"
      },
      {
        "key": "puerto_usb",
        "label": "Puerto USB de carga",
        "type": "bool",
        "filter": true,
        "compare": true,
        "group": "Características"
      },
      {
        "key": "antirrobo",
        "label": "Antirrobo",
        "type": "bool",
        "compare": true,
        "group": "Características"
      },
      {
        "key": "material",
        "label": "Material",
        "type": "text",
        "compare": true,
        "group": "Características"
      },
      {
        "key": "color",
        "label": "Color",
        "type": "enum",
        "options": [
          "Negro",
          "Blanco",
          "Gris",
          "Plateado",
          "Rojo",
          "Azul",
          "Verde",
          "Rosa",
          "Violeta",
          "Amarillo",
          "Naranja",
          "Celeste",
          "Multicolor",
          "Dorado",
          "Marrón",
          "Beige",
          "Madera"
        ],
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "Diseño"
      }
    ]
  },
  {
    "key": "hub",
    "label": "Hub USB / docking",
    "codes": [
      "acc.hubs"
    ],
    "fields": [
      {
        "key": "tipo",
        "label": "Tipo",
        "type": "enum",
        "options": [
          "Hub USB",
          "Adaptador multipuerto USB-C",
          "Docking station",
          "Lector de tarjetas",
          "Switch HDMI",
          "Hub interno de PC"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "conexion",
        "label": "Conexión al equipo",
        "type": "enum",
        "options": [
          "USB-A",
          "USB-C",
          "USB-A + USB-C",
          "HDMI",
          "Interna"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "en_1",
        "label": "Puertos totales",
        "type": "integer",
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "General",
        "help": "Ej.: 7 en 1 = 7"
      },
      {
        "key": "puertos",
        "label": "Puertos",
        "type": "multi",
        "options": [
          "USB-A 2.0",
          "USB-A 3.0",
          "USB-C datos",
          "USB-C PD (carga)",
          "HDMI",
          "DisplayPort",
          "VGA",
          "Ethernet RJ45",
          "SD",
          "MicroSD",
          "Jack 3.5 mm"
        ],
        "filter": true,
        "compare": true,
        "group": "Puertos"
      },
      {
        "key": "hdmi_max",
        "label": "Salida HDMI",
        "type": "enum",
        "options": [
          "1080p",
          "4K 30 Hz",
          "4K 60 Hz",
          "8K"
        ],
        "compare": true,
        "group": "Puertos"
      },
      {
        "key": "pd",
        "label": "Carga PD",
        "type": "integer",
        "unit": "W",
        "compare": true,
        "group": "Puertos"
      },
      {
        "key": "alimentacion_externa",
        "label": "Alimentación externa",
        "type": "bool",
        "compare": true,
        "group": "General"
      },
      {
        "key": "material",
        "label": "Material",
        "type": "enum",
        "options": [
          "Plástico",
          "Aluminio"
        ],
        "compare": true,
        "group": "Diseño"
      }
    ]
  },
  {
    "key": "base_notebook",
    "label": "Base / soporte para notebook",
    "codes": [
      "acc.notebook"
    ],
    "fields": [
      {
        "key": "tipo",
        "label": "Tipo",
        "type": "enum",
        "options": [
          "Base refrigerante (cooler)",
          "Soporte / elevador",
          "Soporte plegable"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "tamano_max",
        "label": "Notebook hasta",
        "type": "number",
        "unit": "pulgadas",
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "ventiladores",
        "label": "Ventiladores",
        "type": "integer",
        "filter": true,
        "compare": true,
        "group": "Refrigeración"
      },
      {
        "key": "posiciones",
        "label": "Alturas / posiciones",
        "type": "integer",
        "compare": true,
        "group": "Ergonomía"
      },
      {
        "key": "plegable",
        "label": "Plegable",
        "type": "bool",
        "filter": true,
        "compare": true,
        "group": "Ergonomía"
      },
      {
        "key": "material",
        "label": "Material",
        "type": "enum",
        "options": [
          "Plástico",
          "Aluminio",
          "Acero",
          "Plástico + metal"
        ],
        "filter": true,
        "compare": true,
        "group": "Diseño"
      },
      {
        "key": "usb_extra",
        "label": "Puertos USB extra",
        "type": "bool",
        "compare": true,
        "group": "Extras"
      },
      {
        "key": "iluminacion",
        "label": "Iluminación",
        "type": "enum",
        "options": [
          "Sin iluminación",
          "Color fijo",
          "RGB",
          "ARGB"
        ],
        "filter": true,
        "compare": true,
        "group": "Diseño"
      },
      {
        "key": "color",
        "label": "Color",
        "type": "enum",
        "options": [
          "Negro",
          "Blanco",
          "Gris",
          "Plateado",
          "Rojo",
          "Azul",
          "Verde",
          "Rosa",
          "Violeta",
          "Amarillo",
          "Naranja",
          "Celeste",
          "Multicolor",
          "Dorado",
          "Marrón",
          "Beige",
          "Madera"
        ],
        "compare": true,
        "group": "Diseño"
      }
    ]
  },
  {
    "key": "accesorio_gamer",
    "label": "Accesorio gamer / varios",
    "codes": [
      "acc.varios"
    ],
    "fields": [
      {
        "key": "tipo",
        "label": "Tipo",
        "type": "enum",
        "options": [
          "Soporte de auriculares",
          "Soporte vertical de consola",
          "Soporte de GPU / bracket de montaje",
          "Bungee de mouse",
          "Apoyamuñecas",
          "Iluminación LED / kit RGB",
          "Lámpara inteligente",
          "Tableta gráfica",
          "Presenter / puntero",
          "Protector de pantalla",
          "Pantalla de proyección",
          "Soporte de TV / techo / pared",
          "Soporte de celular / tablet",
          "Soporte de notebook",
          "Soporte de micrófono",
          "Almohada / accesorio ergonómico",
          "Estante",
          "Kit de accesorios de consola",
          "Combo / bundle",
          "Otro"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "compatible",
        "label": "Compatible con / para",
        "type": "text",
        "compare": true,
        "inTitle": true,
        "group": "Compatibilidad",
        "help": "Ej.: PlayStation 5, Nintendo Switch OLED, socket LGA1700"
      },
      {
        "key": "conexion",
        "label": "Conexión",
        "type": "enum",
        "options": [
          "Sin conexión (pasivo)",
          "Cable USB",
          "Cable USB-C",
          "Inalámbrico 2.4 GHz",
          "Bluetooth",
          "Inalámbrico 2.4 GHz + Bluetooth",
          "Cable + inalámbrico",
          "Trimodo (cable + 2.4 GHz + Bluetooth)",
          "USB-A a USB-C",
          "Toma 220V"
        ],
        "filter": true,
        "compare": true,
        "group": "Conectividad"
      },
      {
        "key": "iluminacion",
        "label": "Iluminación",
        "type": "enum",
        "options": [
          "Sin iluminación",
          "Color fijo",
          "RGB",
          "ARGB"
        ],
        "filter": true,
        "compare": true,
        "group": "Diseño"
      },
      {
        "key": "tamano",
        "label": "Tamaño",
        "type": "number",
        "unit": "pulgadas",
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "General",
        "help": "Pantalla de proyección o TV soportada"
      },
      {
        "key": "peso_max",
        "label": "Peso máximo",
        "type": "number",
        "unit": "kg",
        "filter": true,
        "compare": true,
        "group": "General"
      },
      {
        "key": "material",
        "label": "Material",
        "type": "text",
        "compare": true,
        "group": "Diseño"
      },
      {
        "key": "medidas",
        "label": "Medidas",
        "type": "text",
        "compare": true,
        "group": "General",
        "help": "Ej.: 30 x 20 cm"
      },
      {
        "key": "gamer",
        "label": "Gamer",
        "type": "bool",
        "filter": true,
        "compare": true,
        "group": "General"
      },
      {
        "key": "color",
        "label": "Color",
        "type": "enum",
        "options": [
          "Negro",
          "Blanco",
          "Gris",
          "Plateado",
          "Rojo",
          "Azul",
          "Verde",
          "Rosa",
          "Violeta",
          "Amarillo",
          "Naranja",
          "Celeste",
          "Multicolor",
          "Dorado",
          "Marrón",
          "Beige",
          "Madera"
        ],
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "Diseño"
      }
    ]
  },
  {
    "key": "electrodomestico",
    "label": "Electrodoméstico",
    "codes": [
      "hogar.otros"
    ],
    "fields": [
      {
        "key": "tipo",
        "label": "Tipo",
        "type": "enum",
        "options": [
          "Heladera",
          "Lavarropas",
          "Cafetera",
          "Exprimidor",
          "Batidora / mixer",
          "Procesadora",
          "Sandwichera / wafflera",
          "Plancha",
          "Aspiradora",
          "Ventilador",
          "Purificador de aire",
          "Calefactor / panel",
          "Termo eléctrico",
          "Otro"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "modelo",
        "label": "Modelo",
        "type": "text",
        "compare": true,
        "inTitle": true,
        "group": "General",
        "help": "Código del fabricante"
      },
      {
        "key": "potencia",
        "label": "Potencia",
        "type": "integer",
        "unit": "W",
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "Eléctrico"
      },
      {
        "key": "capacidad_l",
        "label": "Capacidad",
        "type": "number",
        "unit": "L",
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "Capacidad",
        "help": "Heladeras, termos y jarras"
      },
      {
        "key": "capacidad_kg",
        "label": "Capacidad de carga",
        "type": "number",
        "unit": "kg",
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "Capacidad",
        "help": "Lavarropas"
      },
      {
        "key": "diametro",
        "label": "Diámetro",
        "type": "integer",
        "unit": "pulgadas",
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "General",
        "help": "Ventiladores"
      },
      {
        "key": "velocidades",
        "label": "Velocidades",
        "type": "integer",
        "compare": true,
        "group": "General"
      },
      {
        "key": "aspas",
        "label": "Material de las aspas",
        "type": "enum",
        "options": [
          "Plástico",
          "Metal"
        ],
        "filter": true,
        "compare": true,
        "group": "General"
      },
      {
        "key": "eficiencia",
        "label": "Eficiencia energética",
        "type": "enum",
        "options": [
          "A+++",
          "A++",
          "A+",
          "A",
          "B",
          "C",
          "D",
          "E"
        ],
        "filter": true,
        "compare": true,
        "group": "Eléctrico"
      },
      {
        "key": "smart",
        "label": "Smart / WiFi",
        "type": "bool",
        "filter": true,
        "compare": true,
        "group": "General"
      },
      {
        "key": "inverter",
        "label": "Motor inverter",
        "type": "bool",
        "filter": true,
        "compare": true,
        "group": "General"
      },
      {
        "key": "color",
        "label": "Color",
        "type": "enum",
        "options": [
          "Negro",
          "Blanco",
          "Gris",
          "Plateado",
          "Rojo",
          "Azul",
          "Verde",
          "Rosa",
          "Violeta",
          "Amarillo",
          "Naranja",
          "Celeste",
          "Multicolor",
          "Dorado",
          "Marrón",
          "Beige",
          "Madera"
        ],
        "filter": true,
        "compare": true,
        "inTitle": true,
        "group": "Diseño"
      }
    ]
  },
  {
    "key": "limpieza",
    "label": "Limpieza y mantenimiento",
    "codes": [
      "acc.limpieza"
    ],
    "fields": [
      {
        "key": "tipo",
        "label": "Tipo",
        "type": "enum",
        "options": [
          "Alcohol isopropílico",
          "Flux de soldadura",
          "Limpiador de pantallas",
          "Aire comprimido",
          "Paños / kit de limpieza",
          "Desengrasante",
          "Otro"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "volumen",
        "label": "Contenido",
        "type": "number",
        "unit": "ml",
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General",
        "help": "En ml (1 L = 1000) o cm³ en jeringas"
      },
      {
        "key": "pureza",
        "label": "Pureza",
        "type": "integer",
        "unit": "%",
        "filter": true,
        "compare": true,
        "group": "General",
        "help": "Alcohol isopropílico"
      },
      {
        "key": "presentacion",
        "label": "Presentación",
        "type": "enum",
        "options": [
          "Botella",
          "Jeringa",
          "Aerosol",
          "Kit",
          "Otra"
        ],
        "filter": true,
        "compare": true,
        "group": "General"
      },
      {
        "key": "uso",
        "label": "Uso",
        "type": "text",
        "compare": true,
        "group": "General",
        "help": "Ej.: limpieza de placas, soldadura SMD"
      }
    ]
  },
  {
    "key": "software",
    "label": "Licencia de software",
    "codes": [
      "serv.software"
    ],
    "fields": [
      {
        "key": "tipo",
        "label": "Tipo",
        "type": "enum",
        "options": [
          "Sistema operativo",
          "Suite de oficina",
          "Antivirus",
          "Otro"
        ],
        "filter": true,
        "compare": true,
        "required": true,
        "inTitle": true,
        "group": "General"
      },
      {
        "key": "producto",
        "label": "Producto",
        "type": "text",
        "compare": true,
        "inTitle": true,
        "group": "General",
        "help": "Ej.: Windows 11 Pro, Office 2021"
      },
      {
        "key": "version",
        "label": "Versión",
        "type": "text",
        "compare": true,
        "inTitle": true,
        "group": "General",
        "help": "Ej.: 11, 2021"
      },
      {
        "key": "edicion",
        "label": "Edición",
        "type": "text",
        "compare": true,
        "group": "General",
        "help": "Ej.: Pro, Home, Professional Plus"
      },
      {
        "key": "licencia",
        "label": "Tipo de licencia",
        "type": "enum",
        "options": [
          "Digital (clave de activación)",
          "Física (caja)",
          "Suscripción anual",
          "Suscripción mensual"
        ],
        "filter": true,
        "compare": true,
        "group": "Licencia"
      },
      {
        "key": "dispositivos",
        "label": "Dispositivos",
        "type": "integer",
        "compare": true,
        "group": "Licencia"
      }
    ]
  }
];
