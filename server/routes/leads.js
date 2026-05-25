// server/routes/leads.js

//this file is responsible for handling the 
const express = require("express");

const db = require("../db");

//creating a new station in our kitchen
const router = express.Router();

//creating 5 statuses
const VALID_STATUSES = [
  "new", //fresh lead
  "contacted", //has been reached out
  "qualified",
  "converted", //
  "lost", //
];

// GET /api/leads?search=&status=&page=&pageSize=
router.get("/", (req, res) => {
  //query parameters 
  const search = (req.query.search || "").trim();
  const status = (req.query.status || "").trim();
  //pagination controls- like ask for 25items per page
  //(1, parseInt(req.query.page) || 1)--> page will not fall to one
  const page = Math.max(1, parseInt(req.query.page) || 1);
  const pageSize = Math.min(100, parseInt(req.query.pageSize) || 25);
  //calculating where to starts fetching
  const offset = (page - 1) * pageSize;

  const where = []; //an array to hold the SQL condition
  const params = []; //array to hold parameters values

  if (search) {
    //filtering and pushing num, email when user is serching
    where.push("(name LIKE ? OR wa_phone LIKE ? OR email LIKE ?)");
    //wrap serach term in valid cards for portal matching
    const like = `%${search}%`;
    params.push(like, like, like);
  }
  //checking for the user status if is valid
  if (status && VALID_STATUSES.includes(status)) {
    where.push("status = ?");
    params.push(status);
  }

  //joining the condition using AND word, if no conditions retruns empty 
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";

  //getting the total of the db
  const total = db
    .prepare(`SELECT COUNT(*) AS n FROM leads ${whereSql}`)
    .get(...params).n;

    //fetching the actual lead from the page that we have prepered above
  const rows = db
    .prepare(
      `SELECT * FROM leads
       ${whereSql}
       ORDER BY created_at DESC 
       LIMIT ? OFFSET ?`
    )
    // LIMIT ? OFFSET ?`--> dealing with pagenation

    //
    .all(...params, pageSize, offset);

  //
  res.json({ total, page, pageSize, leads: rows });
});

// GET /api/leads/:id -- lead detail + full conversation
router.get("/:id", (req, res) => {
  const lead = db
    .prepare("SELECT * FROM leads WHERE id = ?")
    //
    .get(req.params.id);

  //if no lead return 404
  if (!lead) return res.status(404).json({ error: "Lead not found" });

  //fetching the message from the lead in order
  const messages = db
    .prepare(
      `SELECT id, direction, body, created_at
       FROM messages
       WHERE lead_id = ?
       ORDER BY created_at ASC`
    )
    .all(req.params.id);

  const conversation = db
    .prepare("SELECT state, last_message_at FROM conversations WHERE lead_id = ?")
    .get(req.params.id);
  //
  res.json({ ...lead, messages, conversation });
});

// PATCH /api/leads/:id -- update status, notes, assigned_to

router.patch("/:id", (req, res) => {
  //verifying if the lead exist
  const lead = db
    .prepare("SELECT id FROM leads WHERE id = ?")
    .get(req.params.id);
  if (!lead) return res.status(404).json({ error: "Lead not found" });

  const { status, notes, assigned_to } = req.body;

  //return an error messsage if the client sends invalid data
  if (status && !VALID_STATUSES.includes(status)) {
    return res.status(400).json({
      error: `status must be one of: ${VALID_STATUSES.join(", ")}`,
    });
  }

  //
  const fields = [];
  const params = [];
  //checking each field if is provided
  if (status !== undefined) {
    fields.push("status = ?");
    params.push(status);
  }
  if (notes !== undefined) {
    fields.push("notes = ?");
    params.push(notes);
  }
  if (assigned_to !== undefined) {
    fields.push("assigned_to = ?");
    params.push(assigned_to);
  }
  if (fields.length === 0) {
    return res.status(400).json({ error: "No updatable fields provided" });
  }

  //updating the timestamp
  fields.push("updated_at = datetime('now')");
  params.push(req.params.id);

  db.prepare(`UPDATE leads SET ${fields.join(", ")} WHERE id = ?`).run(
    ...params
  );
  //fetching and return the udated db thast going to send back fresh data
  const updated = db
    .prepare("SELECT * FROM leads WHERE id = ?")
    .get(req.params.id);
  res.json(updated);
});

module.exports = router;