import sendEmail from "./sendEmail.js";

/**
 * Sends an email without making the request wait for it. An order, a status
 * change or a return has already been saved by the time this is called, so a
 * slow or failing mail service must not delay or fail the response: the error
 * is logged and nothing else happens.
 */
export const sendEmailInBackground = (to, subject, html, label = "Email") => {
  Promise.resolve()
    .then(() => sendEmail(to, subject, html))
    .catch((error) => console.error(`${label} failed:`, error?.message || error));
};
