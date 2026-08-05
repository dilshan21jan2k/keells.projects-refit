import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, deleteDoc, collection, getDocs, collectionGroup, query } from 'firebase/firestore';
import fs from 'fs';

const env = await initializeTestEnvironment({
  projectId: 'moonshot-rules-test',
  firestore: { rules: fs.readFileSync('../firestore.rules','utf8'), host:'127.0.0.1', port:8181 },
});

// seed: an admin membership doc + some data, bypassing rules
await env.withSecurityRulesDisabled(async ctx => {
  const d = ctx.firestore();
  await setDoc(doc(d,'admins','ADMIN_UID'), { note:'Dilshan - admin' });
  await setDoc(doc(d,'outlets','o1'), { name:'Wattala 2', tranche:1 });
  await setDoc(doc(d,'outlets','o1','tasks','t1'), { name:'Temp partition install', milestone:true });
  await setDoc(doc(d,'outlets','o1','fabrications','f1'), { item:'Backwall' });
  await setDoc(doc(d,'settings','milestones'), { items:['Temp partition install'] });
  await setDoc(doc(d,'settings','catalog'), { workTypes:[] });
  await setDoc(doc(d,'settings','admin'), { username:'legacy', passHash:'x' });
  await setDoc(doc(d,'users','USER_UID'), { firstName:'Nimal' });
  await setDoc(doc(d,'logins','l1'), { firstName:'Nimal' });
  await setDoc(doc(d,'updateNotes','n1'), { action:'x' });
});

const admin  = env.authenticatedContext('ADMIN_UID').firestore();
const user   = env.authenticatedContext('USER_UID').firestore();
const anon   = env.unauthenticatedContext().firestore();

let pass=0, fail=0;
async function check(name, promise, shouldSucceed){
  try {
    await (shouldSucceed ? assertSucceeds(promise) : assertFails(promise));
    console.log(`  PASS  ${name}`); pass++;
  } catch(e){
    console.log(`  FAIL  ${name}  ->  ${e.message.slice(0,90)}`); fail++;
  }
}

console.log('\n== THE THREE BUGS FROM THE DIAGNOSTIC ==');
await check('signed-in user READS settings/milestones',  getDoc(doc(user,'settings','milestones')), true);
await check('signed-in user WRITES settings/milestones (the failing save)',
            setDoc(doc(user,'settings','milestones'), { items:['A','B'] }), true);
await check('signed-in user runs collectionGroup(fabrications)',
            getDocs(query(collectionGroup(user,'fabrications'))), true);
await check('signed-in user WRITES settings/_diagnostic (write probe)',
            setDoc(doc(user,'settings','_diagnostic'), { at:1 }), true);

console.log('\n== ADMIN DASHBOARD READS (were denied: no auth session) ==');
await check('admin READS logins (login history)', getDocs(collection(admin,'logins')), true);
await check('admin READS users',                  getDocs(collection(admin,'users')), true);
await check('admin READS own /admins doc',        getDoc(doc(admin,'admins','ADMIN_UID')), true);
await check('admin WRITES another user (block/delete)',
            setDoc(doc(admin,'users','USER_UID'), { blocked:true }), true);

console.log('\n== CORE APP ==');
await check('user reads outlets',                 getDocs(collection(user,'outlets')), true);
await check('user runs collectionGroup(tasks)',   getDocs(query(collectionGroup(user,'tasks'))), true);
await check('user writes an outlet task',         setDoc(doc(user,'outlets','o1','tasks','t2'), { name:'X' }), true);
await check('user reads updateNotes',             getDocs(collection(user,'updateNotes')), true);
await check('user writes own profile',            setDoc(doc(user,'users','USER_UID'), { firstName:'N' }), true);

console.log('\n== SECURITY: the holes that were `if true` ==');
await check('ANON cannot read users',             getDocs(collection(anon,'users')), false);
await check('ANON cannot write users',            setDoc(doc(anon,'users','USER_UID'), { blocked:false }), false);
await check('ANON cannot read settings/admin',    getDoc(doc(anon,'settings','admin')), false);
await check('ANON cannot overwrite settings/admin (takeover)',
            setDoc(doc(anon,'settings','admin'), { username:'evil', passHash:'y' }), false);
await check('ANON cannot read settings/projects', getDoc(doc(anon,'settings','projects')), false);
await check('ANON cannot read logins',            getDocs(collection(anon,'logins')), false);
await check('ANON cannot read outlets',           getDocs(collection(anon,'outlets')), false);

console.log('\n== SECURITY: privilege escalation ==');
await check('signed-in user CANNOT grant themselves admin',
            setDoc(doc(user,'admins','USER_UID'), { hax:true }), false);
await check('signed-in user CANNOT overwrite the obsolete settings/admin',
            setDoc(doc(user,'settings','admin'), { username:'evil' }), false);
await check('non-admin user CANNOT write another user\'s profile',
            setDoc(doc(user,'users','SOMEONE_ELSE'), { blocked:true }), false);

console.log(`\n${pass} passed, ${fail} failed`);
await env.cleanup();
process.exit(fail ? 1 : 0);
