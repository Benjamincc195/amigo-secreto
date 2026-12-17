import nodemailer from 'nodemailer'
import crypto from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { db } from './db.mjs'

const envPath = join(dirname(fileURLToPath(import.meta.url)), '..', '.env')
const MAIL_KEYS = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'MAIL_FROM']

export function appUrl() {
  return (process.env.APP_URL || 'http://localhost:5173').replace(/\/$/, '')
}

export function joinLink(token) {
  return `${appUrl()}/#/join/${token}`
}

export function smtpReady() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS)
}

function transport() {
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: Number(process.env.SMTP_PORT || 587) === 465,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  })
}

function writeEnv(updates) {
  const current = existsSync(envPath) ? readFileSync(envPath, 'utf8') : ''
  let text = current.replace(/\r\n/g, '\n')
  for (const [key, value] of Object.entries(updates)) {
    const line = `${key}=${value}`
    const pattern = new RegExp(`^${key}=.*$`, 'm')
    text = pattern.test(text) ? text.replace(pattern, line) : `${text.replace(/\s*$/, '')}\n${line}`
  }
  writeFileSync(envPath, `${text.replace(/\s*$/, '')}\n`)
}

export function mailFrom() {
  return smtpReady() ? process.env.SMTP_USER : null
}

const PROVIDERS = {
  gmx: {
    domains: ['gmx.com', 'gmx.us'],
    host: 'mail.gmx.com',
    port: '587',
    hint: 'En GMX activa el acceso por otros programas, en la configuración del correo, y usa la clave normal.',
  },
  'gmx-eu': {
    domains: ['gmx.net', 'gmx.de', 'gmx.es', 'gmx.at', 'gmx.ch'],
    host: 'mail.gmx.net',
    port: '587',
    hint: 'En GMX activa el acceso por otros programas y usa la clave normal.',
  },
  outlook: {
    domains: ['outlook.com', 'outlook.es', 'hotmail.com', 'hotmail.es', 'live.com', 'live.es', 'msn.com'],
    host: 'smtp-mail.outlook.com',
    port: '587',
    hint: 'Outlook a veces rechaza la clave normal. Si pasa, crea una clave de aplicación en la seguridad de la cuenta.',
  },
  yahoo: {
    domains: ['yahoo.com', 'yahoo.es', 'yahoo.com.mx', 'yahoo.com.pe', 'ymail.com', 'rocketmail.com'],
    host: 'smtp.mail.yahoo.com',
    port: '465',
    hint: 'Yahoo pide una contraseña de aplicación, no la clave con la que entras al correo.',
  },
  gmail: {
    domains: ['gmail.com', 'googlemail.com'],
    host: 'smtp.gmail.com',
    port: '587',
    hint: 'Gmail pide una contraseña de aplicación de 16 letras, con la verificación en 2 pasos activada.',
  },
}

export function providerFor(email) {
  const domain = String(email || '').split('@')[1] || ''
  return Object.entries(PROVIDERS).find(([, item]) => item.domains.includes(domain))?.[0] || null
}

export async function connectMailbox(email, password) {
  const providerId = providerFor(email)
  const provider = providerId ? PROVIDERS[providerId] : null
  if (!provider) {
    throw new Error('Ese correo no es de un servicio gratis que podamos usar. Sirve GMX, Outlook, Hotmail, Yahoo o Gmail.')
  }
  const secret = providerId === 'gmail' || providerId === 'yahoo'
    ? String(password || '').replace(/\s/g, '')
    : String(password || '')
  if (providerId === 'gmail' && secret.length !== 16) {
    throw new Error('En Gmail la contraseña de aplicación son 16 letras. No uses la clave con la que entras.')
  }
  if (secret.trim().length < 6) throw new Error('Falta la clave del correo.')
  const previous = Object.fromEntries(MAIL_KEYS.map((key) => [key, process.env[key]]))
  process.env.SMTP_HOST = provider.host
  process.env.SMTP_PORT = provider.port
  process.env.SMTP_USER = email
  process.env.SMTP_PASS = secret
  process.env.MAIL_FROM = `Amigo Secreto <${email}>`
  try {
    await transport().verify()
  } catch (err) {
    for (const key of MAIL_KEYS) {
      if (previous[key] == null) delete process.env[key]
      else process.env[key] = previous[key]
    }
    const detail = err instanceof Error ? err.message : ''
    console.error('smtp', detail)
    if (/535|534|BadCredentials|Invalid login|Username and Password not accepted|Authentication/i.test(detail)) {
      throw new Error(`El correo no aceptó esa clave. ${provider.hint}`)
    }
    throw new Error(`No pude conectar con ese correo. ${provider.hint}`)
  }
  writeEnv({
    SMTP_HOST: provider.host,
    SMTP_PORT: provider.port,
    SMTP_USER: email,
    SMTP_PASS: secret,
    MAIL_FROM: `Amigo Secreto <${email}>`,
  })
}

