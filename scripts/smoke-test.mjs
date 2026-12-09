import { spawn } from "node:child_process";

const port = 31973;
const child = spawn(process.execPath, ["server.js"], {
  env: {
    ...process.env,
    PORT: String(port),
    FOOTBALL_DATA_API_KEY: "",
    FOOTBALL_TOKEN: "",
    OWNER_ACCESS_CODE: "",
    ADMIN_SECRET_KEY: "",
    OWNER_TOKEN_SECRET: "",
    ADMIN_TOKEN_SECRET: ""
  },
  stdio: "ignore"
});

const base = "http://127.0.0.1:" + port;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

try {
  let ready = false;
  for (let i = 0; i < 40; i++) {
    if (child.exitCode !== null) throw new Error("Le serveur s'est arrêté avant de démarrer");
    try {
      const response = await fetch(base + "/api/status");
      if (response.ok) { ready = true; break; }
    } catch {}
    await sleep(250);
  }
  if (!ready) throw new Error("Le serveur n'a pas démarré dans le délai prévu");

  const status = await (await fetch(base + "/api/status")).json();
  if (status.status !== "OK" || status.backendEntry !== "server.js" || status.ownerConfigured !== false) {
    throw new Error("Réponse /api/status inattendue");
  }

  const health = await fetch(base + "/api/health");
  if (!health.ok) throw new Error("/api/health ne répond pas correctement");

  const ownerGet = await fetch(base + "/api/owner/access");
  if (ownerGet.status !== 401) throw new Error("La route propriétaire doit refuser une session absente");

  const ownerPost = await fetch(base + "/api/owner/access", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ code: "test" })
  });
  if (ownerPost.status !== 503) throw new Error("La connexion propriétaire doit signaler la configuration absente");

  const plans = await (await fetch(base + "/api/vip/plans")).json();
  if (plans.validation !== "PENDING_VALIDATION" || plans.automaticValidation !== false ||
      plans.plans?.length !== 3 || plans.paymentMethods?.join("|") !== "Orange Money|Moov Money") {
    throw new Error("Les règles d'abonnement VIP ne correspondent pas aux règles attendues");
  }

  console.log("Smoke tests OK: status, health, owner guards, VIP plans");
} finally {
  child.kill("SIGTERM");
}
