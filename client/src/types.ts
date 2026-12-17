export type Me = {
  person: { id: string; name: string; email: string; organizer: boolean }
  event: {
    id: string
    name: string
    eventDate: string | null
    budgetCents: number
    currency: string
    message: string
    drawn: boolean
  }
  group: { name: string }[]
}

export type Gift = {
  id: string
  name: string
  priceCents: number
  imageUrl: string | null
  productUrl: string | null
  note: string
  position: number
}

export type GiftOption = {
  id: string
  title: string
  note: string
  position: number
  gifts: Gift[]
}

export type Wishlist = {
  budgetCents: number
  currency: string
  options: GiftOption[]
}

export type Match = {
  drawn: boolean
  missing?: boolean
  budgetCents: number
  currency: string
  receiver?: { name: string }
  options?: GiftOption[]
}

export type DashboardPerson = {
  id: string
  name: string
  email: string
  organizer: boolean
  confirmed: boolean
  ready: boolean
  link: string
  mailStatus: 'sent' | 'link' | 'failed' | null
}

export type Dashboard = {
  mail: boolean
  mailFrom: string | null
  people: DashboardPerson[]
  exclusions: { id: string; aId: string; bId: string; aName: string; bName: string }[]
}

export type MailRow = {
  id: string
  to: string
  subject: string
  body: string
  status: 'sent' | 'link' | 'failed'
  createdAt: string
  link: string | null
}

export type Invite = {
  name: string
  email: string
  confirmed: boolean
  eventName: string
  eventDate: string | null
  budgetCents: number
  currency: string
  message: string
  drawn: boolean
  closed: boolean
}

export type Preview = {
  ok: boolean
  name?: string
  priceCents?: number | null
  imageUrl?: string | null
  productUrl?: string
  source?: string | null
  warning?: string | null
  error?: string | null
}
