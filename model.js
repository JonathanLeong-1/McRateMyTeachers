export const LABELS = ['Awful', 'OK', 'Good', 'Great', 'Awesome'];
export const DEPARTMENTS = ['English', 'Math', 'History/Social Sciences', 'Science', 'World Language', 'Other'];
const legacyDepartments = new Map([['Mathematics', 'Math'], ['Social studies', 'History/Social Sciences'], ['World languages', 'World Language'], ['Arts', 'Other']]);
export function departmentGroup(department) { return DEPARTMENTS.includes(department) ? department : legacyDepartments.get(department) || 'Other'; }
export function teacherDepartment(teacher) {
  return teacher.departmentDetail ? `${teacher.department} - ${teacher.departmentDetail}` : teacher.department;
}
export function compareTeachers(a, b) {
  const lastName = teacher => teacher.lastName || teacher.name.trim().split(/\s+/).at(-1) || '';
  const options = { numeric: true, sensitivity: 'base' };
  return lastName(a).localeCompare(lastName(b), 'en', options) || a.name.localeCompare(b.name, 'en', options);
}
const courseLevelTags = [
  ['AP', /\b(?:AP|Advanced Placement)\b/i],
  ['HN', /\b(?:HN|Honou?rs)\b/i],
  ['DE', /\bDE\b|\b[Dd]ual [Ee]nrollment\b|\bde$/],
];
export function courseLevels(name) {
  const levels = courseLevelTags.filter(([, marker]) => marker.test(name)).map(([level]) => level);
  return levels.length ? levels : ['Regular'];
}
export const DEMO_USER = 'local-student';
export function schoolYear(date = new Date()) { const y = date.getFullYear() - (date.getMonth() < 7 ? 1 : 0); return `${y}–${String(y + 1).slice(-2)}`; }
export function average(values) { return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null; }
export function makeSeed() {
  const courses = [ ['Math course 1', 'Math'], ['Math course 2', 'Math'], ['Science course 1', 'Science'], ['Science course 2', 'Science'], ['English course 1', 'English'], ['English course 2', 'English'], ['History course 1', 'History/Social Sciences'], ['Language course 1', 'World Language'], ['Art course 1', 'Other'] ].map(([name, department], i) => ({ id: `c${i + 1}`, name, department }));
  const mapping = [['c1','c2'], ['c3','c4'], ['c5','c6'], ['c1'], ['c7'], ['c8'], ['c9'], ['c3'], ['c5']];
  const teachers = mapping.map((courseIds, i) => ({ id: `t${i + 1}`, name: `Teacher ${i + 1}`, department: courses.find(c => c.id === courseIds[0]).department, archived: i === 8 }));
  const assignments = mapping.flatMap((ids, i) => ids.map(courseId => ({ teacherId: `t${i + 1}`, courseId, archived: i === 8 })));
  const comments = [ 'Explains the material clearly and makes time for questions. Keeping up with the practice work made a big difference.', 'A steady pace with clear expectations. Start the larger assignments early and you will be in a good position.', 'Challenging at times, but the feedback helped me improve. I appreciated the review sessions before assessments.', 'Class discussions were a highlight. There is a fair amount of independent work, so planning ahead helps.', 'Organized lessons and useful examples. I would have liked more time to review some of the harder topics.' ];
  const reviews = teachers.flatMap((t, i) => Array.from({ length: 3 + i % 4 }, (_, j) => ({ id: `seed-${i}-${j}`, author: `sample-${i}-${j}`, teacherId: t.id, overall: [5,4,5,3,4,5,4][(i+j)%7], grade: 9 + j % 4, submittedYear: j === 0 ? '2025–26' : '2026–27', updatedAt: `2026-11-${String(10+j).padStart(2,'0')}T12:00:00Z`, courses: mapping[i].map((courseId, k) => ({ courseId, difficulty: 2 + (i+j+k)%4, again: ['yes','yes','maybe','no'][(i+j+k)%4], feedback: comments[(i+j+k)%comments.length], takenYear: j === 0 ? '2025–26' : '2026–27' })) })));
  return { version: 1, teachers, courses, assignments, reviews, reports: [], requests: [] };
}
export function assignmentActive(db, teacherId, courseId) { return !db.teachers.find(t => t.id === teacherId)?.archived && !db.courses.find(c => c.id === courseId)?.archived && db.assignments.some(a => a.teacherId === teacherId && a.courseId === courseId && !a.archived); }
export function teacherStats(db, teacherId, year = '') {
  const reviews = db.reviews.filter(r => r.teacherId === teacherId && (!year || r.submittedYear === year));
  const entries = reviews.flatMap(r => r.courses.filter(c => assignmentActive(db, teacherId, c.courseId)));
  return { count: reviews.length, overall: average(reviews.map(r => r.overall)), ...entryStats(entries) };
}
export function entryStats(entries) { return { difficulty: average(entries.map(e => e.difficulty)), again: entries.length ? 100 * entries.filter(e => e.again === 'yes').length / entries.length : null, responses: entries.length }; }
export function courseStats(db, courseId, teacherId = '', archived = false) {
  const entries = db.reviews.filter(r => !teacherId || r.teacherId === teacherId).flatMap(r => r.courses.filter(c => c.courseId === courseId && (archived || assignmentActive(db, r.teacherId, courseId))));
  return entryStats(entries);
}
export function saveReview(db, input) {
  const teacher = db.teachers.find(t => t.id === input.teacherId);
  if (!teacher || teacher.archived) throw new Error('This teacher is archived and cannot receive new reviews.');
  if (!Number.isInteger(input.overall) || input.overall < 1 || input.overall > 5) throw new Error('Choose an overall teacher rating.');
  if (![9,10,11,12].includes(input.grade)) throw new Error('Choose your grade when writing this review.');
  if (new Set(input.courses.map(c => c.courseId)).size !== input.courses.length) throw new Error('Each course can appear only once.');
  for (const c of input.courses) {
    if (!assignmentActive(db, teacher.id, c.courseId)) throw new Error('This teacher–course assignment is archived.');
    if (!Number.isInteger(c.difficulty) || c.difficulty < 1 || c.difficulty > 5) throw new Error('Choose a difficulty from 1 to 5 for every course.');
    if (!['yes','maybe','no'].includes(c.again)) throw new Error('Choose whether you would take each course again.');
    if (typeof c.feedback !== 'string' || c.feedback.length > 1500) throw new Error('Keep feedback under 1,500 characters per course.');
    if (!/^\d{4}–\d{2}$/.test(c.takenYear)) throw new Error('Choose the school year you took each course.');
  }
  const old = db.reviews.find(r => r.teacherId === teacher.id && r.author === DEMO_USER);
  // Retain historical course entries when an active teacher stops teaching that course.
  const historical = old?.courses.filter(c => !assignmentActive(db, teacher.id, c.courseId)) || [];
  const review = { id: old?.id || crypto.randomUUID(), author: DEMO_USER, teacherId: teacher.id, overall: input.overall, grade: input.grade, submittedYear: old?.submittedYear || schoolYear(), updatedAt: new Date().toISOString(), courses: [...input.courses, ...historical] };
  db.reviews = db.reviews.filter(r => !(r.teacherId === teacher.id && r.author === DEMO_USER));
  db.reviews.push(review);
  return review;
}
