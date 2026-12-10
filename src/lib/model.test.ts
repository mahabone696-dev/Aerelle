import { describe, expect, it } from 'vitest'
import {
  addSession, book, canRate, claimWaitlistSpot, cancel, classesLeft, editOrder, editSession, isAppointment, markAttendance, markOrderPaid, noPackageMessage, saveProduct, sellProduct, setClassTypeCredits, packageFor, paymentReference, purchase, quote, rate, voidOrder,
  removeSession, savePromo, spotsLeft, userBooking, type PackageOption, type Session, type State,
} from './model'
import { bookingReport, cancellationReport, membershipReport, merchandiseReport, payrollReport, revenueReport, salesReport } from './reports'
import { seedState } from './seed'

const NOW = new Date('2026-10-12T08:00:00Z')
const inHours = (h: number) => new Date(NOW.getTime() + h * 3_600_000).toISOString()

const option = (id: string, groups: string[], extra: Partial<PackageOption> = {}): PackageOption => ({
  id, name: id, price: 100, classes: 5, validDays: 30, groups, hidden: false, trial: false, recurring: false, description: '', ...extra,
})
const session = (id: string, group: string, startH: number, capacity = 1): Session => ({
  id, title: `${group} class`, group, instructor: 'Nicky', room: 'A', start: inHours(startH), durationMin: 60, capacity, cost: 1,
})

/** Three members; u0..u2 each hold a 2-class Mat pack, u0 also a Reformer pack. */
function world(capacity = 1): State {
  let s: State = {
    version: 2,
    studio: { id: 'st', slug: 'test', name: 'Test', location: 'A', currency: 'RM', cancelHours: 12, email: '', phone: '', description: '' },
    classTypes: [],
    staff: [],
    users: [0, 1, 2].map((i) => ({ id: `u${i}`, name: `U${i}`, email: `u${i}@x.t`, phone: '', birthday: '', passwordHash: 'x', role: 'member' as const, joinedAt: NOW.toISOString() })),
    sessions: [session('future', 'Mat', 48, capacity), session('soon', 'Mat', 2, capacity), session('past', 'Mat', -3, capacity), session('ref', 'Reformer', 48, capacity)],
    bookings: [],
    ratings: [],
    packageOptions: [
      option('mat2', ['Mat'], { classes: 2 }),
      option('ref', ['Reformer']),
      option('trial', ['Mat'], { trial: true, price: 48, classes: 1 }),
      option('staff', ['Mat'], { hidden: true }),
    ],
    memberPackages: [],
    orders: [],
    promoCodes: [{ id: 'p', code: 'TEN', percentOff: 10, active: true, maxUses: 1, uses: 0 }],
    products: [],
  }
  const before = new Date(NOW.getTime() - 86_400_000)
  for (const u of ['u0', 'u1', 'u2']) s = purchase(s, u, 'mat2', {}, before)
  return purchase(s, 'u0', 'ref', {}, before)
}
const left = (s: State, u: string) => classesLeft(s, u, NOW)

describe('booking with packages', () => {
  it('deducts from a package covering the class group', () => {
    const s = book(world(), 'u0', 'future', NOW)
    expect(left(s, 'u0')).toBe(6) // 2 mat + 5 reformer - 1
    expect(s.bookings[0].packageId).toBe(s.memberPackages.find((p) => p.userId === 'u0' && p.optionId === 'mat2')!.id)
  })

  it('refuses a class its packages do not cover', () => {
    expect(() => book(world(), 'u1', 'ref', NOW)).toThrow(/Reformer/)
  })

  it('ignores packages that expire before the class', () => {
    const s = world()
    s.memberPackages = s.memberPackages.map((p) => ({ ...p, expiresAt: inHours(24) }))
    expect(packageFor(s, 'u0', s.sessions[0], NOW)).toBeUndefined()
  })

  it('waitlists for free when full and rejects double booking or started classes', () => {
    let s = book(world(), 'u0', 'future', NOW)
    s = book(s, 'u1', 'future', NOW)
    expect(s.bookings[1].status).toBe('waitlisted')
    expect(left(s, 'u1')).toBe(2)
    expect(() => book(s, 'u0', 'future', NOW)).toThrow(/already/)
    expect(() => book(world(), 'u0', 'past', NOW)).toThrow(/started/)
  })
})

