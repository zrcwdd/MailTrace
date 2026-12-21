import { Router } from "express";
import { runDiagnosis } from "../reasoningAgent.js";

const router = Router();

router.post("/diagnose", async (req, res) => {
  const { symptom, domain } = req.body as {
    symptom?: string;
    domain?: string;
  };

  if (!symptom || !domain) {
    res.status(400).json({ error: "symptom and domain are required" });
    return;
  }

  try {
    const trace = await runDiagnosis(symptom, domain);
    res.json({ trace });
  } catch (err) {
    const e = err as Error;
    req.log.error({ err }, "Diagnosis failed");
    res.status(500).json({ error: "Diagnosis failed", details: e.message });
  }
});

export default router;
