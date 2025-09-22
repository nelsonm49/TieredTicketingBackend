import "dotenv/config";
import express from "express";
import cors from "cors";


import healthRoute from "./src/routes/health.js";
import ticketsRoute from "./src/routes/tickets.js";
import usersRoute from "./src/routes/users.js";

// --- FIFO Queue Middleware ---
const requestQueue = [];
let processing = false;

function fifoQueueMiddleware(req, res, next) {
  // Only queue mutating requests (POST, PUT, PATCH, DELETE)
  if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) {
    requestQueue.push({ req, res, next });
    processQueue();
  } else {
    next();
  }
}

async function processQueue() {
  if (processing || requestQueue.length === 0) return;
  processing = true;
  const { req, res, next } = requestQueue.shift();
  // Patch res.end to know when the response is finished
  const origEnd = res.end;
  res.end = function (...args) {
    origEnd.apply(res, args);
    processing = false;
    setImmediate(processQueue);
  };
  next();
}

const app = express();
app.use(cors());

app.use(express.json());
app.use(fifoQueueMiddleware);


app.use("/health", healthRoute);
app.use("/tickets", ticketsRoute);
app.use("/users", usersRoute);

const PORT = process.env.PORT || 80;
app.listen(PORT, () => {
  console.log(`API listening on :${PORT}`);
});
