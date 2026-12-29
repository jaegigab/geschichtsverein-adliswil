import type { APIRoute } from 'astro';
import { getCmsEnv, getSessionSecret, jsonResponse } from '../../../lib/cms/env';
import {
  MAGIC_TOKEN_TTL_SECONDS,
  isEmailAllowed,
  isValidEmail,
  normalizeEmail,
  randomNonce,
  requireSameOrigin,
  sanitizeNextPath,
  signToken,
} from '../../../lib/cms/auth';

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  if (!requireSameOrigin(request)) {
    return jsonResponse({ ok: false, error: 'Ungültige Anfragequelle.' }, 403);
  }

  let body: { email?: string; next?: string };
  try {
    body = (await request.json()) as { email?: string; next?: string };
  } catch {
    return jsonResponse({ ok: false, error: 'Ungültiges Anfrageformat.' }, 400);
  }

  const email = normalizeEmail(String(body.email || ''));
  const nextPath = sanitizeNextPath(body.next);

  if (!isValidEmail(email)) {
    return jsonResponse({ ok: false, error: 'Bitte geben Sie eine gültige E-Mail-Adresse ein.' }, 400);
  }

  const env = await getCmsEnv();
  const secret = getSessionSecret(env);
  if (!secret) {
    return jsonResponse(
      { ok: false, error: 'Der Redaktions-Login ist auf dem Server noch nicht eingerichtet (CMS_SESSION_SECRET fehlt).' },
      503,
    );
  }

  if (!isEmailAllowed(email, env)) {
    if (import.meta.env.DEV) {
      return jsonResponse(
        { ok: false, error: 'Diese E-Mail-Adresse steht im lokalen Test nicht in CMS_ALLOWED_EMAILS.' },
        403,
      );
    }
    // In Produktion nicht verraten, welche Adressen freigeschaltet sind
    return jsonResponse({
      ok: true,
      delivery: 'sent',
      message: 'Falls Ihre E-Mail-Adresse für die Redaktion freigeschaltet ist, wurde soeben ein Anmeldelink versendet.',
    });
  }

  const token = await signToken(
    {
      email,
      exp: Math.floor(Date.now() / 1000) + MAGIC_TOKEN_TTL_SECONDS,
      purpose: 'magic',
      nonce: randomNonce(),
    },
    secret,
  );

  const origin = new URL(request.url).origin;
  const magicUrl = `${origin}/api/cms/verify?token=${encodeURIComponent(token)}&next=${encodeURIComponent(nextPath)}`;
  const fromEmail = env.CONTACT_FROM_EMAIL || 'website@geschichtsverein.ch';
  const subject = 'Ihr Anmeldelink für geschichtsverein.ch (Redaktion)';
  const textContent = [
    'Guten Tag',
    '',
    'Über den folgenden Link können Sie sich im Redaktionsmodus der Website des Geschichtsvereins Adliswil anmelden:',
    '',
    magicUrl,
    '',
    'Dieser Link ist 15 Minuten gültig. Falls Sie diese Anmeldung nicht angefordert haben, können Sie diese E-Mail ignorieren.',
    '',
    'Freundliche Grüsse',
    'Geschichtsverein Adliswil',
  ].join('\n');

  const htmlContent = `
    <div style="font-family: Georgia, serif; color: #1E1D1A; background: #FAF8F4; padding: 28px; max-width: 560px; margin: 0 auto; border: 1px solid #DCD5C5;">
      <div style="font-family: sans-serif; font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; color: #7A2E2E; margin-bottom: 10px;">
        Geschichtsverein Adliswil · Redaktion
      </div>
      <h1 style="font-size: 22px; margin: 0 0 14px 0; font-weight: 600;">Ihr persönlicher Anmeldelink</h1>
      <p style="font-size: 15px; line-height: 1.6; margin: 0 0 22px 0;">
        Klicken Sie auf die Schaltfläche unten, um den Bearbeitungsmodus direkt auf der Website zu öffnen. Dieser Link ist 15 Minuten gültig.
      </p>
      <p style="margin: 0 0 24px 0;">
        <a href="${magicUrl}" style="display: inline-block; background: #7A2E2E; color: #FAF8F4; text-decoration: none; font-family: sans-serif; font-size: 13px; font-weight: 600; padding: 12px 22px; border-radius: 3px;">
          Redaktionsmodus öffnen →
        </a>
      </p>
      <p style="font-family: sans-serif; font-size: 12px; color: #5A554C; line-height: 1.5; margin: 0;">
        Falls die Schaltfläche nicht funktioniert, kopieren Sie diese Adresse in Ihren Browser:<br/>
        <span style="word-break: break-all;">${magicUrl}</span>
      </p>
    </div>
  `.trim();

  // 1. Resend API
  if (env.RESEND_API_KEY) {
    const resendRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: `Geschichtsverein Redaktion <${fromEmail}>`,
        to: [email],
        subject,
        text: textContent,
        html: htmlContent,
      }),
    });
    if (!resendRes.ok) {
      return jsonResponse({ ok: false, error: 'Der E-Mail-Versand ist fehlgeschlagen. Bitte später erneut versuchen.' }, 502);
    }
    return jsonResponse({
      ok: true,
      delivery: 'resend',
      message: 'Wir haben Ihnen einen Anmeldelink per E-Mail gesendet. Bitte prüfen Sie Ihr Postfach (auch den Spam-Ordner).',
    });
  }

  // 2. Cloudflare Email Service
  if (env.EMAIL && typeof env.EMAIL.send === 'function') {
    try {
      await env.EMAIL.send({
        to: email,
        from: { email: fromEmail, name: 'Geschichtsverein Adliswil Redaktion' },
        subject,
        text: textContent,
        html: htmlContent,
      });
      return jsonResponse({
        ok: true,
        delivery: 'email_service',
        message: 'Wir haben Ihnen einen Anmeldelink per E-Mail gesendet. Bitte prüfen Sie Ihr Postfach.',
      });
    } catch {
      return jsonResponse({ ok: false, error: 'E-Mail-Zustellung über Cloudflare Email fehlgeschlagen.' }, 502);
    }
  }

  // 3. Lokaler Dev-Modus ohne Mail-Schlüssel: direkten Test-Link anzeigen
  if (import.meta.env.DEV) {
    return jsonResponse({
      ok: true,
      delivery: 'dev',
      devMagicLink: magicUrl,
      message: 'Lokal-Testmodus: Da kein E-Mail-Schlüssel eingerichtet ist, können Sie den Anmeldelink direkt hier anklicken.',
    });
  }

  return jsonResponse(
    { ok: false, error: 'E-Mail-Versand ist auf dem Server noch nicht eingerichtet (RESEND_API_KEY oder EMAIL-Binding fehlt).' },
    503,
  );
};
