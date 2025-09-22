import { Router } from "express";
const router = Router();

router.get("/", (req, res) => {
  res.json({ ok: true, service: "tiered-ticketing-backend" });
});

export default router;
