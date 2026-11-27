"use strict";

function cleanHost(raw) {
  const trimmed = String(raw || "").trim();
  const noProto = trimmed.replace(/^(wss?|mqtts?|tls|https?):\/\//i, "");
  return noProto.split("/")[0].split(":")[0].trim();
}

module.exports = function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (req.method !== "GET") {
    res.statusCode = 405;
    res.end(JSON.stringify({ error: "Method not allowed" }));
    return;
  }

  const supabaseUrl = String(process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const supabaseKey = String(
    process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || ""
  ).trim();
  if (supabaseUrl && supabaseKey) {
    res.statusCode = 200;
    res.end(
      JSON.stringify({
        cloud_only: true,
        configured: true,
        provider: "supabase",
        supabase_url: supabaseUrl,
        supabase_key: supabaseKey,
      })
    );
    return;
  }

  const host = cleanHost(process.env.HIVEMQ_HOST);
  const defaultPort = host.endsWith(".emqxsl.com") ? 8084 : 8884;
  const rawPort = String(process.env.HIVEMQ_WS_PORT || "").trim();
  const parsedPort = Number.parseInt(rawPort, 10);
  const wsPort = Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort <= 65535 ? parsedPort : defaultPort;
  const username = String(process.env.HIVEMQ_VIEWER_USERNAME || "").trim();
  const password = String(process.env.HIVEMQ_VIEWER_PASSWORD || "");
  const configured = Boolean(host && username && password);

  res.statusCode = 200;
  res.end(
    JSON.stringify({
      cloud_only: true,
      configured,
      provider: "mqtt",
      host: configured ? host : "",
      ws_port: wsPort,
      username: configured ? username : "",
      password: configured ? password : "",
    })
  );
};
