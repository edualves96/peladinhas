const FROM = { email: 'noreply@5aside.site', name: '5aside' }
const appUrl = Deno.env.get('APP_URL') ?? 'https://5aside.site'

const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')

const WHY = {
  alert: 'Recebes este email porque não tens as notificações ligadas. Liga-as na app, ou desliga os emails no Perfil.',
  /** Alerts about the plan always go by email: to the team's admin, or to the Gestores when a team asks for it. */
  plan: 'Recebes este email porque és admin da equipa.',
  request: 'Recebes este email porque geres a 5aside.',
  tournament: 'Recebes este email porque organizas o torneio.',
}

/** Same look as the login code (supabase/templates/login_code.html). */
const html = (title: string, body: string, link: string, why: string) => `<!doctype html>
<html lang="pt-PT">
  <body style="margin:0;padding:24px;background:#0B0E13;font-family:Inter,Arial,sans-serif;color:#F1F3F6">
    <div style="max-width:420px;margin:0 auto;padding:24px;border-radius:14px;background:#151A21;border:1px solid #262D38">
      <p style="margin:0 0 4px;font-size:13px;font-weight:700;color:#98A2B3">5aside</p>
      <h1 style="margin:0 0 12px;font-size:20px;line-height:1.3;color:#F1F3F6">${escape(title)}</h1>
      <p style="margin:0 0 20px;font-size:15px;line-height:1.5;color:#D0D5DD">${escape(body)}</p>
      <p style="margin:0 0 20px"><a href="${escape(link)}" style="display:inline-block;padding:12px 20px;border-radius:10px;background:#C8F03C;color:#0B0E13;font-size:15px;font-weight:700;text-decoration:none">Abrir na app</a></p>
      <p style="margin:0;font-size:12px;line-height:1.5;color:#98A2B3">${why}</p>
    </div>
  </body>
</html>`

export type EmailResult = { result: 'sent' } | { result: 'retry' | 'refused'; error: string }

/** `id` is the alert's: the email service won't send the same one twice, even if we ask again. */
export async function sendEmail(id: string, to: string, title: string, body: string, path: string, reason: keyof typeof WHY): Promise<EmailResult> {
  const why = WHY[reason]
  const link = appUrl + path
  const text = `${title}\n\n${body}\n\n${link}\n\n${why}`
  // On this computer emails go to the local inbox (Mailpit), never to real people.
  const mailpit = Deno.env.get('MAILPIT_URL')
  const key = Deno.env.get('RESEND_API_KEY')
  if (!mailpit && !key) return { result: 'refused', error: 'email: RESEND_API_KEY is not set' }
  try {
    const response = mailpit
      ? await fetch(`${mailpit}/api/v1/send`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ From: { Email: FROM.email, Name: FROM.name }, To: [{ Email: to }], Subject: title, HTML: html(title, body, link, why), Text: text }),
          signal: AbortSignal.timeout(10_000),
        })
      : await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${key}`, 'idempotency-key': id },
          body: JSON.stringify({ from: `${FROM.name} <${FROM.email}>`, to, subject: title, html: html(title, body, link, why), text }),
          signal: AbortSignal.timeout(10_000),
        })
    const reply = await response.text()
    // 409: this one was already sent, by an earlier try whose answer got lost.
    if (response.ok || response.status === 409) return { result: 'sent' }
    return { result: response.status === 429 || response.status >= 500 ? 'retry' : 'refused', error: `email: ${response.status} ${reply.slice(0, 200)}` }
  } catch (error) {
    return { result: 'retry', error: `email: ${error}` }
  }
}
