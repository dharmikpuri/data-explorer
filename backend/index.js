import "dotenv/config";
import express from "express";
import cors from "cors";

import { db } from "./src/config/clickhouse.js";
import { errorHandler, notFound } from "./src/middleware/errorHandler.js";
import apiRoutes from "./src/routes/apiRoutes.js";

const app = express();

app.use(cors({ origin: (process.env.CORS_ORIGINS || "http://localhost:5173").split(",") }));
app.use(express.json({ limit: "10kb" }));

app.get("/health", async (req, res) => {
  const { success } = await db.ping();

  res.status(success ? 200 : 503).json({ success, db: success ? "connected" : "disconnected" });
});

app.use("/api", apiRoutes);

app.use(notFound);
app.use(errorHandler);

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
