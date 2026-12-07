import { v2 as cloudinary } from "cloudinary";

export interface StoredImage {
  imageUrl: string;
  downloadUrl: string;
}

export interface ImageStorage {
  store(image: string, assetId: string): Promise<StoredImage>;
}

export class CloudinaryImageStorageError extends Error {
  constructor(
    public readonly code: "CONFIGURATION_ERROR" | "UPLOAD_FAILED",
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "CloudinaryImageStorageError";
  }
}

interface CloudinaryAsset {
  secure_url: string;
  public_id: string;
  format?: string;
}

interface CloudinaryClient {
  config(options: {
    cloud_name: string;
    api_key: string;
    api_secret: string;
    secure: true;
  }): void;
  uploader: {
    upload(
      file: string,
      options: Record<string, unknown>,
    ): Promise<CloudinaryAsset>;
  };
  url(
    publicId: string,
    options: {
      secure: true;
      resource_type: "image";
      flags: string;
      format?: string;
    },
  ): string;
}

function asDataUri(image: string): string {
  if (/^(https?:|data:)/i.test(image)) return image;
  const mimeType = image.startsWith("iVBORw0KGgo")
    ? "image/png"
    : image.startsWith("UklGR")
      ? "image/webp"
      : "image/jpeg";
  return `data:${mimeType};base64,${image}`;
}

export class CloudinaryImageStorage implements ImageStorage {
  constructor(
    private readonly environment: NodeJS.ProcessEnv = process.env,
    private readonly client: CloudinaryClient = cloudinary as unknown as CloudinaryClient,
  ) {}

  async store(image: string, assetId: string): Promise<StoredImage> {
    const cloudName = this.environment.CLOUDINARY_CLOUD_NAME?.trim();
    const apiKey = this.environment.CLOUDINARY_API_KEY?.trim();
    const apiSecret = this.environment.CLOUDINARY_API_SECRET?.trim();
    if (!cloudName || !apiKey || !apiSecret) {
      throw new CloudinaryImageStorageError(
        "CONFIGURATION_ERROR",
        "Cloudinary credentials are not configured",
      );
    }

    this.client.config({
      cloud_name: cloudName,
      api_key: apiKey,
      api_secret: apiSecret,
      secure: true,
    });

    try {
      const asset = await this.client.uploader.upload(asDataUri(image), {
        folder: "ai-media",
        public_id: assetId,
        overwrite: false,
        resource_type: "image",
        tags: ["ai-media"],
      });
      if (!asset.secure_url || !asset.public_id) {
        throw new Error("Cloudinary upload response did not include asset identifiers");
      }

      const downloadUrl = this.client.url(asset.public_id, {
        secure: true,
        resource_type: "image",
        flags: "attachment",
        ...(asset.format ? { format: asset.format } : {}),
      });
      return { imageUrl: asset.secure_url, downloadUrl };
    } catch (error) {
      throw new CloudinaryImageStorageError(
        "UPLOAD_FAILED",
        "Unable to upload generated image to Cloudinary",
        { cause: error },
      );
    }
  }
}
