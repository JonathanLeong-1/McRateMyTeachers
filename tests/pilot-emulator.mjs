import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';

const project = 'demo-mcratemyteachers';
const firestore = `http://127.0.0.1:8080/v1/projects/${project}/databases/(default)/documents`;
const auth = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=local-emulator-key';
const callable = `http://127.0.0.1:5001/${project}/us-central1/pilotWrite`;
const fixture = randomUUID();
const teacherId = `t-${fixture}`;
const courseName = `Fictional Course ${fixture}`;
const courseId = 'course-' + createHash('sha256').update(courseName.toLowerCase()).digest('hex');
const onlyOverallTeacher = `overall-${fixture}`;
const suggestion = `Suggested course ${fixture}`;
const secondCourse = `other-${fixture}`;

async function send(url, token, payload, method = 'GET') {
  const headers = { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  const response = await fetch(url, { method, headers, body: payload === undefined ? undefined : JSON.stringify(payload) });
  return { status: response.status, body: await response.json() };
}
async function patch(path, fields, token = 'owner') {
  const encoded = Object.fromEntries(Object.entries(fields).map(([key, value]) => [
    key, typeof value === 'boolean' ? { booleanValue: value } : { stringValue: value },
  ]));
  return send(`${firestore}/${path}`, token, { fields: encoded }, 'PATCH');
}
async function get(path, token) {
  return send(`${firestore}/${path}`, token);
}
async function signIn(email, verified = true) {
  const { status, body } = await send(auth, undefined, {
    requestUri: 'http://127.0.0.1:4173', returnSecureToken: true,
    postBody: new URLSearchParams({ providerId: 'google.com', id_token: JSON.stringify({ sub: email, email, email_verified: verified }) }).toString(),
  }, 'POST');
  assert.equal(status, 200, JSON.stringify(body));
  return { email, token: body.idToken, uid: body.localId };
}
async function call(account, input, expected = 200) {
  const { status, body } = await send(callable, account?.token, { data: input }, 'POST');
  assert.equal(status, expected, JSON.stringify(body));
  return body;
}

const [student, peer, moderator, owner, outsider, unverified] = await Promise.all([
  signIn(`student-${fixture}@fcpsschools.net`),
  signIn(`peer-${fixture}@fcpsschools.net`),
  signIn(`moderator-${fixture}@example.test`),
  signIn('jonleong526@gmail.com'),
  signIn(`student-${fixture}@notfcpsschools.net`),
  signIn(`unverified-${fixture}@fcpsschools.net`, false),
]);
const fixtures = [
  [`pilotMembers/${moderator.email}`, { enabled: true, role: 'moderator' }],
  [`pilotMembers/${outsider.email}`, { enabled: true, role: 'student' }],
  [`teachers/${teacherId}`, { name: 'Fictional teacher', department: 'Math', archived: false }],
  [`teachers/${onlyOverallTeacher}`, { name: 'Teacher with no courses', department: 'Science', archived: false }],
  [`courses/${secondCourse}`, { name: 'Second course', department: 'Math' }],
];
for (const [path, fields] of fixtures) assert.equal((await patch(path, fields)).status, 200);

for (const account of [undefined, outsider, unverified]) {
  assert.equal((await get(`teachers/${teacherId}`, account?.token)).status, 403);
  await call(account, { action: 'access' }, account ? 403 : 401);
}
const studentSessions = await Promise.all([call(student, { action: 'access' }), call(student, { action: 'access' })]);
const profiles = studentSessions.map(session => session.result);
const studentId = profiles[0].account.authorId;
assert.match(studentId, /^\d{5}$/);
assert.equal(profiles[1].account.authorId, studentId);
assert.equal(profiles.filter(profile => profile.firstLogin).length, 1);
assert.ok(Number.isFinite(Date.parse(profiles[0].account.joinedAt)));
for (const [account, role] of [[student, 'student'], [peer, 'student'], [moderator, 'moderator'], [owner, 'moderator']]) {
  const state = (await call(account, { action: 'access' })).result;
  assert.equal(state.role, role);
  if (account !== student) assert.notEqual(state.account.authorId, studentId);
  assert.equal((await get(`teachers/${teacherId}`, account.token)).status, 200);
}
assert.equal((await get(`studentAccounts/${student.uid}`, peer.token)).status, 403);
assert.equal((await get(`reviewAuthors/${studentId}`)).status, 403);
assert.equal((await get(`reviewAuthors/${studentId}`, outsider.token)).status, 403);
assert.equal((await get('reviewAuthors', peer.token)).status, 403);
assert.equal((await patch(`reviewAuthors/${studentId}`, { graduationYear: '2027' }, peer.token)).status, 403);
await call(student, { action: 'update-account', graduationYear: 2027, weightedGpa: 4.25, authorId: '00001' });
const sharable = (await get(`reviewAuthors/${studentId}`, peer.token)).body.fields;
assert.deepEqual(Object.keys(sharable).sort(), ['graduationYear', 'weightedGpa']);
assert.equal(sharable.graduationYear.integerValue, '2027');
assert.equal(sharable.weightedGpa.doubleValue, 4.25);
assert.equal((await patch(`teachers/${teacherId}`, { name: 'Rejected change' }, student.token)).status, 403);
const courseSuggestion = { teacherId, courseName: suggestion, details: 'Fictional suggestion' };
const otherSuggestion = 'Another ' + suggestion;
await call(student, { action: 'suggest-course', ...courseSuggestion, courseNames: [suggestion, suggestion.toUpperCase()] }, 400);
await call(student, { action: 'suggest-course', ...courseSuggestion, courseNames: [suggestion, otherSuggestion] });
const suggestionId = 'course-' + createHash('sha256').update(suggestion.toLowerCase()).digest('hex');
assert.equal((await get(`assignments/${teacherId}:${suggestionId}`, student.token)).status, 404);
assert.equal((await get('catalogueRequests', student.token)).status, 403);
const missingCourse = 'Missing catalogue course ' + fixture;
await call(student, { action: 'report-missing-course', courseName: '  ', details: '' }, 400);
await call(student, { action: 'report-missing-course', courseName: missingCourse, details: 'Course code available' });
const suggestions = (await get('catalogueRequests', owner.token)).body.documents;
assert.ok(suggestions.some(doc => doc.fields.courseName?.stringValue === otherSuggestion && doc.fields.teacherId?.stringValue === teacherId));
const missing = suggestions.find(doc => doc.fields.courseName?.stringValue === missingCourse);
assert.equal(missing.fields.kind.stringValue, 'Missing from course list');
assert.equal(missing.fields.details.stringValue, 'Course code available');
assert.equal(missing.fields.teacherId, undefined);
const queued = suggestions.find(doc => doc.fields.courseName?.stringValue === suggestion);
assert.equal(queued.fields.teacherId.stringValue, teacherId);
await call(student, { action: 'archive-assignment', ...courseSuggestion, archived: false }, 403);
await call(moderator, { action: 'archive-assignment', ...courseSuggestion, archived: false });
assert.equal((await get(`assignments/${teacherId}:${suggestionId}`, student.token)).status, 200);
await call(owner, { action: 'resolve-request', id: queued.name.split('/').at(-1) });

const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: 'numeric' })
  .formatToParts(new Date());