describe('credits', () => {
  it('a class can use more than one credit; too few credits says so', () => {
    let s = world(5)
    s = { ...s, sessions: s.sessions.map((x) => (x.id === 'future' ? { ...x, cost: 2 } : x)) }
    s = book(s, 'u1', 'future', NOW)
    expect(left(s, 'u1')).toBe(0)
    s = { ...s, sessions: s.sessions.map((x) => (x.id === 'ref' ? { ...x, cost: 99 } : x)) }
    expect(() => book(s, 'u0', 'ref', NOW)).toThrow('This class uses 99 credits and your Reformer package has only')
    expect(noPackageMessage(s, 'u2', s.sessions.find((x) => x.id === 'ref')!, NOW)).toMatch(/need a package that covers Reformer/)
    s = cancel(s, 'u1', 'future', NOW)
    expect(left(s, 'u1')).toBe(2)
  })

  it('an appointment slot books like a class, uses credits, and is full after one booking', () => {
    let s = world(1)
    s = { ...s, sessions: s.sessions.map((x) => (x.id === 'future' ? { ...x, kind: 'appointment' as const, capacity: 1 } : x)) }
    const appt = s.sessions.find((x) => x.id === 'future')!
    expect(isAppointment(appt)).toBe(true)
    s = book(s, 'u1', 'future', NOW)
    expect(left(s, 'u1')).toBe(1) // one Mat credit used (started with 2)
    expect(spotsLeft(s, s.sessions.find((x) => x.id === 'future')!)).toBe(0)
    // A second member can't take the same 1:1 slot (goes to waitlist, no credit spent).
    s = book(s, 'u2', 'future', NOW)
    expect(userBooking(s, 'u2', 'future')!.status).toBe('waitlisted')
  })

  it('changing a class type’s credits updates upcoming classes; existing bookings get back what they paid', () => {
    let s = world(5)
    s = { ...s, classTypes: [{ id: 'mat', name: 'Mat class', group: 'Mat' }] }
    s = book(s, 'u1', 'future', NOW) // 1 credit
    s = setClassTypeCredits(s, 'mat', 2, NOW)
    expect(s.sessions.find((x) => x.id === 'future')!.cost).toBe(2)
    expect(s.sessions.find((x) => x.id === 'past')!.cost).toBe(1) // past classes unchanged
    expect(s.classTypes[0].credits).toBe(2)
    s = cancel(s, 'u1', 'future', NOW)
    expect(left(s, 'u1')).toBe(2) // refunded 1, not 2
    s = book(s, 'u2', 'future', NOW)
    expect(left(s, 'u2')).toBe(0)
    expect(() => setClassTypeCredits(s, 'mat', -1, NOW)).toThrow()
  })
})

describe('cancelling', () => {
  it('returns the class to its package in time and promotes the waitlist', () => {
    let s = book(world(), 'u0', 'future', NOW)
    s = book(s, 'u1', 'future', NOW)
    s = cancel(s, 'u0', 'future', NOW)
    expect(left(s, 'u0')).toBe(7)
    expect(s.bookings.find((b) => b.userId === 'u1')!.status).toBe('booked')
    expect(left(s, 'u1')).toBe(1)
  })

  it('keeps the class on a late cancel, using the studio window', () => {
    let s = book(world(), 'u0', 'soon', NOW)
    s = cancel(s, 'u0', 'soon', NOW)
    expect(left(s, 'u0')).toBe(6)
    expect(s.bookings[0].status).toBe('late-cancelled')

    let lenient = { ...book(world(), 'u0', 'soon', NOW) }
    lenient = { ...lenient, studio: { ...lenient.studio, cancelHours: 1 } }
    expect(left(cancel(lenient, 'u0', 'soon', NOW), 'u0')).toBe(7)
  })

  it('cancelling a class refunds everyone booked', () => {
    let s = book(world(2), 'u0', 'future', NOW)
    s = book(s, 'u1', 'future', NOW)
    s = removeSession(s, 'future', NOW)
    expect(left(s, 'u0')).toBe(7)
    expect(left(s, 'u1')).toBe(2)
  })
})

describe('claiming a waitlist spot', () => {
  it('lets the first person in line take a freed spot', () => {
    let s = book(world(), 'u0', 'future', NOW)
    s = book(s, 'u1', 'future', NOW)
    s = book(s, 'u2', 'future', NOW)
    // A spot frees up without promotion (as when another member cancels from their own device).
    s = { ...s, bookings: s.bookings.map((b) => (b.userId === 'u0' ? { ...b, status: 'cancelled' as const } : b)) }
    expect(() => claimWaitlistSpot(s, 'u2', 'future', NOW)).toThrow(/ahead/)
    s = claimWaitlistSpot(s, 'u1', 'future', NOW)
    expect(s.bookings.find((b) => b.userId === 'u1')!.status).toBe('booked')
    expect(left(s, 'u1')).toBe(1)
    expect(() => claimWaitlistSpot(s, 'u2', 'future', NOW)).toThrow(/full/)
  })
})

