// The same matching as lib/search.ts, done by the database. Server-side only.
import { Prisma } from "@prisma/client";
import type { Term } from "@/lib/search";

const FROM = "áàâãäåéèêëíìîïóòôõöúùûüñçɛƐɔƆŋŊɖƉƒƑɣƔʋƲɩƖʊƱ";
const TO = "aaaaaaeeeeiiiiooooouuuunceeoonnddffggvviiuu";

/** Text compared without capitals, accents or Ghanaian letters (as `fold` does). */
export const foldSql = (x: Prisma.Sql) => Prisma.sql`translate(lower(${x}), ${FROM}, ${TO})`;
const squashSql = (x: Prisma.Sql) => Prisma.sql`regexp_replace(${foldSql(x)}, '[^[:alnum:]]', '', 'g')`;
const phoneSql = (x: Prisma.Sql) => Prisma.sql`regexp_replace(regexp_replace(${x}, '[^0-9]', '', 'g'), '^(00)?233', '0')`;

/** "28 december 2026 28/12/2026 2026-12-28" in the shop's own time, as `dateWords` does. */
const dateSql = (x: Prisma.Sql, tz: number) => {
  const local = Prisma.sql`(${x} + make_interval(mins => ${tz}::int))`;
  return Prisma.sql`to_char(${local}, ' FMDD FMmonth YYYY DD/MM/YYYY FMDD/FMMM/YYYY YYYY-MM-DD')`;
};

const like = (s: string) => `%${s.replace(/[\\%_]/g, "\\$&")}%`;

interface Fields {
  text: Prisma.Sql[]; // names and codes
  phones?: Prisma.Sql[];
  amounts?: Prisma.Sql[];
  at?: Prisma.Sql;
  /** Something else that may contain a word, such as the items of a sale. */
  also?: (pattern: Prisma.Sql) => Prisma.Sql;
}

/** True when every word is found somewhere in the record. */
export function matchesSql(terms: Term[], tz: number, { text, phones = [], amounts = [], at, also }: Fields): Prisma.Sql {
  const spaced = Prisma.sql`concat_ws(' ', ${Prisma.join([...text, ...phones])})`;
  const words = terms.map((t) => {
    if (t.day) return at ? Prisma.sql`${dateSql(at, tz)} LIKE ${like(` ${t.text}`)}` : Prisma.sql`FALSE`;
    const ways = [Prisma.sql`${foldSql(spaced)} LIKE ${like(t.text)}`];
    if (at) ways.push(Prisma.sql`${dateSql(at, tz)} LIKE ${like(t.text)}`);
    if (t.loose) {
      for (const x of text) ways.push(Prisma.sql`${squashSql(x)} LIKE ${like(t.tight)}`);
      if (/^\d+$/.test(t.tight)) for (const x of phones) ways.push(Prisma.sql`${phoneSql(x)} LIKE ${like(t.tight)}`);
    }
    if (/^\d{1,10}(\.\d{0,2})?$/.test(t.text)) {
      for (const x of amounts) {
        ways.push(
          t.text.includes(".")
            ? Prisma.sql`to_char(${x}, 'FM9999999999990.00') LIKE ${`${t.text}%`}`
            : Prisma.sql`trunc(${x}) = ${Number(t.text)}::numeric`
        );
      }
    }
    if (also) ways.push(also(Prisma.sql`${like(t.text)}`));
    return Prisma.sql`(${Prisma.join(ways, " OR ")})`;
  });
  return Prisma.join(words, " AND ");
}
