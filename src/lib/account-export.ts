// A member's own copy of what the club holds about them.
//
// Sign-ups made on an event page without an account, and contact-form messages, are matched only by an email address
// that sign-up does not prove, so they are left out: otherwise anyone could register with someone else's address and
// download their details. The file says so.
import { db } from "./db";

export async function exportAccount(userId: string) {
  const user = await db.user.findUniqueOrThrow({
    where: { id: userId },
    include: {
      group: true,
      activities: { orderBy: { startDate: "asc" } },
      registrations: { include: { event: { select: { title: true, startsAt: true, location: true } } }, orderBy: { createdAt: "asc" } },
      payments: { orderBy: { createdAt: "asc" } },
      goals: { orderBy: [{ year: "asc" }, { month: "asc" }] },
      workouts: { orderBy: { date: "asc" } },
      consents: { orderBy: { createdAt: "asc" } },
      sessions: { orderBy: { createdAt: "asc" } },
    },
  });
  return {
    exportedAt: new Date().toISOString(),
    notIncluded: "Event sign-ups made without logging in, and messages sent through the contact form, are not in this file. Write to the club for a copy. Your password is stored only as a one-way fingerprint and cannot be exported.",
    account: {
      name: user.name, email: user.email, joined: user.createdAt, lastLogin: user.lastLoginAt, role: user.role, status: user.status,
      plan: user.plan, membershipUntil: user.membershipUntil, paceGroup: user.group?.name ?? null,
      phone: user.phone, dateOfBirth: user.dateOfBirth, address: user.address, city: user.city, state: user.state, pincode: user.pincode,
      tshirtSize: user.tshirtSize, bio: user.bio, emergencyContact: user.emergencyContact,
      maxHeartRate: user.maxHr, restingHeartRate: user.restHr, ftpWatts: user.ftp,
      clubEmails: user.emailEvents, shownOnPublicLists: user.showOnBoards, twoStepSignIn: Boolean(user.totpEnabledAt),
      stravaConnected: Boolean(user.stravaId), stravaAthleteId: user.stravaId, lastStravaSync: user.lastSyncAt,
      guardian: user.guardianStatus ? { status: user.guardianStatus, name: user.guardianName, email: user.guardianEmail } : null,
    },
    activities: user.activities.map((a) => ({
      name: a.name, sport: a.sportType, source: a.source, start: a.startDate, distanceMetres: a.distance, movingSeconds: a.movingTime,
      elapsedSeconds: a.elapsedTime, elevationGainMetres: a.elevationGain, averageHeartRate: a.avgHr, maxHeartRate: a.maxHr,
      averageWatts: a.avgWatts, trainingLoad: a.load, notes: a.notes,
    })),
    eventRegistrations: user.registrations.map((r) => ({ event: r.event.title, date: r.event.startsAt, location: r.event.location, status: r.status, checkedInAt: r.checkedInAt, registeredAt: r.createdAt })),
    payments: user.payments.map((p) => ({ description: p.description, amountRupees: p.amountPaise / 100, status: p.status, gateway: p.gateway, orderId: p.gatewayOrderId, paymentId: p.gatewayPaymentId, date: p.paidAt ?? p.createdAt })),
    goals: user.goals.map((g) => ({ year: g.year, month: g.month || null, targetKm: g.targetKm })),
    workouts: user.workouts.map((w) => ({ date: w.date, title: w.title, sport: w.sportType, description: w.description, plannedMetres: w.plannedDistance, plannedMinutes: w.plannedMinutes, status: w.status })),
    consents: user.consents.map((c) => ({ about: c.kind, agreed: c.granted, version: c.version, where: c.source, detail: c.detail, at: c.createdAt })),
    signedInDevices: user.sessions.map((s) => ({ device: s.userAgent, signedIn: s.createdAt, lastUsed: s.lastSeenAt })),
  };
}
