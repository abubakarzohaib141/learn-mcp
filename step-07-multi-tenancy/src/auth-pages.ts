
const PAGE_STYLE = `
  :root {
    color-scheme: light;
    --ink: #161e36;
    --muted: #505e75;
    --line: #dbe1ee;
    --accent: #3048be;
    --accent-hover: #26399b;
    font: 16px/1.5 system-ui, sans-serif;
    color: var(--ink);
    background: #eef1f8;
  }
  * { box-sizing: border-box; }
  [hidden] { display: none !important; }
  body {
    margin: 0;
    min-height: 100vh;
    display: grid;
    place-items: center;
    padding: clamp(1rem, 5vw, 4rem);
    background: radial-gradient(ellipse at 15% 0%, #dfe6fc, transparent 58%);
  }
  .shell {
    display: grid;
    grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
    width: min(100%, 880px);
    background: #fff;
    border: 1px solid var(--line);
    border-radius: 24px;
    overflow: hidden;
    box-shadow: 0 24px 64px #202f571c;
  }
  .brand {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 3rem;
    padding: clamp(1.5rem, 4vw, 2.75rem);
    color: #fff;
    background: linear-gradient(145deg, #17244c, #233a87);
  }
  .wordmark { display: flex; align-items: center; gap: .75rem; font-weight: 750; font-size: 1.25rem; }
  .logo {
    flex: none;
    width: 2rem;
    height: 2rem;
    border-radius: .55rem;
    background: linear-gradient(#fff 0 0) center 9px / 14px 3px no-repeat,
      linear-gradient(#fff 0 0) center 15px / 14px 3px no-repeat,
      linear-gradient(#fff 0 0) center 21px / 14px 3px no-repeat, #4560d6;
  }
  .shelves {
    display: grid;
    grid-template-columns: 1fr .7fr 1fr;
    grid-auto-rows: clamp(2.5rem, 6vw, 4.5rem);
    gap: .55rem;
    transform: rotate(-7deg);
    margin: 0 .35rem 1.25rem;
  }
  .shelves span { border: 1px solid #ffffff48; border-radius: .55rem; background: #ffffff12; }
  .shelves span:nth-child(2), .shelves span:nth-child(6) { background: #8ba2ff65; }
  .shelves span:nth-child(4) { background: #8ba2ffa6; }
  main { min-width: 0; padding: clamp(1.5rem, 5vw, 3.5rem); }
  h1 { margin: 0; font-size: clamp(1.7rem, 4vw, 2.35rem); line-height: 1.15; letter-spacing: -.045em; }
  p { margin: .65rem 0 0; color: var(--muted); }
  form, .permissions { margin-top: 1.5rem; }
  label { display: block; margin-top: .95rem; font-size: .9rem; font-weight: 650; }
  input, select {
    width: 100%;
    min-height: 46px;
    padding: .65rem .8rem;
    margin-top: .35rem;
    border: 1px solid #b9c3d7;
    border-radius: 10px;
    font: inherit;
    font-size: 1rem;
    font-weight: 400;
    color: var(--ink);
    background: #fff;
  }
  :is(button, input, select):focus-visible { outline: 3px solid #526ce9; outline-offset: 3px; }
  button {
    width: 100%;
    min-height: 46px;
    margin-top: 1.15rem;
    padding: .65rem 1rem;
    border: 1px solid transparent;
    border-radius: 10px;
    background: var(--accent);
    color: #fff;
    font: inherit;
    font-weight: 650;
    cursor: pointer;
  }
  button:hover:not(:disabled) { background: var(--accent-hover); }
  button:disabled { opacity: .6; cursor: wait; }
  .secondary { background: #fff; color: var(--accent); border-color: #b9c3d7; }
  .secondary:hover:not(:disabled) { background: #edf1ff; }
  #toggle-button { margin-top: .65rem; }
  .client {
    margin-top: 1.35rem;
    padding: .75rem .9rem;
    background: #f2f5fd;
    border-radius: 10px;
  }
  .client dt, .permissions h2 { font-size: .9rem; font-weight: 700; }
  .client dd { margin: .25rem 0 0; color: var(--muted); font-size: .9rem; overflow-wrap: anywhere; }
  .permissions h2 { margin: 0 0 .5rem; }
  .permissions ul { margin: 0; padding-left: 1.25rem; color: var(--muted); overflow-wrap: anywhere; }
  .permissions li + li { margin-top: .35rem; }
  .actions { display: grid; grid-template-columns: 2fr 1fr; gap: .65rem; }
  .error, .success { padding: .7rem .85rem; border-radius: 10px; overflow-wrap: anywhere; }
  .error { background: #fff1f2; color: #98172d; white-space: pre-wrap; }
  .success { background: #ecf8f0; color: #165a37; }
  @media (max-width: 620px) {
    .shell { grid-template-columns: minmax(0, 1fr); }
    .brand { padding: 1rem 1.5rem; }
    .shelves { display: none; }
  }
`;

