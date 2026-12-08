import { Router } from "express";
import { requireRole } from "../../shared/auth";
import { apply, list, mine, review } from "./handlers";

// /api/v1/officers — applying to be an inspection officer, and staff review of applications.
const router = Router();
const staff = requireRole("ADMIN");

router.post("/applications", apply);
router.get("/applications/mine", mine);
router.get("/applications", staff, list);
router.patch("/applications/:id", staff, review);

export default router;
