import { IsDateString, IsEmail, IsIn, IsOptional, IsString, MaxLength, MinLength, ValidateIf } from "class-validator";
import { TENANT_PLANS, type TenantPlan } from "@nodo/shared";

export class OnboardingStepDto {
  @IsString()
  @MaxLength(40)
  step!: string;
}

/** Superadmin: alta de un comercio con su dueño, igual que el autoregistro. */
export class AdminCreateRetailerDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== "")
  @IsEmail()
  contactEmail?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== "")
  @IsString()
  @MaxLength(40)
  contactPhone?: string | null;

  @IsString()
  @MinLength(3)
  @MaxLength(60)
  ownerUsername!: string;

  @IsEmail()
  ownerEmail!: string;

  /** Si se omite, la plataforma genera una y la devuelve una única vez. */
  @IsOptional()
  @IsString()
  @MinLength(8)
  ownerPassword?: string;

  /** Plan comercial. Si se omite, NODO Pro. */
  @IsOptional()
  @IsIn(TENANT_PLANS as unknown as string[])
  plan?: TenantPlan;

  /** ACTIVE: primer cobro en un mes (o `firstBillingAt`). TRIAL: prueba. COURTESY: sin cobro. */
  @IsOptional()
  @IsIn(["ACTIVE", "TRIAL", "COURTESY"])
  billing?: "ACTIVE" | "TRIAL" | "COURTESY";

  @IsOptional()
  @IsDateString()
  firstBillingAt?: string;

  /** Solo con cortesía. Vacío = sin vencimiento. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== "")
  @IsDateString()
  courtesyUntil?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  courtesyReason?: string;
}

export class BootstrapRetailerOrgDto {
  @IsString({ message: "Escribí el nombre del comercio" })
  @MinLength(2, { message: "El nombre del comercio tiene que tener al menos 2 caracteres" })
  @MaxLength(120, { message: "El nombre del comercio puede tener hasta 120 caracteres" })
  name!: string;

  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== "")
  @IsEmail({}, { message: "El mail de contacto no es válido" })
  contactEmail?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== "")
  @IsString({ message: "El teléfono no es válido" })
  @MaxLength(40, { message: "El teléfono puede tener hasta 40 caracteres" })
  contactPhone?: string | null;

  /**
   * El plan que eligió en la landing. Hoy la prueba es siempre de Pro; "BASE" se
   * sigue aceptando y se trata como PRO, para no romper navegadores con la elección
   * vieja guardada (rechazarlo dejaría a esa persona sin poder crear el comercio).
   */
  @IsOptional()
  @IsIn(["BASE", "PRO"], { message: "Plan de prueba inválido" })
  trialPlan?: "BASE" | "PRO";
}
