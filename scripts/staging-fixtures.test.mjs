import { describe, expect, it } from 'vitest';
import { accounts, buildStagingFixture, makeSyntheticAccounts, organizationId, planStagingAccounts, stagingProject, validateStagingTarget } from './staging-fixtures.mjs';

describe('staging provisioner safety boundaries', () => {
  it('never recreates or re-enables an existing disabled account during recovery', () => {
    const existing = { ...accounts[0], displayName: 'SYNTHETIC owner', disabled: true };
    expect(planStagingAccounts([existing])).toHaveLength(accounts.length - 1);
    expect(planStagingAccounts([existing]).some(account => account.uid === existing.uid)).toBe(false);
    expect(existing.disabled).toBe(true);
  });
  it('refuses unknown accounts, changed email identities and incomplete inventories', () => {
    expect(() => planStagingAccounts([{ uid: 'unrelated', email: 'unknown@example.invalid' }])).toThrow();
    expect(() => planStagingAccounts([{ ...accounts[0], email: 'changed@example.invalid', displayName: 'SYNTHETIC owner' }])).toThrow();
    expect(() => planStagingAccounts([], 'another-page')).toThrow();
  });
  it('accepts only the explicitly authorized staging project without emulator overrides', () => {
    expect(() => validateStagingTarget(stagingProject, {})).not.toThrow();
    for (const project of [undefined, '', 'griggs-kids-production', 'demo-griggs-kids', 'unrelated-project']) {
      expect(() => validateStagingTarget(project, {})).toThrow();
    }
    expect(() => validateStagingTarget(stagingProject, { FIRESTORE_EMULATOR_HOST: 'localhost:8080' })).toThrow();
    expect(() => validateStagingTarget(stagingProject, { FIREBASE_AUTH_EMULATOR_HOST: 'localhost:9099' })).toThrow();
  });
  it('builds a bounded, deterministic, wholly synthetic fixture with 15 households and 30 children', () => {
    const fixture = buildStagingFixture(new Date('2026-12-05T12:00:00Z'));
    expect(fixture).toEqual(buildStagingFixture(new Date('2026-12-05T12:00:00Z')));
    expect(fixture.filter(doc => /\/households\/[^/]+$/.test(doc.path))).toHaveLength(15);
    expect(fixture.filter(doc => /\/children\/[^/]+$/.test(doc.path))).toHaveLength(30);
    expect(new Set(fixture.map(doc => doc.path)).size).toBe(fixture.length);
    expect(fixture.length).toBeLessThan(450);
    expect(fixture.every(doc => doc.path.startsWith(`organizations/${organizationId}`) && doc.data.synthetic)).toBe(true);
    expect(accounts.every(account => account.email.endsWith('@example.invalid') && !('password' in account))).toBe(true);
  });
  it('does not give pending applicants membership or child grants', () => {
    const pending = accounts.find(account => account.label === 'pending');
    expect(buildStagingFixture().filter(doc => doc.path.endsWith(`/${pending.uid}`)).map(doc => doc.path))
      .toEqual([`organizations/${organizationId}/registrationRequests/${pending.uid}`]);
  });
  it('keeps restrictions, temporary expiry and separate households explicit', () => {
    const fixture = buildStagingFixture(new Date('2026-12-05T12:00:00Z'));
    const get = suffix => fixture.find(doc => doc.path === `organizations/${organizationId}/${suffix}`).data;
    expect(get('children/synthetic-child-3/private/pickup').releaseBlocked).toBe(true);
    expect(get('children/synthetic-child-3/access/synthetic-staging-restricted').pickupAllowed).toBe(false);
    expect(get('children/synthetic-child-1').householdIds).toHaveLength(2);
    expect(get('children/synthetic-child-1/access/synthetic-staging-caregiver')).toMatchObject({
      legalGuardian: false, recordViewAllowed: false, consentAllowed: false, pickupAllowed: true,
      expiresAt: new Date('2026-12-06T12:00:00Z')
    });
  });
  it('does not count pre-check-in or waiting handoff as physical attendance, or seed real credentials', () => {
    const fixture = buildStagingFixture();
    for (const { data } of fixture.filter(doc => doc.path.includes('/attendance/'))) {
      expect(data.presentAt !== null).toBe(['present', 'pickup_requested', 'checked_out'].includes(data.state));
    }
    expect(fixture.some(doc => /pickupCredentials|pickupVerifications|pickupReleases/.test(doc.path))).toBe(false);
    expect(fixture[0].data.communications.externalDeliveryEnabled).toBe(false);
  });
  it('can remap the same bounded fixture to a demo-only local organization', () => {
    const localOrganizationId = 'synthetic-griggs-local';
    const localAccounts = makeSyntheticAccounts('synthetic-local', 'local');
    const fixture = buildStagingFixture(new Date('2026-12-05T12:00:00Z'), {
      accounts: localAccounts,
      fixtureLabel: 'local',
      organizationId: localOrganizationId,
      seedVersion: 'synthetic-local-v1'
    });
    expect(fixture).toHaveLength(172);
    expect(fixture.every(doc => (doc.path === `organizations/${localOrganizationId}` || doc.path.startsWith(`organizations/${localOrganizationId}/`)) && doc.data.seedVersion === 'synthetic-local-v1')).toBe(true);
    expect(fixture.some(doc => doc.path.includes('synthetic-staging-'))).toBe(false);
    expect(localAccounts.map(account => account.email)).toContain('local-parent@example.invalid');
  });
});
