// Draws a receipt as a PDF the width of till paper (80 mm). Server-side only.
// Written out by hand, with the fonts every PDF reader has, so it needs no extra package.
import { deflateSync } from "node:zlib";
import type { Receipt } from "@/components/cart/receipt-modal";

const WIDTH = 226.77; // 80 mm
const MARGIN = 14;
const INNER = WIDTH - MARGIN * 2;
const LONGEST = 14_000; // PDF readers stop at 14,400; longer receipts go on to another page
const CHAR = 0.6; // every Courier letter is this wide, times the text size

// Letters outside Latin-1 that the built-in fonts do have, by their code there.
const EXTRA: Record<string, number> = {
  "€": 128, "‚": 130, "„": 132, "…": 133, "Š": 138, "Œ": 140, "Ž": 142, "‘": 145, "’": 146, "“": 147, "”": 148,
  "•": 149, "–": 150, "—": 151, "™": 153, "š": 154, "œ": 156, "ž": 158, "Ÿ": 159,
};
// Letters of Ghanaian languages those fonts lack, as people write them on an ordinary keyboard.
const PLAIN: Record<string, string> = {
  "ɛ": "e", "Ɛ": "E", "ɔ": "o", "Ɔ": "O", "ŋ": "n", "Ŋ": "N", "ɖ": "d", "Ɖ": "D", "ƒ": "f", "Ƒ": "F",
  "ɣ": "g", "Ɣ": "G", "ʋ": "v", "Ʋ": "V", "ɩ": "i", "ʊ": "u",
};

/** The same text using only letters the font has. The cedi sign stays: it is drawn. */
function printable(s: string) {
  return [...s.normalize("NFC")]
    .map((c) => {
      if (c === "₵" || EXTRA[c]) return c;
      if (PLAIN[c]) return PLAIN[c];
      const code = c.codePointAt(0)!;
      if ((code >= 32 && code < 127) || (code >= 161 && code <= 255)) return c;
      if (/\s/.test(c)) return " ";
      const base = c.normalize("NFD")[0];
      return PLAIN[base] ?? (base >= " " && base <= "~" ? base : "?");
    })
    .join("");
}

const pdfString = (s: string) =>
  `(${[...s]
    .map((c) => {
      if (c === "₵") return "C"; // its stroke is drawn on top
      const code = EXTRA[c] ?? c.charCodeAt(0);
      if (c === "(" || c === ")" || c === "\\") return `\\${c}`;
      return code < 127 ? c : `\\${code.toString(8).padStart(3, "0")}`;
    })
    .join("")})`;

/** Break text into lines, at spaces where it can. */
function wrap(text: string, max: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (let word of printable(text).split(/\s+/).filter(Boolean)) {
    if (line && line.length + 1 + word.length <= max) {
      line += ` ${word}`;
      continue;
    }
    if (line) lines.push(line);
    while (word.length > max) {
      lines.push(word.slice(0, max));
      word = word.slice(max);
    }
    line = word;
  }
  if (line || lines.length === 0) lines.push(line);
  return lines;
}

interface Style {
  size?: number;
  bold?: boolean;
  grey?: boolean;
}

class Paper {
  pages: { draw: ((height: number) => string)[]; y: number }[] = [{ draw: [], y: MARGIN }];
  private get page() {
    return this.pages[this.pages.length - 1];
  }

  gap(n: number) {
    this.page.y += n;
  }

  /** Lines printed level with each other: some on the left, some on the right. */
  private lines(left: string[], right: string[], { size = 8.5, bold, grey }: Style, centred = false) {
    const step = size * 1.35;
    for (let i = 0; i < Math.max(left.length, right.length); i++) {
      if (this.page.y + step > LONGEST) this.pages.push({ draw: [], y: MARGIN });
      const base = this.page.y + size;
      const put = (s: string | undefined, x: number) => {
        if (!s) return;
        this.page.draw.push((h) => {
          const y = h - base;
          // The cedi sign is a C with a stroke through it.
          const strokes = [...s].flatMap((c, at) => {
            if (c !== "₵") return [];
            const cx = (x + (at + 0.53) * CHAR * size).toFixed(2);
            return [`${(size * 0.055).toFixed(2)} w ${cx} ${(y - size * 0.1).toFixed(2)} m ${cx} ${(y + size * 0.67).toFixed(2)} l S`];
          });
          const shade = grey ? "0.35" : "0";
          return `${shade} g ${shade} G BT /${bold ? "B" : "R"} ${size} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td ${pdfString(s)} Tj ET ${strokes.join(" ")}`;
        });
      };
      const wide = (s = "") => s.length * CHAR * size;
      put(left[i], centred ? (WIDTH - wide(left[i])) / 2 : MARGIN);
      put(right[i], WIDTH - MARGIN - wide(right[i]));
      this.page.y += step;
    }
  }

  centre(text: string, style: Style = {}) {
    this.lines(wrap(text, Math.floor(INNER / (CHAR * (style.size ?? 8.5)))), [], style, true);
  }

  /** A name on the left and its value on the right; whichever is too long carries on below. */
  row(label: string, value: string, style: Style = {}) {
    const max = Math.floor(INNER / (CHAR * (style.size ?? 8.5)));
    const right = wrap(value, Math.max(10, max - Math.min(printable(label).length, Math.floor(max / 2)) - 1));
    const widest = Math.max(...right.map((r) => r.length));
    this.lines(wrap(label, Math.max(8, max - widest - 1)), right, style);
  }

  text(text: string, style: Style = {}) {
    this.lines(wrap(text, Math.floor(INNER / (CHAR * (style.size ?? 8.5)))), [], style);
  }

