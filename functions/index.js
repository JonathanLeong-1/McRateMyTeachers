import { createHash, randomInt, randomUUID } from 'node:crypto';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

initializeApp();
const db = getFirestore();
const departments = ['English', 'Math', 'History/Social Sciences', 'Science', 'World Language', 'Other'];
const schoolDomain = 'fcpsschools.net';
const ownerEmail = 'jonleong526@gmail.com';
const reasons = ['Personal attack', 'Personal information', 'Discriminatory content', 'Spam or unrelated content', 'Other concern'];
const requestKinds = ['Missing teacher', 'Missing course', 'Wrong course assignment', 'Teacher no longer at school', 'Other correction'];

function invalid(message) {
  throw new HttpsError('invalid-argument', message);
}
function conflict(message) {
  throw new HttpsError('failed-precondition', message);
}
function object(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid('Invalid submission.');
  return value;
}
function id(value) {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(value)) invalid('Invalid record ID.');
  return value;
}
function text(value, max, required = true) {
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) invalid('Check the length of the text you entered.');
  return value.trim();
}
function choice(value, options) {
  if (!options.includes(value)) invalid('Select a valid option.');
  return value;
}
function yearLabel(start) {
  return `${start}–${String(start + 1).slice(-2)}`;
}
function schoolYearStart(now) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: 'numeric' }).formatToParts(now);
  const year = Number(parts.find(part => part.type === 'year').value);
  const month = Number(parts.find(part => part.type === 'month').value);
  return month < 8 ? year - 1 : year;
}
function reviewView(review) {
  const { authorId, teacherId, overall, grade, submittedYear, courses, updatedAt, revision } = review;
  return { authorId, teacherId, overall, grade, submittedYear, courses, updatedAt, revision };
}
function audit(tx, actor, action, target) {
  tx.create(db.collection('moderationAudit').doc(), {
    actorUid: actor.uid, action, target, at: FieldValue.serverTimestamp(),
  });
}
function assignmentRef(teacherId, courseId) {
  return db.collection('assignments').doc(`${teacherId}:${courseId}`);
}
function privateReview(uid, teacherId) {
  return db.collection('privateReviews').doc(uid).collection('entries').doc(teacherId);
}
async function authorize(tx, auth) {
  if (!auth) throw new HttpsError('unauthenticated', 'Sign in with your school Google account.');
  const { email, email_verified, firebase } = auth.token;
  if (typeof email !== 'string' || !/^[^@/]+@[^@/]+$/.test(email) || !email_verified || firebase?.sign_in_provider !== 'google.com') {
    throw new HttpsError('permission-denied', 'Use a verified school Google account.');
  }
  const address = email.toLowerCase();
  if (address === ownerEmail) return { uid: auth.uid, role: 'moderator' };
  const membership = await tx.get(db.collection('pilotMembers').doc(address));
  if (membership.get('enabled') === true && membership.get('role') === 'moderator') {
    return { uid: auth.uid, role: 'moderator' };
  }
  if (address.split('@')[1] === schoolDomain) return { uid: auth.uid, role: 'student' };
  throw new HttpsError('permission-denied', 'Sign in with your @fcpsschools.net Google account.');
}

async function readStudentAccount(tx, uid) {
  const ref = db.collection('studentAccounts').doc(uid);
  const current = await tx.get(ref);
  if (current.exists) return { ref, profile: current.data(), firstLogin: false };
  for (let attempt = 0; attempt < 20; attempt++) {
    const authorId = String(randomInt(10000, 100000));
    if ((await tx.get(db.collection('reviewAuthors').doc(authorId))).exists) continue;
    const user = await getAuth().getUser(uid);
    const joinedAt = new Date(user.metadata.creationTime || Date.now()).toISOString();
    const profile = { authorId, joinedAt, graduationYear: null, weightedGpa: null };
    return { ref, profile, firstLogin: true };
  }
  throw new HttpsError('resource-exhausted', 'A student ID could not be assigned. Please try again.');
}
function writeStudentAccount(tx, account) {
  const { authorId, graduationYear, weightedGpa } = account.profile;
  const author = db.collection('reviewAuthors').doc(authorId);
  if (account.firstLogin) {
    tx.create(account.ref, account.profile);
    tx.create(author, { graduationYear, weightedGpa });
  } else {
    tx.set(account.ref, account.profile);
    tx.set(author, { graduationYear, weightedGpa });
  }
}
async function accountAccess(tx, actor) {
  const account = await readStudentAccount(tx, actor.uid);
  if (account.firstLogin) writeStudentAccount(tx, account);
  return { role: actor.role, account: account.profile, firstLogin: account.firstLogin };
}
async function updateAccount(tx, actor, input) {
  const { graduationYear, weightedGpa } = input;
  if (graduationYear !== null && (!Number.isInteger(graduationYear) || graduationYear < 1900 || graduationYear > 2100)) {
    invalid('Choose a valid graduation year.');
  }
  if (weightedGpa !== null && (!Number.isFinite(weightedGpa) || weightedGpa < 0 || weightedGpa > 10 || Number(weightedGpa.toFixed(2)) !== weightedGpa)) {
    invalid('Enter a weighted GPA from 0 to 10 with up to two decimal places.');
  }
  const account = await readStudentAccount(tx, actor.uid);
  account.profile = { ...account.profile, graduationYear, weightedGpa };
  writeStudentAccount(tx, account);
}

