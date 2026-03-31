import cors from "cors";
import express from "express";
import http from "node:http";
import { config } from "./config.js";
import { query } from "./db.js";
import { router } from "./router.js";
import { ensureBaseData } from "./seed.js";
import { attachWebSocket } from "./ws.js";

async function start() {
  await query("SELECT 1");
  await ensureBaseData();

  const app = express();
  app.use(cors({ origin: config.appOrigin, credentials: true }));
  app.use(express.json());
  app.use("/api", router);

  const server = http.createServer(app);
  attachWebSocket(server);

  server.listen(config.port, () => {
    console.log(`API listening on http://localhost:${config.port}`);
  });
}

start().catch((error) => {
  console.error(error);
  process.exit(1);
});
