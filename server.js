import express from "express";
import crypto from "node:crypto";
import dotenv from "dotenv";
import cors from "cors";

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const API_BASE = "https://api.football-data.org/v4";
const TIMEZONE = "Africa/Ouagadougou";
const FOOTBALL_TOKEN = String(process.env.FOOTBALL_DATA_API_KEY || process.env.FOOTBALL_TOKEN || "").trim();
const OWNER_ACCESS_CODE = String(process.env.OWNER_ACCESS_CODE || process.env.ADMIN_SECRET_KEY || "").trim();
const OWNER_TOKEN_SECRET = String(process.env.OWNER_TOKEN_SECRET || process.env.ADMIN_TOKEN_SECRET || "").trim();
const OWNER_EMAIL = String(process.env.OWNER_EMAIL || "").trim();

app.use(cors());
app.use(express.json({ limit: "1mb" }));

function localDate(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit"
  }).format(date);
}

function addDays(dateString, days) {
  const date = new Date(dateString + "T12:00:00Z");
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function validId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a || ""), "utf8");
  const right = Buffer.from(String(b || ""), "utf8");
  return left.length === right.length && left.length > 0 && crypto.timingSafeEqual(left, right);
}

function ownerConfigured() {
  return Boolean(OWNER_ACCESS_CODE && OWNER_TOKEN_SECRET);
}

function createOwnerToken() {
  const payload = Buffer.from(JSON.stringify({
    role: "owner", owner: true, vip: true, vipPlan: "ADMIN_LIFETIME",
    vipLifetime: true, paymentBypassed: true, paymentRequired: false,
    analysis: true, couponsUnlocked: true,
    exp: Date.now() + 30 * 24 * 60 * 60 * 1000
  })).toString("base64url");
  const signature = crypto.createHmac("sha256", OWNER_TOKEN_SECRET).update(payload).digest("hex");
  return payload + "." + signature;
}

function verifyOwnerToken(token) {
  if (!token || !OWNER_TOKEN_SECRET) return false;
  const parts = String(token).split(".");
  if (parts.length !== 2) return false;
  const expected = crypto.createHmac("sha256", OWNER_TOKEN_SECRET).update(parts[0]).digest("hex");
  if (!safeEqual(parts[1], expected)) return false;
  try {
    const data = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    return data.role === "owner" && data.owner === true && data.vipLifetime === true && data.exp > Date.now();
  } catch {
    return false;
  }
}

function requireOwner(req, res, next) {
  const auth = String(req.headers.authorization || "");
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!verifyOwnerToken(token)) {
    return res.status(401).json({ status: "ERROR", message: "Accès propriétaire refusé" });
  }
  next();
}

function ownerLogin(req, res) {
  if (!ownerConfigured()) {
    return res.status(503).json({
      status: "ERROR",
      message: "Configuration propriétaire manquante sur Render",
      requiredVariables: ["OWNER_ACCESS_CODE", "OWNER_TOKEN_SECRET"]
    });
  }
  const code = String(req.body?.code || req.body?.accessCode || req.body?.ownerCode || req.body?.password || "");
  if (!safeEqual(code, OWNER_ACCESS_CODE)) {
    return res.status(401).json({ status: "ERROR", message: "Code propriétaire incorrect" });
  }
  const token = createOwnerToken();
  return res.json({
    status: "OK", authenticated: true, role: "ADMIN", owner: true, vip: true,
    vipActive: true, vipLifetime: true, vipPlan: "ADMIN_LIFETIME",
    vipActiveUntil: null, analysis: true, analysesUnlocked: true, couponsUnlocked: true,
    requiresPayment: false, paymentRequired: false, paymentBypassed: true,
    token, ownerEmail: OWNER_EMAIL || null
  });
}

function handleError(res, error) {
  console.error("[DRABO73]", error?.message || error);
  const status = Number(error?.status) || (error?.name === "AbortError" ? 504 : 500);
  return res.status(status).json({
    status: "ERROR",
    message: error?.name === "AbortError" ? "Délai de connexion dépassé" : (error?.message || "Erreur serveur")
  });
}

