-- Season 2, Episode 1 of the trail series, added as a DRAFT for the club to check and publish.
INSERT INTO "Event" ("id","slug","title","description","type","status","startsAt","endsAt","location","mapUrl","priceInr","hue","openForm","askDob","askEmergency","binaryGender","addonRequired","categoryLabel","addonLabel","addonPriceInr","addonButtonId","waiver")
VALUES (
  'evt_trail_s2e1', 'rwmc-trail-running-series-s2-e1', 'RWMC Trail Running Series – Season 2 | Episode 1',
  $txt$Kick-start 2027 with an exciting trail adventure! Join us this Saturday as we explore one of the most picturesque trails near Gurugram, away from the city's hustle and bustle.

Date: Saturday, 2nd January 2027
Reporting Time: 6:30 AM
Start Time: 6:35 AM
Distance: 8–10 km Run/Trek
Estimated Duration: 2 hours
Participation Fee: ₹300

Start Point: The Dome Sports Complex, behind Tata Raisina Society, Sector 59, Gurugram.

Recommended Gear: Full-sleeve clothing, long socks, trail shoes and a cap.

Let's begin the New Year with fresh energy, scenic trails and great company!

POINTS WORTH NOTING
There are several confusing paths. Follow the leader.
• You are encouraged to carry your cell phone with you for navigation and as a safety precaution. In case of an emergency contact nearest aid station.
• Keep your phone fully charged as the use of GPS while navigation will drain your battery faster.
• It’s advisable to wear long socks with shorts or lowers; cushioned or trail shoes and cap; 2-3 thin & light t-shirts.
• Preferably carry a light backpack to keep water, snacks, and, more importantly, extra clothing that you may not need to change into after the finish.
• You will have limited connectivity inside the forest trail.

EMERGENCIES
Participants are responsible for their own safety while participating. You are encouraged to carry your cell phone with you as a safety precaution. In case of an emergency contact nearest check point or the control room. The contact details will be made available before the start.$txt$,
  'GROUP_RUN', 'DRAFT', '2027-01-02 01:05:00', '2027-01-02 03:05:00',
  'The Dome Sports Complex, behind Tata Raisina Society, Sector 59, Gurugram', 'https://maps.app.goo.gl/nTeDULGQ9LBNVpnB9',
  300, 175, true, true, false, true, true, '8–10 km Run/Trek', 'Participation fee', 300, 'pl_UAlkrjqTvacHf1',
  $txt$I affirm and state that I am physically fit and sufficiently trained for participating in the designated race. I have been certified to be physically fit by licensed medical practitioner and agree to indemnify the organizers its agents, employees and associates, the organizing committee and other persons connected to the event against any losses, damages, costs, liabilities, claims or proceedings arising out of any misstatement and/or misrepresentation made herein.$txt$
)
ON CONFLICT DO NOTHING;
