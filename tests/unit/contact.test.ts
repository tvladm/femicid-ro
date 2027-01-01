import { describe, expect, it } from "vitest";
import { EMAIL_MAX_LENGTH, MESSAGE_MAX_LENGTH, parseContactForm } from "@/lib/contact/validation";

function form(fields: Record<string, string | Blob>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

describe("the contact form", () => {
  it("takes a message with or without an address for the answer", () => {
    expect(parseContactForm(form({ message: "  Lipsește un caz.  ", email: " " }))).toEqual({ ok: true, data: { message: "Lipsește un caz.", email: null } });
    expect(parseContactForm(form({ message: "Lipsește un caz.", email: " ana@fictiv.test " }))).toEqual({
      ok: true,
      data: { message: "Lipsește un caz.", email: "ana@fictiv.test" },
    });
  });

  it("keeps the lines of the message and drops characters that nobody sees", () => {
    const sent = "Primul rând\r\n\r\nAl doilea\u0000 rând\tcu \u0007tab\r";
    expect(parseContactForm(form({ message: sent }))).toMatchObject({ data: { message: "Primul rând\n\nAl doilea rând\tcu tab" } });
  });

  it("says what is wrong, field by field", () => {
    const errors = (fields: Record<string, string | Blob>) => {
      const result = parseContactForm(form(fields));
      return result.ok ? null : result.errors;
    };
    expect(errors({})).toEqual({ message: "Scrie mesajul." });
    expect(errors({ message: " \r\n ", email: "ana@" })).toEqual({ message: "Scrie mesajul.", email: "Verifică adresa de e-mail sau lasă câmpul gol." });
    expect(errors({ message: "Bună", email: `${"a".repeat(EMAIL_MAX_LENGTH)}@fictiv.test` })).toEqual({ email: expect.any(String) });
    expect(errors({ message: "a".repeat(MESSAGE_MAX_LENGTH + 1) })).toEqual({ message: "Mesajul poate avea cel mult 5.000 de caractere." });
    // A browser counts a line end once, but sends two characters for it.
    expect(errors({ message: `${"a".repeat(MESSAGE_MAX_LENGTH - 3)}\r\nbc` })).toBeNull();
    // A file instead of text.
    expect(errors({ message: new Blob(["x"]) })).toEqual({ message: "Scrie mesajul." });
  });
});