function courseName(value) {
  return text(text(value, 100).normalize('NFKC').replace(/\s+/g, ' '), 100);
}
function courseKey(name) {
  return createHash('sha256').update(name.toLowerCase()).digest('hex');
}
function namedCourse(name) {
  return db.collection('courses').doc(`course-${courseKey(name)}`);
}
function courseAlias(name) {
  return db.collection('courseNames').doc(courseKey(name));
}
async function reviewedCourse(tx, input) {
  if (input.courseId !== undefined) return { courseId: id(input.courseId) };
  const name = courseName(input.courseName);
  const alias = await tx.get(courseAlias(name));
  return { courseId: alias.get('courseId') ?? namedCourse(name).id, name };
}
async function manageCourse(tx, actor, action, input) {
  const courses = db.collection('courses');
  if (action === 'add-course') {
    const name = courseName(input.name);
    const department = choice(input.department, departments);
    const ref = namedCourse(name);
    const [existing, alias] = await tx.getAll(ref, courseAlias(name));
    if (existing.exists || alias.exists) conflict('This course name is already in the catalogue. Check the removed courses as well.');
    tx.create(ref, { name, department });
    audit(tx, actor, action, ref.id);
    return;
  }
  const ref = courses.doc(id(input.id));
  if (action === 'rename-course') {
    const name = courseName(input.name);
    const aliasRef = courseAlias(name);
    const [existing, canonical, alias] = await tx.getAll(ref, namedCourse(name), aliasRef);
    if (!existing.exists || existing.get('archived')) conflict('This course is unavailable.');
    if ((canonical.exists && canonical.id !== ref.id) || (alias.exists && alias.get('courseId') !== ref.id)) {
      conflict('Another course already uses this name.');
    }
    tx.update(ref, { name });
    if (!alias.exists) tx.create(aliasRef, { courseId: ref.id });
  } else {
    if (typeof input.archived !== 'boolean') invalid('Choose a course state.');
    if (!(await tx.get(ref)).exists) conflict('This course is unavailable.');
    tx.update(ref, { archived: input.archived });
  }
  audit(tx, actor, action, ref.id);
}

async function saveReview(tx, actor, input) {
  const teacherId = id(input.teacherId);
  const overall = choice(input.overall, [1, 2, 3, 4, 5]);
  const grade = choice(input.grade, [9, 10, 11, 12]);
  if (!Array.isArray(input.courses) || input.courses.length > 20) {
    invalid('Choose up to 20 courses.');
  }
  const now = new Date();
  const start = schoolYearStart(now);
  const validYears = Array.from({ length: 5 }, (_, offset) => yearLabel(start - offset));
  const courses = await Promise.all(input.courses.map(async entry => {
    const course = object(entry);
    return {
      ...await reviewedCourse(tx, course),
      difficulty: choice(course.difficulty, [1, 2, 3, 4, 5]),
      again: choice(course.again, ['yes', 'maybe', 'no']),
      feedback: text(course.feedback, 1500, false),
      takenYear: text(course.takenYear, 7),
    };
  }));
  if (new Set(courses.map(course => course.courseId)).size !== courses.length) invalid('Choose each course once.');

  const ref = privateReview(actor.uid, teacherId);
  const [teacher, prior] = await tx.getAll(db.collection('teachers').doc(teacherId), ref);
  const old = prior.data();
  if ((old?.revision ?? null) !== input.revision) conflict('Your review changed. Refresh the page and try again.');
  if (!teacher.exists || teacher.get('archived')) conflict('This teacher is unavailable for reviews.');
  const previous = old?.courses ?? [];
  const courseIds = [...new Set([...courses, ...previous].map(course => course.courseId))];
  const [assignments, records] = await Promise.all([
    courseIds.length ? tx.getAll(...courseIds.map(courseId => assignmentRef(teacherId, courseId))) : [],
    courseIds.length ? tx.getAll(...courseIds.map(courseId => db.collection('courses').doc(courseId))) : [],
  ]);
  const account = await readStudentAccount(tx, actor.uid);
  if (account.firstLogin) writeStudentAccount(tx, account);
  const assignmentByCourse = new Map(courseIds.map((courseId, index) => [courseId, assignments[index]]));
  const recordsByCourse = new Map(courseIds.map((courseId, index) => [courseId, records[index]]));
  for (const course of courses) {
    const assignment = assignmentByCourse.get(course.courseId);
    const record = recordsByCourse.get(course.courseId);
    if (record.get('archived')) conflict('This course was removed from the catalogue.');
    if (assignment.get('archived')) conflict('This teacher’s assignment for the course is archived.');
    if (!validYears.includes(course.takenYear) && !previous.some(entry => entry.courseId === course.courseId && entry.takenYear === course.takenYear)) {
      invalid('Choose a valid school year for each course.');
    }
    if (!record.exists) {
      if (!course.name) conflict('This course is no longer available.');
      tx.create(record.ref, { name: course.name, department: teacher.get('department') });
    }
    if (!assignment.exists) {
      tx.create(assignment.ref, { teacherId, courseId: course.courseId, archived: false, source: 'review' });
    }
  }

  const reviewId = old?.publicId ?? randomUUID();
  const review = {
    publicId: reviewId, authorId: account.profile.authorId, teacherId, overall, grade: old?.grade ?? grade,
    submittedYear: old?.submittedYear ?? yearLabel(start),
    courses: [...courses.map(({ name, ...course }) => course), ...previous.filter(course => {
      const assignment = assignmentByCourse.get(course.courseId);
      return !assignment.exists || assignment.get('archived') || recordsByCourse.get(course.courseId).get('archived');
    })],
    updatedAt: now.toISOString(), revision: randomUUID(), status: 'approved',
  };
  tx.set(ref, review);
  tx.set(db.collection('publishedReviews').doc(reviewId), reviewView(review));
  tx.set(db.collection('reviewLinks').doc(reviewId), { privatePath: ref.path });
  if (old?.status === 'pending') tx.delete(db.collection('reviewQueue').doc(reviewId));
}

