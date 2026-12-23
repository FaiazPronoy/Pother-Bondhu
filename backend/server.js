import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import cors from "cors";
import "dotenv/config";
import cookieParser from "cookie-parser";

import connectDB from "./config/mongodb.js";
import authRouter from "./routes/authRoutes.js";
import userRouter from "./routes/userRoutes.js";
import uploadRouter from "./routes/uploadRoutes.js";
import productRouter from "./routes/productRoutes.js";
import volunteerRouter from "./routes/volunteerRoutes.js";
import orderRoutes from "./routes/orderRoutes.js";

import teamRouter from "./routes/teamRoutes.js";
import inviteRoutes from "./routes/inviteRoutes.js";
import adoptionRouter from "./routes/adoptionRoutes.js";
import { publicStats } from "./controllers/statsController.js";

const app = express();
const port = process.env.PORT || 4000;

// ✅ Database connect
connectDB();

// the site the API accepts cookies from; a comma separated list in production
const allowedOrigins = (process.env.CLIENT_URL || "http://localhost:5173,http://localhost:5175").split(",").map((s) => s.trim());

// ✅ Middlewares
app.disable("x-powered-by");
app.use((req, res, next) => {
  res.set({ "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Referrer-Policy": "strict-origin-when-cross-origin" });
  next();
});
// The login cookie goes along with every request, so a write has to come from
// this site. Browsers always send Origin on writes and a page cannot fake it.
app.use((req, res, next) => {
  const origin = req.get("origin");
  if (!origin || ["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  if (allowedOrigins.includes(origin) || origin.replace(/^https?:\/\//, "") === req.get("host")) return next();
  res.status(403).json({ success: false, message: "This request came from another site." });
});
// JSON only: a plain HTML form cannot send it. Photos go through multer.
app.use(express.json({ limit: "200kb" }));
app.use(cookieParser());
app.use(cors({ origin: allowedOrigins, credentials: true }));


// ✅ API Endpoints
app.use("/api/auth", authRouter);
app.use("/api/user", userRouter);
app.use("/api/upload", uploadRouter);
app.use("/api/products", productRouter);
app.use("/api/volunteers", volunteerRouter);
app.use("/api/teams", teamRouter);
app.use("/api", inviteRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/adoptions", adoptionRouter);
app.get("/api/stats", publicStats);
app.use("/api", (req, res) => res.status(404).json({ success: false, message: "Not found" }));

// on a host, the built frontend is served from here too, so the login cookie
// stays on one address
const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../frontend/dist");
if (fs.existsSync(path.join(dist, "index.html"))) {
  app.set("trust proxy", 1);
  app.use(express.static(dist, { index: false }));
  app.get("/{*path}", (req, res) => res.sendFile(path.join(dist, "index.html")));
} else {
  app.get("/", (req, res) => res.send("API Working"));
}

// ✅ Start server
app.listen(port, () => console.log(`🚀 Server started on PORT: ${port}`));
