import "dotenv/config";
import app from "./app.js";
import connectToDatabase from "./config/database.js";

const port = Number(process.env.PORT) || 3000;

async function startServer(): Promise<void> {
  try {
    await connectToDatabase();
  } catch (error) {
    console.error("Server startup failed: unable to connect to MongoDB.", error);
    process.exit(1);
  }

  app.listen(port, () => {
    console.log(`AI Media API listens on the port ${port}`);
  });
}

void startServer();