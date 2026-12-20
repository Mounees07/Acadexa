import { useEffect, useState } from 'react';
import { Download, ChevronRight, AlertCircle, CheckCircle2 } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { api } from '../lib/api';

type Tab = 'HIERARCHICAL' | 'QUESTIONS' | 'STUDENTS';

export function AnalyticsPage() {
  const [tab, setTab] = useState<Tab>('HIERARCHICAL');
  const [courseStats, setCourseStats] = useState<any[]>([]);
  const [selectedCourse, setSelectedCourse] = useState<any>(null);
  const [chapterStats, setChapterStats] = useState<any[]>([]);
  const [selectedChapter, setSelectedChapter] = useState<any>(null);
  const [topicStats, setTopicStats] = useState<any[]>([]);

  const [questionStats, setQuestionStats] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState<number>(0);
  const [studentAnalytics, setStudentAnalytics] = useState<any>(null);

  const token = localStorage.getItem('lms_admin_token') || '';

  useEffect(() => {
    api.get('/analytics/courses').then((res) => setCourseStats(res.data));
    api.get('/analytics/questions').then((res) => setQuestionStats(res.data));
    api.get('/users', { params: { role: 'STUDENT', limit: 100 } }).then((res) => {
      setStudents(res.data.data);
      if (res.data.data.length > 0) setSelectedStudentId(res.data.data[0].id);
    });
  }, []);

  useEffect(() => {
    if (!selectedStudentId) return;
    api.get(`/analytics/students/${selectedStudentId}`).then((res) => setStudentAnalytics(res.data));
  }, [selectedStudentId]);

  async function drillCourse(c: any) {
    setSelectedCourse(c);
    setSelectedChapter(null);
    setTopicStats([]);
    const res = await api.get(`/analytics/courses/${c.courseId}/chapters`);
    setChapterStats(res.data);
  }

  async function drillChapter(ch: any) {
    setSelectedChapter(ch);
    const res = await api.get(`/analytics/chapters/${ch.chapterId}/topics`);
    setTopicStats(res.data);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          {[
            { key: 'HIERARCHICAL', label: 'Course → Chapter → Topic' },
            { key: 'QUESTIONS', label: 'Question-wise Analytics' },
            { key: 'STUDENTS', label: 'Student-wise Analytics' },
          ].map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key as Tab)}
              className={`px-4 py-2 rounded-xl text-sm font-medium ${tab === t.key ? 'bg-indigo-600 text-white' : 'bg-white border border-slate-200 text-slate-700'}`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <a href={`/api/analytics/export?format=xlsx&token=${token}`} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-medium">
            <Download className="w-4 h-4" /> Export Excel
          </a>
          <a href={`/api/analytics/export?format=pdf&token=${token}`} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-medium">
            <Download className="w-4 h-4" /> Export PDF
          </a>
        </div>
      </div>

      {tab === 'HIERARCHICAL' && (
        <div className="space-y-6">
          {/* Course Comparison Chart */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5">
            <h3 className="text-sm font-bold text-slate-800 mb-4">Course-wise Performance Comparison (%)</h3>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={courseStats}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="code" tick={{ fontSize: 12 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="avgScore" name="Avg Score %" fill="#4f46e5" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="passPercentage" name="Pass %" fill="#10b981" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Course Table */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-3 border-b bg-slate-50 font-semibold text-sm text-slate-800">1. Course-wise Statistics (Click a course to drill down)</div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="border-b text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">Course</th>
                    <th className="px-4 py-2.5">Enrolled</th>
                    <th className="px-4 py-2.5">Attempts</th>
                    <th className="px-4 py-2.5">Qs (MCQ/Theory)</th>
                    <th className="px-4 py-2.5">Avg / High / Low</th>
                    <th className="px-4 py-2.5">Pass / Fail %</th>
                    <th className="px-4 py-2.5">Completion %</th>
                    <th className="px-4 py-2.5 text-right">Drill Down</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {courseStats.map((c) => (
                    <tr key={c.courseId} onClick={() => drillCourse(c)} className={`cursor-pointer hover:bg-indigo-50/40 ${selectedCourse?.courseId === c.courseId ? 'bg-indigo-50/60' : ''}`}>
                      <td className="px-4 py-3 font-semibold text-indigo-700">{c.code} — {c.name}</td>
                      <td className="px-4 py-3">{c.enrolledStudents}</td>
                      <td className="px-4 py-3">{c.totalAttempts}</td>
                      <td className="px-4 py-3">{c.totalQuestions} ({c.mcqQuestions}/{c.theoryQuestions})</td>
                      <td className="px-4 py-3">{c.avgScore}% / {c.highestScore}% / {c.lowestScore}%</td>
                      <td className="px-4 py-3 text-emerald-700">{c.passPercentage}% / <span className="text-red-600">{c.failurePercentage}%</span></td>
                      <td className="px-4 py-3">{c.completionPercentage}%</td>
                      <td className="px-4 py-3 text-right"><ChevronRight className="w-4 h-4 inline text-slate-400" /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Chapter Drill-down */}
          {selectedCourse && (
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="px-5 py-3 border-b bg-slate-50 font-semibold text-sm text-slate-800">
                2. Chapter-wise Statistics — {selectedCourse.code} (Click a chapter for Topic-wise breakdown)
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="border-b text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5">Chapter</th>
                      <th className="px-4 py-2.5">Questions</th>
                      <th className="px-4 py-2.5">Attempted</th>
                      <th className="px-4 py-2.5">Avg Marks / %</th>
                      <th className="px-4 py-2.5">Correct / Incorrect %</th>
                      <th className="px-4 py-2.5">Unanswered %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {chapterStats.map((ch) => (
                      <tr key={ch.chapterId} onClick={() => drillChapter(ch)} className={`cursor-pointer hover:bg-indigo-50/40 ${selectedChapter?.chapterId === ch.chapterId ? 'bg-indigo-50/60' : ''}`}>
                        <td className="px-4 py-3 font-semibold text-slate-800">Ch {ch.chapterNumber}: {ch.title}</td>
                        <td className="px-4 py-3">{ch.totalQuestions}</td>
                        <td className="px-4 py-3">{ch.attemptedResponses} responses</td>
                        <td className="px-4 py-3">{ch.avgMarks} ({ch.avgPercentage}%)</td>
                        <td className="px-4 py-3 text-emerald-700">{ch.correctPercentage}% / <span className="text-red-600">{ch.incorrectPercentage}%</span></td>
                        <td className="px-4 py-3">{ch.unansweredPercentage}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Topic Drill-down */}
          {selectedChapter && (
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="px-5 py-3 border-b bg-slate-50 font-semibold text-sm text-slate-800">
                3. Topic-wise Statistics — Ch {selectedChapter.chapterNumber}: {selectedChapter.title}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="border-b text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5">Topic</th>
                      <th className="px-4 py-2.5">Attempted / Correct / Incorrect</th>
                      <th className="px-4 py-2.5">Avg %</th>
                      <th className="px-4 py-2.5">Participation</th>
                      <th className="px-4 py-2.5">Pass %</th>
                      <th className="px-4 py-2.5">Health</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {topicStats.map((t) => (
                      <tr key={t.topicId}>
                        <td className="px-4 py-3 font-semibold text-slate-800">{t.name}</td>
                        <td className="px-4 py-3">{t.questionsAttempted} / {t.correctResponses} / {t.incorrectResponses}</td>
                        <td className="px-4 py-3 font-semibold">{t.avgPercentage}%</td>
                        <td className="px-4 py-3">{t.studentParticipation} students</td>
                        <td className="px-4 py-3">{t.topicPassPercentage}%</td>
                        <td className="px-4 py-3">
                          {t.isWeakTopic ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-50 text-red-700 font-medium"><AlertCircle className="w-3 h-3" /> Needs Attention</span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-medium"><CheckCircle2 className="w-3 h-3" /> Good</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'QUESTIONS' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b text-slate-600">
                <tr>
                  <th className="px-4 py-3">Question</th>
                  <th className="px-4 py-3">Course / Topic</th>
                  <th className="px-4 py-3">Attempted</th>
                  <th className="px-4 py-3">Correct %</th>
                  <th className="px-4 py-3">Avg Marks</th>
                  <th className="px-4 py-3">Option Distribution</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {questionStats.map((q) => (
                  <tr key={q.questionId}>
                    <td className="px-4 py-3 max-w-xs font-medium text-slate-800">{q.statement}</td>
                    <td className="px-4 py-3 text-slate-500">{q.courseCode} • {q.topicName}</td>
                    <td className="px-4 py-3">{q.totalAttempted}</td>
                    <td className="px-4 py-3 font-semibold">{q.correctPercentage}%</td>
                    <td className="px-4 py-3">{q.avgMarks} / {q.marks}</td>
                    <td className="px-4 py-3">
                      {q.optionDistribution?.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {q.optionDistribution.map((o: any) => (
                            <span key={o.label} className={`px-1.5 py-0.5 rounded text-[11px] ${o.isCorrect ? 'bg-emerald-50 text-emerald-700 font-semibold' : 'bg-slate-100 text-slate-600'}`}>
                              {o.label}: {o.selectedCount}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-slate-400">Theory</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'STUDENTS' && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-2xl border border-slate-200 flex items-center gap-3">
            <label className="text-sm font-medium text-slate-700">Select Student:</label>
            <select value={selectedStudentId} onChange={(e) => setSelectedStudentId(Number(e.target.value))} className="px-3 py-2 rounded-xl border text-sm">
              {students.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.rollNumber || s.email})</option>)}
            </select>
          </div>

          {studentAnalytics && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-white rounded-2xl border border-slate-200 p-5">
                <h3 className="text-sm font-bold text-slate-800 mb-3">Attempt History</h3>
                <div className="space-y-2">
                  {studentAnalytics.attemptHistory.length === 0 ? (
                    <div className="text-xs text-slate-400">No completed attempts.</div>
                  ) : (
                    studentAnalytics.attemptHistory.map((a: any) => (
                      <div key={a.attemptId} className="p-3 rounded-xl bg-slate-50 border text-xs flex justify-between">
                        <div>
                          <div className="font-semibold text-slate-800">{a.assessmentTitle}</div>
                          <div className="text-slate-500">{a.courseCode} • Attempt #{a.attemptNumber}</div>
                        </div>
                        <div className="text-right font-bold text-indigo-600">{a.marksObtained}/{a.totalMarks} ({a.percentage}%)</div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                <div>
                  <h3 className="text-sm font-bold text-emerald-700 mb-2">Strong Topics (≥70%)</h3>
                  <div className="flex flex-wrap gap-1.5">
                    {studentAnalytics.strongTopics.length === 0 ? <span className="text-xs text-slate-400">None yet</span> : studentAnalytics.strongTopics.map((t: any) => (
                      <span key={t.topicId} className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-medium">{t.name} ({t.percentage}%)</span>
                    ))}
                  </div>
                </div>
                <div>
                  <h3 className="text-sm font-bold text-red-700 mb-2">Weak Topics (&lt;50%)</h3>
                  <div className="flex flex-wrap gap-1.5">
                    {studentAnalytics.weakTopics.length === 0 ? <span className="text-xs text-slate-400">None</span> : studentAnalytics.weakTopics.map((t: any) => (
                      <span key={t.topicId} className="px-2.5 py-1 rounded-full bg-red-50 text-red-700 text-xs font-medium">{t.name} ({t.percentage}%)</span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