async function deleteReview(tx, actor, input) {
  const ref = privateReview(actor.uid, id(input.teacherId));
  const review = (await tx.get(ref)).data();
  if (!review) return;
  if (review.revision !== input.revision) conflict('Your review changed. Refresh the page and try again.');
  tx.delete(ref);
  for (const collection of ['reviewQueue', 'publishedReviews', 'reviewLinks']) {
    tx.delete(db.collection(collection).doc(review.publicId));
  }
}

async function removeReview(tx, actor, input) {
  const reviewId = id(input.reviewId);
  const link = (await tx.get(db.collection('reviewLinks').doc(reviewId))).data();
  if (!link) conflict('This review is no longer available.');
  const privateRef = db.doc(link.privatePath);
  const review = (await tx.get(privateRef)).data();
  if (!review || review.revision !== input.revision || review.status !== 'approved') {
    conflict('This review changed. Refresh the page and try again.');
  }
  tx.delete(db.collection('publishedReviews').doc(reviewId));
  tx.update(privateRef, { status: 'rejected' });
  audit(tx, actor, 'remove-review', reviewId);
}

async function reportReview(tx, actor, input) {
  const reviewId = id(input.reviewId);
  const reason = choice(input.reason, reasons);
  const details = text(input.details, 1000, false);
  const review = (await tx.get(db.collection('publishedReviews').doc(reviewId))).data();
  if (!review || review.revision !== input.revision) conflict('This review changed. Refresh the page and try again.');
  const key = createHash('sha256').update(JSON.stringify([actor.uid, reviewId, review.revision])).digest('hex');
  const dedupe = db.collection('reportKeys').doc(key);
  if ((await tx.get(dedupe)).exists) return;
  tx.create(dedupe, { createdAt: FieldValue.serverTimestamp() });
  tx.create(db.collection('reports').doc(), {
    reviewId, revision: review.revision, reason, details, status: 'open', createdAt: FieldValue.serverTimestamp(),
  });
}

async function resolveItem(tx, actor, action, input) {
  const isReport = action === 'dismiss-report';
  const target = id(input.id);
  const ref = db.collection(isReport ? 'reports' : 'catalogueRequests').doc(target);
  const item = await tx.get(ref);
  if (!item.exists || item.get('status') !== 'open') conflict('This item is no longer open.');
  tx.update(ref, isReport ? { status: 'dismissed' } : { status: 'resolved' });
  if (isReport) tx.update(ref, { details: FieldValue.delete() });
  audit(tx, actor, action, target);
}

