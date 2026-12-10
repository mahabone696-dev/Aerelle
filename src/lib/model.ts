// Pure studio rules. Every action takes the current state and returns a new one,
// or throws a BookingError with a message that can be shown to the user.

export type Role = 'member' | 'owner'

/** Admin roles a studio can grant. 'owner' is the account that created the studio (and any co-owner). */
export type StaffRole = 'manager' | 'frontdesk' | 'instructor'
export type AdminRole = 'owner' | StaffRole
export const STAFF_ROLES: StaffRole[] = ['manager', 'frontdesk', 'instructor']
export const ROLE_LABEL: Record<AdminRole, string> = {
  owner: 'Owner', manager: 'Manager', frontdesk: 'Front desk', instructor: 'Instructor',
}

/** One person's admin access to a studio, granted by the owner. Stored at studios/{sid}/access/{uid}. */
export interface AccessGrant {
  userId: string
  role: StaffRole
  email: string
  name: string
  grantedAt: string
}

/** What each admin role is allowed to do. The security rules enforce the same tiers. */
export type Capability = 'overview' | 'checkin' | 'schedule' | 'editSchedule' | 'members' | 'sell' | 'moderate' | 'reports' | 'settings' | 'manageStaff'
const CAPS: Record<AdminRole, Capability[]> = {
  owner: ['overview', 'checkin', 'schedule', 'editSchedule', 'members', 'sell', 'moderate', 'reports', 'settings', 'manageStaff'],
  manager: ['overview', 'checkin', 'schedule', 'editSchedule', 'members', 'sell', 'moderate', 'reports', 'settings'],
  frontdesk: ['overview', 'checkin', 'schedule', 'editSchedule', 'members', 'sell', 'moderate'],
  instructor: ['overview', 'checkin', 'schedule'],
}
export const can = (role: AdminRole | null | undefined, cap: Capability) => !!role && CAPS[role].includes(cap)
export type PaymentMethod = 'Card' | 'Online banking' | 'Cash' | 'Bank transfer' | 'Complimentary' | 'Pay at studio' | 'DuitNow'
export type OrderSource = 'Online' | 'Front desk'
export type BookingStatus = 'booked' | 'waitlisted' | 'cancelled' | 'late-cancelled'
export type Attendance = 'attended' | 'no-show'

export interface Studio {
  id: string
  /** URL-safe name used in the studio's links, e.g. "aligne-pilates". */
  slug: string
  name: string
  location: string
  currency: string
  /** Cancelling at least this many hours before the start returns the credits to the member's package. */
  cancelHours: number
  email: string
  phone: string
  description: string
  /** Members can pay by scanning the studio's DuitNow QR; the studio confirms each payment. */
  duitnowEnabled?: boolean
  /** Account name shown next to the QR, so members can check they're paying the right account. */
  duitnowName?: string
  /** A short notice shown at the top of the public booking page while turned on. */
  bannerText?: string
  bannerActive?: boolean
}

/** A class type belongs to a group; packages unlock groups (e.g. a Reformer pack can't book Mat classes). */
export interface ClassType {
  id: string
  name: string
  group: string
  /** Credits a booking uses; new and upcoming classes of this type take it. Missing means 1. */
  credits?: number
}

export interface Staff {
  id: string
  name: string
  role: 'Instructor' | 'Front desk' | 'Manager'
  email: string
  showOnSite: boolean
  /** Pay for the payroll report: a flat amount per class taught, or per member who attended. Missing = unset. */
  payRate?: number
  payPer?: 'class' | 'attendee'
}

export interface User {
  id: string
  name: string
  email: string
  phone: string
  birthday: string // YYYY-MM-DD, or '' when unknown
  passwordHash: string // '' for members added by staff who haven't claimed their account yet
  role: Role
  joinedAt: string
}

export interface Session {
  id: string
  title: string
  group: string
  instructor: string
  room: string
  start: string // ISO timestamp
  durationMin: number
  capacity: number
  cost: number // credits deducted from a package
  seriesId?: string
  /** A group class (default) or a 1:1 appointment slot; appointments are booked privately, capacity 1. */
  kind?: 'class' | 'appointment'
}

/** A 1:1 appointment slot, booked the same way a class is (credits, package eligibility, cancellation). */
export const isAppointment = (s: Session) => s.kind === 'appointment'