const BRAND_PANEL = `
<header class="brand">
  <div class="wordmark"><span class="logo" aria-hidden="true"></span>Stockroom</div>
  <div class="shelves" aria-hidden="true"><span></span><span></span><span></span><span></span><span></span><span></span></div>
</header>`;

function htmlResponse(html: string): Response {
  return new Response(html, {
    status: 200,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "referrer-policy": "no-referrer"
    }
  });
}

export function signInPage(): Response {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Sign in | Stockroom</title>
<style>${PAGE_STYLE}</style>
</head>
<body>
<div class="shell">
${BRAND_PANEL}
<main>
  <h1 id="page-title">Sign in to continue</h1>
  <p id="page-description">Sign in to access your Stockroom account.</p>

  <form id="sign-in-form">
    <div id="name-field" hidden>
      <label>
        Full name
        <input name="name" type="text" autocomplete="name" minlength="2">
      </label>
    </div>

    <label>
      Email address
      <input name="email" type="email" required autocomplete="email">
    </label>

    <label>
      Password
      <input name="password" type="password" required minlength="8"
        autocomplete="current-password">
    </label>

    <button id="submit-button" type="submit">Sign in</button>
  </form>

  <button id="toggle-button" class="secondary" type="button">
    Create an account
  </button>

  <p class="error" id="error" role="alert" hidden></p>
  <p class="success" id="success" role="status" hidden></p>
</main>
</div>

<script>
(() => {
  const form = document.getElementById("sign-in-form");
  const nameField = document.getElementById("name-field");
  const nameInput = form.elements.namedItem("name");
  const emailInput = form.elements.namedItem("email");
  const passwordInput = form.elements.namedItem("password");
  const submitButton = document.getElementById("submit-button");
  const toggleButton = document.getElementById("toggle-button");
  const title = document.getElementById("page-title");
  const description = document.getElementById("page-description");
  const errorEl = document.getElementById("error");
  const successEl = document.getElementById("success");

  let creatingAccount = false;

  function showError(message) {
    errorEl.textContent = message;
    errorEl.hidden = false;
    successEl.hidden = true;
  }

  toggleButton.addEventListener("click", () => {
    creatingAccount = !creatingAccount;
    nameField.hidden = !creatingAccount;
    nameInput.required = creatingAccount;

    title.textContent = creatingAccount
      ? "Create your account"
      : "Sign in to continue";

    description.textContent = creatingAccount
      ? "Create an account to access your Stockroom."
      : "Sign in to access your Stockroom account.";

    submitButton.textContent = creatingAccount
      ? "Create account"
      : "Sign in";

    toggleButton.textContent = creatingAccount
      ? "Already have an account? Sign in"
      : "Create an account";

    passwordInput.autocomplete = creatingAccount
      ? "new-password"
      : "current-password";

    errorEl.hidden = true;
    successEl.hidden = true;
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    errorEl.hidden = true;
    successEl.hidden = true;
    submitButton.disabled = true;

    const email = emailInput.value.trim();
    const password = passwordInput.value;

    const endpoint = creatingAccount
      ? "/api/auth/sign-up/email"
      : "/api/auth/sign-in/email";

    const payload = creatingAccount
      ? {
          name: nameInput.value.trim(),
          email,
          password
        }
      : { email, password };

    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload)
      });

      const body = await response.json().catch(() => null);

      if (!response.ok) {
        showError(
          body?.message ||
          (creatingAccount
            ? "Account creation failed."
            : "Sign in failed. Check your email and password.")
        );
        return;
      }

      const oauthParams = new URLSearchParams(window.location.search);
      const hasOAuthRequest =
        oauthParams.has("client_id") &&
        oauthParams.has("response_type");

      if (hasOAuthRequest) {
        window.location.assign(
          "/api/auth/oauth2/authorize" + window.location.search
        );
        return;
      }

      successEl.textContent = creatingAccount
        ? "Account created successfully. You are signed in."
        : "Signed in successfully.";

      successEl.hidden = false;
      title.textContent = "You're signed in";
      description.textContent = "Your Stockroom account is ready.";

      form.hidden = true;
      toggleButton.hidden = true;

      setTimeout(() => {
        window.location.assign("/");
      }, 1200);

    } catch {
      showError("Network error. Please try again.");
    } finally {
      submitButton.disabled = false;
    }
  });
})();
</script>
</body>
</html>`;

  return htmlResponse(html);
}

function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

export function companyPage(companies: { id: string; name: string; role: string }[]): Response {
  const options = companies.map(company =>
    `<option value="${escapeHtml(company.id)}">${escapeHtml(company.name)} (${escapeHtml(company.role)})</option>`
  ).join("");
  const form = companies.length ? `
  <form id="company-form">
    <label for="company">Company</label>
    <select id="company" name="company" required>
      <option value="" selected disabled>Select a company</option>
      ${options}
    </select>
    <button type="submit">Continue</button>
  </form>` : "<p>Your account has no company membership. Ask your company administrator for access.</p>";

  return htmlResponse(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Choose a company | Stockroom</title>
<style>${PAGE_STYLE}</style>
</head>
<body>
<div class="shell">
${BRAND_PANEL}
<main>
  <h1>Choose a company</h1>
  <p>This connector will use the company you choose. Reconnect to use a different company.</p>
  ${form}
  <p class="error" id="error" role="alert" hidden></p>
</main>
</div>
<script>
(() => {
  const form = document.getElementById("company-form");
  if (!form) return;
  const button = form.querySelector("button");
  const error = document.getElementById("error");
  form.addEventListener("submit", async event => {
    event.preventDefault();
    error.hidden = true;
    button.disabled = true;
    try {
      const company = new FormData(form).get("company");
      const response = await fetch("/api/auth/oauth2/continue", {
        method: "POST",
        headers: { "content-type": "application/json", "x-stockroom-company": company },
        body: JSON.stringify({ postLogin: true, oauth_query: location.search.slice(1) })
      });
      const result = await response.json();
      if (!response.ok || !result.url) {
        throw new Error(result.message || result.error_description || "Could not select this company. Reconnect and try again.");
      }
      location.assign(result.url);
    } catch (failure) {
      error.textContent = failure.message || "Could not continue. Try again.";
      error.hidden = false;
      button.disabled = false;
    }
  });
})();
</script>
</body>
</html>`);
}