describe('attendance and rating', () => {
  const attended = (): State => {
    const s = world()
    const pkg = s.memberPackages.find((p) => p.userId === 'u0')!.id
    return { ...s, bookings: [{ id: 'b', userId: 'u0', sessionId: 'past', status: 'booked' as const, createdAt: inHours(-48), packageId: pkg }] }
  }

  it('allows one rating after attending', () => {
    let s = attended()
    expect(canRate(s, 'u0', s.sessions[2], NOW)).toBe(true)
    s = rate(s, 'u0', 'past', 5, ' great ', NOW)
    expect(s.ratings[0]).toMatchObject({ stars: 5, comment: 'great' })
    expect(() => rate(s, 'u0', 'past', 4, '', NOW)).toThrow()
  })

  it('no-shows cannot rate', () => {
    const s = markAttendance(attended(), 'b', 'no-show', NOW)
    expect(canRate(s, 'u0', s.sessions[2], NOW)).toBe(false)
  })

  it('check-in opens an hour before class', () => {
    const s = book(world(), 'u0', 'future', NOW)
    expect(() => markAttendance(s, s.bookings[0].id, 'attended', NOW)).toThrow(/hour/)
  })
})

describe('selling packages', () => {
  it('applies promo codes and enforces their limits', () => {
    expect(quote(world(), 'mat2', 'ten').net).toBe(90)
    const s = purchase(world(), 'u1', 'mat2', { promo: 'TEN' }, NOW)
    expect(s.orders.at(-1)).toMatchObject({ discount: 10, net: 90, promo: 'TEN' })
    expect(() => purchase(s, 'u2', 'mat2', { promo: 'TEN' }, NOW)).toThrow(/fully used/)
    expect(() => quote(world(), 'mat2', 'NOPE')).toThrow()
  })

  it('allows one trial per member', () => {
    const s = purchase(world(), 'u1', 'trial', {}, NOW)
    expect(() => purchase(s, 'u1', 'trial', {}, NOW)).toThrow(/one per member/)
  })

  it('keeps staff-only packages off the online shop but lets staff assign them unpaid', () => {
    expect(() => purchase(world(), 'u1', 'staff', {}, NOW)).toThrow(/not available online/)
    let s = purchase(world(), 'u1', 'staff', { source: 'Front desk', paid: false, method: 'Cash' }, NOW)
    const order = s.orders.at(-1)!
    expect(order.paid).toBe(false)
    s = markOrderPaid(s, order.id, 'Card')
    expect(s.orders.at(-1)).toMatchObject({ paid: true, method: 'Card' })
  })

  it('DuitNow: the package is usable at once, the order keeps its reference until the studio confirms it', () => {
    const ref = paymentReference('Aligné Pilates Studio')
    expect(ref).toMatch(/^APS-\d{4}$/)
    let s = purchase(world(), 'u1', 'ref', { paid: false, method: 'DuitNow', reference: ref }, NOW)
    expect(s.orders.at(-1)).toMatchObject({ paid: false, method: 'DuitNow', reference: ref, source: 'Online' })
    expect(packageFor(s, 'u1', s.sessions.find((x) => x.id === 'ref')!, NOW)).toBeTruthy()
    s = markOrderPaid(s, s.orders.at(-1)!.id, 'DuitNow')
    expect(s.orders.at(-1)).toMatchObject({ paid: true, method: 'DuitNow', reference: ref })
  })

  it('validates promo codes on creation', () => {
    expect(() => savePromo(world(), 'x', 10, 0)).toThrow()
    expect(() => savePromo(world(), 'TEN', 10, 0)).toThrow(/exists/)
    expect(savePromo(world(), 'raya20', 20, 0).promoCodes.at(-1)!.code).toBe('RAYA20')
  })
})

describe('schedule', () => {
  it('creates a weekly series', () => {
    const draft = { title: 'Mat', group: 'Mat', instructor: 'K', room: 'B', start: inHours(24), durationMin: 60, capacity: 10, cost: 1 }
    const s = addSession(world(), draft, 4)
    const added = s.sessions.slice(-4)
    expect(new Set(added.map((x) => x.seriesId)).size).toBe(1)
    expect(new Date(added[3].start).getTime() - new Date(added[0].start).getTime()).toBe(21 * 86_400_000)
    expect(() => addSession(world(), { ...draft, capacity: 0 })).toThrow()
  })
})

