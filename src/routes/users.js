import { Router } from "express";
import { z } from "zod";
import { addToCart, fetchUser, fetchCart, removeFromCart, payCart, clearCart } from "../services/users.js";

const router = Router();

const AddToCartSchema = z.object({
    ticketId: z.string(),
    amount: z.number().nonnegative(),
    event_name: z.string()
});

const RemoveFromCartSchema = z.object({
    cart_ticket_id: z.string()
});

router.get("/", async (req, res) => {
    try {
        const userId = req.headers["x-user-id"];
        if (!userId) {
            return res.status(400).json({ error: "Missing userId" });
        }
        const user = await fetchUser(userId);
        res.json(user);
    } catch (e) {
        res.status(400).json({ error: String(e) });
    }
});

router.get("/fetchCart", async (req, res) => {
    try {
        const userId = req.headers["x-user-id"];
        if (!userId) {
            return res.status(400).json({ error: "Missing userId" });
        }
        const cart = await fetchCart(userId);
        res.json(cart);
    } catch (e) {
        res.status(400).json({ error: String(e) });
    }
});

router.post("/addToCart", async (req, res) => {
    try {
        const userId = req.headers["x-user-id"];
        if (!userId) {
            return res.status(400).json({ error: "Missing userId" });
        }
        const parsed = AddToCartSchema.safeParse(req.body);
        if (!parsed.success) {
            return res.status(400).json({ error: z.treeifyError ? z.treeifyError(parsed.error) : parsed.error });
        }
        const { ticketId, amount, event_name } = parsed.data;
        const result = await addToCart(userId, ticketId, amount, event_name);
        res.json(result);
    } catch (e) {
        res.status(400).json({ error: String(e) });
    }
});

router.post("/removeFromCart", async (req, res) => {
    try {
        const userId = req.headers["x-user-id"];
        if (!userId) {
            return res.status(400).json({ error: "Missing userId" });
        }
        const parsed = RemoveFromCartSchema.safeParse(req.body);
        if (!parsed.success) {
            return res.status(400).json({ error: z.treeifyError ? z.treeifyError(parsed.error) : parsed.error });
        }
        const { cart_ticket_id } = parsed.data;
        const result = await removeFromCart(userId, cart_ticket_id);
        res.json(result);
    } catch (e) {
        res.status(400).json({ error: String(e) });
    }
});

router.post("/payCart", async (req, res) => {
    try {
        const userId = req.headers["x-user-id"];
        if (!userId) {
            return res.status(400).json({ error: "Missing userId" });
        }
        const result = await payCart(userId);
        res.json(result);
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

router.post("/clearCart", async (req, res) => {
    try {
        const userId = req.headers["x-user-id"];
        if (!userId) {
            return res.status(400).json({ error: "Missing userId" });
        }
        const result = await clearCart(userId);
        res.json(result);
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

export default router;
