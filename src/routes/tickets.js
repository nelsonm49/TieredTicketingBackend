import { Router } from "express";
import { listTickets, getTicket } from "../services/tickets.js";

const router = Router();

router.get("/", async (req, res) => {
  try {
    const items = await listTickets();
    res.json({ items });
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.get("/:ticketId", async (req, res) => {
  try {
    const item = await getTicket(req.params.ticketId);
    if (!item) return res.status(404).json({ error: "NOT_FOUND" });
    res.json(item);
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

export default router;