
 // ============================================
 // AUTHENTIFICATION ET ACCES PROPRIETAIRE DRABO73
 // ============================================

// VERIFICATION DU CODE ADMIN
function verifyOwnerCode(
  code: string,
  res: Response
): boolean {
  if (!ownerConfigured()) {
    res.status(503).json({
      status: "ERROR",
      message: "Configuration ADMIN absente dans Render"
    });
    return false;
  }

  if (!code || !safeEqual(code, OWNER_ACCESS_CODE)) {
    res.status(401).json({
      status: "ERROR",
      message: "Code ADMIN incorrect"
    });
    return false;
  }

  return true;
}

// ============================================
// CREATION SESSION ADMIN
// ============================================
function issueOwnerSession(
  res: Response,
  includeEmail = false
): void {
  const token = createOwnerToken({
    role: "owner",
    owner: true,
    email: includeEmail ? OWNER_EMAIL || undefined : undefined,
    vip: true,
    vipPlan: "ADMIN_LIFETIME",
    vipLifetime: true,
    analysis: true,
    couponsUnlocked: true,
    paymentRequired: false,
    paymentBypassed: true
  });

  res.json({
    status: "OK",
    role: "ADMIN",
    owner: true,
    vip: true,
    vipPlan: "ADMIN_LIFETIME",
    vipLifetime: true,
    vipActiveUntil: null,
    paymentRequired: false,
    paymentBypassed: true,
    token
  });
}

// ============================================
// CONNEXION ADMIN
// ============================================
app.post("/api/owner/access", (req, res) => {
  const code = String(req.body?.code || "");

  if (!verifyOwnerCode(code, res)) return;

  issueOwnerSession(res);
});

// VERIFICATION CODE ADMIN
app.post("/api/owner/verify", (req, res) => {
  const code = String(req.body?.code || "");

  if (!verifyOwnerCode(code, res)) return;

  issueOwnerSession(res, true);
});

// ============================================
// VERIFICATION SESSION ADMIN
// ============================================
app.get("/api/owner/access", requireOwner, (_req, res) => {
  res.json({
    status: "OK",
    role: "ADMIN",
    owner: true,
    vip: true,
    vipPlan: "ADMIN_LIFETIME",
    vipLifetime: true,
    vipActiveUntil: null,
    paymentRequired: false,
    paymentBypassed: true
  });
});

app.get("/api/owner/verify", requireOwner, (_req, res) => {
  res.json({
    status: "OK",
    verified: true,
    role: "ADMIN",
    vipLifetime: true
  });
});

// ============================================
// STATUT VIP PROPRIETAIRE
// ============================================
app.get(
  "/api/vip/owner-status",
  requireOwner,
  (_req, res) => {
    res.json({
      status: "OK",
      owner: true,
      role: "ADMIN",
      vip: true,
      vipPlan: "ADMIN_LIFETIME",
      vipLifetime: true,
      vipActiveUntil: null,
      paymentRequired: false,
      paymentBypassed: true,
      analysis: true,
      couponsUnlocked: true
    });
  }
);

// ============================================
// VERIFICATION VIP PROPRIETAIRE
// ============================================
app.post("/api/vip/owner-verify", (req, res) => {
  const code = String(req.body?.code || "");

  if (!verifyOwnerCode(code, res)) return;

  issueOwnerSession(res, true);
});
