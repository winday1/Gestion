import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';

const tmpDb = path.join(os.tmpdir(), `mygestion_v2_verify_${Date.now()}.sqlite`);
process.env.MYGESTION_DB_PATH = tmpDb;

async function run() {
  const { default: publicAndAuthRoutes } = await import('../src/server/routes/publicAndAuth.ts');
  const { default: coreRoutes } = await import('../src/server/routes/coreRoutes.ts');
  const { default: operationsRoutes } = await import('../src/server/routes/operationsRoutes.ts');
  const { default: workspaceRoutes } = await import('../src/server/routes/workspaceRoutes.ts');

  const app = express();
  app.use(express.json({ limit: '8mb' }));
  app.use('/api', publicAndAuthRoutes);
  app.use('/api', coreRoutes);
  app.use('/api', operationsRoutes);
  app.use('/api', workspaceRoutes);

  const server = await new Promise<import('node:http').Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address() as { port: number };
  const BASE = `http://127.0.0.1:${addr.port}`;

  async function api(routePath: string, opts: { method?: string; token?: string; body?: unknown } = {}) {
    const headers: Record<string, string> = {};
    if (opts.token) headers['Authorization'] = `Bearer ${opts.token}`;
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';

    const res = await fetch(`${BASE}${routePath}`, {
      method: opts.method ?? 'GET',
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    const text = await res.text();
    let json: any = {};
    try {
      json = text ? JSON.parse(text) : {};
    } catch {
      json = { raw: text };
    }
    return { status: res.status, json };
  }

  let uploadedTestPhoto: string | null = null;
  const { UPLOADS_DIR } = await import('../src/server/db.ts');

  try {
    console.log('--- Verification MY GESTION V2 + Representations Nationales Strictes ---');

    // Test W1: Le catalogue mondial est bloque au public (401) et aucune representation auto-creee
    const worldPublic = await api('/api/world-countries');
    assert.equal(worldPublic.status, 401, `Expected 401 on /api/world-countries for public, got ${worldPublic.status}`);

    const publicCountriesEmpty = await api('/api/public/countries');
    assert.equal(publicCountriesEmpty.status, 200);
    assert.equal(publicCountriesEmpty.json.countries.length, 0, 'Fresh DB must have 0 active public representations');

    const overviewEmpty = await api('/api/public/overview');
    assert.equal(overviewEmpty.status, 200);
    assert.equal(overviewEmpty.json.countries.length, 0, 'Fresh DB overview must have 0 active representations');
    console.log('[OK] W1. /api/world-countries bloque en public (401) & /api/public/countries vide au demarrage');

    // Bootstrap DRH (accepte null/aucune representation au premier demarrage)
    const bootStatus = await api('/api/auth/bootstrap-status');
    assert.equal(bootStatus.status, 200);
    assert.equal(bootStatus.json.drhInitialized, false);

    const drhBoot = await api('/api/auth/bootstrap-drh', {
      method: 'POST',
      body: {
        firstName: 'Aminata',
        lastName: 'Diallo',
        email: 'drh.test@idevenir.org',
        phone: '+22501020304',
        password: 'Password123!',
        confirmPassword: 'Password123!',
      },
    });
    assert.equal(drhBoot.status, 201, `DRH bootstrap failed: ${JSON.stringify(drhBoot.json)}`);
    const drhToken = drhBoot.json.token as string;

    // DRH accede au catalogue mondial complet (250 pays)
    const worldDrh = await api('/api/world-countries', { token: drhToken });
    assert.equal(worldDrh.status, 200);
    assert.equal(worldDrh.json.countries.length, 250, `Expected 250 world countries for DRH, got ${worldDrh.json.countries.length}`);
    console.log('[OK] 0. DRH initialisee + acces DRH exclusif aux 250 pays du catalogue mondial');

    // Test W2: Inscription publique & ajout membre sur pays non enregistre ou inactif -> rejet (400)
    const regUnrep = await api('/api/auth/register', {
      method: 'POST',
      body: {
        firstName: 'Kossi',
        lastName: 'Agbo',
        email: 'kossi.tg@idevenir.org',
        phone: '+22890000001',
        countryCode: 'TG',
        password: 'Password123!',
        confirmPassword: 'Password123!',
      },
    });
    assert.equal(regUnrep.status, 400, 'Public register must reject unrepresented country TG');

    const drhAddUnrep = await api('/api/members', {
      method: 'POST',
      token: drhToken,
      body: {
        firstName: 'Afi',
        lastName: 'Lawson',
        email: 'afi.tg@idevenir.org',
        phone: '+22890000002',
        countryCode: 'TG',
        role: 'membre',
        password: 'Password123!',
      },
    });
    assert.equal(drhAddUnrep.status, 400, 'Member creation must reject unrepresented country TG');
    console.log('[OK] W2. Inscription publique & creation membre rejetees (400) pour un pays non enregistre');

    // Test 4: La DRH cree une representation active (BJ) et une representation inactive (SN)
    const createCountryARes = await api('/api/countries', {
      method: 'POST',
      token: drhToken,
      body: {
        countryCode: 'BJ',
        name: 'Bénin',
        code: 'BJ',
        flagEmoji: '🇧🇯',
        status: 'active',
        description: 'Représentation Bénin Test',
      },
    });
    assert.equal(createCountryARes.status, 201);
    const countryAId = createCountryARes.json.id as number;

    const createCountryInactiveRes = await api('/api/countries', {
      method: 'POST',
      token: drhToken,
      body: {
        countryCode: 'SN',
        name: 'Sénégal',
        code: 'SN',
        flagEmoji: '🇸🇳',
        status: 'inactive',
        description: 'Représentation en préparation (inactive)',
      },
    });
    assert.equal(createCountryInactiveRes.status, 201);
    const countryInactiveId = createCountryInactiveRes.json.id as number;

    // Seule la representation active (BJ) apparait sur les endpoints publics
    const pubListAfterCreate = await api('/api/public/countries');
    assert.equal(pubListAfterCreate.status, 200);
    assert.equal(pubListAfterCreate.json.countries.length, 1);
    assert.equal(pubListAfterCreate.json.countries[0].code, 'BJ');

    // Inscription publique sur SN (inactif) doit echouer (400)
    const regInactive = await api('/api/auth/register', {
      method: 'POST',
      body: {
        firstName: 'Moussa',
        lastName: 'Ndiaye',
        email: 'moussa.sn@idevenir.org',
        phone: '+22177000001',
        countryId: countryInactiveId,
        password: 'Password123!',
        confirmPassword: 'Password123!',
      },
    });
    assert.equal(regInactive.status, 400, 'Public register must reject inactive representation SN');

    // Inscription publique sur BJ (actif) doit reussir (201)
    const regActive = await api('/api/auth/register', {
      method: 'POST',
      body: {
        firstName: 'Sèna',
        lastName: 'Dossou',
        email: 'sena.bj@idevenir.org',
        phone: '+22997000001',
        countryId: countryAId,
        password: 'Password123!',
        confirmPassword: 'Password123!',
      },
    });
    assert.equal(regActive.status, 201, `Public register on active BJ failed: ${JSON.stringify(regActive.json)}`);
    assert.ok(regActive.json.verificationPreviewCode, 'Expected verification code on public registration');

    const verifyActive = await api('/api/auth/verify-email', {
      method: 'POST',
      body: { email: 'sena.bj@idevenir.org', code: regActive.json.verificationPreviewCode },
    });
    assert.equal(verifyActive.status, 200);
    assert.equal(verifyActive.json.user.country_id, countryAId);
    const senaUserId = verifyActive.json.user.id as number;

    // La DRH active maintenant une 2e representation (TG) en nommant un President des la creation
    const createCountryBRes = await api('/api/countries', {
      method: 'POST',
      token: drhToken,
      body: {
        countryCode: 'TG',
        name: 'Togo',
        code: 'TG',
        flagEmoji: '🇹🇬',
        status: 'active',
        presidentUserId: senaUserId,
        description: 'Représentation Togo Test',
      },
    });
    assert.equal(createCountryBRes.status, 201);
    const countryBId = createCountryBRes.json.id as number;

    const senaProfile = await api(`/api/members/${senaUserId}/profile`, { token: drhToken });
    assert.equal(senaProfile.status, 200);
    assert.equal(senaProfile.json.member.role, 'president_national', 'Expected nominated user promoted to president_national');
    assert.equal(senaProfile.json.member.country_id, countryBId);

    const pubListTwoActive = await api('/api/public/countries');
    assert.equal(pubListTwoActive.json.countries.length, 2, 'Expected BJ and TG active in /api/public/countries');
    console.log(`[OK] 4. Representations BJ (id=${countryAId}), TG (id=${countryBId}, president des la creation) actives + SN (inactive) masque du public`);

    // Test 5: La DRH cree un departement + offre de recrutement + candidature publique
    const createDeptRes = await api('/api/departments', {
      method: 'POST',
      token: drhToken,
      body: { name: 'Innovation V2 Test', description: 'Departement Innovation V2', countryId: countryAId },
    });
    assert.equal(createDeptRes.status, 201);
    const deptAId = createDeptRes.json.id as number;

    const deptsRes = await api('/api/departments', { token: drhToken });
    const otherDept = deptsRes.json.departments.find((d: any) => d.id !== deptAId);
    assert.ok(otherDept, 'Expected at least 2 departments');
    const deptBId = otherDept.id as number;

    const offerRes = await api('/api/recruitment/offers', {
      method: 'POST',
      token: drhToken,
      body: {
        title: 'Chargé de mission Togo',
        description: 'Coordination locale',
        countryId: countryBId,
        departmentId: deptAId,
        positionsCount: 1,
        skills: 'Gestion de projet',
      },
    });
    assert.equal(offerRes.status, 201);
    const offerId = offerRes.json.id as number;

    // Candidature publique sur representation inactive (SN) -> rejetee (400)
    const applyInactive = await api('/api/public/apply', {
      method: 'POST',
      body: {
        offerId,
        firstName: 'Fatou',
        lastName: 'Diop',
        email: 'fatou.sn@idevenir.org',
        phone: '+22177000009',
        countryId: countryInactiveId,
      },
    });
    assert.equal(applyInactive.status, 400, 'Public application must reject inactive representation SN');

    // Candidature publique sur representation active (TG) -> acceptee (201)
    const applyActive = await api('/api/public/apply', {
      method: 'POST',
      body: {
        offerId,
        firstName: 'Kossi',
        lastName: 'Agbo',
        email: 'kossi.apply@idevenir.org',
        phone: '+22890000099',
        countryId: countryBId,
      },
    });
    assert.equal(applyActive.status, 201, `Public application on active TG failed: ${JSON.stringify(applyActive.json)}`);
    console.log(`[OK] 5. Departement (id=${deptAId}) & filtrage strict des candidatures publiques verifies`);

    // Test 1: La DRH ajoute un membre sur TG (qui sera ensuite desactive pour verifier la conservation des donnees)
    const tgMemberCreate = await api('/api/members', {
      method: 'POST',
      token: drhToken,
      body: {
        firstName: 'Afi',
        lastName: 'Lawson',
        email: 'afi.tg@idevenir.org',
        phone: '+22890000002',
        countryId: countryBId,
        role: 'membre',
        jobTitle: 'Analyste Togo',
        password: 'Password123!',
      },
    });
    assert.equal(tgMemberCreate.status, 201);
    const tgMemberId = tgMemberCreate.json.id as number;

    const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const createPresRes = await api('/api/members', {
      method: 'POST',
      token: drhToken,
      body: {
        firstName: 'Kofi',
        lastName: 'Mensah',
        email: 'president.bjt@idevenir.org',
        phone: '+22901010101',
        countryId: countryAId,
        departmentId: deptAId,
        role: 'president_national',
        jobTitle: 'President National Benin',
        password: 'Password123!',
        joinedAt: '2026-01-15',
        photo: { originalName: 'kofi.png', mimeType: 'image/png', base64Data: tinyPng },
      },
    });
    assert.equal(createPresRes.status, 201);
    const presidentUserId = createPresRes.json.id as number;

    const profileRes = await api(`/api/members/${presidentUserId}/profile`, { token: drhToken });
    assert.equal(profileRes.status, 200);
    assert.equal(profileRes.json.member.joined_at, '2026-01-15');
    assert.equal(profileRes.json.member.country_code, 'BJ');
    assert.equal(profileRes.json.member.country_id, countryAId);
    assert.ok(profileRes.json.member.photo_filename, 'Expected stored photo filename');
    uploadedTestPhoto = profileRes.json.member.photo_filename;
    assert.ok(profileRes.json.assignments.length >= 1, 'Expected initial member assignment history');
    console.log(`[OK] 1. DRH a ajoute un membre + profil, photo et historique verifies (id=${presidentUserId})`);

    // Login as President
    const presLogin = await api('/api/auth/login', {
      method: 'POST',
      body: { email: 'president.bjt@idevenir.org', password: 'Password123!' },
    });
    assert.equal(presLogin.status, 200);
    const presToken = presLogin.json.token as string;

    // Non-DRH ne peut pas acceder au catalogue mondial ni creer de pays
    const worldPres = await api('/api/world-countries', { token: presToken });
    assert.equal(worldPres.status, 403, `Expected 403 on /api/world-countries for president, got ${worldPres.status}`);
    const createCountryPres = await api('/api/countries', {
      method: 'POST',
      token: presToken,
      body: { countryCode: 'FR', name: 'France', code: 'FR' },
    });
    assert.equal(createCountryPres.status, 403, 'Non-DRH must be blocked from creating countries');

    // Test 2: Un president soumet une demande d'integration
    const reqSubmitRes = await api('/api/member-requests', {
      method: 'POST',
      token: presToken,
      body: {
        firstName: 'Mariam',
        lastName: 'Touré',
        email: 'mariam.toure@idevenir.org',
        phone: '+22902020202',
        departmentId: deptAId,
        proposedRole: 'membre',
        jobTitle: 'Chargee de projets',
        motivation: 'Profil solide en coordination territoriale',
      },
    });
    assert.equal(reqSubmitRes.status, 201);
    const requestId = reqSubmitRes.json.id as number;
    console.log(`[OK] 2. President bloque sur /api/world-countries (403) et soumet une demande d'integration (id=${requestId})`);

    // Test 3: La DRH valide la demande
    const reqApproveRes = await api(`/api/member-requests/${requestId}/review`, {
      method: 'PATCH',
      token: drhToken,
      body: { decision: 'approved', comment: 'Dossier approuve DRH', initialPassword: 'Password123!' },
    });
    assert.equal(reqApproveRes.status, 200);
    assert.ok(reqApproveRes.json.memberCode, 'Expected generated memberCode');
    assert.ok(reqApproveRes.json.invitationCode, 'Expected generated invitationCode');
    console.log(`[OK] 3. DRH a valide la demande (${reqApproveRes.json.memberCode}, ${reqApproveRes.json.invitationCode})`);

    // Login as newly approved member
    const memberLogin = await api('/api/auth/login', {
      method: 'POST',
      body: { email: 'mariam.toure@idevenir.org', password: 'Password123!' },
    });
    assert.equal(memberLogin.status, 200);
    const memberId = memberLogin.json.user.id as number;

    // Test 6: La DRH nomme un responsable
    const appointHeadRes = await api(`/api/departments/${deptAId}/members`, {
      method: 'POST',
      token: drhToken,
      body: { userId: memberId, makeHead: true, jobTitle: 'Responsable Innovation' },
    });
    assert.equal(appointHeadRes.status, 200);

    const nomCreate = await api('/api/nominations', {
      method: 'POST',
      token: drhToken,
      body: {
        candidateUserId: memberId,
        nominationCategory: 'responsable_departement',
        countryId: countryAId,
        departmentId: deptAId,
        jobTitle: 'Responsable Innovation Nationale',
        responsibilities: 'Piloter les projets technologiques du pays.',
        mandateDuration: '24 mois',
        nominationDate: '2026-02-01',
        justification: 'Competences confirmees',
      },
    });
    assert.equal(nomCreate.status, 201);
    const nomId = nomCreate.json.id as number;

    const nomReview = await api(`/api/nominations/${nomId}/review`, {
      method: 'PATCH',
      token: drhToken,
      body: { decision: 'validee' },
    });
    assert.equal(nomReview.status, 200);

    const nomEdit = await api(`/api/nominations/${nomId}`, {
      method: 'PATCH',
      token: drhToken,
      body: { jobTitle: 'Directrice Innovation Nationale' },
    });
    assert.equal(nomEdit.status, 200);
    console.log(`[OK] 6. DRH a nomme un responsable et valide/modifie la nomination (nomId=${nomId})`);

    // Re-login as appointed department head
    const headLogin = await api('/api/auth/login', {
      method: 'POST',
      body: { email: 'mariam.toure@idevenir.org', password: 'Password123!' },
    });
    assert.equal(headLogin.status, 200);
    assert.equal(headLogin.json.user.role, 'responsable_departement');
    const headToken = headLogin.json.token as string;

    // Test 7: Un president ne peut pas lire un autre pays
    const presOtherCountry = await api(`/api/countries/${countryBId}/details`, { token: presToken });
    assert.equal(presOtherCountry.status, 403, `Expected 403 for other country, got ${presOtherCountry.status}`);
    console.log('[OK] 7. President bloque (403) sur la lecture d’un autre pays');

    // Test 8: Un responsable ne peut pas lire les autres departements
    const headOtherDept = await api(`/api/departments/${deptBId}/details`, { token: headToken });
    assert.equal(headOtherDept.status, 403, `Expected 403 for other department, got ${headOtherDept.status}`);
    console.log('[OK] 8. Responsable bloque (403) sur la lecture des autres departements');

    // Revoke nomination -> Mariam reverts to 'membre'
    const nomRevoke = await api(`/api/nominations/${nomId}/revoke`, {
      method: 'PATCH',
      token: drhToken,
      body: { reason: 'Fin de test automatise' },
    });
    assert.equal(nomRevoke.status, 200);

    const memberRelogin = await api('/api/auth/login', {
      method: 'POST',
      body: { email: 'mariam.toure@idevenir.org', password: 'Password123!' },
    });
    assert.equal(memberRelogin.status, 200);
    assert.equal(memberRelogin.json.user.role, 'membre');
    const plainMemberToken = memberRelogin.json.token as string;

    // Test 9: Un membre ne peut pas changer son propre role
    const selfMemberPatch = await api(`/api/members/${memberId}`, {
      method: 'PATCH',
      token: plainMemberToken,
      body: { role: 'drh' },
    });
    assert.equal(selfMemberPatch.status, 403, `Expected 403 on /api/members/:id, got ${selfMemberPatch.status}`);

    const selfProfileEscalation = await api('/api/auth/profile', {
      method: 'PATCH',
      token: plainMemberToken,
      body: { firstName: 'Mariam', lastName: 'Toure', phone: '+22902020202', role: 'drh' },
    });
    assert.equal(
      selfProfileEscalation.status,
      403,
      `Expected 403 on /api/auth/profile role tamper, got ${selfProfileEscalation.status}`
    );
    console.log('[OK] 9. Membre bloque (403) sur toute tentative de changement de son propre role');

    // Test 10: Desactivation d'une representation -> disparait des formulaires publics, bloque les nouvelles inscriptions/candidatures, mais preserve les donnees membres
    const deactivateTg = await api(`/api/countries/${countryBId}`, {
      method: 'PATCH',
      token: drhToken,
      body: { status: 'inactive' },
    });
    assert.equal(deactivateTg.status, 200);

    const pubAfterDeactivate = await api('/api/public/countries');
    assert.equal(pubAfterDeactivate.status, 200);
    assert.ok(
      !pubAfterDeactivate.json.countries.some((c: any) => c.id === countryBId),
      'Deactivated TG must disappear immediately from /api/public/countries'
    );

    const regDeactivated = await api('/api/auth/register', {
      method: 'POST',
      body: {
        firstName: 'Nouveau',
        lastName: 'Togo',
        email: 'nouveau.tg@idevenir.org',
        phone: '+22890000111',
        countryId: countryBId,
        password: 'Password123!',
        confirmPassword: 'Password123!',
      },
    });
    assert.equal(regDeactivated.status, 400, 'Public register must reject newly deactivated country TG');

    const tgMemberPreserved = await api(`/api/members/${tgMemberId}/profile`, { token: drhToken });
    assert.equal(tgMemberPreserved.status, 200);
    assert.equal(tgMemberPreserved.json.member.country_id, countryBId, 'Historical TG member must keep country_id');
    assert.equal(tgMemberPreserved.json.member.country_code, 'TG', 'Historical TG member must keep country_code');
    console.log('[OK] 10. Desactivation TG masque du public + bloque nouvelles inscriptions + preserve les anciens membres');

    // Verify Country details, Department details, & Org Chart
    const countryDetails = await api(`/api/countries/${countryAId}/details`, { token: presToken });
    assert.equal(countryDetails.status, 200);
    assert.ok(Array.isArray(countryDetails.json.reports), 'Expected country reports array');
    assert.ok(Array.isArray(countryDetails.json.activeDepartments), 'Expected activeDepartments array');

    const deptDetails = await api(`/api/departments/${deptAId}/details`, { token: drhToken });
    assert.equal(deptDetails.status, 200);
    assert.ok(Array.isArray(deptDetails.json.reports), 'Expected department reports array');

    const orgChart = await api('/api/org-chart', { token: drhToken });
    assert.equal(orgChart.status, 200);
    assert.ok(Array.isArray(orgChart.json.countries), 'Expected org chart countries');

    // Push endpoints test
    const fakeToken = 'fcm-test-token-1234567890-abcdef-9876543210';
    const subRes = await api('/api/push/subscribe', {
      method: 'POST',
      token: drhToken,
      body: { fcmToken: fakeToken, deviceLabel: 'Test Chrome' },
    });
    assert.equal(subRes.status, 201);
    const pushStatusRes = await api('/api/push/status', { token: drhToken });
    assert.equal(pushStatusRes.status, 200);
    assert.equal(pushStatusRes.json.subscriptionsCount, 1);
    const pushTestRes = await api('/api/push/test', { method: 'POST', token: drhToken });
    assert.equal(pushTestRes.status, 200);
    const unsubRes = await api('/api/push/subscribe', {
      method: 'DELETE',
      token: drhToken,
      body: { fcmToken: fakeToken },
    });
    assert.equal(unsubRes.status, 200);

    // Countdowns endpoints & RBAC test
    const memberCdForbidden = await api('/api/countdowns', {
      method: 'POST',
      token: plainMemberToken,
      body: { title: 'Test bloque', targetAt: new Date(Date.now() + 86400000).toISOString() },
    });
    assert.equal(memberCdForbidden.status, 403, 'Expected 403 for plain member creating countdown');

    const cdCreate = await api('/api/countdowns', {
      method: 'POST',
      token: drhToken,
      body: {
        title: 'Assemblee Generale Annuelle',
        description: 'Cloture des inscriptions',
        category: 'assemblee',
        importance: 'critique',
        scope: 'global',
        targetAt: new Date(Date.now() + 72 * 3600 * 1000).toISOString(),
      },
    });
    assert.equal(cdCreate.status, 201);
    const cdId = cdCreate.json.id as number;
    const cdList = await api('/api/countdowns', { token: plainMemberToken });
    assert.equal(cdList.status, 200);
    assert.ok(cdList.json.countdowns.some((c: any) => c.source === 'custom' && c.source_id === cdId));
    const cdDeleteForbidden = await api(`/api/countdowns/${cdId}`, { method: 'DELETE', token: plainMemberToken });
    assert.equal(cdDeleteForbidden.status, 403);
    const cdDeleteOk = await api(`/api/countdowns/${cdId}`, { method: 'DELETE', token: drhToken });
    assert.equal(cdDeleteOk.status, 200);

    console.log('[OK] Bonus: Fiche pays, fiche departement, rapports, organigramme, push FCM & comptes a rebours verifies.');
    console.log('ALL VERIFICATION SCENARIOS PASSED SUCCESSFULLY.');
  } finally {
    server.close();
    if (uploadedTestPhoto) {
      const photoPath = path.resolve(UPLOADS_DIR, uploadedTestPhoto);
      if (fs.existsSync(photoPath)) fs.unlinkSync(photoPath);
    }
    for (const f of [tmpDb, `${tmpDb}-wal`, `${tmpDb}-shm`]) {
      if (fs.existsSync(f)) fs.unlinkSync(f);
    }
  }
}

run().catch((err) => {
  console.error('VERIFICATION FAILED:', err);
  process.exit(1);
});
