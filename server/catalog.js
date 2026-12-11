// ============================================================================
// SERVER-SIDE PRICE CATALOG (source of truth for what customers are charged)
// ----------------------------------------------------------------------------
// The browser can be edited by anyone, so the server NEVER trusts prices,
// tax rates, or fees sent from the client. It recomputes everything here.
// If you change prices in the admin panel, change them here too (or move this
// catalog into a Supabase table later).
// ============================================================================

export const TAXES = {
  tax1: { name: 'Puerto Rico State IVU', ratePercent: 10.5 },
  tax2: { name: 'Municipal IVU', ratePercent: 1.0 }
};

export const DAILY_LAUNCH_TIMES = ['10:00 AM', '12:00 PM', '2:00 PM', '4:00 PM'];
export const RENTAL_HOURS = [
  '09:00 AM', '10:00 AM', '11:00 AM', '12:00 PM', '01:00 PM',
  '02:00 PM', '03:00 PM', '04:00 PM', '05:00 PM', '06:00 PM'
];

// Fees are flat per booking (same as the front-end). Only `active: true` fees are charged.
export const OFFERINGS = {
  'tour-catano': {
    type: 'fixed_slot_activity',
    titleEn: 'Cataño Waterfront Guided Scooter Tour',
    titleEs: 'Tour Guiado en Scooter • Malecón de Cataño',
    pricePerGuest: 89,
    maxCapacityPerSlot: 8,
    meetingPoint: 'Cataño Waterfront • Pier 2 Kiosk',
    fees: [
      { id: 'fee-cat-1', name: 'Security Deposit', amount: 50, refundable: true, active: false },
      { id: 'fee-cat-2', name: 'Damage Waiver', amount: 15, refundable: false, active: false }
    ]
  },
  'tour-osj': {
    type: 'fixed_slot_activity',
    titleEn: 'Old San Juan Historic Guided Scooter Tour',
    titleEs: 'Tour Guiado en Scooter • Viejo San Juan',
    pricePerGuest: 89,
    maxCapacityPerSlot: 8,
    meetingPoint: 'Old San Juan Pier 1 Plaza',
    fees: [
      { id: 'fee-osj-1', name: 'Security Deposit', amount: 50, refundable: true, active: false },
      { id: 'fee-osj-2', name: 'Damage Waiver', amount: 15, refundable: false, active: false }
    ]
  },
  'tour-joint': {
    type: 'multi_leg_bundle',
    titleEn: 'Cataño + Old San Juan Joint Guided Scooter Tour',
    titleEs: 'Tour Combinado en Scooter Cataño + Viejo San Juan',
    pricePerGuest: 133.5,
    maxCapacityPerSlot: 8,
    meetingPoint: 'Cataño Ferry Terminal / Old San Juan Pier 1',
    fees: [
      { id: 'fee-jnt-1', name: 'Security Deposit', amount: 75, refundable: true, active: false },
      { id: 'fee-jnt-2', name: 'Damage Waiver', amount: 20, refundable: false, active: false }
    ]
  },
  'rental-scooter': {
    type: 'duration_rental',
    titleEn: 'Stand-Alone Scooter Rental',
    titleEs: 'Alquiler Independiente de Scooter',
    hourlyRate: 25,
    firstDayRate: 125,
    additionalDayRate: 75,
    maxFleetCount: 12,
    meetingPoint: 'Wheelz Cataño Hub (Waterfront)',
    fees: [
      { id: 'fee-rnt-1', name: 'Security Deposit', amount: 100, refundable: true, active: true },
      { id: 'fee-rnt-2', name: 'Damage Waiver', amount: 19, refundable: false, active: true }
    ]
  }
};
