// Approve & send: checks the design rules, collects the request details, and produces an
// email draft with the package attached. Nothing is stored on a server.
import { useMemo, useState } from "react";
import { config } from "../config.js";
import { buildPackage, slug } from "../handoff/package.js";
import { buildEml, isEmail, mailtoLink } from "../handoff/eml.js";
import { zip } from "../handoff/zip.js";
import { Button, Field, Icon, IconButton, IssueList, Modal, download } from "./ui.jsx";

const EXTRA_ROLE = "Other recipient";
// The configured contacts, each as this browser last edited it (an entry saved with no address
// takes the configured one), then any recipients the requester added.
function startingContacts(saved = []) {
  const preset = config.contacts.map((c) => {
    const mine = saved.find((s) => s.role === c.role && s.email);
    return mine ? { ...c, name: mine.name, email: mine.email } : { ...c };
  });
  const extra = saved.filter((s) => s.extra && s.email).map((s) => ({ role: EXTRA_ROLE, name: s.name || "", email: s.email, extra: true }));
  return [...preset, ...extra].slice(0, config.maxRecipients);
}

export default function SubmitDialog({ dashboard, validation, user, prefs, setPref, onSubmitted, onClose }) {
  const [contacts, setContacts] = useState(() => startingContacts(prefs.contacts));
  const [requester, setRequester] = useState(() => prefs.requester || { name: "", email: "" });
  const [message, setMessage] = useState("");
  const [pageUrl, setPageUrl] = useState("");
  const [publishBy, setPublishBy] = useState("");
  const [cleared, setCleared] = useState(false);
  const [done, setDone] = useState(null);

  const errors = useMemo(() => [
    ...validation.issues.filter((i) => i.level === "error"),
    ...validation.results.flatMap((r) => r.issues.filter((i) => i.level === "error").map((i) => ({ ...i, message: `${dashboard.panels.find((p) => p.id === r.id)?.title || "Panel"}: ${i.message}` }))),
  ], [validation, dashboard]);
  const warnings = validation.results.flatMap((r) => r.issues.filter((i) => i.level === "warning").map((i) => ({ ...i, message: `${dashboard.panels.find((p) => p.id === r.id)?.title || "Panel"}: ${i.message}` })));
  const recipients = contacts.filter((c) => isEmail(c.email));
  const badEmails = contacts.filter((c) => c.email && !isEmail(c.email));
  const canSend = !errors.length && recipients.length > 0 && !badEmails.length && cleared && message.trim().length > 0;

  const remember = () => { setPref("contacts", contacts); setPref("requester", requester); };
  const meta = () => ({ requester: { name: requester.name || user, email: requester.email }, message, pageUrl, publishBy });
  const subject = `${config.subjectPrefix} ${dashboard.title}`;
  const base = slug(dashboard.title);

  const makeEmail = () => {
    remember();
    const { readme, files } = buildPackage(dashboard, meta());
    const eml = buildEml({
      from: isEmail(requester.email) ? { name: requester.name, email: requester.email } : null,
      to: recipients,
      subject,
      text: `${readme}\n`,
      files: files.map((f) => ({ ...f, name: f.name.replace("/", "-") })),
    });
    download(`${base}-request.eml`, eml, "message/rfc822");
    onSubmitted();
    setDone("eml");
  };
  const makeZip = () => {
    remember();
    const { files } = buildPackage(dashboard, meta());
    download(`${base}-request.zip`, new Blob([zip(files.map((f) => ({ name: `${base}/${f.name}`, content: f.content })))], { type: "application/zip" }));
    return files;
  };
  const openMailto = () => {
    makeZip();
    const body = `${message.trim()}\n\nRequest: ${dashboard.title}\n${pageUrl ? `Page: ${pageUrl}\n` : ""}${publishBy ? `Publish by: ${publishBy}\n` : ""}\nThe request package (${base}-request.zip) is attached: widget.json, preview.html, data files and a README with placement and refresh details.\n\n${requester.name || user}`;
    window.location.href = mailtoLink({ to: recipients, subject, body });
    onSubmitted();
    setDone("mailto");
  };

  const setContact = (i, k, v) => setContacts((cs) => cs.map((c, n) => (n === i ? { ...c, [k]: v } : c)));
  const addContact = () => setContacts((cs) => [...cs, { role: EXTRA_ROLE, name: "", email: "", extra: true }]);
  const removeContact = (i) => setContacts((cs) => cs.filter((_, n) => n !== i));

  return (
    <Modal title="Approve and send to the web team" onClose={onClose} size="lg"
      footer={done ? <Button variant="primary" onClick={onClose}>Close</Button> : (
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button icon="download" onClick={() => { makeZip(); }} disabled={!!errors.length}>Download package only</Button>
          <Button icon="mail" onClick={openMailto} disabled={!canSend} title="Opens your mail app; attach the downloaded zip yourself">Open mail app</Button>
          <Button icon="mail" variant="primary" onClick={makeEmail} disabled={!canSend}>Create email with attachments</Button>
        </>
      )}>
      {done ? (
        <div className="done">
          <p className="done__title"><Icon name="check" size={20} /> {done === "eml" ? "Email draft downloaded." : "Mail app opened and package downloaded."}</p>
          {done === "eml" ? (
            <ol>
              <li>Open <strong>{base}-request.eml</strong> from your downloads. Outlook opens it as a new draft; in Apple Mail use Message › Send Again; in Thunderbird use Edit as New.</li>
              <li>Check the recipients and message, then send.</li>
            </ol>
          ) : (
            <ol>
              <li>Attach <strong>{base}-request.zip</strong> from your downloads to the new message.</li>
              <li>Check the recipients and message, then send.</li>
            </ol>
          )}
          <p className="muted">This draft is marked Submitted in your browser. Further edits mark it as edited, so you know to send an update.</p>
        </div>
      ) : (
        <div className="submit">
          <section>
            <h3 className="submit__h">1. Design check</h3>
            {errors.length ? <IssueList issues={errors} /> : <p className="issues issues--ok"><Icon name="check" /> Every panel follows the ALCF design system{warnings.length ? `; ${warnings.length} note(s) will be included for review` : ""}.</p>}
            {warnings.length && !errors.length ? <details><summary>Review notes</summary><IssueList issues={warnings} /></details> : null}
          </section>
          <section>
            <h3 className="submit__h">2. Recipients</h3>
            {contacts.map((c, i) => {
              const who = c.extra ? `${EXTRA_ROLE} ${i + 1 - config.contacts.length}` : c.role;
              return (
                <div key={i} className="contact-row">
                  <p className="contact-row__role">{c.role}</p>
                  <input aria-label={`${who} name`} className="input" placeholder="Name" value={c.name} onChange={(e) => setContact(i, "name", e.target.value)} />
                  <input aria-label={`${who} email`} className={`input${c.email && !isEmail(c.email) ? " input--error" : ""}`} type="email" placeholder="email@anl.gov" value={c.email} onChange={(e) => setContact(i, "email", e.target.value)} />
                  {c.extra ? <IconButton icon="close" label={`Remove ${who}`} onClick={() => removeContact(i)} /> : <span aria-hidden="true" />}
                </div>
              );
            })}
            {contacts.length < config.maxRecipients ? <Button icon="plus" onClick={addContact}>Add recipient</Button> : null}
            {!recipients.length ? <p className="muted">Add at least one email address. Addresses are remembered in this browser.</p> : null}
          </section>
          <section>
            <h3 className="submit__h">3. Request</h3>
            <div className="grid-2">
              <Field label="Your name">{(id) => <input id={id} className="input" value={requester.name} onChange={(e) => setRequester({ ...requester, name: e.target.value })} />}</Field>
              <Field label="Your email (optional)">{(id) => <input id={id} className="input" type="email" value={requester.email} onChange={(e) => setRequester({ ...requester, email: e.target.value })} />}</Field>
              <Field label="Page it belongs on (optional)">{(id) => <input id={id} className="input" value={pageUrl} onChange={(e) => setPageUrl(e.target.value)} placeholder="https://www.alcf.anl.gov/… or a new page" />}</Field>
              <Field label="Publish by (optional)">{(id) => <input id={id} className="input" type="date" value={publishBy} onChange={(e) => setPublishBy(e.target.value)} />}</Field>
            </div>
            <Field label="Message to the web team (required)" hint="Where it goes on the page, what it replaces, who to ask about the data, deadlines.">{(id) => <textarea id={id} className="input" rows={4} value={message} onChange={(e) => setMessage(e.target.value)} />}</Field>
            <label className="check"><input type="checkbox" checked={cleared} onChange={(e) => setCleared(e.target.checked)} /> The numbers are cleared for public release, or the communications lead will confirm before publishing.</label>
          </section>
          <p className="muted">Attachments: README.md, widget.json, preview.html and one CSV per dataset. Nothing is uploaded or stored on a server; the email is created on this computer.</p>
        </div>
      )}
    </Modal>
  );
}
