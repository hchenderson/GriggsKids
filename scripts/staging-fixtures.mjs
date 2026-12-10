import { AttendanceRecordSchema, ChildAccessGrantSchema, MembershipSchema, OrganizationSchema, ServiceInstanceSchema, featureKeys } from '@griggs-kids/domain';

export const stagingProject = 'griggskids-abe36';
export const organizationId = 'synthetic-griggs-staging';
export const seedVersion = 'synthetic-staging-v1';
const accountDefinitions = [
  ['owner', ['organization_owner']], ['administrator', ['ministry_admin']],
  ['teacher', ['teacher', 'parent']], ['volunteer', ['volunteer']],
  ['parent', ['parent']], ['pending', []], ['restricted', ['parent']],
  ['caregiver', ['parent']]
];

export function makeSyntheticAccounts(uidPrefix = 'synthetic-staging', emailPrefix = 'synthetic') {
  return accountDefinitions.map(([label, roles]) => ({
    label,
    roles,
    uid: `${uidPrefix}-${label}`,
    email: `${emailPrefix}-${label}@example.invalid`
  }));
}

export const accounts = makeSyntheticAccounts();

export function validateStagingTarget(project, env = process.env) {
  if (project !== stagingProject || Object.entries(env).some(([key, value]) =>
    value && (key.endsWith('_EMULATOR_HOST') || key === 'FUNCTIONS_EMULATOR'))) {
    throw new Error('Provisioning requires the exact authorized staging project and no emulator overrides.');
  }
}

export function planStagingAccounts(users, pageToken) {
  if (pageToken || !users.every(user => accounts.some(account => account.uid === user.uid && account.email === user.email)
    && user.displayName?.startsWith('SYNTHETIC '))) throw new Error('Unexpected Auth users; inspect manually');
  // Existing accounts, including disabled/revoked test users, are never changed.
  return accounts.filter(account => !users.some(user => user.uid === account.uid));
}

