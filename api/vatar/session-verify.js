// Vercel serverless endpoint for verifying a Vatar Games SDK session.
// Set VATAR_SECRET in Vercel Project Settings -> Environment Variables.
// Never put the Vatar secret in app.js or any browser-visible file.

const VATAR_API = "https://lagoslife.app/api/games/v1";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const secret = process.env.VATAR_SECRET;
  if (!secret) {
    return res.status(503).json({
      error: "Vatar API is not configured. Add VATAR_SECRET in Vercel Environment Variables."
    });
  }

  const session = typeof req.body?.session === "string" ? req.body.session.trim() : "";
  if (!session || session.length > 10000) {
    return res.status(400).json({ error: "A valid Vatar session is required." });
  }

  try {
    const response = await fetch(`${VATAR_API}/session/verify`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secret}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ session })
    });

    const result = await response.json().catch(() => ({}));

    if (!response.ok) {
      return res.status(response.status).json({
        error: result.error || result.message || "Vatar session verification failed."
      });
    }

    return res.status(200).json({
      verified: true,
      playerId: result.playerId,
      name: result.name,
      gameId: result.gameId,
      exp: result.exp,
      mode: result.mode
    });
  } catch {
    return res.status(502).json({ error: "Could not reach the Vatar API. Please try again." });
  }
}