const start = Number(parts.find(part => part.type === 'year').value) - (Number(parts.find(part => part.type === 'month').value) < 8 ? 1 : 0);
const takenYear = `${start}–${String(start + 1).slice(-2)}`;
const entry = { courseId, difficulty: 3, feedback: 'Fictional review', again: 'yes', takenYear };
const create = {
  action: 'save-review', teacherId, revision: null, grade: 11, overall: 4,
  courses: [{ ...entry, courseId: undefined, courseName }, { ...entry, courseId: secondCourse }],
};
await call(student, { ...create, courses: [entry, { ...entry, courseId: undefined, courseName: '  ' + courseName.toUpperCase() }] }, 400);
await call(student, { ...create, teacherId: onlyOverallTeacher, courses: [] });
const overall = (await get(`privateReviews/${student.uid}/entries/${onlyOverallTeacher}`, student.token)).body.fields;
assert.equal((await get(`publishedReviews/${overall.publicId.stringValue}`, peer.token)).status, 200);
const responses = await Promise.all([1, 2].map(() => send(callable, student.token, { data: create }, 'POST')));
assert.deepEqual(responses.map(response => response.status).sort((a, b) => a - b), [200, 400]);
const ownPath = `privateReviews/${student.uid}/entries/${teacherId}`;
const privateFields = (await get(ownPath, student.token)).body.fields;
const reviewId = privateFields.publicId.stringValue;
const revision = privateFields.revision.stringValue;
assert.equal((await get(ownPath, peer.token)).status, 403);
assert.equal((await get(ownPath, moderator.token)).status, 403);
assert.equal((await get(`assignments/${teacherId}:${courseId}`, peer.token)).body.fields.source.stringValue, 'review');
assert.equal((await get(`courses/${courseId}`, peer.token)).body.fields.name.stringValue, courseName);
assert.equal((await get(`assignments/${teacherId}:${secondCourse}`, peer.token)).status, 200);
const publicFields = (await get(`publishedReviews/${reviewId}`, peer.token)).body.fields;
assert.deepEqual(Object.keys(publicFields).sort(), ['authorId', 'courses', 'grade', 'overall', 'revision', 'submittedYear', 'teacherId', 'updatedAt']);
assert.equal(publicFields.authorId.stringValue, studentId);
await call(student, { action: 'update-account', graduationYear: null, weightedGpa: null });
assert.deepEqual((await get(`reviewAuthors/${studentId}`, peer.token)).body.fields, {
  graduationYear: { nullValue: null }, weightedGpa: { nullValue: null },
});
await call(peer, { action: 'report', reviewId, revision, reason: 'Other concern', details: '' });