// This is an operator-only fixture, not a migration or a source of guardian authority.
// Dates/names/relationships are invented. No real phone, photo, FCM token or address.
export function buildStagingFixture(now = new Date(), options = {}) {
  if (!Number.isFinite(now.getTime())) throw new Error('Invalid fixture date');
  const fixtureOrganizationId = options.organizationId ?? organizationId;
  const fixtureSeedVersion = options.seedVersion ?? seedVersion;
  const fixtureAccounts = options.accounts ?? accounts;
  const fixtureLabel = options.fixtureLabel ?? 'staging';
  const docs = [];
  const root = `organizations/${fixtureOrganizationId}`;
  const add = (path, data) => docs.push({ path: `${root}${path ? `/${path}` : ''}`, data: { ...data, synthetic: true, seedVersion: fixtureSeedVersion } });
  const uid = (label) => fixtureAccounts.find(account => account.label === label).uid;
  const at = (minutes) => new Date(now.getTime() + minutes * 60_000);
  const roomNames = ['Nursery', 'Toddler', 'Preschool', 'Elementary'];
  const rooms = roomNames.map(name => `synthetic-${name.toLowerCase()}`);
  const member = (account) => MembershipSchema.parse({ organizationId: fixtureOrganizationId, userId: account.uid, roles: account.roles,
    additionalPermissions: [], status: 'active', permissionVersion: 1,
    assignedClassroomIds: ['teacher', 'volunteer'].includes(account.label) ? rooms.slice(0, 3) : [] });
  add('', { ...OrganizationSchema.parse({ id: fixtureOrganizationId, name: 'SYNTHETIC Griggs Kids Rehearsal',
    slug: fixtureOrganizationId, timeZone: 'America/New_York', status: 'active',
    features: Object.fromEntries(featureKeys.map(key => [key, false])),
    branding: { displayName: 'SYNTHETIC Griggs Kids', shortName: 'SYNTHETIC', primaryColor: '#075985', accentColor: '#A16207', surfaceColor: '#F4F7F9', logoPath: null }
  }), publicRegistration: true, communications: { externalDeliveryEnabled: false }, createdAt: now });
  for (const account of fixtureAccounts) if (account.roles.length) add(`members/${account.uid}`, member(account));
  for (let i = 0; i < rooms.length; i++) add(`classrooms/${rooms[i]}`, {
    organizationId: fixtureOrganizationId, name: `SYNTHETIC ${roomNames[i]}`, status: 'active', maximumCapacity: 12,
    minimumStaffing: 2, location: `Rehearsal room ${i + 1}`, assignedTeacherIds: [uid('teacher')]
  });
  for (let i = 1; i <= 15; i++) add(`households/synthetic-household-${i}`, {
    organizationId: fixtureOrganizationId, name: `SYNTHETIC Household ${String(i).padStart(2, '0')}`, status: 'active', createdAt: now
  });
  for (const [label, household] of [['parent', 1], ['restricted', 2], ['teacher', 3]]) {
    add(`households/synthetic-household-${household}/access/${uid(label)}`, { userId: uid(label), status: 'active' });
  }
  function grant(childId, label, permissions = {}) {
    add(`children/${childId}/access/${uid(label)}`, { organizationId: fixtureOrganizationId, childId, userId: uid(label),
      ...ChildAccessGrantSchema.parse({ status: 'active', relationship: 'parent', legalGuardian: true,
        recordViewAllowed: true, checkInAllowed: true, pickupAllowed: true, consentAllowed: true,
        emergencyContactAllowed: true, effectiveAt: null, expiresAt: null, permissionVersion: 1, ...permissions }) });
  }
  for (let i = 1; i <= 30; i++) {
    const childId = `synthetic-child-${i}`;
    const household = Math.ceil(i / 2);
    const room = rooms[(i - 1) % rooms.length];
    add(`children/${childId}`, { organizationId: fixtureOrganizationId, legalName: `SYNTHETIC Child ${String(i).padStart(2, '0')}`,
      preferredName: `SYNTHETIC Child ${String(i).padStart(2, '0')}`, dateOfBirth: `${now.getUTCFullYear() - [1, 2, 4, 8][(i - 1) % 4]}-01-15`,
      grade: i % 4 === 0 ? '2' : null, householdIds: i === 1 ? ['synthetic-household-1', 'synthetic-household-3'] : [`synthetic-household-${household}`],
      activeClassroomId: room, status: 'active', createdAt: now });
    if (household <= 3) grant(childId, ['parent', 'restricted', 'teacher'][household - 1],
      household === 2 ? { pickupAllowed: false, checkInAllowed: false } : {});
    add(`children/${childId}/private/medical`, { allergies: i === 1 ? ['SYNTHETIC example allergy — rehearsal only'] : [],
      instructions: 'SYNTHETIC record. Not clinical advice or a real child.' });
    add(`children/${childId}/private/pickup`, { releaseBlocked: i === 3, note: i === 3 ? 'SYNTHETIC safeguarding restriction — do not release in rehearsal.' : null });
  }
  grant('synthetic-child-1', 'teacher'); // Separate household with an explicit independent grant.
  grant('synthetic-child-1', 'caregiver', { relationship: 'temporary_caregiver', legalGuardian: false,
    recordViewAllowed: false, checkInAllowed: false, consentAllowed: false, emergencyContactAllowed: false, expiresAt: at(1440) });
  for (const [id, name, weekday, hour] of [['sunday', 'Sunday rehearsal', 7, 10], ['wednesday', 'Wednesday rehearsal', 3, 18]]) {
    add(`serviceDefinitions/synthetic-${id}`, { organizationId: fixtureOrganizationId, name: `SYNTHETIC ${name}`, status: 'draft',
      timeZone: 'America/New_York', recurrence: { frequency: 'weekly', weekday, hour },
      note: 'Fixture only. Recurrence generation and administrative service editor are not implemented.' });
  }
  for (const [serviceId, offset, status] of [['synthetic-rehearsal', 0, 'open'], ['synthetic-history', -10080, 'closed']]) {
    add(`serviceInstances/${serviceId}`, ServiceInstanceSchema.parse({ organizationId: fixtureOrganizationId, name: `SYNTHETIC ${serviceId}`, timeZone: 'America/New_York',
      startsAt: at(offset - 30), checkInOpensAt: at(offset - 90), checkInClosesAt: at(offset + 120), pickupOpensAt: at(offset - 5),
      status, sourceDefinitionId: null, configurationSnapshot: { classroomIds: rooms, synthetic: true } }));
    const count = status === 'open' ? 6 : 30;
    for (let i = 1; i <= count; i++) {
      const state = status === 'closed' ? 'checked_out' : ['present', 'present', 'checked_in', 'pre_checked_in', 'pickup_requested', 'cancelled'][i - 1];
      const physical = ['present', 'pickup_requested', 'checked_out'].includes(state);
      add(`serviceInstances/${serviceId}/attendance/synthetic-child-${i}`, AttendanceRecordSchema.parse({ organizationId: fixtureOrganizationId, serviceInstanceId: serviceId,
        childId: `synthetic-child-${i}`, classroomId: rooms[(i - 1) % 4], state, revision: 1,
        preCheckedInAt: at(offset - 60), checkedInAt: state === 'pre_checked_in' ? null : at(offset - 35),
        presentAt: physical ? at(offset - 30) : null, pickupRequestedAt: state === 'pickup_requested' ? at(-2) : null,
        checkedOutAt: state === 'checked_out' ? at(offset + 60) : null, updatedAt: now, updatedBy: 'synthetic-fixture-provisioner' }));
    }
  }
  const volunteerUid = uid('volunteer');
  add(`volunteers/${volunteerUid}`, {
    organizationId: fixtureOrganizationId, userId: volunteerUid, displayName: 'SYNTHETIC Classroom Volunteer',
    email: fixtureAccounts.find(account => account.label === 'volunteer').email, phone: '555-0101', status: 'active',
    clearanceStatus: 'current', clearanceExpiresAt: at(525600), qualifications: [{ name: 'SYNTHETIC classroom orientation', classroomIds: rooms.slice(0, 3), expiresAt: at(525600) }],
    training: [{ name: 'SYNTHETIC safeguarding orientation', completedAt: now, expiresAt: at(525600) }],
    recurringAvailability: Array.from({ length: 7 }, (_, index) => ({ weekday: index + 1, startTime: '00:00', endTime: '23:59' })),
    unavailableDates: [], assignedClassroomIds: rooms.slice(0, 3), revision: 1, updatedAt: now, updatedBy: 'synthetic-fixture-provisioner'
  });
  add(`volunteerScheduleTemplates/synthetic-volunteer-template`, {
    organizationId: fixtureOrganizationId, volunteerId: volunteerUid, classroomId: rooms[0], role: 'Classroom volunteer', weekday: 7,
    startTime: '09:00', endTime: '12:00', startsOn: now.toISOString().slice(0, 10), endsOn: null, status: 'active', revision: 1, updatedAt: now
  });
  add(`volunteerAssignments/synthetic-volunteer-assignment`, {
    organizationId: fixtureOrganizationId, serviceInstanceId: 'synthetic-rehearsal', classroomId: rooms[0], volunteerId: volunteerUid,
    role: 'Classroom volunteer', status: 'accepted', serviceName: 'SYNTHETIC synthetic-rehearsal', classroomName: 'SYNTHETIC Nursery',
    serviceStartsAt: at(-30), serviceEndsAt: at(60), attendanceStatus: 'unrecorded', revision: 1, respondedAt: at(-20), respondedBy: volunteerUid, updatedAt: now
  });
  add(`registrationRequests/${uid('pending')}`, { userId: uid('pending'), email: fixtureAccounts.find(a => a.label === 'pending').email,
    guardian: { legalName: 'SYNTHETIC Pending Guardian', preferredName: 'SYNTHETIC Pending', phone: '202-555-0100' },
    householdRequest: { kind: 'new' }, proposedChildren: [{ legalName: 'SYNTHETIC Proposed Child', preferredName: 'SYNTHETIC Proposed', dateOfBirth: '2022-01-15', grade: null }],
    attestations: { informationAccurate: true, policyAcknowledged: true }, status: 'submitted', submittedAt: now, updatedAt: now, decision: null });
  add('communityPosts/synthetic-welcome', { organizationId: fixtureOrganizationId, authorId: uid('administrator'), authorName: 'SYNTHETIC Ministry Administrator',
    audience: 'organization', classroomId: null, type: 'announcement', title: 'SYNTHETIC rehearsal welcome', body: 'Fictional fixture. No real photographs or family information.',
    status: 'approved', pinned: true, allowComments: true, scheduledAt: null, publishedAt: now, revision: 1, createdAt: now, updatedAt: now });
  add('communityPosts/synthetic-community-approved', { organizationId: fixtureOrganizationId, authorId: uid('administrator'), authorName: 'SYNTHETIC Ministry Administrator',
    audience: 'organization', classroomId: null, type: 'announcement', title: 'SYNTHETIC community announcement', body: 'Approved synthetic content for connected community rehearsal.',
    status: 'approved', pinned: false, allowComments: true, scheduledAt: null, publishedAt: now, revision: 1, createdAt: now, updatedAt: now });
  add('communityPosts/synthetic-community-pending', { organizationId: fixtureOrganizationId, authorId: uid('parent'), authorName: 'SYNTHETIC Parent',
    audience: 'organization', classroomId: null, type: 'parent_post', title: 'SYNTHETIC parent submission', body: 'Pending synthetic content for moderation rehearsal.',
    status: 'pending', pinned: false, allowComments: true, scheduledAt: null, publishedAt: null, revision: 1, createdAt: now, updatedAt: now });
  add('forms/synthetic-consent', { organizationId: fixtureOrganizationId, currentVersionId: 'v1', status: 'published', revision: 1, updatedAt: now, updatedBy: uid('administrator') });
  add('forms/synthetic-consent/versions/v1', { organizationId: fixtureOrganizationId, formId: 'synthetic-consent', versionId: 'v1', title: 'SYNTHETIC family information acknowledgment',
    description: 'Fictional rehearsal form. This wording is not final church policy.', audience: 'parent', subject: 'child', fields: [
      { id: 'acknowledgment', label: 'I confirm this synthetic information is accurate.', type: 'acknowledgment', required: true, helpText: 'Recorded against this published version.' },
      { id: 'notes', label: 'Optional notes', type: 'long_text', required: false, helpText: 'Synthetic notes only.' }
    ], status: 'published', revision: 1, publishedAt: now, createdAt: now, createdBy: uid('administrator') });
  add('events/synthetic-event', { name: 'SYNTHETIC family rehearsal', status: 'draft', startsAt: at(10080), capacity: 40, price: 0 });
  add('auditLogs/synthetic-bootstrap-v1', { action: `${fixtureLabel}.synthetic.bootstrap`, actorId: 'authorized-cli-operator',
    occurredAt: now, details: { households: 15, children: 30, accounts: fixtureAccounts.length, externalDelivery: false } });
  if (docs.length > 450 || new Set(docs.map(doc => doc.path)).size !== docs.length) throw new Error('Unsafe fixture size or duplicate paths');
  return docs;
}
