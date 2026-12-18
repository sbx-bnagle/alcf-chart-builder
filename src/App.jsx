import { useRef, useState } from "react";
import { config } from "./config.js";
import { useBuilderStore } from "./state/store.js";
import Builder from "./components/Builder.jsx";
import DesignSystem from "./components/DesignSystem.jsx";
import Help from "./components/Help.jsx";
import { useSmoothScroll } from "./components/useSmoothScroll.js";
import { Button, Field } from "./components/ui.jsx";

const AUTH_KEY = "alcf-viz-builder:auth";

function Login({ onSignIn }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const submit = (e) => {
    e.preventDefault();
    if (username === config.demoLogin.username && password === config.demoLogin.password) onSignIn(username);
    else setError("That username and password don't match.");
  };
  return (
    <main className="login">
      <form className="login__card" onSubmit={submit}>
        <p className="eyebrow">ALCF</p>
        <h1 className="login__title">Chart Builder</h1>
        <p className="login__lede">Build or request charts and dashboards for alcf.anl.gov, preview them on the site, and send them to the web team.</p>
        <Field label="Username">{(id) => <input id={id} className="input" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} />}</Field>
        <Field label="Password">{(id) => <input id={id} className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />}</Field>
        {error ? <p className="form-error" role="alert">{error}</p> : null}
        <Button type="submit" variant="primary">Sign in</Button>
        <p className="login__note">Placeholder sign-in for the prototype. Argonne single sign-on will replace it.</p>
      </form>
    </main>
  );
}

const TABS = [
  { id: "builder", label: "Builder" },
  { id: "design", label: "Design system" },
  { id: "help", label: "Help" },
];

export default function App() {
  const [user, setUser] = useState(() => sessionStorage.getItem(AUTH_KEY));
  const [tab, setTab] = useState("builder");
  const mainRef = useRef(null);
  // The builder has its own scroll area (and smooth scrolling); the reference pages scroll here.
  useSmoothScroll(mainRef, tab === "builder" ? null : tab);
  const store = useBuilderStore();

  if (!user) return <Login onSignIn={(u) => { sessionStorage.setItem(AUTH_KEY, u); setUser(u); }} />;

  return (
    <div className="app">
      <header className="topbar">
        <button type="button" className="topbar__brand" onClick={() => setTab("builder")}>{config.appName}</button>
        <nav className="topbar__tabs" aria-label="Main">
          {TABS.map((t) => (
            <button key={t.id} type="button" className={`topbar__tab${tab === t.id ? " is-active" : ""}`} aria-current={tab === t.id ? "page" : undefined} onClick={() => setTab(t.id)}>{t.label}</button>
          ))}
        </nav>
        <div className="topbar__user">
          <span>Signed in as <strong>{user}</strong></span>
          <button type="button" className="topbar__link" onClick={() => { sessionStorage.removeItem(AUTH_KEY); setUser(null); }}>Sign out</button>
        </div>
      </header>
      {store.storageError ? <p className="banner banner--warning" role="status">{store.storageError}</p> : null}
      <main className="app__main" ref={mainRef}>
        {tab === "builder" ? <Builder store={store} user={user} /> : null}
        {tab === "design" ? <DesignSystem /> : null}
        {tab === "help" ? <Help /> : null}
      </main>
    </div>
  );
}
