"use client";

import { X, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/utils";

export interface ReceiptLine {
  name: string;
  brand?: string | null;
  quantity: number;
  unitPrice: number;
}

export interface Receipt {
  number: string;
  dateTime: string;
  business: string;
  cashier: string;
  method: string;
  lines: ReceiptLine[];
  subtotal: number;
  tax: number;
  total: number;
  received: number;
  change: number;
}

export function ReceiptModal({ receipt, onClose }: { receipt: Receipt; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/50 no-print" onClick={onClose} />

      <div className="relative z-10 w-full max-w-sm">
        {/* Receipt paper */}
        <div
          id="receipt"
          className="mx-auto max-w-[320px] rounded-lg bg-white p-6 font-mono text-[13px] leading-relaxed text-neutral-900 shadow-xl"
        >
          <div className="text-center">
            <p className="text-base font-bold uppercase tracking-wide">{receipt.business}</p>
            <p className="text-[11px] text-neutral-500">Sales Receipt</p>
          </div>

          <div className="my-3 border-t border-dashed border-neutral-300" />

          <div className="space-y-0.5 text-[11px] text-neutral-600">
            <div className="flex justify-between"><span>Receipt</span><span>{receipt.number}</span></div>
            <div className="flex justify-between"><span>Date</span><span>{receipt.dateTime}</span></div>
            <div className="flex justify-between"><span>Cashier</span><span>{receipt.cashier}</span></div>
            <div className="flex justify-between"><span>Payment</span><span>{receipt.method}</span></div>
          </div>

          <div className="my-3 border-t border-dashed border-neutral-300" />

          <table className="w-full">
            <tbody>
              {receipt.lines.map((l, i) => (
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

          <div className="my-3 border-t border-dashed border-neutral-300" />

          <div className="space-y-0.5">
            <div className="flex justify-between text-neutral-600"><span>Subtotal</span><span className="tabular-nums">{formatCurrency(receipt.subtotal)}</span></div>
            <div className="flex justify-between text-neutral-600"><span>Tax (3%)</span><span className="tabular-nums">{formatCurrency(receipt.tax)}</span></div>
            <div className="mt-1 flex justify-between border-t border-neutral-300 pt-1 text-sm font-bold">
              <span>TOTAL</span><span className="tabular-nums">{formatCurrency(receipt.total)}</span>
            </div>
            <div className="mt-1.5 flex justify-between text-neutral-600"><span>Paid ({receipt.method})</span><span className="tabular-nums">{formatCurrency(receipt.received)}</span></div>
            <div className="flex justify-between font-semibold"><span>Change</span><span className="tabular-nums">{formatCurrency(receipt.change)}</span></div>
          </div>

          <div className="my-3 border-t border-dashed border-neutral-300" />
          <p className="text-center text-[11px] text-neutral-500">Thank you for your purchase!</p>
        </div>

        {/* Actions */}
        <div className="no-print mt-4 flex gap-2">
          <Button variant="outline" className="flex-1 bg-background" onClick={onClose}>
            <X className="size-4" /> New sale
          </Button>
          <Button className="flex-1" onClick={() => window.print()}>
            <Printer className="size-4" /> Print / Save PDF
          </Button>
        </div>
      </div>
    </div>
  );
}