async function updateCatalogue(tx, actor, action, input) {
  if (action === 'save-teacher') {
    const teachers = db.collection('teachers');
    const ref = input.id === undefined ? teachers.doc() : teachers.doc(id(input.id));
    const fields = { name: text(input.name, 80), department: choice(input.department, departments) };
    if (input.lastName !== undefined) fields.lastName = text(input.lastName, 80, false);
    if (input.departmentDetail !== undefined) fields.departmentDetail = text(input.departmentDetail, 100, false);
    if (input.id === undefined) tx.create(ref, { ...fields, archived: false });
    else {
      if (!(await tx.get(ref)).exists) conflict('This record is no longer available.');
      tx.update(ref, fields);
    }
    audit(tx, actor, action, ref.id);
    return;
  }
  const teacherId = id(input.teacherId);
  const teacher = db.collection('teachers').doc(teacherId);
  if (action === 'archive-teacher') {
    if (typeof input.archived !== 'boolean') invalid('Choose an archive state.');
    if (!(await tx.get(teacher)).exists) conflict('This teacher is no longer available.');
    tx.update(teacher, { archived: input.archived });
    audit(tx, actor, action, teacherId);
    return;
  }
  const { courseId, name } = await reviewedCourse(tx, input);
  const course = db.collection('courses').doc(courseId);
  const ref = assignmentRef(teacherId, courseId);
  const [teacherRecord, courseRecord, assignment] = await tx.getAll(teacher, course, ref);
  if (!teacherRecord.exists || (!courseRecord.exists && !name)) conflict('This teacher or course is no longer available.');
  if (typeof input.archived !== 'boolean') invalid('Choose an archive state.');
  if (input.archived && !assignment.exists) conflict('This assignment is no longer available.');
  if (!input.archived && courseRecord.get('archived')) conflict('Restore the course before adding teachers.');
  if (!input.archived && teacherRecord.get('archived')) conflict('Restore the teacher before restoring an assignment.');
  if (!courseRecord.exists) tx.create(course, { name, department: teacherRecord.get('department') });
  tx.set(ref, { teacherId, courseId, archived: input.archived, source: 'moderator' });
  audit(tx, actor, action, ref.id);
}

async function suggestCourse(tx, input) {
  const teacherId = id(input.teacherId);
  const names = input.courseNames ?? [input.courseName];
  if (!Array.isArray(names) || !names.length || names.length > 20) invalid('Enter between 1 and 20 courses.');
  const courses = names.map(courseName);
  if (new Set(courses.map(name => name.toLowerCase())).size !== courses.length) invalid('Enter each course once.');
  const details = text(input.details, 500, false);
  const teacher = await tx.get(db.collection('teachers').doc(teacherId));
  if (!teacher.exists || teacher.get('archived')) conflict('This teacher is no longer available.');
  for (const name of courses) {
    tx.create(db.collection('catalogueRequests').doc(), {
      kind: 'Course assignment', teacherId, courseName: name, details,
      status: 'open', createdAt: FieldValue.serverTimestamp(),
    });
  }
}

const moderatorActions = new Set([
  'remove-review', 'dismiss-report', 'resolve-request',
  'save-teacher', 'add-course', 'rename-course', 'archive-course', 'archive-teacher', 'archive-assignment',
]);

export const pilotWrite = onCall({ region: 'us-central1', maxInstances: 3 }, request => {
  const input = object(request.data);
  return db.runTransaction(async tx => {
    const actor = await authorize(tx, request.auth);
    const { action } = input;
    if (moderatorActions.has(action) && actor.role !== 'moderator') {
      throw new HttpsError('permission-denied', 'Moderator access is required.');
    }
    switch (action) {
      case 'access': return accountAccess(tx, actor);
      case 'update-account': await updateAccount(tx, actor, input); break;
      case 'suggest-course': await suggestCourse(tx, input); break;
      case 'report-missing-course':
        tx.create(db.collection('catalogueRequests').doc(), {
          kind: 'Missing from course list', courseName: courseName(input.courseName),
          details: text(input.details, 500, false), status: 'open', createdAt: FieldValue.serverTimestamp(),
        });
        break;
      case 'save-review': await saveReview(tx, actor, input); break;
      case 'delete-review': await deleteReview(tx, actor, input); break;
      case 'report': await reportReview(tx, actor, input); break;
      case 'suggest-change':
        tx.create(db.collection('catalogueRequests').doc(), {
          kind: choice(input.kind, requestKinds), details: text(input.details, 1500),
          status: 'open', createdAt: FieldValue.serverTimestamp(),
        });
        break;
      case 'remove-review': await removeReview(tx, actor, input); break;
      case 'dismiss-report':
      case 'resolve-request': await resolveItem(tx, actor, action, input); break;
      case 'add-course':
      case 'rename-course':
      case 'archive-course': await manageCourse(tx, actor, action, input); break;
      case 'save-teacher':
      case 'archive-teacher':
      case 'archive-assignment': await updateCatalogue(tx, actor, action, input); break;
      default: invalid('Unknown action.');
    }
    return { ok: true };
  });
});
