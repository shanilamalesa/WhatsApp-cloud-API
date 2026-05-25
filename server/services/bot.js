// server/services/bot.js

//the file is the brain of project, it answer the question is it usable

//uuid-> to create unique id
const { v4: uuidv4 } = require("uuid");
//db-->save the data into database
const db = require("../db");
//functions to send WhatsApp messages back to user
const { sendText, sendInquiryList } = require("./whatsapp");

// server/services/bot.js  (add above module.exports)

// --- Validation -----------------------------------------------------------


// --- Persistence helpers --------------------------------------------------

//findOrCreateLead function-->finding existing user and create if not exist
function findOrCreateLead(waPhone, profileName) {
  //trying to find existing lead by phone
  let lead = db
    .prepare("SELECT * FROM leads WHERE wa_phone = ?")
    .get(waPhone);
  //if found, return the existing user
  if (lead) return lead;

  //if not found create unique lead id for the user
  //create unique ID
  const id = uuidv4();
  db.prepare(
    // ? — they're just empty slots waiting to be filled.
    `INSERT INTO leads (id, wa_phone, name, status)
     VALUES (?, ?, ?, 'new')`
  ).run(id, waPhone, profileName || null);

  db.prepare(
    `INSERT INTO conversations (id, lead_id, state)
     VALUES (?, ?, 'awaiting_name')`
  ).run(uuidv4(), id);

  return db.prepare("SELECT * FROM leads WHERE id = ?").get(id);
}

//get the conversation 
function getConversation(leadId) {
  return db
    .prepare("SELECT * FROM conversations WHERE lead_id = ?")
    .get(leadId);
}

//get user state
function setState(leadId, state) {
  db.prepare(
    `UPDATE conversations
     SET state = ?, last_message_at = datetime('now')
     WHERE lead_id = ?`
  ).run(state, leadId);
}

//it update any need filled dynamically
//patch-->{name: "shanila", email: shanilamalesa01@icloud.com}
function updateLead(leadId, patch) {
  const fields = Object.keys(patch);
  if (fields.length === 0) return;
  //exctracting patch fields
  const sets = fields.map((f) => `${f} = ?`).join(", ");
  const values = fields.map((f) => patch[f]);
  //run the quary
  db.prepare(
    `UPDATE leads SET ${sets}, updated_at = datetime('now') WHERE id = ?`
  ).run(...values, leadId);
}

//storing the messages
//direction-->inbound, or outbound
function logMessage(leadId, direction, body, rawPayload) {
  db.prepare(
    `INSERT INTO messages (lead_id, direction, body, raw_payload)
     VALUES (?, ?, ?, ?)`
  ).run(leadId, direction, body, JSON.stringify(rawPayload || null));
}


//email Validation
function looksLikeEmail(str) {
  return typeof str === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str);
}

//email name validation 
function looksLikeName(str) {
  //-->should be atleast 2 char
  return typeof str === "string" && str.trim().length >= 2;
}


// server/services/bot.js  (continuing)

// --- Conversation handler -------------------------------------------------

//this is the main state hundler


async function handleIncoming(message, contact) {
  const waPhone = message.from;
  const profileName = contact?.profile?.name;

  //if the user exist 
  const lead = findOrCreateLead(waPhone, profileName);

  // Pull user-visible text out of whatever message type Meta sent
  //userText- text message
  let userText = null;
  //for the list choice
  let listChoiceId = null;

  //extracting message content
  //for normal text message
  if (message.type === "text") {
    userText = message.text?.body?.trim();
  } else if (message.type === "interactive") {
    //user clicked the list option
    const i = message.interactive;
    //
    if (i?.type === "list_reply") {
      listChoiceId = i.list_reply.id;
      userText = i.list_reply.title;

    } else if (i?.type === "button_reply") {
      userText = i.button_reply.title;
    }

  } else {
    // hundling voice note, image, sticker, location...
    await sendText(
      waPhone,
      "I can only read text messages right now. Could you type your answer?"
    );
    logMessage(lead.id, "inbound", `[${message.type}]`, message);
    return;
  }

  logMessage(lead.id, "inbound", userText, message);

  // Escape hatch: restart
  if (userText && /^(restart|start over|reset)$/i.test(userText)) {
    setState(lead.id, "awaiting_name");
    //clearing the stored data 
    updateLead(lead.id, { name: null, email: null, inquiry_type: null });
    const reply = "No problem, let's start over. What's your full name?";
    await sendText(waPhone, reply);
    logMessage(lead.id, "outbound", reply);
    return;
  }

  //
  const convo = getConversation(lead.id);

  switch (convo.state) {
    //state for the name
    case "awaiting_name": {
      if (!userText || !looksLikeName(userText)) {
        const reply =
          "Hi! Welcome to Mctaba CRM. What's your full name? (at least 2 characters)";
        await sendText(waPhone, reply);
        logMessage(lead.id, "outbound", reply);
        return;
      }
      updateLead(lead.id, { name: userText });
      setState(lead.id, "awaiting_email");
      const reply = `Thanks ${userText.split(" ")[0]}! What's your email address?`;
      await sendText(waPhone, reply);
      logMessage(lead.id, "outbound", reply);
      return;
    }

    //state for email
    case "awaiting_email": {
      if (!looksLikeEmail(userText)) {
        const reply =
          "Hmm, that doesn't look like an email. Could you send it again? Example: yourname@gmail.com";
        await sendText(waPhone, reply);
        logMessage(lead.id, "outbound", reply);
        return;
      }
      updateLead(lead.id, { email: userText });
      setState(lead.id, "awaiting_inquiry_type");
      await sendInquiryList(waPhone);
      logMessage(lead.id, "outbound", "[interactive list: inquiry type]");
      return;
    }
    
    //state that hundle two things, btt0n and list
    case "awaiting_inquiry_type": {
      if (!listChoiceId && !userText) {
        await sendInquiryList(waPhone);
        return;
      }
      const inquiry = listChoiceId || userText;
      updateLead(lead.id, { inquiry_type: inquiry });
      setState(lead.id, "confirming");

      //
      const fresh = db
        .prepare("SELECT name, email, inquiry_type FROM leads WHERE id = ?")
        .get(lead.id);
      const reply =
        `Please confirm your details:\n\n` +
        `Name: ${fresh.name}\n` +
        `Email: ${fresh.email}\n` +
        `Inquiry: ${fresh.inquiry_type}\n\n` +
        `Reply "yes" to confirm or "restart" to start over.`;
      await sendText(waPhone, reply);
      logMessage(lead.id, "outbound", reply);
      return;
    }

    case "confirming": {
      if (/^y(es)?$/i.test(userText || "")) {
        setState(lead.id, "complete");
        //success message
        const reply =
          "Thanks! Your details are saved. Someone from our team will be in touch shortly. To start a new inquiry, type 'restart'.";
        await sendText(waPhone, reply);
        logMessage(lead.id, "outbound", reply);
        return;
      }
      const reply =
        "Reply 'yes' to confirm the details above, or 'restart' to start over.";
      await sendText(waPhone, reply);
      logMessage(lead.id, "outbound", reply);
      return;
    }
    //complete state
    case "complete":
    default: {
      const reply =
        "Thanks! We already have your details. A team member will be in touch. To start a new inquiry, type 'restart'.";
      await sendText(waPhone, reply);
      logMessage(lead.id, "outbound", reply);
      return;
    }
  }
}

//exporting the used functions
module.exports = {
  findOrCreateLead,
  getConversation,
  setState,
  updateLead,
  logMessage,
  handleIncoming,
};