export function consentPage(): Response {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Review access | Stockroom</title>
<style>${PAGE_STYLE}</style>
</head>
<body>
<div class="shell">
${BRAND_PANEL}
<main>
  <h1>Review access</h1>
  <p>Review what this connector is requesting before you connect it to your Stockroom account.</p>

  <dl class="client">
    <dt>Client ID</dt>
    <dd id="client-id"></dd>
  </dl>
  <section class="permissions" aria-labelledby="permissions-title">
    <h2 id="permissions-title">Requested permissions</h2>
    <ul id="scope-list"></ul>
  </section>

  <div class="actions">
    <button id="approve" type="button">Allow access</button>
    <button id="deny" class="secondary" type="button">Deny</button>
  </div>

  <p class="error" id="error" role="alert" hidden></p>
</main>
</div>

<script>
(() => {
  const params = new URLSearchParams(window.location.search);
  const scopes = (params.get("scope") || "").split(" ").filter(Boolean);
  const clientId = params.get("client_id") || "(unknown client)";

  document.getElementById("client-id").textContent = clientId;

  const list = document.getElementById("scope-list");
  const scopeLabels = new Map([
    ["openid", "Identify your Stockroom account"],
    ["profile", "Read your profile information"],
    ["email", "Read your email address"],
    ["mcp:tools", "Use Stockroom tools with your account permissions"]
  ]);

  for (const scope of scopes.length ? scopes : ["No scopes specified"]) {
    const item = document.createElement("li");
    item.textContent = scopeLabels.get(scope) || scope;
    list.appendChild(item);
  }

  const errorEl = document.getElementById("error");
  const approveButton = document.getElementById("approve");
  const denyButton = document.getElementById("deny");

  async function respond(accept) {
    errorEl.hidden = true;
    approveButton.disabled = true;
    denyButton.disabled = true;

    try {
      const response = await fetch("/api/auth/oauth2/consent", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          accept,
          oauth_query: window.location.search.slice(1)
        })
      });

      const body = await response.json().catch(() => null);

      if (!response.ok || !body?.url) {
        errorEl.textContent =
          body?.message || "Could not complete authorization.";
        errorEl.hidden = false;
        return;
      }

      window.location.assign(body.url);
    } catch {
      errorEl.textContent = "Network error. Please try again.";
      errorEl.hidden = false;
    } finally {
      approveButton.disabled = false;
      denyButton.disabled = false;
    }
  }

  approveButton.addEventListener("click", () => respond(true));
  denyButton.addEventListener("click", () => respond(false));
})();
</script>
</body>
</html>`;

  return htmlResponse(html);
}
