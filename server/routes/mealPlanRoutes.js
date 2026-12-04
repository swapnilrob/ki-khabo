import express from "express";
import {
  getMyMealPlans,
  getMealPlanById,
  createMealPlan,
  updateMealPlan,
  deleteMealPlan,
  sendReminderNow,
  runRemindersCron,
  generateMealPlan,
} from "../controllers/mealPlanController.js";
import { protect, authorize } from "../middleware/authMiddleware.js";

const router = express.Router();

// External cron trigger — authenticated by x-cron-secret, not by login,
// so it must be registered BEFORE router.use(protect).
router.get("/reminders/run", runRemindersCron);
router.post("/reminders/run", runRemindersCron);

// Every route below requires login
router.use(protect, authorize("user")); // meal plans belong to food-seekers

router.get("/my-plans", getMyMealPlans);
router.post("/", createMealPlan);
router.post("/generate", generateMealPlan); // AI weekly plan (before the /:id routes)
router.post("/:id/send-reminder", sendReminderNow);
router.get("/:id", getMealPlanById);
router.put("/:id", updateMealPlan);
router.delete("/:id", deleteMealPlan);

export default router;
