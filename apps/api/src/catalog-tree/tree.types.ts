/** Nodo del árbol de NODO. `code` es estable ("comp.alm.ssd"); `parent` null = raíz. */
export interface TreeNode {
  code: string;
  label: string;
  parent: string | null;
  order: number;
}

export type SpecFieldType = "text" | "number" | "integer" | "bool" | "enum" | "multi";

export interface SpecField {
  key: string;
  label: string;
  type: SpecFieldType;
  unit?: string;
  options?: readonly string[];
  /** Filtro en el buscador. */
  filter?: boolean;
  /** Se muestra al comparar. */
  compare?: boolean;
  /** Lo usa el armador de PC (compatibilidad). */
  builder?: boolean;
  /** Sin este dato la ficha está incompleta. */
  required?: boolean;
  /** Forma parte del título estándar. */
  inTitle?: boolean;
  group?: string;
  help?: string;
}

/** Ficha técnica que aplica a una o más categorías del árbol. */
export interface SpecTemplate {
  key: string;
  label: string;
  codes: readonly string[];
  fields: readonly SpecField[];
}