describe('reports', () => {
  const range = { from: new Date(NOW.getTime() - 7 * 86_400_000), to: new Date(NOW.getTime() + 7 * 86_400_000) }

  it('sales totals split collected and outstanding', () => {
    const s = purchase(world(), 'u1', 'staff', { source: 'Front desk', paid: false }, NOW)
    const r = salesReport(s, range)
    expect(r.totals).toMatchObject({ orders: 5, gross: 500, collected: 400, outstanding: 100 })
  })

  it('bookings, cancellations and payroll line up', () => {
    let s = book(world(2), 'u0', 'soon', NOW)
    s = book(s, 'u1', 'soon', NOW)
    s = cancel(s, 'u1', 'soon', NOW)
    expect(bookingReport(s, range).rows.find((r) => r[2] === 'Mat class' && r[5] === 1)).toBeTruthy()
    expect(cancellationReport(s, range).totals).toEqual({ total: 1, late: 1 })
    expect(payrollReport(s, range).header[0]).toBe('Instructor')
  })

  it('memberships show credits used and left; revenue is spread across credits', () => {
    // u0 bought a 2-credit Mat pack and a Reformer pack (see world()); book one Mat class.
    const s = book(world(2), 'u0', 'soon', NOW)
    const mem = membershipReport(s, range)
    const mat = mem.rows.find((r) => r[1] === 'mat2')
    expect(mem.totals.packages).toBeGreaterThan(0)
    expect(mat && mat[6]).toBe(1) // one credit used
    const rev = revenueReport(s, range)
    expect(rev.totals.bookings).toBe(1)
    expect(rev.totals.value).toBeGreaterThanOrEqual(0)
  })
})

describe('editing classes and sales', () => {
  it('edits a class after it is booked, keeping capacity sane and existing credits', () => {
    let s = book(world(3), 'u0', 'soon', NOW)
    const sess = s.sessions.find((x) => x.id === 'soon')!
    s = editSession(s, 'soon', { ...sess, instructor: 'New Coach', durationMin: 45, capacity: 5, room: 'Studio B' })
    const after = s.sessions.find((x) => x.id === 'soon')!
    expect(after.instructor).toBe('New Coach')
    expect(after.durationMin).toBe(45)
    // Can't shrink below the one already booked.
    expect(() => editSession(s, 'soon', { ...after, capacity: 0 })).toThrow()
  })
  it('voids a sale: removes order + package and cancels bookings made with it', () => {
    let s = purchase(world(), 'u1', 'mat2', { source: 'Front desk' }, NOW)
    const order = s.orders.at(-1)!
    const pkg = s.memberPackages.find((p) => p.orderId === order.id)!
    s = { ...s, bookings: [...s.bookings, { id: 'bk', userId: 'u1', sessionId: 'soon', status: 'booked', createdAt: NOW.toISOString(), packageId: pkg.id, credits: 1 }] }
    s = voidOrder(s, order.id)
    expect(s.orders.find((o) => o.id === order.id)).toBeUndefined()
    expect(s.memberPackages.find((p) => p.id === pkg.id)).toBeUndefined()
    expect(s.bookings.find((b) => b.id === 'bk')!.status).toBe('cancelled')
  })
  it('edits a sale amount, method and paid state', () => {
    let s = purchase(world(), 'u1', 'mat2', { source: 'Front desk', paid: false }, NOW)
    const id = s.orders.at(-1)!.id
    s = editOrder(s, id, { method: 'Cash', net: 77, paid: true })
    expect(s.orders.at(-1)).toMatchObject({ method: 'Cash', net: 77, paid: true })
  })
})

describe('merchandise', () => {
  it('sells a product as a front-desk order and reports it', () => {
    let s = saveProduct(world(), { id: 'prod1', name: 'Grip socks', price: 25, active: true })
    s = sellProduct(s, 'prod1', { userId: 'u1', method: 'Cash', paid: true, qty: 2 }, NOW)
    const order = s.orders.at(-1)!
    expect(order).toMatchObject({ productId: 'prod1', qty: 2, net: 50, source: 'Front desk' })
    const range = { from: new Date(NOW.getTime() - 86_400_000), to: new Date(NOW.getTime() + 86_400_000) }
    const rep = merchandiseReport(s, range)
    expect(rep.totals).toMatchObject({ sales: 1, units: 2, revenue: 50 })
  })
})

describe('payroll pay', () => {
  it('computes pay from each instructor rate', () => {
    let s = world(2)
    s = { ...s, staff: [{ id: 's1', name: 'Nicky', role: 'Instructor', email: '', showOnSite: true, payRate: 30, payPer: 'class' }] }
    // world()'s sessions are taught by 'Nicky'; move 'past' into range and ensure it's counted.
    const range = { from: new Date(NOW.getTime() - 30 * 86_400_000), to: new Date(NOW.getTime() + 30 * 86_400_000) }
    const rep = payrollReport(s, range)
    const row = rep.rows.find((r) => r[0] === 'Nicky')
    expect(row).toBeTruthy()
    expect(rep.totals.pay).toBe((row![1] as number) * 30)
  })
})

describe('seed', () => {
  it('produces consistent demo data', () => {
    const s = seedState(NOW)
    expect(s.sessions.length).toBeGreaterThan(30)
    for (const sess of s.sessions) expect(spotsLeft(s, sess)).toBeGreaterThanOrEqual(0)
    expect(s.memberPackages.every((p) => p.remaining >= 0)).toBe(true)
    expect(s.sessions.some((x) => canRate(s, 'u-demo', x, NOW))).toBe(true)
  })
})
