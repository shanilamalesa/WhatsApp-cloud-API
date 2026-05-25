//this file it only sends messages 

// server/services/whatsapp.js

//an expression middleware
const axios = require("axios");
//Base URL for whatsapp cloud meta API
const GRAPH = "https://graph.facebook.com/v20.0";


//This is like ID card when calling meta
//adding and ID to every token
function authHeaders() {
  return {
    Authorization: `Bearer ${process.env.META_ACCESS_TOKEN}`,
    "Content-Type": "application/json",
  };
}

//
async function sendText(to, body) {
  //process.env-->we are trying to access the META_PHONE_NUMBER_ID from the .env file
  const url = `${GRAPH}/${process.env.META_PHONE_NUMBER_ID}/messages`;
  try {
    await axios.post(
      //the request body
      url,
      {
        messaging_product: "whatsapp",
        //recepient phone number
        to,
        //actial text
        type: "text",
        text: { body },
      },
      { headers: authHeaders() }
    );
  } catch (err) {
    console.error("sendText failed:", err.response?.data || err.message);
    throw err;
  }
}
//function for sending a simple text message and inquary
async function sendInquiryList(to) {
  const url = `${GRAPH}/${process.env.META_PHONE_NUMBER_ID}/messages`;
  try {
    await axios.post(
      url,
      {
        messaging_product: "whatsapp",
        to,
        type: "interactive",
        interactive: {
          type: "list",
          body: { text: "What are you interested in?" },
          action: {
            //clickable button
            button: "Choose one",
            sections: [
              {
                title: "Inquiry type",
                //id, what the bucken is going to receive
                //title what the user is going to see
                rows: [
                  { id: "viewing", title: "Property viewing" },
                  { id: "test_drive", title: "Car test drive" },
                  { id: "quote", title: "Request a quote" },
                  { id: "billing", title: "M-Pesa / billing" },
                  { id: "other", title: "Something else" },
                ],
              },
            ],
          },
        },
      },
      { headers: authHeaders() }
    );
  } catch (err) {
    console.error("sendInquiryList failed:", err.response?.data || err.message);
    throw err;
  }
}

module.exports = { sendText, sendInquiryList };