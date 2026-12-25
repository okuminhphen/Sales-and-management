/** Drops accents and case in SQL, so "den ban" finds "Đèn bàn". Works without extensions and with any database locale. */
export const plainSql = (column: string): string =>
    `lower(translate(regexp_replace(normalize(${column}, NFD), '[\\u0300-\\u036f]', '', 'g'), 'Đđ', 'dd'))`;

/** One LIKE pattern per word of what somebody typed. What they type is text, never a pattern. */
export const wordPatterns = (typed: string): string[] => typed.normalize("NFD").replace(/\p{M}/gu, "").replace(/[Đđ]/g, "d")
    .toLowerCase().split(/\s+/u).filter(Boolean).map((word) => `%${word.replace(/[\\%_]/g, "\\$&")}%`);
