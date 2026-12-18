// Site-wide settings for the builder. Edit before deploying.
export const config = {
  appName: "ALCF Chart Builder",

  // Who receives approved requests. Requesters can edit these and add more recipients in the
  // submit dialog (their edits are kept in this browser only). Public: this file ships in the page.
  contacts: [
    { role: "Sandbox Studio developer", name: "Aaron Grant", email: "aaron@sandbox.net" },
    { role: "ALCF communications lead", name: "Beth Cerny", email: "bcerny@anl.gov" },
  ],
  maxRecipients: 8,
  subjectPrefix: "[ALCF chart request]",

  // Typeface for previews. This is the Adobe Fonts kit used on alcf.anl.gov.
  // Confirm the kit's license allows this tool's domain, or replace with a kit you own.
  fontKitUrl: "https://use.typekit.net/pxo0nvo.css",

  // AI assistant (runs in the browser with the requester's own Anthropic API key).
  ai: {
    defaultModel: "claude-opus-5-5",
    models: [
      { id: "claude-opus-5-5", label: "Claude Opus 5.5 (default)" },
      { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5 (faster, lower cost)" },
      { id: "claude-haiku-5-5", label: "Claude Haiku 5.5 (fastest, lowest cost)" },
    ],
    defaultEffort: "low",
  },

  // PLACEHOLDER sign-in. Not a security control: anyone can read these in the page source.
  // Replace with Argonne single sign-on before real use.
  demoLogin: { username: "user", password: "pass" },
};
