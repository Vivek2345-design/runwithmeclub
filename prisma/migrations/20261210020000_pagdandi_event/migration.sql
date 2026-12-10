-- Adds the Pagdandi trail run as a DRAFT so the club can check it (start time, slots) and publish it from the admin area.
INSERT INTO "Event" ("id","slug","title","description","type","status","startsAt","location","mapUrl","priceInr","hue","openForm","registrationClosesAt","addonLabel","addonPriceInr","waiver")
VALUES (
  'evt_pagdandi_2026',
  'pagdandi-year-ending-trail-run-2026',
  'Pagdandi - The Year Ending Trail Run',
  $txt$Run with Me Club invites you to participate in the year ending Trail Run of 2026. Only some of you are familiar with the Bhati Lake Trails. Explore the new trails water bodies (lakes) while you complete your chosen distance. It’s up to you to do any distance between 5Km and 21Km.
Pagdandi (पगडंडी) means a trail or narrow track—especially a small, unpaved path formed by people walking through fields, forests, or hills.

Register for FREE
I am Participating in Trail Run: ₹0
I want to opt for Breakfast (Snacks, Chhola Bhatura, Sweet Dish & Chai): ₹300

Registrations close on 21st Dec or as soon as the targeted slots are filled.

AID STATIONS & ROUTE SUPPORT
There will be 3 aid stations on the route, i.e. 2.5K, 5K and 10K. The aid stations will have first-aid, water, energy drink, fruits and running related snacking items. Bring your own sippers in case you want to carry water. We’ll be serving water in disposable cups. The stations will be stocked with all the necessary snacking items and first-aid box.

Carry your mobile phone. The route is roughly marked and there are chances of getting strayed off the route, so be careful. Although, route marshals will guide you in the best possible way.

QUERIES
Queries may be addressed to support@coachravinder.com

EMERGENCIES
Participants are responsible for their own safety while participating. You are encouraged to carry your cell phone with you as a safety precaution. In case of an emergency contact the nearest check point or the control room. The contact details will be made available before the start.$txt$,
  'RACE', 'DRAFT',
  '2026-12-27 00:30:00',
  'Kant Enclave, Chungi No. 3, Suraj Kund Road, Faridabad',
  'https://maps.app.goo.gl/yYvxsf6A1v8YpVLJ7',
  0, 140, true,
  '2026-12-21 18:29:59',
  'Breakfast (Snacks, Chhola Bhatura, Sweet Dish & Chai)',
  300,
  $txt$I affirm and state that I am physically fit and sufficiently trained for participating in the designated race. I have been certified to be physically fit by licensed medical practitioner and agree to indemnify the organizers its agents, employees and associates, the organizing committee and other persons connected to the event against any losses, damages, costs, liabilities, claims or proceedings arising out of any misstatement and/or misrepresentation made herein.$txt$
)
ON CONFLICT DO NOTHING;
