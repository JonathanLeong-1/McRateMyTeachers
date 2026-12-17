import test from 'node:test';
import assert from 'node:assert/strict';
import { makeSeed, schoolYear, saveReview, teacherStats, courseStats, compareTeachers, courseLevels, teacherDepartment, DEMO_USER } from '../model.js';

const input = () => ({ teacherId:'t1',overall:5,grade:11,courses:[{courseId:'c1',difficulty:4,again:'yes',feedback:'Clear explanations.',takenYear:'2026–27'}] });
test('school years turn over in August',()=>{assert.equal(schoolYear(new Date(2026,6,31)),'2025–26');assert.equal(schoolYear(new Date(2026,7,1)),'2026–27');});
test('one review per student and teacher; editing retains ID and submission year',()=>{const db=makeSeed();const r=saveReview(db,input());r.submittedYear='2025–26';const update=saveReview(db,{...input(),overall:3});assert.equal(update.id,r.id);assert.equal(update.submittedYear,'2025–26');assert.equal(db.reviews.filter(r=>r.author===DEMO_USER&&r.teacherId==='t1').length,1);assert.equal(update.overall,3);});
test('course averages weight responses equally, not teacher averages',()=>{const db=makeSeed();db.reviews=[{teacherId:'t1',courses:[{courseId:'c1',difficulty:1,again:'yes'}]},{teacherId:'t4',courses:[{courseId:'c1',difficulty:5,again:'no'}]},{teacherId:'t4',courses:[{courseId:'c1',difficulty:5,again:'maybe'}]}];const s=courseStats(db,'c1');assert.equal(s.difficulty,11/3);assert.equal(s.again,100/3);assert.equal(s.responses,3);});
test('one overall teacher vote with independent responses for multiple courses',()=>{const db=makeSeed();db.reviews=[];const data=input();data.courses.push({...data.courses[0],courseId:'c2',difficulty:2,again:'no'});saveReview(db,data);assert.equal(teacherStats(db,'t1').count,1);assert.equal(teacherStats(db,'t1').difficulty,3);assert.equal(courseStats(db,'c1').difficulty,4);assert.equal(courseStats(db,'c2').difficulty,2);});
test('archiving assignments excludes current averages and preserves historical records',()=>{const db=makeSeed();const before=courseStats(db,'c1','t1',true);db.assignments.find(a=>a.teacherId==='t1'&&a.courseId==='c1').archived=true;assert.equal(courseStats(db,'c1','t1').responses,0);assert.deepEqual(courseStats(db,'c1','t1',true),before);assert.throws(()=>saveReview(db,input()),/archived/);});
test('archived teachers reject reviews and disappear from current course statistics',()=>{const db=makeSeed();db.teachers.find(t=>t.id==='t1').archived=true;assert.throws(()=>saveReview(db,input()),/archived/);assert.equal(courseStats(db,'c1','t1').responses,0);});
test('editing preserves historical course feedback',()=>{const db=makeSeed();saveReview(db,input());db.assignments.find(a=>a.teacherId==='t1'&&a.courseId==='c1').archived=true;const data=input();data.courses[0].courseId='c2';const r=saveReview(db,data);assert.equal(r.courses.length,2);assert.equal(r.courses.find(c=>c.courseId==='c1').feedback,'Clear explanations.');});
test('invalid and duplicate course ratings are rejected without saving',()=>{for(const patch of [{overall:6},{grade:8},{courses:[{...input().courses[0],difficulty:0}]},{courses:[input().courses[0],input().courses[0]]},{courses:[{...input().courses[0],feedback:'x'.repeat(1501)}]}]){const db=makeSeed();const before=db.reviews.length;assert.throws(()=>saveReview(db,{...input(),...patch}));assert.equal(db.reviews.length,before);}});
test('empty averages are missing rather than zero',()=>{const db=makeSeed();db.reviews=[];assert.equal(teacherStats(db,'t1').overall,null);assert.equal(courseStats(db,'c1').difficulty,null);assert.equal(courseStats(db,'c1').again,null);});

test('an overall review does not require a course assignment', () => {
  const db = makeSeed();
  db.reviews = [];
  db.assignments = [];
  saveReview(db, { ...input(), courses: [] });
  const { overall, count, responses } = teacherStats(db, 't1');
  assert.deepEqual({ overall, count, responses }, { overall: 5, count: 1, responses: 0 });
});

test('teacher names sort by the explicit surname and display department detail', () => {
  const first = { name: 'Zoe Alvarez', department: 'Science', departmentDetail: 'Physics' };
  const middle = { name: 'Yara De Leon', lastName: 'De Leon' };
  const last = { name: 'Ana Lewis' };
  assert.deepEqual([last, first, middle].sort(compareTeachers), [first, middle, last]);
  assert.equal(teacherDepartment(first), 'Science - Physics');
});

test('course levels use catalogue markers, with Regular for unmarked courses', () => {
  assert.deepEqual(courseLevels('AP Seminar: English 10'), ['AP']);
  assert.deepEqual(courseLevels('Broadcast Journalism 3 HN'), ['HN']);
  assert.deepEqual(courseLevels('Multivariable Calc DE & Linear Algebra DE'), ['DE']);
  assert.deepEqual(courseLevels('AP English Lang/Comp DE'), ['AP', 'DE']);
  assert.deepEqual(courseLevels('Historia de México'), ['Regular']);
  assert.deepEqual(courseLevels('Spanish for Heritage Spkrs 3'), ['Regular']);
});
