import "dotenv/config";
import mongoose from "mongoose";
import connectToDatabase from "../../../config/database.js";
import { seedModelRegistry } from "./models.seed.js";

async function run(): Promise<void> {
  try {
    await connectToDatabase();
    const summary = await seedModelRegistry();
    console.log("Model registry seed completed", summary);
  } catch (error) {
    console.error("Model registry seed failed", error);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

void run();
