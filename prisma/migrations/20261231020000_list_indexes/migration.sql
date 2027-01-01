-- Indexes for the lists that are read most: a member's registrations, the newest messages and payments,
-- the payments of one sign-up, and an event's sign-ups in order. Additive only.
CREATE INDEX "Registration_userId_idx" ON "Registration"("userId");
CREATE INDEX "ContactMessage_status_createdAt_idx" ON "ContactMessage"("status", "createdAt");
CREATE INDEX "Payment_createdAt_idx" ON "Payment"("createdAt");
CREATE INDEX "Payment_entryId_idx" ON "Payment"("entryId");
CREATE INDEX "EventEntry_eventId_createdAt_idx" ON "EventEntry"("eventId", "createdAt");
