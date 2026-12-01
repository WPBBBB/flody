/** Normalize Arabic-Indic and Eastern Arabic digits to English digits for UI text. */
export function toEnglishDigits(value: string) {
  let result = "";
  for (const character of value) {
    const code = character.codePointAt(0)!;
    if (code >= 0x0660 && code <= 0x0669) result += String.fromCharCode(code - 0x0660 + 48);
    else if (code >= 0x06f0 && code <= 0x06f9) result += String.fromCharCode(code - 0x06f0 + 48);
    else result += character;
  }
  return result;
}
