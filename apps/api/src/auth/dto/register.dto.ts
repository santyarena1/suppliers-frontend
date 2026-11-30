import { Transform } from "class-transformer";
import { IsEmail, IsString, Matches, MaxLength, MinLength } from "class-validator";

const trim = ({ value }: { value: unknown }) => (typeof value === "string" ? value.trim() : value);

/**
 * Reglas del alta. El usuario no lleva "@" (el login lo tomaría como mail) ni
 * espacios. Los textos se muestran tal cual en el formulario.
 */
export const USERNAME_PATTERN = /^[A-Za-z0-9._-]+$/;

export class RegisterDto {
  @Transform(trim)
  @IsString({ message: "Escribí un nombre de usuario" })
  @MinLength(3, { message: "El usuario tiene que tener entre 3 y 32 caracteres" })
  @MaxLength(32, { message: "El usuario tiene que tener entre 3 y 32 caracteres" })
  @Matches(USERNAME_PATTERN, {
    message: "El usuario solo puede tener letras, números, punto, guion y guion bajo (sin espacios ni @)",
  })
  username!: string;

  @Transform(trim)
  @IsEmail({}, { message: "Ese mail no es válido. Revisalo (ej. nombre@tucomercio.com)" })
  @MaxLength(160, { message: "El mail es demasiado largo" })
  email!: string;

  @IsString({ message: "Escribí una contraseña" })
  @MinLength(8, { message: "La contraseña tiene que tener al menos 8 caracteres" })
  @MaxLength(128, { message: "La contraseña puede tener hasta 128 caracteres" })
  password!: string;
}
