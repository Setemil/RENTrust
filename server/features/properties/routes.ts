import { Router } from "express";
import { requireRole } from "../../shared/auth";
import { addDocument, qrCode, setLocation, addPhoto, create, documentUpload, getOne, listMine, makeCover, photoUpload, removeDocument, removePhoto, setAvailability, submit, update, updateTerms } from "./handlers";

// /api/v1/properties — landlords and agents managing their own properties.
const router = Router();
router.use(requireRole("LANDLORD", "AGENT"));

router.get("/", listMine);
router.post("/", create);
router.get("/:id", getOne);
router.patch("/:id", update);
router.put("/:id/terms", updateTerms);
router.post("/:id/submit", submit);
router.put("/:id/location", setLocation);
router.get("/:id/qr", qrCode);
router.post("/:id/availability", setAvailability);
router.post("/:id/photos/upload", photoUpload);
router.post("/:id/photos", addPhoto);
router.post("/:id/photos/:photoId/cover", makeCover);
router.delete("/:id/photos/:photoId", removePhoto);
router.post("/:id/documents/upload", documentUpload);
router.post("/:id/documents", addDocument);
router.delete("/:id/documents/:fileId", removeDocument);

export default router;
