import express, { type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";

const app: Express = express();
const frontendOriginInput = process.env["FRONTEND_ORIGIN"]?.trim();

if (process.env.NODE_ENV === "production" && !frontendOriginInput) {
  throw new Error(
    "FRONTEND_ORIGIN is required in production and must be the public Vercel origin.",
  );
}

let frontendOrigin: string | undefined;

if (frontendOriginInput) {
  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(frontendOriginInput);
  } catch {
    throw new Error("FRONTEND_ORIGIN must be a valid absolute URL.");
  }

  if (
    !["http:", "https:"].includes(parsedOrigin.protocol) ||
    parsedOrigin.origin !== frontendOriginInput.replace(/\/+$/, "")
  ) {
    throw new Error(
      "FRONTEND_ORIGIN must contain only an HTTP(S) origin, without a path, query, or fragment.",
    );
  }

  frontendOrigin = parsedOrigin.origin;
}

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(
  cors({
    // Local development keeps the existing permissive behavior. Production
    // accepts browser requests only from the configured Vercel origin.
    origin(origin, callback) {
      if (
        process.env.NODE_ENV !== "production" ||
        !origin ||
        origin === frontendOrigin
      ) {
        callback(null, true);
        return;
      }

      callback(null, false);
    },
  }),
);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use("/api", router);

export default app;