await call(moderator, { action: 'archive-assignment', teacherId, courseId: secondCourse, archived: true });
await call(student, { ...create, revision, courses: [entry] });
assert.equal((await get(`publishedReviews/${reviewId}`, peer.token)).status, 200);
const edited = (await get(ownPath, student.token)).body.fields;
assert.equal(edited.status.stringValue, 'approved');
assert.equal(edited.submittedYear.stringValue, privateFields.submittedYear.stringValue);
assert.equal(edited.courses.arrayValue.values.length, 2);
assert.equal((await get(`publishedReviews/${reviewId}`, peer.token)).body.fields.revision.stringValue, edited.revision.stringValue);
await call(student, { action: 'delete-review', teacherId, revision: edited.revision.stringValue });
assert.equal((await get(`publishedReviews/${reviewId}`, peer.token)).status, 404);
assert.equal((await get(ownPath, student.token)).status, 404);
assert.equal((await patch(`pilotMembers/${moderator.email}`, { enabled: false, role: 'moderator' })).status, 200);
assert.equal((await get(`teachers/${teacherId}`, moderator.token)).status, 403);
await call(moderator, { action: 'access' }, 403);
await call(owner, { action: 'access' });
console.log('Emulator checks passed for school and moderator access, immediate publishing, optional courses, course discovery, suggestions, concurrency, and privacy.');

const managedName = 'Managed course ' + fixture;
const managedId = 'course-' + createHash('sha256').update(managedName.toLowerCase()).digest('hex');
const renamed = 'Renamed course ' + fixture;
await call(student, { action:'add-course', name:managedName, department:'Math' }, 403);
await call(owner, { action:'add-course', name:managedName, department:'Math' });
await call(owner, { action:'archive-assignment', teacherId, courseId:managedId, archived:false });
await call(owner, { action:'rename-course', id:managedId, name:renamed });
assert.equal((await get(`courses/${managedId}`, peer.token)).body.fields.name.stringValue, renamed);
await call(owner, { action:'add-course', name:renamed, department:'Math' }, 400);
await call(student, { action:'archive-course', id:managedId, archived:true }, 403);
await call(owner, { action:'archive-course', id:managedId, archived:true });
await call(owner, { action:'archive-assignment', teacherId, courseId:managedId, archived:false }, 400);
await call(student, { ...create, courses:[{ ...entry, courseId:managedId }] }, 400);
await call(owner, { action:'archive-course', id:managedId, archived:false });
await call(student, { ...create, courses:[{ difficulty:3, feedback:'', again:'yes', takenYear, courseName:renamed }] });
const renamedReview = (await get(ownPath, student.token)).body.fields;
assert.equal(renamedReview.courses.arrayValue.values[0].mapValue.fields.courseId.stringValue, managedId);
await call(owner, { action:'archive-course', id:managedId, archived:true });
await call(student, { ...create, courses:[], revision:renamedReview.revision.stringValue });
assert.equal((await get(ownPath, student.token)).body.fields.courses.arrayValue.values[0].mapValue.fields.courseId.stringValue, managedId);
console.log('Moderator course tests passed for permissions, stable rename, removal, restoration, and archived review history.');
