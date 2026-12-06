const http = require("node:http");

const server = http.createServer((req, res) => {
  if (req.url.startsWith("/callback")) {
    const url = new URL(req.url, "http://127.0.0.1:8787");

    console.log("OAuth callback received");
    console.log("Authorization code received:", Boolean(url.searchParams.get("code")));
    console.log("State received:", Boolean(url.searchParams.get("state")));

    res.writeHead(200, { "Content-Type": "text/html" });
    res.end("<h2>OAuth callback received. You can close this tab.</h2>");
    return;
  }

  res.writeHead(404);
  res.end("Not Found");
});

server.listen(8787, "127.0.0.1", () => {
  console.log("Callback server running at http://127.0.0.1:8787");
});