export interface PackageOption {
  id: string
  name: string
  price: number
  classes: number
  validDays: number
  groups: string[]
  hidden: boolean // only staff can assign it
  trial: boolean // one trial per member
  recurring: boolean // renews monthly
  description: string
}

export interface MemberPackage {
  id: string
  userId: string
  optionId: string
  name: string
  total: number
  remaining: number
  groups: string[]
  purchasedAt: string
  expiresAt: string
  orderId: string
  /**
   * The booking that caused the last credit change, so the security rules can check a member's own credit
   * writes against a real booking: spendFor for a deduction, refundFrom for a return. Not shown in the UI.
   */
  spendFor?: string
  refundFrom?: string
}

export interface Order {
  id: string
  userId: string
  optionId: string
  name: string
  price: number
  discount: number
  net: number
  promo: string
  method: PaymentMethod
  source: OrderSource
  paid: boolean
  createdAt: string
  /** Code the member put on their DuitNow transfer so the studio can match it in its bank app. */
  reference?: string
  /** Set on a merchandise sale (not a package): which product, and how many. */
  productId?: string
  qty?: number
}

export interface Booking {
  id: string
  userId: string
  sessionId: string
  status: BookingStatus
  createdAt: string
  packageId?: string
  /** Credits taken from the package for this spot, so a cancellation returns exactly that many. */
  credits?: number
  attendance?: Attendance
  cancelledAt?: string
}

export interface Rating {
  id: string
  userId: string
  sessionId: string
  stars: number
  comment: string
  createdAt: string
}

export interface PromoCode {
  id: string
  code: string
  percentOff: number
  active: boolean
  maxUses: number // 0 = unlimited
  uses: number
}

/** A retail product the studio sells at the front desk (water, grip socks, apparel). */
export interface Product {
  id: string
  name: string
  price: number
  active: boolean
}

export interface State {
  version: 2
  studio: Studio
  classTypes: ClassType[]
  staff: Staff[]
  users: User[]
  sessions: Session[]
  bookings: Booking[]
  ratings: Rating[]
  packageOptions: PackageOption[]
  memberPackages: MemberPackage[]
  orders: Order[]
  promoCodes: PromoCode[]
  products: Product[]
}

export class BookingError extends Error {}