  rule(dashed = true) {
    this.gap(dashed ? 6 : 2);
    const at = this.page.y;
    this.page.draw.push(
      (h) => `0.6 G 0.6 w ${dashed ? "[3 2] 0 d" : "[] 0 d"} ${MARGIN} ${(h - at).toFixed(2)} m ${WIDTH - MARGIN} ${(h - at).toFixed(2)} l S [] 0 d`
    );
    this.gap(dashed ? 6 : 3);
  }

  save(title: string): Buffer {
    const out: Buffer[] = [];
    const at: number[] = [];
    let length = 0;
    const add = (b: Buffer | string) => {
      const buf = typeof b === "string" ? Buffer.from(b, "latin1") : b;
      out.push(buf);
      length += buf.length;
    };
    const object = (id: number, body: string, stream?: Buffer) => {
      at[id] = length;
      add(`${id} 0 obj\n${body}\n`);
      if (stream) {
        add("stream\n");
        add(stream);
        add("\nendstream\n");
      }
      add("endobj\n");
    };
    const first = 6;
    add("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n");
    object(1, "<< /Type /Catalog /Pages 2 0 R >>");
    object(2, `<< /Type /Pages /Count ${this.pages.length} /Kids [${this.pages.map((_, i) => `${first + i * 2} 0 R`).join(" ")}] >>`);
    object(3, "<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>");
    object(4, "<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold /Encoding /WinAnsiEncoding >>");
    object(5, `<< /Title ${pdfString(printable(title))} >>`);
    this.pages.forEach((p, i) => {
      const height = p.y + MARGIN;
      const content = deflateSync(Buffer.from(p.draw.map((d) => d(height)).join("\n"), "latin1"));
      object(
        first + i * 2,
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${WIDTH} ${height.toFixed(2)}] /Resources << /Font << /R 3 0 R /B 4 0 R >> >> /Contents ${first + i * 2 + 1} 0 R >>`
      );
      object(first + i * 2 + 1, `<< /Length ${content.length} /Filter /FlateDecode >>`, content);
    });
    const start = length;
    const count = first + this.pages.length * 2;
    add(`xref\n0 ${count}\n0000000000 65535 f \n`);
    for (let id = 1; id < count; id++) add(`${String(at[id]).padStart(10, "0")} 00000 n \n`);
    add(`trailer\n<< /Size ${count} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${start}\n%%EOF\n`);
    return Buffer.concat(out);
  }
}

/** The same receipt as on the till, line for line. */
export function receiptPdf(r: Receipt, currency: string): Buffer {
  const cash = (n: number) => {
    try {
      return new Intl.NumberFormat("en-GH", { style: "currency", currency, maximumFractionDigits: 2 }).format(n);
    } catch {
      return `${currency} ${n.toFixed(2)}`;
    }
  };
  const owed = (n: number) => (n < 0 ? `${cash(-n)} in advance` : cash(n));
  const { sale, payment, statement, balance, customer } = r;
  const small = { size: 7.5, grey: true };
  const big = { size: 9.5, bold: true };
  const p = new Paper();

  p.centre(r.business.toUpperCase(), { size: 11.5, bold: true });
  p.gap(1);
  p.centre(r.title, small);
  p.rule();
  if (r.number) p.row("Receipt", r.number, small);
  p.row("Date", r.dateTime, small);
  p.row(sale ? "Cashier" : payment ? "Received by" : "Prepared by", r.cashier, small);
  if (r.method) p.row("Payment", r.method, small);
  if (customer) p.row("Customer", customer.name, small);
  if (customer?.phone) p.row("Phone", customer.phone, small);
  p.rule();

  if (sale) {
    for (const l of sale.lines) {
      p.row(l.name, cash(l.unitPrice * l.quantity));
      p.text(`${l.quantity} × ${cash(l.unitPrice)}`, small);
      p.gap(3);
    }
    p.rule();
    p.row("Subtotal", cash(sale.subtotal), { grey: true });
    if (sale.discount) p.row("Discount", `-${cash(sale.discount)}`, { grey: true });
    p.row("Tax (3%)", cash(sale.tax), { grey: true });
    p.rule(false);
    p.row("TOTAL", cash(sale.total), big);
    p.gap(3);
    p.row(r.method && sale.received > 0 ? `Paid (${r.method})` : "Paid", cash(sale.received), { grey: true });
    if (sale.onCredit) p.row("Balance on this sale", cash(sale.onCredit), { bold: true });
    else if (sale.change > 0) p.row("Change", cash(sale.change), { bold: true });
  }
  if (payment) {
    if (payment.previous !== undefined) p.row("Owed before", owed(payment.previous), { grey: true });
    p.row("AMOUNT PAID", cash(payment.amount), big);
  }
  for (const l of statement ?? []) {
    p.row(l.label, l.amount < 0 ? `-${cash(-l.amount)}` : cash(l.amount));
    if (l.date) p.text(dayOf(l.date), small);
    p.gap(2);
  }
  if (balance) {
    p.rule();
    if (balance.previous !== undefined) p.row("Owed before this sale", owed(balance.previous), { grey: true });
    p.rule(false);
    p.row(balance.outstanding < 0 ? "PAID IN ADVANCE" : "OUTSTANDING BALANCE", cash(Math.abs(balance.outstanding)), { ...big, size: 9 });
    p.rule(false);
  }
  p.rule();
  p.centre(sale ? "Thank you for your purchase!" : payment ? "Thank you for your payment!" : "Please keep this for your records.", small);
  return p.save(`${r.title}${r.number ? ` ${r.number}` : ""}`);
}

// The shop's clock, wherever the server is.
const ZONE = "Africa/Accra";
const dayOf = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: ZONE });
export const receiptTime = (d: Date) => d.toLocaleString("en-GB", { timeZone: ZONE });
export const receiptDay = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: ZONE }); // 2026-12-28
