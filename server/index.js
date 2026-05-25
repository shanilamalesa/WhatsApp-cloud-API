// server/index.js

require("dotenv").config(); //set the >env so that can be accessed
//the middlewares
const express = require("express");
const cors = require("cors");

//webhook routes module
const webhookRoutes = require("./routes/webhook");
const leadRoutes = require("./routes/leads");
const statsRoutes = require("./routes/stats");
//start the actual server
const app = express();

// Middleware -- same as Week 10
app.use(cors());
// IMPORTANT: we need the raw request body later (Day 2) to verify Meta's
// HMAC signature. express.json's `verify` callback runs before parsing
// and lets us stash the raw bytes on req.rawBody.

//passing json express body -->express.json
app.use(
  express.json({
    verify: (req, _res, buf) => {
    //raw.body--> 
      req.rawBody = buf.toString("utf8");
    },
  })
);

//Route regestartion (31-39)
app.use("/webhook", webhookRoutes);   
app.use("/api/leads", leadRoutes);    
app.use("/api/stats", statsRoutes);


// Placeholder routes for Days 3-4
// app.use("/api/leads", (_req, res) =>
//   res.status(501).json({ error: "Coming on Day 3" })
// ); 
// app.use("/api/stats", (_req, res) =>
//   res.status(501).json({ error: "Coming on Day 3" })
// );

//health route for checking if the server is alive
app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

//Worlwide error hundler
app.use((err, _req, res, _next) => {
  console.error("Unhandled error:", err);
  res.status(500).json({ error: "Internal server error" });
});

//starting up the server from port environment variables
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});