# AI Media Platform

A self-hosted image-generation API with a small developer playground. The backend and frontend are independent applications.

## Backend

From the repository root, configure MongoDB and provider credentials in `.env`, then start the API:

```sh
npm install
npm run dev
```

The backend listens on port `3000` by default. Configure your Cloudinary account in the backend `.env` (`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET`) to store generated images. Seed the model registry if it has not been populated:

```sh
npm run seed
```

The API allows the frontend origin `http://localhost:5173` by default. Set `FRONTEND_ORIGINS` in the backend `.env` to a comma-separated list of browser origins when hosting them separately.

## Frontend

In a second terminal:

```sh
cd frontend
npm install
Copy-Item .env.example .env
npm run dev
```

Set `VITE_API_BASE_URL` in `frontend/.env` to the backend API base, for example `http://localhost:3000/api/v1`. Open the Vite URL shown in the terminal, usually `http://localhost:5173`.

The frontend discovers models and configured providers from `GET /api/v1/models` and `GET /api/v1/models/:slug`, submits generation requests to `POST /api/v1/generations`, and lists the instance's latest creations with `GET /api/v1/generations`. Images are stored in Cloudinary and their URLs in MongoDB. Each self-hosted instance uses its own provider and Cloudinary credentials; no account system is required. Provider and Cloudinary credentials stay in the backend environment.

Build the frontend with `npm run build` from `frontend/`.