async function footballRequest(endpoint) {
  if (!FOOTBALL_TOKEN) {
    const error = new Error("Jeton FOOTBALL_DATA_API_KEY absent sur Render");
    error.status = 503;
    throw error;
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(API_BASE + endpoint, {
      headers: { "X-Auth-Token": FOOTBALL_TOKEN, "Accept": "application/json" },
      signal: controller.signal
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(data.message || ("football-data.org HTTP " + response.status));
      error.status = response.status;
      throw error;
    }
    return data;
  } finally {
    clearTimeout(timeout);
  }
}

function validFinishedMatch(match) {
  return match?.status === "FINISHED" &&
    Number.isInteger(match.score?.fullTime?.home) &&
    Number.isInteger(match.score?.fullTime?.away) &&
    match.homeTeam?.id && match.awayTeam?.id;
}

async function getLastFiveMatches(teamId) {
  const data = await footballRequest("/teams/" + teamId + "/matches?status=FINISHED&limit=20");
  const seen = new Set();
  return (data.matches || [])
    .filter(match => validFinishedMatch(match) && !seen.has(match.id) && seen.add(match.id))
    .filter(match => new Date(match.utcDate).getTime() <= Date.now())
    .sort((a, b) => new Date(b.utcDate).getTime() - new Date(a.utcDate).getTime())
    .slice(0, 5);
}

function teamStats(matches, teamId) {
  let goalsFor = 0, goalsAgainst = 0, wins = 0, draws = 0, losses = 0;
  for (const match of matches) {
    const home = match.homeTeam.id === teamId;
    const scored = home ? match.score.fullTime.home : match.score.fullTime.away;
    const conceded = home ? match.score.fullTime.away : match.score.fullTime.home;
    goalsFor += scored;
    goalsAgainst += conceded;
    if (scored > conceded) wins++;
    else if (scored === conceded) draws++;
    else losses++;
  }
  const played = matches.length;
  return {
    played, wins, draws, losses, goalsFor, goalsAgainst,
    averageScored: Number((goalsFor / played).toFixed(2)),
    averageConceded: Number((goalsAgainst / played).toFixed(2))
  };
}

function poissonProbability(k, lambda) {
  let factorial = 1;
  for (let i = 2; i <= k; i++) factorial *= i;
  return Math.exp(-lambda) * Math.pow(lambda, k) / factorial;
}

function calculatePoisson(lambdaHome, lambdaAway) {
  const scores = [];
  for (let home = 0; home <= 10; home++) {
    for (let away = 0; away <= 10; away++) {
      scores.push({ home, away, probability: poissonProbability(home, lambdaHome) * poissonProbability(away, lambdaAway) });
    }
  }
  const total = scores.reduce((sum, item) => sum + item.probability, 0);
  if (!Number.isFinite(total) || total <= 0) throw new Error("Calcul Poisson impossible");
  for (const item of scores) item.probability /= total;
  const sum = predicate => scores.filter(predicate).reduce((value, item) => value + item.probability, 0);
  const home = sum(s => s.home > s.away);
  const draw = sum(s => s.home === s.away);
  const away = sum(s => s.home < s.away);
  const over15 = sum(s => s.home + s.away > 1);
  const over25 = sum(s => s.home + s.away > 2);
  const btts = sum(s => s.home > 0 && s.away > 0);
  const pct = value => Number((value * 100).toFixed(2));
  const rounded = [pct(home), pct(draw), pct(away)];
  const difference = 100 - rounded.reduce((a, b) => a + b, 0);
  rounded[rounded.indexOf(Math.max(...rounded))] += difference;
  const exactScores = [...scores].sort((a, b) => b.probability - a.probability).slice(0, 3)
    .map(s => ({ score: s.home + "-" + s.away, probability: pct(s.probability) }));
  return {
    probabilities: {
      "1": rounded[0], "N": rounded[1], "2": rounded[2],
      "1X": pct(home + draw), "X2": pct(draw + away), "12": pct(home + away),
      over15: pct(over15), over25: pct(over25), btts: pct(btts)
    },
    exactScores
  };
}

app.get("/", (_req, res) => res.json({
  status: "OK", application: "DRABO73 VIP PRONOS", slogan: "LA CONFIANCE RESTE",
  version: "4.0.0", server: "DRABO73 API"
}));

app.get("/health", (_req, res) => res.json({ status: "OK", server: "DRABO73", time: new Date().toISOString() }));
app.get("/api/health", (_req, res) => res.json({ status: "OK", server: "DRABO73", time: new Date().toISOString() }));

app.get("/api/status", (_req, res) => res.json({
  status: "OK", application: "DRABO73 VIP PRONOS", slogan: "LA CONFIANCE RESTE",
  version: "4.0.0", server: "server.js", backendEntry: "server.js",
  inclusiveDates: true, footballTokenConfigured: Boolean(FOOTBALL_TOKEN),
  ownerConfigured: ownerConfigured(), date: localDate(), timezone: TIMEZONE
}));

app.post("/api/owner/access", ownerLogin);
app.post("/api/owner/verify", ownerLogin);
app.post("/api/vip/owner-verify", ownerLogin);

app.get("/api/owner/access", requireOwner, (_req, res) => res.json({
  status: "OK", role: "ADMIN", owner: true, vip: true, vipPlan: "ADMIN_LIFETIME",
  vipLifetime: true, vipActiveUntil: null, paymentRequired: false, paymentBypassed: true
}));
app.get("/api/owner/verify", requireOwner, (_req, res) => res.json({
  status: "OK", verified: true, role: "ADMIN", owner: true, vipLifetime: true
}));
app.get("/api/vip/owner-status", requireOwner, (_req, res) => res.json({
  status: "OK", owner: true, role: "ADMIN", vip: true, vipPlan: "ADMIN_LIFETIME",
  vipLifetime: true, vipActiveUntil: null, paymentRequired: false,
  paymentBypassed: true, analysis: true, couponsUnlocked: true
}));

app.get("/api/vip/plans", (_req, res) => res.json({
  status: "OK",
  paymentMethods: ["Orange Money", "Moov Money"],
  plans: [
    { durationDays: 7, priceFCFA: 5000 },
    { durationDays: 30, priceFCFA: 15000 },
    { durationDays: 90, priceFCFA: 35000 }
  ],
  validation: "PENDING_VALIDATION",
  automaticValidation: false
}));

app.get("/api/matches", async (_req, res) => {
  try {
    const date = localDate();
    const data = await footballRequest("/matches?dateFrom=" + date + "&dateTo=" + date);
    res.json({ status: "OK", date, total: (data.matches || []).length, matches: data.matches || [] });
  } catch (error) { handleError(res, error); }
});

app.get("/api/matches/upcoming", async (_req, res) => {
  try {
    const from = localDate(), to = addDays(from, 8);
    const data = await footballRequest("/matches?dateFrom=" + from + "&dateTo=" + to);
    const matches = (data.matches || []).filter(m => ["SCHEDULED", "TIMED"].includes(m.status));
    res.json({ status: "OK", dateFrom: from, dateTo: to, total: matches.length, matches });
  } catch (error) { handleError(res, error); }
});

app.get("/api/matches/history", async (_req, res) => {
  try {
    const to = localDate(), from = addDays(to, -7);
    const data = await footballRequest("/matches?dateFrom=" + from + "&dateTo=" + to + "&status=FINISHED");
    const matches = (data.matches || []).filter(validFinishedMatch);
    res.json({ status: "OK", dateFrom: from, dateTo: to, total: matches.length, matches });
  } catch (error) { handleError(res, error); }
});

app.get("/api/matches/period", async (req, res) => {
  try {
    const from = String(req.query.from || localDate());
    const to = String(req.query.to || addDays(from, 7));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) {
      return res.status(400).json({ status: "ERROR", message: "Dates invalides" });
    }
    const data = await footballRequest("/matches?dateFrom=" + from + "&dateTo=" + to);
    res.json({ status: "OK", dateFrom: from, dateTo: to, total: (data.matches || []).length, matches: data.matches || [] });
  } catch (error) { handleError(res, error); }
});

