import { Router } from "express";
import { z } from "zod";
import { query } from "./db.js";
import { requireAuth } from "./middleware/auth.js";
import { logActivity } from "./services.js";
import { makeReceiptNumber } from "./utils.js";
import { broadcast } from "./ws.js";

export const posRouter = Router();

posRouter.get("/products", requireAuth, async (_req, res) => {
  const result = await query("SELECT * FROM products WHERE is_active = true ORDER BY category, name");
  res.json(result.rows);
});

posRouter.post("/checkout", requireAuth, async (req, res) => {
  const parsed = z.object({
    paymentMethod: z.enum(["cash", "card", "wallet"]),
    sessionId: z.string().uuid().optional(),
    items: z.array(z.object({
      productId: z.string().uuid(),
      quantity: z.number().int().positive()
    })).default([])
  }).safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json(parsed.error.flatten());
    return;
  }

  let subtotal = 0;
  const lineItems: Array<{ itemType: "session" | "product"; referenceId: string; label: string; quantity: number; unitPrice: number; totalPrice: number }> = [];

  if (parsed.data.sessionId) {
    const session = await query<{ player_name: string; total_charge: string; is_paid: boolean }>(
      "SELECT player_name, total_charge, is_paid FROM sessions WHERE id = $1",
      [parsed.data.sessionId]
    );
    const row = session.rows[0];
    if (!row) {
      res.status(404).json({ message: "Session not found" });
      return;
    }
    if (row.is_paid) {
      res.status(409).json({ message: "Session already checked out" });
      return;
    }
    const price = Number(row.total_charge);
    subtotal += price;
    lineItems.push({
      itemType: "session",
      referenceId: parsed.data.sessionId,
      label: `Gaming session - ${row.player_name}`,
      quantity: 1,
      unitPrice: price,
      totalPrice: price
    });
  }

  for (const item of parsed.data.items) {
    const productResult = await query<{ id: string; name: string; unit_price: string; stock_quantity: number; is_active: boolean }>(
      "SELECT id, name, unit_price, stock_quantity, is_active FROM products WHERE id = $1",
      [item.productId]
    );
    const product = productResult.rows[0];
    if (!product || !product.is_active || product.stock_quantity < item.quantity) {
      res.status(400).json({ message: `Insufficient stock for product ${item.productId}` });
      return;
    }

    const unitPrice = Number(product.unit_price);
    const totalPrice = Number((unitPrice * item.quantity).toFixed(2));
    subtotal += totalPrice;
    lineItems.push({
      itemType: "product",
      referenceId: product.id,
      label: product.name,
      quantity: item.quantity,
      unitPrice,
      totalPrice
    });
  }

  const sale = await query<{ id: string }>(
    `INSERT INTO sales (session_id, sold_by, subtotal, payment_method, receipt_number)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id`,
    [parsed.data.sessionId ?? null, req.user!.id, subtotal, parsed.data.paymentMethod, makeReceiptNumber()]
  );

  for (const item of lineItems) {
    await query(
      `INSERT INTO sale_items (sale_id, item_type, reference_id, label, quantity, unit_price, total_price)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [sale.rows[0].id, item.itemType, item.referenceId, item.label, item.quantity, item.unitPrice, item.totalPrice]
    );
    if (item.itemType === "product") {
      await query("UPDATE products SET stock_quantity = stock_quantity - $2 WHERE id = $1", [item.referenceId, item.quantity]);
    }
  }

  if (parsed.data.sessionId) {
    await query("UPDATE sessions SET is_paid = true WHERE id = $1", [parsed.data.sessionId]);
  }

  await logActivity(req.user!.id, "pos.checkout", "sale", sale.rows[0].id, { subtotal, items: lineItems.length });
  broadcast("state:update");
  res.status(201).json({ id: sale.rows[0].id, subtotal });
});
