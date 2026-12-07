import {
  CloudinaryImageStorage,
  CloudinaryImageStorageError,
} from "../../services/cloudinary-image-storage.service";

function makeClient() {
  return {
    config: jest.fn(),
    uploader: {
      upload: jest.fn().mockResolvedValue({
        secure_url: "https://res.cloudinary.com/demo/image/upload/ai-media/generation-id.jpg",
        public_id: "ai-media/generation-id",
        format: "jpg",
      }),
    },
    url: jest.fn().mockReturnValue("https://res.cloudinary.com/demo/image/upload/fl_attachment/ai-media/generation-id.jpg"),
  };
}

describe("CloudinaryImageStorage", () => {
  const environment = {
    CLOUDINARY_CLOUD_NAME: "test-cloud",
    CLOUDINARY_API_KEY: "test-key",
    CLOUDINARY_API_SECRET: "test-secret",
  } as NodeJS.ProcessEnv;

  it("uploads base64 image data to Cloudinary and returns display and attachment URLs", async () => {
    const client = makeClient();
    const storage = new CloudinaryImageStorage(environment, client as never);

    await expect(storage.store("/9j/4AAQSkZJRg==", "generation-id")).resolves.toEqual({
      imageUrl: "https://res.cloudinary.com/demo/image/upload/ai-media/generation-id.jpg",
      downloadUrl: "https://res.cloudinary.com/demo/image/upload/fl_attachment/ai-media/generation-id.jpg",
    });

    expect(client.config).toHaveBeenCalledWith({
      cloud_name: "test-cloud",
      api_key: "test-key",
      api_secret: "test-secret",
      secure: true,
    });
    expect(client.uploader.upload).toHaveBeenCalledWith(
      "data:image/jpeg;base64,/9j/4AAQSkZJRg==",
      expect.objectContaining({ folder: "ai-media", public_id: "generation-id", resource_type: "image" }),
    );
    expect(client.url).toHaveBeenCalledWith("ai-media/generation-id", expect.objectContaining({ flags: "attachment" }));
  });

  it("uploads remote provider image URLs without downloading them locally", async () => {
    const client = makeClient();
    const storage = new CloudinaryImageStorage(environment, client as never);

    await storage.store("https://provider.example/image.png", "generation-id");

    expect(client.uploader.upload).toHaveBeenCalledWith(
      "https://provider.example/image.png",
      expect.any(Object),
    );
  });

  it("fails clearly when Cloudinary credentials are missing", async () => {
    const client = makeClient();
    const storage = new CloudinaryImageStorage({} as NodeJS.ProcessEnv, client as never);

    await expect(storage.store("aW1hZ2U=", "generation-id")).rejects.toMatchObject({
      name: "CloudinaryImageStorageError",
      code: "CONFIGURATION_ERROR",
    });
    expect(client.uploader.upload).not.toHaveBeenCalled();
  });

  it("wraps upload errors without exposing the provider cause in its message", async () => {
    const client = makeClient();
    client.uploader.upload.mockRejectedValue(new Error("secret account detail"));
    const storage = new CloudinaryImageStorage(environment, client as never);

    let thrown: unknown;
    try {
      await storage.store("aW1hZ2U=", "generation-id");
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(CloudinaryImageStorageError);
    expect(thrown).toMatchObject({ code: "UPLOAD_FAILED" });
    expect((thrown as Error).message).not.toContain("secret account detail");
  });
});
