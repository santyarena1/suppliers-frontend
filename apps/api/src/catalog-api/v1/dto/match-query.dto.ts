import { ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from "class-validator";

/** `GET /v1/products/match`: datos del producto en el otro sistema. Al menos uno. */
export class MatchQueryDto {
  @ApiPropertyOptional({ description: "Nombre del producto.", example: "Placa de video MSI RTX 4060 Ventus 2X 8GB" })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  nombre?: string;

  @ApiPropertyOptional({ example: "MSI" })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  marca?: string;

  @ApiPropertyOptional({ example: "4719072995516" })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  ean?: string;

  @ApiPropertyOptional({ description: "Código de fábrica (part number).", example: "RTX 4060 VENTUS 2X BLACK 8G OC" })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  part_number?: string;

  @ApiPropertyOptional({ description: "Códigos en cada distribuidor: DISTRIBUIDOR:código separados por coma.", example: "ELIT:18636,NEW_BYTES:108613" })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  codigos?: string;

  @ApiPropertyOptional({ description: "Id del producto en AcuStock: usa el cruce que NODO hizo al importar sus fichas." })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  acustock_id?: string;

  @ApiPropertyOptional({ description: "Cuántos devolver (1 a 10).", default: 3 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10)
  limite?: number;
}
