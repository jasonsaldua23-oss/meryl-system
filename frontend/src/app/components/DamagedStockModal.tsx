import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./ui/dialog";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Textarea } from "./ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";
import { AlertTriangle, ArrowRight, Check, Minus, Plus, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "../../lib/supabase";
import { logAuditEvent } from "../../lib/api/audit-logger";
import { useQueryClient } from "@tanstack/react-query";

function buildClientId(prefix = "id") {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `${prefix}_${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

interface DamagedStockModalProps {
  product: {
    product_id: string;
    inventory_id?: string;
    sku: string;
    name: string;
    brand?: string;
    color?: string;
    size?: string;
    stock: number;
    available_stock?: number;
    unit_price?: number;
    srp?: number;
  } | null;
  isOpen: boolean;
  onClose: () => void;
  user?: { name?: string; email?: string; username?: string; role?: string } | null;
  currentUser?: { name?: string; email?: string; username?: string; role?: string } | null;
  onSuccess?: () => void;
}

export function DamagedStockModal({ product, isOpen, onClose, user, currentUser, onSuccess }: DamagedStockModalProps) {
  const activeUser = user || currentUser;
  const queryClient = useQueryClient();
  const [adjustmentQtyInput, setAdjustmentQtyInput] = useState<string>("1");
  const adjustmentQty = Math.max(0, Math.floor(Number(adjustmentQtyInput)) || 0);
  const [reason, setReason] = useState<string>("Damaged Write-off");
  const [remarks, setRemarks] = useState<string>("");
  const [retireVariant, setRetireVariant] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  if (!product) return null;

  const currentStock = Number(product.stock || 0);
  const maxDeductible = Math.max(0, currentStock);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!product) return;

    const qty = Math.floor(Number(adjustmentQty));
    if (!Number.isFinite(qty) || qty <= 0) {
      toast.error("Please enter a valid adjustment quantity (at least 1).");
      return;
    }
    if (qty > maxDeductible) {
      toast.error(`Cannot deduct ${qty} pairs. Current on-hand stock is only ${currentStock}.`);
      return;
    }
    if (!remarks.trim()) {
      toast.error("Please provide remarks explaining the damage or quarantine reason.");
      return;
    }

    const actor =
      activeUser?.name ||
      activeUser?.username ||
      activeUser?.email ||
      "Authorized Staff";

    const nextStock = Math.max(0, currentStock - qty);
    const nowIso = new Date().toISOString();

    try {
      setIsSubmitting(true);

      // 1. Update inventory stock_quantity
      if (product.inventory_id) {
        const updatePayload: Record<string, any> = {
          stock_quantity: nextStock,
          last_updated: nowIso,
        };
        if (retireVariant) {
          updatePayload.inventory_status = "inactive";
        }
        const { error: invErr } = await supabase
          .from("inventory")
          .update(updatePayload as any)
          .eq("inventory_id", product.inventory_id);
        if (invErr) throw invErr;
      }

      // If user chose to retire the entire variant, also set product status to inactive
      if (retireVariant) {
        await supabase
          .from("product")
          .update({ status: "inactive" } as any)
          .eq("product_id", product.product_id);
      }

      // 2. Create authoritative inventory_log entry
      const logId = buildClientId("invlog");
      const { error: logErr } = await supabase.from("inventory_log").insert({
        inventory_log_id: logId,
        product_id: product.product_id,
        quantity_change: -qty,
        transaction_type: "adjustment",
        reference_id: product.inventory_id || null,
        date_updated: nowIso,
      });
      if (logErr) {
        console.warn("Could not write to inventory_log directly:", logErr.message);
      }

      // 3. Log comprehensive audit event
      await logAuditEvent({
        action_type: "STOCK_DAMAGED_ADJUSTMENT",
        entity_type: "INVENTORY",
        entity_id: product.product_id,
        old_data: {
          stock_quantity: currentStock,
        },
        new_data: {
          stock_quantity: nextStock,
          adjustment_quantity: qty,
          reason,
          remarks: remarks.trim(),
          retired: retireVariant,
        },
        metadata: {
          product_id: product.product_id,
          sku: product.sku,
          product_name: product.name,
          color: product.color,
          size: product.size,
          previous_quantity: currentStock,
          new_quantity: nextStock,
          adjustment_quantity: qty,
          reason,
          remarks: remarks.trim(),
          actor,
          timestamp: nowIso,
        },
      });

      toast.success(
        `Recorded ${qty} damaged pair(s) for ${product.sku}. Stock reduced to ${nextStock}. Audit trail logged.`,
      );

      // Invalidate queries to refresh UI across tables
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["products"] }),
        queryClient.invalidateQueries({ queryKey: ["inventory"] }),
        queryClient.invalidateQueries({ queryKey: ["inventory_logs"] }),
        queryClient.invalidateQueries({ queryKey: ["audit_logs"] }),
      ]);

      setAdjustmentQtyInput("1");
      setRemarks("");
      setRetireVariant(false);
      onSuccess?.();
      onClose();
    } catch (err: any) {
      toast.error(err?.message || "Failed to record damaged stock adjustment.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const remainingStock = Math.max(0, currentStock - adjustmentQty);

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && !isSubmitting && onClose()}>
      <DialogContent className="max-w-[460px] bg-[#14141c] border border-white/[0.1] text-white p-0 shadow-2xl rounded-2xl overflow-hidden gap-0">
        {/* Header */}
        <DialogHeader className="px-6 pt-5 pb-4 border-b border-white/[0.07] bg-[#181822]">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-red-500/15 border border-red-500/25 flex items-center justify-center shrink-0 mt-0.5">
              <ShieldAlert className="w-4 h-4 text-red-400" />
            </div>
            <div className="space-y-1 text-left">
              <DialogTitle className="text-base font-semibold text-white tracking-tight">
                Record Damaged / Stock Adjustment
              </DialogTitle>
              <DialogDescription className="text-xs text-zinc-400 leading-relaxed">
                Deduct defective or quarantined pairs from sellable stock with a full audit trail.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="p-6 space-y-5">
          {/* Selected Product Summary */}
          <div className="bg-[#0f0f15] border border-white/[0.08] rounded-xl p-3.5 space-y-2.5">
            <div className="flex justify-between items-start gap-3">
              <div className="min-w-0">
                <p className="font-semibold text-white text-sm truncate">{product.name}</p>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  {product.brand || "Meryl"} &bull; {product.color || "Default"} &bull; Size {product.size || "N/A"}
                </p>
              </div>
              <span className="shrink-0 font-mono text-[11px] text-amber-300 bg-amber-400/10 border border-amber-400/20 px-2 py-0.5 rounded-md font-semibold">
                {product.sku}
              </span>
            </div>

            <div className="flex items-center justify-between pt-2.5 border-t border-white/[0.06] text-xs">
              <div className="flex items-center gap-1.5 text-zinc-400">
                <span>On-Hand:</span>
                <span className="font-semibold text-emerald-400">
                  {currentStock} {currentStock === 1 ? "pair" : "pairs"}
                </span>
              </div>
              {currentStock > 0 && (
                <div className="flex items-center gap-1.5 text-zinc-400">
                  <ArrowRight className="w-3.5 h-3.5 text-zinc-500" />
                  <span>After:</span>
                  <span className={`font-semibold ${remainingStock === 0 ? "text-red-400" : "text-white"}`}>
                    {remainingStock} {remainingStock === 1 ? "pair" : "pairs"}
                  </span>
                </div>
              )}
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Reason Selection */}
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-zinc-300">Adjustment Reason</Label>
              <Select value={reason} onValueChange={setReason}>
                <SelectTrigger className="h-9 bg-[#1b1b25] border-white/[0.1] text-white text-xs focus:ring-amber-400/30">
                  <SelectValue placeholder="Select reason" />
                </SelectTrigger>
                <SelectContent className="bg-[#1b1b25] border-white/[0.1] text-white text-xs">
                  <SelectItem value="Damaged Write-off">Damaged Write-off (Unsellable / Scrap)</SelectItem>
                  <SelectItem value="Quarantined">Quarantined (Defect Verification)</SelectItem>
                  <SelectItem value="Stock Adjustment">Stock Adjustment (Audit Correction)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Adjustment Quantity Stepper */}
            <div className="space-y-1.5">
              <div className="flex justify-between items-center">
                <Label className="text-xs font-medium text-zinc-300">Quantity to Deduct (Pairs)</Label>
                <span className="text-[11px] text-zinc-400">Max available: {maxDeductible}</span>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setAdjustmentQtyInput(String(Math.max(1, adjustmentQty - 1)))}
                  disabled={maxDeductible <= 0 || adjustmentQty <= 1}
                  className="h-9 w-9 p-0 shrink-0 bg-[#1b1b25] border-white/[0.1] text-zinc-200 hover:bg-white/[0.08]"
                  aria-label="Decrease quantity"
                >
                  <Minus className="w-3.5 h-3.5" />
                </Button>
                <Input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={adjustmentQtyInput}
                  onChange={(e) => {
                    const digitsOnly = e.target.value.replace(/[^0-9]/g, "");
                    if (digitsOnly === "") {
                      setAdjustmentQtyInput("");
                      return;
                    }
                    const parsed = parseInt(digitsOnly, 10);
                    if (maxDeductible > 0 && parsed > maxDeductible) {
                      setAdjustmentQtyInput(String(maxDeductible));
                    } else {
                      setAdjustmentQtyInput(String(parsed));
                    }
                  }}
                  onBlur={() => {
                    if (adjustmentQtyInput === "" || adjustmentQty <= 0) {
                      setAdjustmentQtyInput("1");
                    }
                  }}
                  className="h-9 bg-[#1b1b25] border-white/[0.1] text-white text-center font-semibold text-sm"
                  disabled={maxDeductible <= 0}
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setAdjustmentQtyInput(String(Math.min(maxDeductible || 1, Math.max(1, adjustmentQty) + 1)))}
                  disabled={maxDeductible <= 0 || adjustmentQty >= maxDeductible}
                  className="h-9 w-9 p-0 shrink-0 bg-[#1b1b25] border-white/[0.1] text-zinc-200 hover:bg-white/[0.08]"
                  aria-label="Increase quantity"
                >
                  <Plus className="w-3.5 h-3.5" />
                </Button>
              </div>
            </div>

            {/* Remarks */}
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-zinc-300">
                Defect Description / Remarks <span className="text-red-400">*</span>
              </Label>
              <Textarea
                rows={2}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="e.g., Sole separated during display, water damage in storage..."
                className="bg-[#1b1b25] border-white/[0.1] text-white placeholder:text-zinc-500 text-xs resize-none focus-visible:ring-amber-400/30"
                required
              />
            </div>

            {/* Custom Styled Retire Variant Option */}
            <button
              type="button"
              role="checkbox"
              aria-checked={retireVariant}
              onClick={() => setRetireVariant((v) => !v)}
              className={`w-full text-left flex items-start gap-3 p-3 rounded-xl border transition-colors ${
                retireVariant
                  ? "bg-amber-500/15 border-amber-400/40"
                  : "bg-amber-500/[0.07] border-amber-500/20 hover:border-amber-500/35"
              }`}
            >
              <span
                className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center shrink-0 border transition-colors ${
                  retireVariant
                    ? "bg-amber-400 border-amber-400 text-black"
                    : "bg-[#14141c] border-zinc-500 text-transparent"
                }`}
              >
                <Check className="w-3 h-3 stroke-[3]" />
              </span>
              <span className="text-[11px] leading-relaxed text-amber-100/90">
                <strong className="text-amber-300 font-semibold">Retire variant completely:</strong>{" "}
                Mark this shoe size/color inactive (no longer sold). Leave unchecked if remaining pairs are still sellable.
              </span>
            </button>

            {/* Action Buttons */}
            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-white/[0.07]">
              <Button
                type="button"
                variant="outline"
                onClick={onClose}
                disabled={isSubmitting}
                className="border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.08] hover:text-white text-xs h-9 px-4"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isSubmitting || maxDeductible <= 0}
                className="!bg-red-600 hover:!bg-red-500 !text-white font-semibold text-xs h-9 px-4 flex items-center gap-1.5 shadow-lg shadow-red-950/30 border-0"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                {isSubmitting ? "Recording..." : `Deduct ${adjustmentQty} Damaged Pair${adjustmentQty > 1 ? "s" : ""}`}
              </Button>
            </div>
          </form>
        </div>
      </DialogContent>
    </Dialog>
  );
}