app.get("/api/matches/:id", async (req, res) => {
  try {
    const id = validId(req.params.id);
    if (!id) return res.status(400).json({ status: "ERROR", message: "Identifiant de match invalide" });
    res.json({ status: "OK", match: await footballRequest("/matches/" + id) });
  } catch (error) { handleError(res, error); }
});

app.get("/api/teams/:id/matches", async (req, res) => {
  try {
    const id = validId(req.params.id);
    if (!id) return res.status(400).json({ status: "ERROR", message: "Identifiant équipe invalide" });
    const data = await footballRequest("/teams/" + id + "/matches?status=FINISHED&limit=20");
    const matches = (data.matches || []).filter(validFinishedMatch)
      .sort((a, b) => new Date(b.utcDate) - new Date(a.utcDate)).slice(0, 5);
    res.json({ status: "OK", teamId: id, total: matches.length, matches });
  } catch (error) { handleError(res, error); }
});

app.get("/api/competitions", async (_req, res) => {
  try {
    const data = await footballRequest("/competitions");
    res.json({ status: "OK", total: (data.competitions || []).length, competitions: data.competitions || [] });
  } catch (error) { handleError(res, error); }
});

app.get("/api/competitions/:id/standings", async (req, res) => {
  try {
    const id = validId(req.params.id);
    if (!id) return res.status(400).json({ status: "ERROR", message: "Compétition invalide" });
    const data = await footballRequest("/competitions/" + id + "/standings");
    res.json({ status: "OK", standings: data.standings || [], competition: data.competition || null });
  } catch (error) { handleError(res, error); }
});

