import mongoose from "mongoose";
import connectDB from "../../config/database";

// Mock only the connect function while preserving the rest of mongoose
jest.mock("mongoose", () => {
  const actualMongoose = jest.requireActual("mongoose");
  return {
    ...actualMongoose,
    connect: jest.fn(),
  };
});

describe("connectDB", () => {
  // Safe TypeScript casting for the mocked function
  const mockedConnect = jest.mocked(mongoose.connect);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("should connect to MongoDB using the configured URI", async () => {
    process.env.MONGODB_URI = "mongodb://localhost:27017/AiMediaPlatform";

    // Mongoose connect returns a promise resolving to mongoose itself
    mockedConnect.mockResolvedValueOnce(mongoose);

    await connectDB();

    expect(mockedConnect).toHaveBeenCalledWith(
      "mongodb://localhost:27017/AiMediaPlatform",
    );
  });

  it("should throw an error when the database connection fails", async () => {
    process.env.MONGODB_URI = "mongodb://localhost:27017/AiMediaPlatform";

    const error = new Error("Database connection failed");
    mockedConnect.mockRejectedValueOnce(error);

    await expect(connectDB()).rejects.toThrow(
      "Database connection failed",
    );
  });

  it("should throw an error when MONGODB_URI is not set", async () => {
    delete process.env.MONGODB_URI;

    await expect(connectDB()).rejects.toThrow(
      "MONGODB_URI is not set in the environment"
    );
  });
});