export const newId = () =>
  (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`).replace(/-/g, '').slice(0, 12)

const DAY = 86_400_000
export const sessionEnd = (s: Session) => new Date(new Date(s.start).getTime() + s.durationMin * 60_000)

// ---------- Queries ----------

const activeBookings = (state: State, sessionId: string) =>
  state.bookings.filter((b) => b.sessionId === sessionId && b.status === 'booked')

export const spotsLeft = (state: State, session: Session) =>
  Math.max(0, session.capacity - activeBookings(state, session.id).length)

export const waitlist = (state: State, sessionId: string) =>
  state.bookings
    .filter((b) => b.sessionId === sessionId && b.status === 'waitlisted')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))

export const userBooking = (state: State, userId: string, sessionId: string) =>
  state.bookings.find(
    (b) => b.userId === userId && b.sessionId === sessionId && (b.status === 'booked' || b.status === 'waitlisted'),
  )

export const isActivePackage = (p: MemberPackage, at: Date) => p.remaining > 0 && new Date(p.expiresAt) > at

/** Packages a member can use right now, soonest-expiring first. */
export const activePackages = (state: State, userId: string, now = new Date()) =>
  state.memberPackages
    .filter((p) => p.userId === userId && isActivePackage(p, now))
    .sort((a, b) => a.expiresAt.localeCompare(b.expiresAt))

export const classesLeft = (state: State, userId: string, now = new Date()) =>
  activePackages(state, userId, now).reduce((n, p) => n + p.remaining, 0)

/** The package a booking would draw from: covers the class group, valid on the class date, soonest expiry first. */
export function packageFor(state: State, userId: string, session: Session, now = new Date()) {
  const start = new Date(session.start)
  return state.memberPackages
    .filter(
      (p) =>
        p.userId === userId &&
        p.remaining >= session.cost &&
        new Date(p.expiresAt) > start &&
        new Date(p.purchasedAt) <= now &&
        p.groups.includes(session.group),
    )
    .sort((a, b) => a.expiresAt.localeCompare(b.expiresAt))[0]
}

export const credits = (n: number) => `${n} ${n === 1 ? 'credit' : 'credits'}`

/** Why no package can pay for this class: none covers it, or the ones that do have too few credits left. */
export function noPackageMessage(state: State, userId: string, session: Session, now = new Date(), buyHint = false) {
  const start = new Date(session.start)
  const covering = state.memberPackages.filter(
    (p) => p.userId === userId && p.remaining > 0 && new Date(p.expiresAt) > start && new Date(p.purchasedAt) <= now && p.groups.includes(session.group),
  )
  if (!covering.length) return `You need a package that covers ${session.group} classes on this date.${buyHint ? ' Buy one first.' : ''}`
  const most = Math.max(...covering.map((p) => p.remaining))
  return `This class uses ${credits(session.cost)} and your ${session.group} package has only ${credits(most)} left.${buyHint ? ' Get another package to book it.' : ''}`
}

const getUser = (state: State, userId: string) => {
  const user = state.users.find((u) => u.id === userId)
  if (!user) throw new BookingError('Account not found.')
  return user
}

const getSession = (state: State, sessionId: string) => {
  const session = state.sessions.find((s) => s.id === sessionId)
  if (!session) throw new BookingError('That class no longer exists.')
  return session
}

/** Credits a confirmed spot took. Bookings made before credits were recorded count as the historical 1. */
const spent = (b: Booking, _session: Session) => b.credits ?? 1

const adjustPackage = (pkgs: MemberPackage[], id: string | undefined, delta: number) =>
  pkgs.map((p) => (p.id === id ? { ...p, remaining: p.remaining + delta } : p))

/** Deduct `amount` credits for a booking, tagging the package so the rules can verify the spend. */
const spendPackage = (pkgs: MemberPackage[], id: string | undefined, amount: number, bookingId: string) =>
  pkgs.map((p) => (p.id === id ? { ...p, remaining: p.remaining - amount, spendFor: bookingId } : p))

/** Return `amount` credits from a cancelled booking, tagging the package so the rules can verify the refund. */
const refundPackage = (pkgs: MemberPackage[], id: string | undefined, amount: number, bookingId: string) =>
  pkgs.map((p) => (p.id === id ? { ...p, remaining: p.remaining + amount, refundFrom: bookingId } : p))

// ---------- Booking ----------

/** Books a spot, or joins the waitlist when the class is full. Credits are deducted only for a confirmed spot. */
export function book(state: State, userId: string, sessionId: string, now = new Date()): State {
  getUser(state, userId)
  const session = getSession(state, sessionId)
  if (new Date(session.start) <= now) throw new BookingError('This class has already started.')
  if (userBooking(state, userId, sessionId)) throw new BookingError('You are already on this class.')

  const full = spotsLeft(state, session) === 0
  const pkg = packageFor(state, userId, session, now)
  if (!pkg) throw new BookingError(noPackageMessage(state, userId, session, now, true))

  const booking: Booking = {
    id: newId(),
    userId,
    sessionId,
    status: full ? 'waitlisted' : 'booked',
    createdAt: now.toISOString(),
    packageId: full ? undefined : pkg.id,
    credits: full ? undefined : session.cost,
  }
  return {
    ...state,
    // A free class (0 credits) and a waitlist spot leave the package untouched.
    memberPackages: full || session.cost === 0 ? state.memberPackages : spendPackage(state.memberPackages, pkg.id, session.cost, booking.id),
    bookings: [...state.bookings, booking],
  }
}

/**
 * Cancels a booking or leaves the waitlist. A confirmed spot cancelled early enough goes back to its package,
 * and the freed spot goes to the first waitlisted member with a usable package.
 */
export function cancel(state: State, userId: string, sessionId: string, now = new Date()): State {
  const session = getSession(state, sessionId)
  const booking = userBooking(state, userId, sessionId)
  if (!booking) throw new BookingError('You have no booking on this class.')
  if (new Date(session.start) <= now) throw new BookingError('This class has already started.')

  if (booking.status === 'waitlisted') {
    return {
      ...state,
      bookings: state.bookings.map((b) =>
        b.id === booking.id ? { ...b, status: 'cancelled', cancelledAt: now.toISOString() } : b,
      ),
    }
  }

  const refunded = isFreeCancel(state, session, now)
  const amount = spent(booking, session)
  const next: State = {
    ...state,
    memberPackages: refunded && amount > 0
      ? refundPackage(state.memberPackages, booking.packageId, amount, booking.id)
      : state.memberPackages,
    bookings: state.bookings.map((b) =>
      b.id === booking.id
        ? { ...b, status: refunded ? 'cancelled' : 'late-cancelled', cancelledAt: now.toISOString() }
        : b,
    ),
  }
  return promoteWaitlist(next, session, now)
}

export const isFreeCancel = (state: State, session: Session, now = new Date()) =>
  (new Date(session.start).getTime() - now.getTime()) / 3_600_000 >= state.studio.cancelHours

function promoteWaitlist(state: State, session: Session, now: Date): State {
  for (const entry of waitlist(state, session.id)) {
    if (spotsLeft(state, session) === 0) break
    const pkg = packageFor(state, entry.userId, session, now)
    if (!pkg) continue
    state = {
      ...state,
      memberPackages: adjustPackage(state.memberPackages, pkg.id, -session.cost),
      bookings: state.bookings.map((b) => (b.id === entry.id ? { ...b, status: 'booked', packageId: pkg.id, credits: session.cost } : b)),
    }
  }
  return state
}

/**
 * Moves a waitlisted member into a freed spot. Used by the member's own device: a member can't change other
 * people's bookings, so whoever is first in line claims the spot when they next open the app.
 */
export function claimWaitlistSpot(state: State, userId: string, sessionId: string, now = new Date()): State {
  const session = getSession(state, sessionId)
  const entry = userBooking(state, userId, sessionId)
  if (!entry || entry.status !== 'waitlisted') throw new BookingError('You are not on the waitlist for this class.')
  if (new Date(session.start) <= now) throw new BookingError('This class has already started.')
  if (waitlist(state, sessionId)[0]?.id !== entry.id) throw new BookingError('Someone is ahead of you on the waitlist.')
  if (spotsLeft(state, session) === 0) throw new BookingError('The class is still full.')
  const pkg = packageFor(state, userId, session, now)
  if (!pkg) throw new BookingError(noPackageMessage(state, userId, session, now))
  return {
    ...state,
    memberPackages: session.cost === 0 ? state.memberPackages : spendPackage(state.memberPackages, pkg.id, session.cost, entry.id),
    bookings: state.bookings.map((b) => (b.id === entry.id ? { ...b, status: 'booked', packageId: pkg.id, credits: session.cost } : b)),
  }
}

/** Staff check-in. Allowed from an hour before the class starts. */
export function markAttendance(state: State, bookingId: string, attendance: Attendance | undefined, now = new Date()) {
  const booking = state.bookings.find((b) => b.id === bookingId)
  if (!booking || booking.status !== 'booked') throw new BookingError('Only confirmed bookings can be checked in.')
  const session = getSession(state, booking.sessionId)
  if (new Date(session.start).getTime() - now.getTime() > 3_600_000) {
    throw new BookingError('Check-in opens an hour before class.')
  }
  return { ...state, bookings: state.bookings.map((b) => (b.id === bookingId ? { ...b, attendance } : b)) }
}

// ---------- Ratings ----------

/** Members can rate a class once, after it has ended, if they held a spot and weren't marked a no-show. */
export function canRate(state: State, userId: string, session: Session, now = new Date()) {
  return (
    sessionEnd(session) <= now &&
    state.bookings.some(
      (b) => b.userId === userId && b.sessionId === session.id && b.status === 'booked' && b.attendance !== 'no-show',
    ) &&
    !state.ratings.some((r) => r.userId === userId && r.sessionId === session.id)
  )
}

export function rate(state: State, userId: string, sessionId: string, stars: number, comment: string, now = new Date()) {
  const session = getSession(state, sessionId)
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) throw new BookingError('Pick between 1 and 5 stars.')
  if (!canRate(state, userId, session, now)) throw new BookingError('You can only rate classes you attended, once.')
  const rating: Rating = { id: newId(), userId, sessionId, stars, comment: comment.trim(), createdAt: now.toISOString() }
  return { ...state, ratings: [...state.ratings, rating] }
}

export function averageRating(state: State, filter: (s: Session) => boolean = () => true) {
  const ids = new Set(state.sessions.filter(filter).map((s) => s.id))
  const ratings = state.ratings.filter((r) => ids.has(r.sessionId))
  if (!ratings.length) return null
  return { average: ratings.reduce((sum, r) => sum + r.stars, 0) / ratings.length, count: ratings.length }
}

/** Count of ratings per star, index 0 = 1 star. */
export const ratingDistribution = (state: State) =>
  [1, 2, 3, 4, 5].map((n) => state.ratings.filter((r) => r.stars === n).length)

// ---------- Packages and orders ----------

export function quote(state: State, optionId: string, promoCode = '') {
  const option = state.packageOptions.find((p) => p.id === optionId)
  if (!option) throw new BookingError('Unknown package.')
  const code = promoCode.trim().toUpperCase()
  let discount = 0
  if (code) {
    const promo = state.promoCodes.find((p) => p.code === code)
    if (!promo || !promo.active) throw new BookingError('That promo code is not valid.')
    if (promo.maxUses && promo.uses >= promo.maxUses) throw new BookingError('That promo code has been fully used.')
    discount = Math.round(option.price * promo.percentOff) / 100
  }
  return { option, price: option.price, discount, net: Math.max(0, option.price - discount), promo: code }
}

export const hasUsedTrial = (state: State, userId: string) =>
  state.orders.some((o) => o.userId === userId && state.packageOptions.find((p) => p.id === o.optionId)?.trial)

export interface PurchaseInput {
  promo?: string
  method?: PaymentMethod
  source?: OrderSource
  paid?: boolean
  /** Code the member puts in their transfer note, so the studio can match the payment. */
  reference?: string
}

/** A short code for a DuitNow transfer note, e.g. "AP-4821" (studio initials + 4 digits). */
export function paymentReference(studioName: string) {
  const letters = studioName.normalize('NFD').replace(/[^A-Za-z ]/g, '').split(/\s+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 3).toUpperCase() || 'PAY'
  return `${letters}-${String(Math.floor(1000 + Math.random() * 9000))}`
}

/** Sells a package. Members buy online; staff can also assign hidden packages and record unpaid ones. */
export function purchase(state: State, userId: string, optionId: string, input: PurchaseInput = {}, now = new Date()) {
  getUser(state, userId)
  const { option, price, discount, net, promo } = quote(state, optionId, input.promo)
  const source = input.source ?? 'Online'
  if (option.hidden && source === 'Online') throw new BookingError('This package is not available online.')
  if (option.trial && hasUsedTrial(state, userId)) throw new BookingError('Trial packages are one per member.')

  const order: Order = {
    id: newId(),
    userId,
    optionId,
    name: option.name,
    price,
    discount,
    net,
    promo,
    method: input.method ?? (net === 0 ? 'Complimentary' : 'Card'),
    source,
    paid: input.paid ?? true,
    createdAt: now.toISOString(),
    ...(input.reference ? { reference: input.reference } : {}),
  }
  const pkg: MemberPackage = {
    id: newId(),
    userId,
    optionId,
    name: option.name,
    total: option.classes,
    remaining: option.classes,
    groups: option.groups,
    purchasedAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + option.validDays * DAY).toISOString(),
    orderId: order.id,
  }
  return {
    ...state,
    orders: [...state.orders, order],
    memberPackages: [...state.memberPackages, pkg],
    promoCodes: promo ? state.promoCodes.map((p) => (p.code === promo ? { ...p, uses: p.uses + 1 } : p)) : state.promoCodes,
  }
}

export const markOrderPaid = (state: State, orderId: string, method: PaymentMethod): State => ({
  ...state,
  orders: state.orders.map((o) => (o.id === orderId ? { ...o, paid: true, method } : o)),
})

/** Correct a sale after the fact: its payment method, amount collected, and paid state. */
export function editOrder(state: State, orderId: string, patch: { method: PaymentMethod; net: number; paid: boolean }): State {
  const order = state.orders.find((o) => o.id === orderId)
  if (!order) throw new BookingError('That sale no longer exists.')
  if (patch.net < 0) throw new BookingError('Amount cannot be negative.')
  return { ...state, orders: state.orders.map((o) => (o.id === orderId ? { ...o, ...patch } : o)) }
}

/**
 * Voids a sale: removes the order and the package it bought, frees any promo use, and cancels any bookings
 * that were made with that package (they can't stand once the package is gone). Use to undo a wrong sale.
 */
export function voidOrder(state: State, orderId: string): State {
  const order = state.orders.find((o) => o.id === orderId)
  if (!order) throw new BookingError('That sale no longer exists.')
  const pkg = state.memberPackages.find((p) => p.orderId === orderId)
  const now = new Date().toISOString()
  return {
    ...state,
    orders: state.orders.filter((o) => o.id !== orderId),
    memberPackages: state.memberPackages.filter((p) => p.orderId !== orderId),
    bookings: pkg
      ? state.bookings.map((b) =>
          b.packageId === pkg.id && (b.status === 'booked' || b.status === 'waitlisted')
            ? { ...b, status: 'cancelled', cancelledAt: now }
            : b,
        )
      : state.bookings,
    promoCodes: order.promo
      ? state.promoCodes.map((p) => (p.code === order.promo ? { ...p, uses: Math.max(0, p.uses - 1) } : p))
      : state.promoCodes,
  }
}

/** Add or update a retail product. */
export function saveProduct(state: State, product: Product): State {
  if (!product.name.trim()) throw new BookingError('Give the product a name.')
  if (product.price < 0) throw new BookingError('Price cannot be negative.')
  const exists = state.products.some((p) => p.id === product.id)
  return {
    ...state,
    products: exists ? state.products.map((p) => (p.id === product.id ? product : p)) : [...state.products, product],
  }
}

export const removeProduct = (state: State, id: string): State => ({ ...state, products: state.products.filter((p) => p.id !== id) })

/** Records a merchandise sale as an order (no package, no credits). `userId` is '' for a walk-in. */
export function sellProduct(
  state: State,
  productId: string,
  input: { userId?: string; method?: PaymentMethod; paid?: boolean; qty?: number } = {},
  now = new Date(),
): State {
  const product = state.products.find((p) => p.id === productId)
  if (!product) throw new BookingError('That product no longer exists.')
  const qty = Math.max(1, Math.floor(input.qty ?? 1))
  const net = product.price * qty
  const order: Order = {
    id: newId(),
    userId: input.userId ?? '',
    optionId: '',
    name: qty > 1 ? `${product.name} ×${qty}` : product.name,
    price: net,
    discount: 0,
    net,
    promo: '',
    method: input.method ?? (net === 0 ? 'Complimentary' : 'Cash'),
    source: 'Front desk',
    paid: input.paid ?? true,
    createdAt: now.toISOString(),
    productId,
    qty,
  }
  return { ...state, orders: [...state.orders, order] }
}

export function savePackageOption(state: State, option: PackageOption): State {
  if (!option.name.trim()) throw new BookingError('Give the package a name.')
  if (option.classes < 1) throw new BookingError('A package needs at least 1 credit.')
  if (option.validDays < 1) throw new BookingError('Validity must be at least 1 day.')
  if (option.price < 0) throw new BookingError('Price cannot be negative.')
  if (!option.groups.length) throw new BookingError('Pick at least one class group.')
  const exists = state.packageOptions.some((p) => p.id === option.id)
  return {
    ...state,
    packageOptions: exists
      ? state.packageOptions.map((p) => (p.id === option.id ? option : p))
      : [...state.packageOptions, option],
  }
}

export function savePromo(state: State, code: string, percentOff: number, maxUses: number): State {
  const clean = code.trim().toUpperCase()
  if (!/^[A-Z0-9_-]{3,20}$/.test(clean)) throw new BookingError('Codes are 3–20 letters or numbers.')
  if (!(percentOff > 0 && percentOff <= 100)) throw new BookingError('Discount must be between 1 and 100%.')
  if (state.promoCodes.some((p) => p.code === clean)) throw new BookingError('That code already exists.')
  return { ...state, promoCodes: [...state.promoCodes, { id: newId(), code: clean, percentOff, active: true, maxUses, uses: 0 }] }
}

// ---------- Members ----------

export function addMember(state: State, input: { name: string; email: string; phone: string; birthday: string }, now = new Date()) {
  const email = input.email.trim().toLowerCase()
  if (!input.name.trim()) throw new BookingError('Enter a name.')
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new BookingError('Enter a valid email.')
  if (state.users.some((u) => u.email.toLowerCase() === email)) throw new BookingError('A member with that email exists.')
  const user: User = {
    id: newId(),
    name: input.name.trim(),
    email,
    phone: input.phone.trim(),
    birthday: input.birthday,
    passwordHash: '',
    role: 'member',
    joinedAt: now.toISOString(),
  }
  return { ...state, users: [...state.users, user] }
}

// ---------- Schedule ----------

export type SessionDraft = Omit<Session, 'id' | 'seriesId'>

/** Adds a class, optionally repeating weekly for a number of weeks (one series). */
export function addSession(state: State, draft: SessionDraft, repeatWeeks = 1): State {
  if (!draft.title.trim()) throw new BookingError('Pick a class.')
  if (!draft.instructor.trim()) throw new BookingError('Pick an instructor.')
  if (Number.isNaN(new Date(draft.start).getTime())) throw new BookingError('Pick a valid start time.')
  if (draft.capacity < 1) throw new BookingError('Capacity must be at least 1.')
  if (draft.durationMin < 5) throw new BookingError('Duration must be at least 5 minutes.')
  if (draft.cost < 0) throw new BookingError('Credits cannot be negative.')
  if (repeatWeeks < 1 || repeatWeeks > 52) throw new BookingError('Repeat between 1 and 52 weeks.')
  const seriesId = repeatWeeks > 1 ? newId() : undefined
  const added: Session[] = []
  for (let w = 0; w < repeatWeeks; w++) {
    const start = new Date(draft.start)
    start.setDate(start.getDate() + 7 * w)
    added.push({ ...draft, id: newId(), start: start.toISOString(), seriesId })
  }
  return { ...state, sessions: [...state.sessions, ...added] }
}

/**
 * Sets how many credits a class type uses, for upcoming classes of that type too. Existing bookings keep
 * what they paid, so a cancellation returns the right number.
 */
export function setClassTypeCredits(state: State, typeId: string, credits: number, now = new Date()): State {
  const type = state.classTypes.find((c) => c.id === typeId)
  if (!type) throw new BookingError('Class type not found.')
  if (!Number.isInteger(credits) || credits < 0 || credits > 50) throw new BookingError('Credits must be a whole number from 0 to 50.')
  const changing = new Map(
    state.sessions.filter((s) => s.title === type.name && new Date(s.start) > now && s.cost !== credits).map((s) => [s.id, s]),
  )
  return {
    ...state,
    classTypes: state.classTypes.map((c) => (c.id === typeId ? { ...c, credits } : c)),
    sessions: state.sessions.map((s) => (changing.has(s.id) ? { ...s, cost: credits } : s)),
    bookings: state.bookings.map((b) => {
      const s = changing.get(b.sessionId)
      return s && b.status === 'booked' && b.credits === undefined ? { ...b, credits: s.cost } : b
    }),
  }
}

/** Removes a class and returns the credits to everyone holding a confirmed spot. */
/**
 * Edits a single class/appointment. Time, instructor, room, duration, capacity, class type and credit cost
 * can all change, even after people have booked. Capacity can't drop below the number already booked.
 * Members who already booked keep the credits they paid; the new cost applies only to future bookings.
 */
export function editSession(state: State, sessionId: string, draft: SessionDraft): State {
  getSession(state, sessionId) // throws if the class no longer exists
  if (!draft.title.trim()) throw new BookingError('Pick a class.')
  if (!draft.instructor.trim()) throw new BookingError('Pick an instructor.')
  if (Number.isNaN(new Date(draft.start).getTime())) throw new BookingError('Pick a valid start time.')
  if (draft.durationMin < 5) throw new BookingError('Duration must be at least 5 minutes.')
  if (draft.cost < 0) throw new BookingError('Credits cannot be negative.')
  const booked = activeBookings(state, sessionId).length
  if (draft.capacity < Math.max(1, booked)) {
    throw new BookingError(booked ? `Capacity can't be below the ${booked} already booked.` : 'Capacity must be at least 1.')
  }
  return {
    ...state,
    sessions: state.sessions.map((s) => (s.id === sessionId ? { ...s, ...draft, id: s.id, seriesId: s.seriesId } : s)),
  }
}

export function removeSession(state: State, sessionId: string, now = new Date()): State {
  const session = getSession(state, sessionId)
  let memberPackages = state.memberPackages
  for (const b of activeBookings(state, sessionId)) memberPackages = adjustPackage(memberPackages, b.packageId, spent(b, session))
  return {
    ...state,
    memberPackages,
    sessions: state.sessions.filter((s) => s.id !== sessionId),
    bookings: state.bookings.map((b) =>
      b.sessionId === sessionId && (b.status === 'booked' || b.status === 'waitlisted')
        ? { ...b, status: 'cancelled', cancelledAt: now.toISOString() }
        : b,
    ),
  }
}

export const groupsOf = (state: State) => [...new Set(state.classTypes.map((c) => c.group))]
