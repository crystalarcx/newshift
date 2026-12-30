/**
 * Firestore Security Rules Test Specification for 加班單小幫手
 * Covers authorized flows and the Dirty Dozen adversarial cases from security_spec.md.
 */
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, getDocs, collection, setDoc, updateDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { readFileSync } from 'fs';

const PROJECT_ID = 'plasma-hope-470206-u8';
let testEnv: RulesTestEnvironment;

export async function runSecurityRulesTests() {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: readFileSync('firestore.rules', 'utf8'),
    },
  });

  const unauthDb = testEnv.unauthenticatedContext().firestore();
  const adminDb = testEnv
    .authenticatedContext('admin-uid', {
      email: 'crystalarcx@gmail.com',
      email_verified: true,
    })
    .firestore();
  const unverifiedAdminDb = testEnv
    .authenticatedContext('unverified-admin', {
      email: 'crystalarcx@gmail.com',
      email_verified: false,
    })
    .firestore();
  const regularUserDb = testEnv
    .authenticatedContext('staff-uid', {
      email: 'staff@example.com',
      email_verified: true,
    })
    .firestore();

  // 1. Authorized: verified admin creates global_schedule
  await assertSucceeds(
    setDoc(doc(adminDb, 'schedules', 'global_schedule'), {
      csvData: JSON.stringify([['ID', '1'], ['A001', 'D']]),
      lastUpdated: serverTimestamp(),
      updatedBy: 'admin-uid',
    })
  );

  // 2. Authorized: unauthenticated staff can get global_schedule
  await assertSucceeds(getDoc(doc(unauthDb, 'schedules', 'global_schedule')));

  // 3. Denied: unauthenticated list on schedules
  await assertFails(getDocs(collection(unauthDb, 'schedules')));

  // 4. Denied: unauthenticated get on non-global schedule doc
  await assertFails(getDoc(doc(unauthDb, 'schedules', 'private_schedule')));

  // 5. Denied: regular staff attempting to overwrite global_schedule
  await assertFails(
    setDoc(doc(regularUserDb, 'schedules', 'global_schedule'), {
      csvData: JSON.stringify([['hacked']]),
      lastUpdated: serverTimestamp(),
      updatedBy: 'staff-uid',
    })
  );

  // 6. Denied: unverified admin attempting write
  await assertFails(
    setDoc(doc(unverifiedAdminDb, 'schedules', 'global_schedule'), {
      csvData: JSON.stringify([['unverified']]),
      lastUpdated: serverTimestamp(),
      updatedBy: 'unverified-admin',
    })
  );

  // 7. Denied: regular staff self-escalation into /admins
  await assertFails(
    setDoc(doc(regularUserDb, 'admins', 'staff-uid'), {
      email: 'staff@example.com',
      role: 'admin',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // 8. Denied: admin writing extra unexpected field
  await assertFails(
    setDoc(doc(adminDb, 'schedules', 'global_schedule'), {
      csvData: JSON.stringify([['ok']]),
      lastUpdated: serverTimestamp(),
      updatedBy: 'admin-uid',
      extraField: 'injected',
    })
  );

  // 9. Denied: admin forging updatedBy
  await assertFails(
    setDoc(doc(adminDb, 'schedules', 'global_schedule'), {
      csvData: JSON.stringify([['ok']]),
      lastUpdated: serverTimestamp(),
      updatedBy: 'someone-else',
    })
  );

  // 10. Denied: admin forging client timestamp string
  await assertFails(
    setDoc(doc(adminDb, 'schedules', 'global_schedule'), {
      csvData: JSON.stringify([['ok']]),
      lastUpdated: new Date().toISOString(),
      updatedBy: 'admin-uid',
    })
  );

  // 11. Denied: oversized csvData (> 900000 chars)
  await assertFails(
    setDoc(doc(adminDb, 'schedules', 'global_schedule'), {
      csvData: 'a'.repeat(900001),
      lastUpdated: serverTimestamp(),
      updatedBy: 'admin-uid',
    })
  );

  // 12. Denied: admin mutating createdAt on /admins/{uid}
  await assertSucceeds(
    setDoc(doc(adminDb, 'admins', 'delegate-uid'), {
      email: 'delegate@example.com',
      role: 'admin',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    updateDoc(doc(adminDb, 'admins', 'delegate-uid'), {
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // 13. Denied: undeclared collection access
  await assertFails(getDoc(doc(adminDb, 'test', 'connection')));
  await assertFails(deleteDoc(doc(regularUserDb, 'schedules', 'global_schedule')));

  await testEnv.cleanup();
}