export async function deliver({ eventId, to, subject, body, link }) {
  let status = 'link'
  let error = null
  if (smtpReady()) {
    try {
      await transport().sendMail({
        from: process.env.MAIL_FROM || process.env.SMTP_USER,
        to,
        subject,
        text: body,
      })
      status = 'sent'
    } catch (err) {
      status = 'failed'
      error = 'No se pudo enviar. Copia el enlace.'
      console.error('mail', err instanceof Error ? err.message : err)
    }
  }
  const id = crypto.randomUUID()
  db.prepare(`
    INSERT INTO messages (id, event_id, to_email, subject, body, link, status, error, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, eventId, to, subject, body, link, status, error, new Date().toISOString())
  return { id, status, link, error }
}

export function inviteMail({ name, organizer, event, budget, date, message, link }) {
  const lines = [
    `Hola ${name},`,
    '',
    `${organizer} te invitó al amigo secreto de "${event}".`,
    `El presupuesto es ${budget} por persona.`,
  ]
  if (date) lines.push(`La entrega es el ${date}.`)
  if (message) lines.push('', message)
  lines.push(
    '',
    'Entra por aquí para confirmar y dejar tus ideas de regalo:',
    link,
    '',
    'Puedes dejar una o varias opciones. En cada una los regalos se suman y ves si caben.',
    'Si una se pasa del presupuesto, tu amigo secreto lee que tú pones la diferencia.',
    'Solo la persona que te toque podrá ver lo que pidas.',
    '',
    'Si no ibas a participar, ignora este correo.',
  )
  return { subject: `Te invitaron al amigo secreto de ${event}`, body: lines.join('\n') }
}

export function confirmMail({ name, event, budget, link }) {
  return {
    subject: `Ya estás en ${event}`,
    body: [
      `Hola ${name},`,
      '',
      `Ya estás dentro de "${event}". Qué gusto.`,
      '',
      'Entra cuando quieras a dejar tus regalos:',
      link,
      '',
      `Cada opción puede ser un regalo o varios que se suman. La página te avisa si te pasas del presupuesto de ${budget}.`,
      'Si te pasas, tu amigo secreto ve que tú pones la diferencia.',
    ].join('\n'),
  }
}

export function drawMail({ name, event, link }) {
  return {
    subject: `Ya hay sorteo en ${event}`,
    body: [
      `Hola ${name},`,
      '',
      `Ya se hizo el sorteo de "${event}".`,
      '',
      'Entra para ver a quién te tocó y qué le haría ilusión recibir:',
      link,
      '',
      'El nombre va solo en tu página, no en este correo.',
      'Nadie más puede ver a quién te tocó, ni lo que pediste.',
    ].join('\n'),
  }
}

export function loginMail({ name, event, link }) {
  return {
    subject: `Tu enlace para volver a ${event}`,
    body: [
      `Hola ${name},`,
      '',
      `Aquí tienes tu enlace para volver a "${event}":`,
      link,
      '',
      'No lo reenvíes: con él se entra a tu lugar.',
    ].join('\n'),
  }
}
