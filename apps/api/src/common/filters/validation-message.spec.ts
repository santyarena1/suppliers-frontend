import { firstReadableValidationMessage } from "./http-exception.filter";

describe("mensaje de validación para el comercio", () => {
  it("devuelve el primer motivo escrito en castellano", () => {
    expect(
      firstReadableValidationMessage([
        "property foo should not exist",
        "El usuario tiene que tener entre 3 y 32 caracteres",
        "Ese mail no es válido",
      ])
    ).toBe("El usuario tiene que tener entre 3 y 32 caracteres");
  });

  it("los textos por defecto de class-validator (en inglés) no se muestran", () => {
    expect(firstReadableValidationMessage(["username must be longer than or equal to 3 characters", "email must be an email"])).toBeNull();
  });
});
