
const http = require("node:http");
const crypto = require("node:crypto");

const BASE = "https://learn-mcp-step-04.abubakarbinzohaib.workers.dev";
const CLIENT_ID = "znZiRFvxtlGKOThQYftUbmPDJOqMPBuu";
const REDIRECT_URI = "http://127.0.0.1:8787/callback";
const RESOURCE = `${BASE}/mcp`;

const verifier = crypto.randomBytes(32).toString("base64url");
const challenge = crypto
  .createHash("sha256")
  .update(verifier)
  .digest("base64url");

const state = crypto.randomBytes(24).toString("hex");

const authorizationUrl = new URL(`${BASE}/api/auth/oauth2/authorize`);

authorizationUrl.search = new URLSearchParams({
  response_type: "code",
  client_id: CLIENT_ID,
  redirect_uri: REDIRECT_URI,
  scope: "openid profile email mcp:tools",
  state,
  code_challenge: challenge,
  code_challenge_method: "S256",
  resource: RESOURCE
}).toString();

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, REDIRECT_URI);

  if (url.pathname !== "/callback") {
    res.writeHead(404);
    return res.end("Not found");
  }

  if (url.searchParams.get("state") !== state) {
    res.writeHead(400);
    return res.end("OAuth state validation failed.");
  }

  const error = url.searchParams.get("error");

  if (error) {
    console.error("OAuth authorization error:", error);
    res.writeHead(400);
    return res.end("Authorization failed. Check the terminal.");
  }

  const code = url.searchParams.get("code");

  if (!code) {
    res.writeHead(400);
    return res.end("Authorization code missing.");
  }

  console.log("\nAuthorization code received.");
  console.log("State validation passed.");
  console.log("Exchanging authorization code for tokens...");

  try {
    const tokenResponse = await fetch(`${BASE}/api/auth/oauth2/token`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: REDIRECT_URI,
        client_id: CLIENT_ID,
        code_verifier: verifier,
        resource: RESOURCE
      })
    });

    const tokenData = await tokenResponse.json();

    if (!tokenResponse.ok) {
      console.error("TOKEN EXCHANGE FAILED");
      console.error("HTTP:", tokenResponse.status);
      console.error(JSON.stringify(tokenData, null, 2));

      res.writeHead(500);
      return res.end("Token exchange failed. Check the terminal.");
    }

    console.log("\nTOKEN EXCHANGE PASSED");
    console.log("Token type:", tokenData.token_type);
    console.log("Scope:", tokenData.scope);
    console.log("Expires in:", tokenData.expires_in);
    console.log("Access token received:", Boolean(tokenData.access_token));
    console.log("Refresh token received:", Boolean(tokenData.refresh_token));

    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(`
      <h2>OAuth authentication successful</h2>
      <p>Authorization code exchanged successfully.</p>
      <p>Check your terminal for the test results.</p>
      <p>You can close this tab.</p>
    `);

    server.close();
  } catch (err) {
    console.error("REQUEST FAILED:", err.message);
    res.writeHead(500);
    res.end("Request failed. Check the terminal.");
  }
});

server.listen(8787, "127.0.0.1", () => {
  console.log("Local OAuth callback listening on port 8787.");
  console.log("\nOpen this authorization URL in your browser:\n");
  console.log(authorizationUrl.toString());
});

