// javascript · network-policy.js · local companion boundary · Windows · UXP / Node
const LOCAL_ORIGIN = "http://127.0.0.1:47831";
const GET_ROUTES = new Set(["/v1/status", "/v1/fonts"]);
const POST_ROUTES = new Set(["/v1/group", "/v1/preview", "/v1/transcribe", "/v1/translate", "/v1/render"]);

function buildLocalRequest(connection, path, payload) {
  if (!connection || connection.url !== LOCAL_ORIGIN) {
    throw new Error("Connection blocked: the engine must use only "+LOCAL_ORIGIN+".");
  }
  if (typeof connection.token !== "string" || !/^[A-Za-z0-9_-]{32,128}$/.test(connection.token)) {
    throw new Error("Invalid connection key. Select runtime/connection.json again.");
  }
  const isPost = payload !== undefined;
  const allowed = isPost ? POST_ROUTES.has(path) : GET_ROUTES.has(path) || /^\/v1\/jobs\/[a-f0-9]{24}$/.test(path);
  if (typeof path !== "string" || !allowed) throw new Error("Local engine route blocked.");
  return {
    url: LOCAL_ORIGIN+path,
    options: {
      method: isPost ? "POST" : "GET",
      credentials: "omit",
      redirect: "error",
      headers: { Authorization: "Bearer "+connection.token, ...(isPost ? { "Content-Type": "application/json" } : {}) },
      ...(isPost ? { body: JSON.stringify(payload) } : {})
    }
  };
}

module.exports = { LOCAL_ORIGIN, buildLocalRequest };
