import type { FeatureFlags, Organization } from "@griggs-kids/domain";

export const allFeaturesEnabled: FeatureFlags = {
  families: true,
  check_in: true,
  classrooms: true,
  volunteers: true,
  scheduling: true,
  community: true,
  communications: true,
  calendar: true,
  events: true,
  curriculum: true,
  forms: true,
  reporting: true,
  branding: true,
  migration: true,
  kiosks: true,
  emergency: true,
  audit: true,
  system_health: true
};

/** Synthetic organization configuration used only until Firebase is connected. */
export const demoOrganization: Organization = {
  id: "demo-griggs",
  name: "Griggs Memorial Independent Baptist Church",
  slug: "griggs-memorial",
  timeZone: "America/New_York",
  status: "active",
  features: allFeaturesEnabled,
  branding: {
    displayName: "Griggs Kids",
    shortName: "GK",
    primaryColor: "#167F83",
    accentColor: "#E36548",
    surfaceColor: "#F4F7F9",
  logoPath: null,
  assets: { primary: null, horizontal: null, vertical: null, icon: null }
  }
};

export const demoClassrooms = [
  {
    id: "demo-nursery",
    name: "Nursery",
    location: "First floor · Room 102",
    present: 6,
    awaiting: 2,
    capacity: 12,
    volunteers: 3,
    requiredVolunteers: 3,
    tone: "ocean" as const
  },
  {
    id: "demo-preschool",
    name: "Preschool",
    location: "First floor · Room 108",
    present: 14,
    awaiting: 1,
    capacity: 18,
    volunteers: 3,
    requiredVolunteers: 4,
    tone: "sun" as const
  },
  {
    id: "demo-elementary",
    name: "Elementary",
    location: "Fellowship hall",
    present: 21,
    awaiting: 3,
    capacity: 36,
    volunteers: 6,
    requiredVolunteers: 5,
    tone: "coral" as const
  }
];

export const demoRoster = [
  {
    id: "demo-child-a",
    displayName: "Demo Child A",
    state: "present" as const,
    checkedInAt: "9:41 AM",
    alert: "Allergy plan",
    guardianStatus: "On site"
  },
  {
    id: "demo-child-b",
    displayName: "Demo Child B",
    state: "checked_in" as const,
    checkedInAt: "9:48 AM",
    alert: null,
    guardianStatus: "At classroom"
  },
  {
    id: "demo-child-c",
    displayName: "Demo Child C",
    state: "pickup_requested" as const,
    checkedInAt: "9:32 AM",
    alert: "Sensory plan",
    guardianStatus: "Pickup requested"
  },
  {
    id: "demo-child-d",
    displayName: "Demo Child D",
    state: "present" as const,
    checkedInAt: "9:50 AM",
    alert: null,
    guardianStatus: "On site"
  }
];

export const moduleReadiness = [
  ["Authentication & onboarding", "foundation"],
  ["Organization management", "foundation"],
  ["Families & child profiles", "foundation"],
  ["Check-in & pickup", "operational"],
  ["Classroom management", "operational"],
  ["Volunteer management", "foundation"],
  ["Volunteer scheduling", "foundation"],
  ["Community board", "foundation"],
  ["Communications", "foundation"],
  ["Calendar & events", "foundation"],
  ["Curriculum", "foundation"],
  ["Forms & consent", "foundation"],
  ["Attendance & reporting", "operational"],
  ["Administration", "foundation"],
  ["Branding", "foundation"],
  ["Planning Center migration", "extension"],
  ["Kiosks & printing", "foundation"],
  ["Emergency operations", "foundation"],
  ["Audit logging", "operational"],
  ["System health", "foundation"]
] as const;
