import React, { useEffect, useState } from 'react';
import { Plus, ListChecks, Shuffle, PlayCircle, Archive } from 'lucide-react';
import { api } from '../lib/api';
import { useToast } from '../components/Toast';

export function AssessmentsPage() {
  const { showToast } = useToast();
  const [courses, setCourses] = useState<any[]>([]);
  const [assessments, setAssessments] = useState<any[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [qModalAssessment, setQModalAssessment] = useState<any>(null);
  const [selectionMode, setSelectionMode] = useState<'MANUAL' | 'AUTOMATIC'>('MANUAL');
  const [bankQuestions, setBankQuestions] = useState<any[]>([]);
  const [selectedQIds, setSelectedQIds] = useState<number[]>([]);
  const [courseTopics, setCourseTopics] = useState<any[]>([]);
  const [distributions, setDistributions] = useState<{ topicId: number; difficulty: string; questionType: string; questionCount: number }[]>([]);

  const nowStr = new Date().toISOString().slice(0, 16);
  const nextWeekStr = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 16);

  const [form, setForm] = useState({
    courseId: 0,
    title: '',
    description: '',
    assessmentType: 'MCQ',
    startDateTime: nowStr,
    endDateTime: nextWeekStr,
    durationMins: 30,
    totalMarks: 10,
    passingMarks: 4,
    maxAttempts: 1,
    instructions: 'Read all questions carefully before answering.',
    settings: {
      displayMode: 'ONE_BY_ONE',
      allowNavigation: true,
      allowRevisit: true,
      randomizeQuestions: false,
      randomizeOptions: false,
      negativeMarkingEnabled: false,
      negativeMarkingRatio: 0.25,
      resultReleaseMode: 'IMMEDIATE',
      showCorrectAnswers: true,
      allowMultipleAttempts: false,
      allowAttemptReview: true,
    },
  });

  async function loadAll() {
    const [cRes, aRes] = await Promise.all([
      api.get('/courses', { params: { includeInactive: true } }),
      api.get('/assessments'),
    ]);
    setCourses(cRes.data);
    setAssessments(aRes.data);
    if (cRes.data.length > 0 && form.courseId === 0) {
      setForm((f) => ({ ...f, courseId: cRes.data[0].id }));
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api.post('/assessments', form);
      showToast('Assessment created in DRAFT');
      setCreateOpen(false);
      loadAll();
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Failed to create assessment', 'error');
    }
  }

  async function openQuestionSelector(a: any) {
    setQModalAssessment(a);
    setSelectionMode(a.selectionMode === 'AUTOMATIC' ? 'AUTOMATIC' : 'MANUAL');
    const [qRes, cRes, detailRes] = await Promise.all([
      api.get('/questions', { params: { courseId: a.courseId, isActive: 'true', limit: 200 } }),
      api.get(`/courses/${a.courseId}`),
      api.get(`/assessments/${a.id}`),
    ]);
    setBankQuestions(qRes.data.data);
    setSelectedQIds(detailRes.data.questions.map((aq: any) => aq.questionId));

    const topicsList: any[] = [];
    for (const ch of cRes.data.chapters || []) {
      for (const t of ch.topics || []) {
        topicsList.push({ id: t.id, label: `Ch ${ch.chapterNumber}: ${t.name}` });
      }
    }
    setCourseTopics(topicsList);
    if (topicsList.length > 0) {
      setDistributions([{ topicId: topicsList[0].id, difficulty: 'ANY', questionType: 'ANY', questionCount: 2 }]);
    }
  }

  async function saveManualSelection() {
    const selected = bankQuestions.filter((q) => selectedQIds.includes(q.id));
    await api.post(`/assessments/${qModalAssessment.id}/questions/manual`, {
      questions: selected.map((q, idx) => ({ questionId: q.id, marks: q.marks, orderIndex: idx + 1 })),
    });
    showToast(`Assigned ${selected.length} questions`);
    setQModalAssessment(null);
    loadAll();
  }

  async function saveAutomaticSelection() {
    try {
      const res = await api.post(`/assessments/${qModalAssessment.id}/questions/automatic`, { distributions });
      showToast(`Auto-selected ${res.data.count} questions (Total ${res.data.totalMarks} marks)`);
      setQModalAssessment(null);
      loadAll();
    } catch (err: any) {
      const shortages = err.response?.data?.shortages;
      showToast(shortages ? shortages.join(' | ') : err.response?.data?.error || 'Auto-selection failed', 'error');
    }
  }

  async function changeStatus(id: number, status: string) {
    try {
      await api.patch(`/assessments/${id}/status`, { status });
      showToast(`Assessment status updated to ${status}`);
      loadAll();
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Status update failed', 'error');
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex justify-between items-center">
        <p className="text-sm text-slate-600">Create MCQ, Written, or Mixed assessments with manual or automatic question selection.</p>
        <button onClick={() => setCreateOpen(true)} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-medium">
          <Plus className="w-4 h-4" /> Create Assessment
        </button>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b text-slate-600 font-medium">
              <tr>
                <th className="px-4 py-3">Assessment</th>
                <th className="px-4 py-3">Course / Type</th>
                <th className="px-4 py-3">Questions / Marks</th>
                <th className="px-4 py-3">Schedule</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {assessments.map((a) => (
                <tr key={a.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">{a.title}</div>
                    <div className="text-xs text-slate-500">{a.durationMins} mins • {a._count?.attempts ?? 0} attempts</div>
                  </td>
                  <td className="px-4 py-3">
                    <span className="font-semibold text-indigo-600">{a.course?.code}</span>
                    <span className="ml-2 px-2 py-0.5 rounded-full bg-slate-100 text-xs">{a.assessmentType}</span>
                  </td>
                  <td className="px-4 py-3">{a._count?.questions ?? 0} Qs / {a.totalMarks} marks</td>
                  <td className="px-4 py-3 text-xs text-slate-500">
                    <div>{new Date(a.startDateTime).toLocaleDateString()}</div>
                    <div>to {new Date(a.endDateTime).toLocaleDateString()}</div>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${
                      a.status === 'PUBLISHED' || a.status === 'ACTIVE'
                        ? 'bg-emerald-50 text-emerald-700'
                        : a.status === 'DRAFT'
                        ? 'bg-amber-50 text-amber-700'
                        : 'bg-slate-100 text-slate-600'
                    }`}>
                      {a.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right space-x-1">
                    <button onClick={() => openQuestionSelector(a)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-xs font-medium">
                      <ListChecks className="w-3.5 h-3.5" /> Questions
                    </button>
                    {a.status === 'DRAFT' && (
                      <button onClick={() => changeStatus(a.id, 'PUBLISHED')} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-medium">
                        <PlayCircle className="w-3.5 h-3.5" /> Publish
                      </button>
                    )}
                    {(a.status === 'PUBLISHED' || a.status === 'ACTIVE') && (
                      <button onClick={() => changeStatus(a.id, 'COMPLETED')} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-medium">
                        <Archive className="w-3.5 h-3.5" /> Complete
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Modal */}
      {createOpen && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <h2 className="text-lg font-bold text-slate-900 mb-4">Create New Assessment</h2>
            <form onSubmit={handleCreate} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Course *</label>
                  <select value={form.courseId} onChange={(e) => setForm({ ...form, courseId: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm">
                    {courses.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Assessment Type *</label>
                  <select value={form.assessmentType} onChange={(e) => setForm({ ...form, assessmentType: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm">
                    <option value="MCQ">MCQ Assessment</option>
                    <option value="WRITTEN">Written Assessment</option>
                    <option value="MIXED">Mixed (MCQ + Written)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Assessment Title *</label>
                <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" placeholder="Mid-Semester Quiz 1" />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Start Date & Time</label>
                  <input type="datetime-local" value={form.startDateTime} onChange={(e) => setForm({ ...form, startDateTime: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">End Date & Time</label>
                  <input type="datetime-local" value={form.endDateTime} onChange={(e) => setForm({ ...form, endDateTime: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
                </div>
              </div>

              <div className="grid grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Duration (mins)</label>
                  <input type="number" min={1} value={form.durationMins} onChange={(e) => setForm({ ...form, durationMins: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Total Marks</label>
                  <input type="number" min={1} value={form.totalMarks} onChange={(e) => setForm({ ...form, totalMarks: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Passing Marks</label>
                  <input type="number" min={0} value={form.passingMarks} onChange={(e) => setForm({ ...form, passingMarks: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Max Attempts</label>
                  <input type="number" min={1} value={form.maxAttempts} onChange={(e) => setForm({ ...form, maxAttempts: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
                </div>
              </div>

              {/* Assessment Configuration */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="text-xs font-bold text-slate-700 mb-2">Assessment Configuration</div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <select value={form.settings.displayMode} onChange={(e) => setForm({ ...form, settings: { ...form.settings, displayMode: e.target.value } })} className="px-2.5 py-1.5 rounded-lg border bg-white">
                    <option value="ONE_BY_ONE">Display One by One</option>
                    <option value="ALL_AT_ONCE">Display All Together</option>
                  </select>
                  <select value={form.settings.resultReleaseMode} onChange={(e) => setForm({ ...form, settings: { ...form.settings, resultReleaseMode: e.target.value } })} className="px-2.5 py-1.5 rounded-lg border bg-white">
                    <option value="IMMEDIATE">Immediate Result Release</option>
                    <option value="MANUAL">Manual Result Release</option>
                  </select>
                  {[
                    ['allowNavigation', 'Enable Question Navigation'],
                    ['allowRevisit', 'Allow Revisiting Previous'],
                    ['randomizeQuestions', 'Randomize Question Order'],
                    ['randomizeOptions', 'Randomize Answer Options'],
                    ['negativeMarkingEnabled', 'Enable Negative Marking'],
                    ['showCorrectAnswers', 'Show Correct Answers After Submit'],
                    ['allowMultipleAttempts', 'Allow Multiple Attempts'],
                    ['allowAttemptReview', 'Allow Attempt Review'],
                  ].map(([key, label]) => (
                    <label key={key} className="flex items-center gap-2 text-slate-700">
                      <input
                        type="checkbox"
                        checked={(form.settings as any)[key]}
                        onChange={(e) => setForm({ ...form, settings: { ...form.settings, [key]: e.target.checked } })}
                      />
                      {label}
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 rounded-xl border text-sm">Cancel</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-medium">Create Assessment</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Question Selection Modal */}
      {qModalAssessment && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-3xl w-full p-6 shadow-xl max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-900">Select Questions — {qModalAssessment.title}</h2>
              <div className="flex gap-2">
                <button onClick={() => setSelectionMode('MANUAL')} className={`px-3 py-1.5 rounded-xl text-xs font-medium ${selectionMode === 'MANUAL' ? 'bg-indigo-600 text-white' : 'bg-slate-100'}`}>
                  Manual Selection
                </button>
                <button onClick={() => setSelectionMode('AUTOMATIC')} className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-medium ${selectionMode === 'AUTOMATIC' ? 'bg-indigo-600 text-white' : 'bg-slate-100'}`}>
                  <Shuffle className="w-3.5 h-3.5" /> Automatic Distribution
                </button>
              </div>
            </div>

            {selectionMode === 'MANUAL' ? (
              <>
                <div className="flex-1 overflow-y-auto border rounded-xl divide-y">
                  {bankQuestions.map((q) => (
                    <label key={q.id} className="flex items-start gap-3 p-3 hover:bg-slate-50 cursor-pointer text-sm">
                      <input
                        type="checkbox"
                        checked={selectedQIds.includes(q.id)}
                        onChange={(e) =>
                          setSelectedQIds((prev) => (e.target.checked ? [...prev, q.id] : prev.filter((id) => id !== q.id)))
                        }
                        className="mt-1"
                      />
                      <div className="flex-1">
                        <div className="font-medium text-slate-800">{q.statement}</div>
                        <div className="text-xs text-slate-500 mt-0.5">{q.questionType} • {q.difficulty} • {q.marks} marks • {q.topic?.name}</div>
                      </div>
                    </label>
                  ))}
                </div>
                <div className="flex justify-between items-center pt-4">
                  <span className="text-sm font-medium text-slate-700">Selected: {selectedQIds.length} questions</span>
                  <div className="flex gap-2">
                    <button onClick={() => setQModalAssessment(null)} className="px-4 py-2 rounded-xl border text-sm">Cancel</button>
                    <button onClick={saveManualSelection} className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-medium">Save Questions</button>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="flex-1 overflow-y-auto space-y-3">
                  {distributions.map((d, idx) => (
                    <div key={idx} className="grid grid-cols-4 gap-2 items-center p-3 rounded-xl bg-slate-50 border">
                      <select value={d.topicId} onChange={(e) => setDistributions((prev) => prev.map((x, i) => (i === idx ? { ...x, topicId: Number(e.target.value) } : x)))} className="px-2 py-1.5 rounded-lg border text-xs bg-white">
                        {courseTopics.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                      </select>
                      <select value={d.difficulty} onChange={(e) => setDistributions((prev) => prev.map((x, i) => (i === idx ? { ...x, difficulty: e.target.value } : x)))} className="px-2 py-1.5 rounded-lg border text-xs bg-white">
                        <option value="ANY">Any Difficulty</option>
                        <option value="EASY">Easy</option>
                        <option value="MEDIUM">Medium</option>
                        <option value="HARD">Hard</option>
                      </select>
                      <select value={d.questionType} onChange={(e) => setDistributions((prev) => prev.map((x, i) => (i === idx ? { ...x, questionType: e.target.value } : x)))} className="px-2 py-1.5 rounded-lg border text-xs bg-white">
                        <option value="ANY">Any Type</option>
                        <option value="MCQ">MCQ</option>
                        <option value="THEORY">Theory</option>
                      </select>
                      <input type="number" min={1} value={d.questionCount} onChange={(e) => setDistributions((prev) => prev.map((x, i) => (i === idx ? { ...x, questionCount: Number(e.target.value) } : x)))} className="px-2 py-1.5 rounded-lg border text-xs bg-white" />
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => courseTopics[0] && setDistributions((prev) => [...prev, { topicId: courseTopics[0].id, difficulty: 'ANY', questionType: 'ANY', questionCount: 1 }])}
                    className="text-xs font-medium text-indigo-600 hover:underline"
                  >
                    + Add Topic Rule
                  </button>
                </div>
                <div className="flex justify-end gap-2 pt-4">
                  <button onClick={() => setQModalAssessment(null)} className="px-4 py-2 rounded-xl border text-sm">Cancel</button>
                  <button onClick={saveAutomaticSelection} className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-medium">Auto-Select & Save</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