app.get("/api/analyses", async (req, res) => {
  try {
    const requested = Number.parseInt(req.query.limit, 10);
    const limit = Number.isFinite(requested) ? Math.min(20, Math.max(1, requested)) : 5;
    const from = localDate(), to = addDays(from, 8);
    const data = await footballRequest("/matches?dateFrom=" + from + "&dateTo=" + to);
    const matches = (data.matches || []).filter(m => m.homeTeam?.id && m.awayTeam?.id)
      .slice(0, limit).map(m => ({
        id: m.id, utcDate: m.utcDate, status: m.status,
        competition: m.competition?.name || null, homeTeam: m.homeTeam,
        awayTeam: m.awayTeam, score: m.score || null,
        analysisUrl: "/api/analyses/" + m.id
      }));
    res.json({ status: "OK", source: "football-data.org API V4", dateFrom: from, dateTo: to, total: matches.length, limit, matches });
  } catch (error) { handleError(res, error); }
});

app.get("/api/analyses/:matchId", async (req, res) => {
  try {
    const matchId = validId(req.params.matchId);
    if (!matchId) return res.status(400).json({ status: "ERROR", message: "Identifiant de match invalide" });
    const match = await footballRequest("/matches/" + matchId);
    const homeId = match.homeTeam?.id, awayId = match.awayTeam?.id;
    if (!homeId || !awayId) return res.status(422).json({ status: "ERROR", message: "Équipes introuvables" });
    const [homeMatches, awayMatches] = await Promise.all([getLastFiveMatches(homeId), getLastFiveMatches(awayId)]);
    if (homeMatches.length < 5 || awayMatches.length < 5) {
      return res.status(422).json({
        status: "UNAVAILABLE", predictionAvailable: false,
        message: "Données insuffisantes : cinq matchs terminés réels sont requis pour chaque équipe.",
        homeMatchesFound: homeMatches.length, awayMatchesFound: awayMatches.length, requiredPerTeam: 5
      });
    }
    const homeStats = teamStats(homeMatches, homeId), awayStats = teamStats(awayMatches, awayId);
    const lambdaHome = Math.min(8, Math.max(0.05, (homeStats.averageScored + awayStats.averageConceded) / 2));
    const lambdaAway = Math.min(8, Math.max(0.05, (awayStats.averageScored + homeStats.averageConceded) / 2));
    const poisson = calculatePoisson(lambdaHome, lambdaAway);
    res.json({
      status: "OK", source: "football-data.org API V4", method: "Poisson",
      match: {
        id: match.id, homeTeam: match.homeTeam.name, awayTeam: match.awayTeam.name,
        homeTeamId: homeId, awayTeamId: awayId, date: match.utcDate,
        competition: match.competition?.name || null, status: match.status, score: match.score || null
      },
      history: {
        requiredPerTeam: 5,
        home: { team: match.homeTeam.name, stats: homeStats, matches: homeMatches },
        away: { team: match.awayTeam.name, stats: awayStats, matches: awayMatches }
      },
      expectedGoals: { home: Number(lambdaHome.toFixed(2)), away: Number(lambdaAway.toFixed(2)) },
      ...poisson,
      firstHalf: { available: false, message: "Données insuffisantes pour une estimation fiable de la première mi-temps." },
      midfieldRating: null,
      note: "Estimations statistiques, jamais des garanties."
    });
  } catch (error) { handleError(res, error); }
});

app.use((req, res) => res.status(404).json({ status: "ERROR", message: "Route introuvable", path: req.path }));

app.listen(PORT, "0.0.0.0", () => {
  console.log("DRABO73 VIP PRONOS API active sur le port " + PORT);
});
