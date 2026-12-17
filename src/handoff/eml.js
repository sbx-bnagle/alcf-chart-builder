// Builds an unsent email (.eml, RFC 5322 + MIME) with attachments. Outlook opens files
// marked X-Unsent as a new draft ready to send; other mail apps open it as a message that
// can be forwarded or re-sent. Nothing is sent from this tool.
const enc = new TextEncoder();

function base64(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/.{1,76}/g, "$&\r\n").trimEnd();
}

const needsEncoding = (s) => /[^\x20-\x7e]/.test(s);
// RFC 2047 encoded-word for non-ASCII header text.
// Each encoded word stays under the 75-character limit by encoding at most 45 bytes,
// split on character boundaries; words are joined with folding whitespace.
function headerText(s) {
  if (!needsEncoding(s)) return s;
  const words = [];
  let chunk = [];
  let size = 0;
  for (const ch of s) {
    const bytes = enc.encode(ch);
    if (size + bytes.length > 45) { words.push(chunk); chunk = []; size = 0; }
    chunk.push(...bytes);
    size += bytes.length;
  }
  if (chunk.length) words.push(chunk);
  return words.map((b) => `=?UTF-8?B?${btoa(String.fromCharCode(...b))}?=`).join("\r\n ");
}
const cleanHeader = (s) => String(s ?? "").replace(/[\r\n]+/g, " ").trim();
const address = ({ name, email }) => (name ? `${headerText(cleanHeader(name).replace(/"/g, ""))} <${cleanHeader(email)}>` : `<${cleanHeader(email)}>`).replace("<>", "");

export function isEmail(s) {
  return /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]+$/.test(String(s || "").trim());
}

// files: [{ name, content: string | Uint8Array, type }]
export function buildEml({ from, to = [], cc = [], subject, text, files = [] }) {
  const boundary = `----alcf-viz-${Math.random().toString(36).slice(2)}`;
  const headers = [
    from?.email ? `From: ${address(from)}` : null,
    to.length ? `To: ${to.map(address).join(", ")}` : null,
    cc.length ? `Cc: ${cc.map(address).join(", ")}` : null,
    `Subject: ${headerText(cleanHeader(subject))}`,
    `Date: ${new Date().toUTCString().replace("GMT", "+0000")}`,
    "X-Unsent: 1",
    "MIME-Version: 1.0",
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
  ].filter(Boolean);

  const parts = [
    [
      `--${boundary}`,
      "Content-Type: text/plain; charset=UTF-8",
      "Content-Transfer-Encoding: base64",
      "",
      base64(enc.encode(text.replace(/\r?\n/g, "\r\n"))),
    ].join("\r\n"),
    ...files.map((f) => [
      `--${boundary}`,
      `Content-Type: ${f.type || "application/octet-stream"}; name="${f.name}"`,
      `Content-Disposition: attachment; filename="${f.name}"`,
      "Content-Transfer-Encoding: base64",
      "",
      base64(f.content instanceof Uint8Array ? f.content : enc.encode(String(f.content))),
    ].join("\r\n")),
  ];
  return `${headers.join("\r\n")}\r\n\r\n${parts.join("\r\n")}\r\n--${boundary}--\r\n`;
}

export function mailtoLink({ to = [], cc = [], subject, body }) {
  const q = new URLSearchParams();
  if (cc.length) q.set("cc", cc.map((c) => c.email).join(","));
  q.set("subject", subject);
  q.set("body", body);
  return `mailto:${to.map((t) => encodeURIComponent(t.email)).join(",")}?${q.toString().replace(/\+/g, "%20")}`;
}
