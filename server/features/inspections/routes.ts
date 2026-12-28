import { Router } from "express";
import { requireRole } from "../../shared/auth";
import { assign, cancel, getOne, listMine, officersFor, request, staffList } from "./handlers";
import { addPhoto, checkIn, complete, confirm, decline, noShow, photoUpload, removePhoto } from "./visit";

// /api/v1/inspections — renters request, staff assign, officers visit and report.
const router = Router();
const staff = requireRole("ADMIN");
const officer = requireRole("OFFICER");

router.post("/", request);
router.get("/", listMine);
router.get("/staff", staff, staffList);
router.get("/:id", getOne);
router.post("/:id/cancel", cancel);
router.get("/:id/officers", staff, officersFor);
router.patch("/:id/assign", staff, assign);
router.post("/:id/confirm", officer, confirm);
router.post("/:id/decline", officer, decline);
router.post("/:id/check-in", officer, checkIn);
router.post("/:id/photos/upload", officer, photoUpload);
router.post("/:id/photos", officer, addPhoto);
router.delete("/:id/photos/:fileId", officer, removePhoto);
router.post("/:id/complete", officer, complete);
router.post("/:id/no-show", officer, noShow);

export default router;
