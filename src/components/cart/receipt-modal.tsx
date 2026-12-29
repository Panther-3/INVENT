"use client";

import { createPortal } from "react-dom";
import { X, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { StatementLine } from "@/lib/accounts";
import { formatCurrency } from "@/lib/utils";

export interface ReceiptLine {
  name: string;
  brand?: string | null;
  quantity: number;
  unitPrice: number;
}

/** The goods and how they were paid for. */
export interface ReceiptSale {
  lines: ReceiptLine[];
  subtotal: number;
  discount?: number;
  tax: number;
  total: number;
  received: number;
  change: number;
  onCredit?: number; // the part that went on the customer's account
}

export interface Receipt {
  title: "Sales Receipt" | "Payment Receipt" | "Outstanding Balance";
  number?: string;
  dateTime: string;
  business: string;
  cashier: string;
  method?: string;
  customer?: { name: string; phone?: string };
  sale?: ReceiptSale;
  payment?: { amount: number; previous?: number };
  statement?: StatementLine[];
  /** What the customer owes the shop altogether. */
  balance?: { previous?: number; outstanding: number; asOf?: string };
}

const Row = ({ label, value, strong }: { label: string; value: string; strong?: boolean }) => (
  <div className={strong ? "flex justify-between gap-2 font-semibold" : "flex justify-between gap-2 text-neutral-600"}>
    <span className="min-w-0 break-words">{label}</span>
    <span className="shrink-0 text-right tabular-nums">{value}</span>
  </div>
);
const Rule = () => <div className="my-3 border-t border-dashed border-neutral-300" />;
/** "GH₵40.00 in advance" when the shop owes the customer. */
const owedText = (n: number) => (n < 0 ? `${formatCurrency(-n)} in advance` : formatCurrency(n));

export function ReceiptModal({
  receipt,
  onClose,
  onPrint,
  closeLabel = "New sale",
}: {
  receipt: Receipt;
  onClose: () => void;
  onPrint?: () => void;
  closeLabel?: string;
}) {
  const { sale, payment, statement, balance, customer } = receipt;
  // Placed directly in <body> so printing can leave out everything else.
  return createPortal(
    <div className="receipt-root fixed inset-0 z-[60] !m-0 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/50 no-print" onClick={onClose} />

      <div className="relative z-10 flex max-h-full w-full max-w-sm flex-col">
        {/* Receipt paper */}
        <div
          id="receipt"
          className="mx-auto w-full max-w-[320px] overflow-y-auto rounded-lg bg-white p-6 font-mono text-[13px] leading-relaxed text-neutral-900 shadow-xl"
        >
          <div className="text-center">
            <p className="text-base font-bold uppercase tracking-wide">{receipt.business}</p>
            <p className="text-[11px] text-neutral-500">{receipt.title}</p>
          </div>

          <Rule />

          <div className="space-y-0.5 text-[11px] text-neutral-600">
            {receipt.number && <Row label="Receipt" value={receipt.number} />}
            <Row label="Date" value={receipt.dateTime} />
            <Row label={sale ? "Cashier" : payment ? "Received by" : "Prepared by"} value={receipt.cashier} />
            {receipt.method && <Row label="Payment" value={receipt.method} />}
            {customer && <Row label="Customer" value={customer.name} />}
            {customer?.phone && <Row label="Phone" value={customer.phone} />}
          </div>

          <Rule />

          {sale && (
            <>
              <table className="w-full">
                <tbody>
                  {sale.lines.map((l, i) => (
                    <tr key={i} className="align-top">
                      <td className="py-1 pr-2">
                        <div>{l.name}</div>
                        <div className="text-[11px] text-neutral-500">
                          {l.quantity} × {formatCurrency(l.unitPrice)}
                        </div>
                      </td>
                      <td className="py-1 text-right tabular-nums">{formatCurrency(l.unitPrice * l.quantity)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <Rule />

              <div className="space-y-0.5">
                <Row label="Subtotal" value={formatCurrency(sale.subtotal)} />
                {!!sale.discount && <Row label="Discount" value={`-${formatCurrency(sale.discount)}`} />}
                <Row label="Tax (3%)" value={formatCurrency(sale.tax)} />
                <div className="mt-1 flex justify-between border-t border-neutral-300 pt-1 text-sm font-bold">
                  <span>TOTAL</span><span className="tabular-nums">{formatCurrency(sale.total)}</span>
                </div>
                <div className="pt-1" />
                <Row label={receipt.method && sale.received > 0 ? `Paid (${receipt.method})` : "Paid"} value={formatCurrency(sale.received)} />
                {sale.onCredit ? (
                  <Row strong label="Balance on this sale" value={formatCurrency(sale.onCredit)} />
                ) : (
                  <Row strong label="Change" value={formatCurrency(sale.change)} />
                )}
              </div>
            </>
          )}

          {payment && (
            <div className="space-y-0.5">
              {payment.previous !== undefined && <Row label="Owed before" value={formatCurrency(payment.previous)} />}
              <div className="flex justify-between text-sm font-bold">
                <span>AMOUNT PAID</span><span className="tabular-nums">{formatCurrency(payment.amount)}</span>
              </div>
            </div>
          )}

          {statement && (
            <div className="space-y-1">
              {statement.map((l, i) => (
                <div key={i} className="flex justify-between gap-2">
                  <div className="min-w-0">
                    <div className="break-words">{l.label}</div>
                    {l.date && (
                      <div className="text-[11px] text-neutral-500">
                        {new Date(l.date).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                      </div>
                    )}
                  </div>
                  <span className="shrink-0 tabular-nums">{l.amount < 0 ? `-${formatCurrency(-l.amount)}` : formatCurrency(l.amount)}</span>
                </div>
              ))}
            </div>
          )}

          {balance && (
            <>
              <Rule />
              <div className="space-y-0.5">
                {balance.previous !== undefined && <Row label="Owed before this sale" value={owedText(balance.previous)} />}
                <div className="flex justify-between gap-2 border-y border-neutral-300 py-1 text-sm font-bold">
                  <span>{balance.outstanding < 0 ? "PAID IN ADVANCE" : "OUTSTANDING BALANCE"}</span>
                  <span className="tabular-nums">{formatCurrency(Math.abs(balance.outstanding))}</span>
                </div>
                {balance.asOf && <p className="text-[11px] text-neutral-500">{balance.asOf}</p>}
              </div>
            </>
          )}

          <Rule />
          <p className="text-center text-[11px] text-neutral-500">
            {sale ? "Thank you for your purchase!" : payment ? "Thank you for your payment!" : "Please keep this for your records."}
          </p>
        </div>

        {/* Actions */}
        <p className="no-print mt-3 shrink-0 text-center text-xs text-white">
          {statement ? "Printing it also saves a PDF in Documents, under Receipts." : "A PDF copy is kept in Documents, under Receipts."}
        </p>
        <div className="no-print mt-2 flex shrink-0 gap-2">
          <Button variant="outline" className="flex-1 bg-background" onClick={onClose}>
            <X className="size-4" /> {closeLabel}
          </Button>
          <Button className="flex-1" onClick={() => { onPrint?.(); window.print(); }}>
            <Printer className="size-4" /> Print / Save PDF
          </Button>
        </div>
      </div>
    </div>,
    document.body
  );
}
