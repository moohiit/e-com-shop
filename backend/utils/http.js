// One way for a controller to answer when something it did not expect went
// wrong. The error's own text never reaches the browser (it can name
// collections, fields or values); it goes to the log.
//   - a malformed id (Mongoose CastError) is the caller's mistake: 400
//   - a failed schema rule (ValidationError) is too: 400, with the schema's
//     own messages, which are written for people
//   - anything else: 500 with a plain message
export const serverError = (res, error, message = "Something went wrong. Please try again.") => {
  if (res.headersSent) return undefined;
  if (error?.name === "CastError") {
    return res.status(400).json({ success: false, message: "That id is not valid." });
  }
  if (error?.name === "ValidationError" && error.errors) {
    const details = Object.values(error.errors)
      .map((e) => e?.message)
      .filter(Boolean)
      .join(" ");
    return res.status(400).json({ success: false, message: details || "Some fields are not valid." });
  }
  console.error(error);
  return res.status(500).json({ success: false, message });
};
