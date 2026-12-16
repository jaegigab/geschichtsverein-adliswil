import type { APIRoute } from 'astro';

export const prerender = false;

interface KontaktEnv {
  RESEND_API_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
  CONTACT_TO_EMAIL?: string;
  CONTACT_FROM_EMAIL?: string;
  EMAIL?: {
    send: (message: unknown) => Promise<void>;
  };
}

interface ContactPayload {
  name: string;
  email: string;
  telefon?: string;
  betreff?: string;
  nachricht: string;
  website?: string;
  turnstileToken?: string;
}

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

async function parseBody(request: Request): Promise<ContactPayload | null> {
  const ctype = request.headers.get('content-type') || '';
  try {
    if (ctype.includes('application/json')) {
      const data = await request.json() as Record<string, unknown>;
      return {
        name: String(data.name || '').trim(),
        email: String(data.email || '').trim(),
        telefon: String(data.telefon || '').trim(),
        betreff: String(data.betreff || '').trim(),
        nachricht: String(data.nachricht || '').trim(),
        website: String(data.website || '').trim(),
        turnstileToken: String(data.turnstileToken || '').trim(),
      };
    }
    const fd = await request.formData();
    return {
      name: String(fd.get('name') || '').trim(),
      email: String(fd.get('email') || '').trim(),
      telefon: String(fd.get('telefon') || '').trim(),
      betreff: String(fd.get('betreff') || '').trim(),
      nachricht: String(fd.get('nachricht') || '').trim(),
      website: String(fd.get('website') || '').trim(),
      turnstileToken: String(fd.get('cf-turnstile-response') || '').trim(),
    };
  } catch {
    return null;
  }
}

export const POST: APIRoute = async ({ request }) => {
  const payload = await parseBody(request);
  if (!payload) {
    return jsonResponse({ ok: false, error: 'Ungültiges Anfrageformat.' }, 400);
  }

  // Honeypot check: silent 200 OK for bots
  if (payload.website) {
    return jsonResponse({ ok: true, delivery: 'accepted' });
  }

  if (!payload.name || payload.name.length > 160) {
    return jsonResponse({ ok: false, error: 'Bitte geben Sie einen gültigen Namen an.' }, 400);
  }
  if (!isValidEmail(payload.email) || payload.email.length > 200) {
    return jsonResponse({ ok: false, error: 'Bitte geben Sie eine gültige E-Mail-Adresse an.' }, 400);
  }
  if (!payload.nachricht || payload.nachricht.length < 5 || payload.nachricht.length > 4000) {
    return jsonResponse({ ok: false, error: 'Bitte geben Sie eine Nachricht (5–4000 Zeichen) ein.' }, 400);
  }

  let cfEnv: KontaktEnv = {};
  try {
    const cfModId = 'cloudflare:workers';
    const mod = await import(/* @vite-ignore */ cfModId);
    cfEnv = (mod.env ?? {}) as unknown as KontaktEnv;
  } catch {
    // Im lokalen Node-Dev-Modus ohne Cloudflare-Worker-Umgebung
  }

  // Optional Turnstile check when secret is configured
  const turnstileSecret = cfEnv.TURNSTILE_SECRET_KEY;
  if (turnstileSecret) {
    if (!payload.turnstileToken) {
      return jsonResponse({ ok: false, error: 'Bitte bestätigen Sie die Sicherheitsprüfung.' }, 400);
    }
    const verifyRes = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        secret: turnstileSecret,
        response: payload.turnstileToken,
      }),
    });
    const verifyJson = (await verifyRes.json()) as { success?: boolean };
    if (!verifyJson.success) {
      return jsonResponse({ ok: false, error: 'Sicherheitsprüfung fehlgeschlagen. Bitte erneut versuchen.' }, 400);
    }
  }

  const toEmail = cfEnv.CONTACT_TO_EMAIL || 'info@geschichtsverein.ch';
  const fromEmail = cfEnv.CONTACT_FROM_EMAIL || 'website@geschichtsverein.ch';
  const subject = payload.betreff || 'Anfrage über geschichtsverein.ch';
  const textBody = [
    `Neue Nachricht über geschichtsverein.ch`,
    `----------------------------------------`,
    `Name:    ${payload.name}`,
    `E-Mail:  ${payload.email}`,
    payload.telefon ? `Telefon: ${payload.telefon}` : null,
    `Betreff: ${subject}`,
    ``,
    payload.nachricht,
  ]
    .filter(Boolean)
    .join('\n');

  // 1. Resend API if configured
  if (cfEnv.RESEND_API_KEY) {
    const resendRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfEnv.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: `Geschichtsverein Website <${fromEmail}>`,
        to: [toEmail],
        reply_to: payload.email,
        subject: `[Geschichtsverein] ${subject}`,
        text: textBody,
      }),
    });
    if (!resendRes.ok) {
      return jsonResponse({ ok: false, error: 'E-Mail-Dienst vorübergehend nicht erreichbar.' }, 502);
    }
    return jsonResponse({ ok: true, delivery: 'resend' });
  }

  // 2. Cloudflare Email Service binding if configured
  if (cfEnv.EMAIL && typeof cfEnv.EMAIL.send === 'function') {
    try {
      await cfEnv.EMAIL.send({
        to: toEmail,
        from: { email: fromEmail, name: 'Geschichtsverein Adliswil Website' },
        replyTo: payload.email,
        subject: `[Geschichtsverein] ${subject}`,
        text: textBody,
      });
      return jsonResponse({ ok: true, delivery: 'email_service' });
    } catch {
      return jsonResponse({ ok: false, error: 'E-Mail-Zustellung über Cloudflare Email fehlgeschlagen.' }, 502);
    }
  }

  // 3. Clean fallback with prefilled mailto: before mail credentials are configured
  const mailto = `mailto:${encodeURIComponent(toEmail)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(textBody)}`;
  return jsonResponse({ ok: true, delivery: 'fallback', mailto });
};
