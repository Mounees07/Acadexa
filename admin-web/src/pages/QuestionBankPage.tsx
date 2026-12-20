import React, { useEffect, useState } from 'react';
import { Plus, Search, Download, Edit2, Trash2, Upload, CheckCircle2, AlertTriangle, ChevronDown } from 'lucide-react';
import { api } from '../lib/api';
import { useToast } from '../components/Toast';

function MultiSelectDropdown({
  label,
  options,
  selectedIds,
  onChange,
}: {
  label: string;
  options: { id: number; label: string }[];
  selectedIds: number[];
  onChange: (ids: number[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const allSelected = options.length > 0 && selectedIds.length === options.length;
  const buttonText =
    selectedIds.length === 0
      ? `Select ${label}`
      : allSelected
      ? `All ${label} (${options.length})`
      : selectedIds.length === 1
      ? options.find((o) => o.id === selectedIds[0])?.label || `1 selected`
      : `${selectedIds.length} ${label} selected`;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full px-3 py-2 rounded-xl border bg-white text-xs text-left flex items-center justify-between gap-2"
      >
        <span className="truncate">{buttonText}</span>
        <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
      </button>
      {open && (
        <div className="absolute z-50 mt-1 w-56 bg-white border border-slate-200 rounded-xl shadow-lg p-2 space-y-1">
          <div className="flex items-center justify-between px-1 pb-1.5 border-b text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => onChange(options.map((o) => o.id))}
              className="text-[#183b6d] hover:underline"
            >
              Select All
            </button>
            <button
              type="button"
              onClick={() => onChange([])}
              className="text-red-500 hover:underline"
            >
              Clear
            </button>
          </div>
          <div className="max-h-40 overflow-y-auto space-y-1">
            {options.length === 0 ? (
              <div className="text-[11px] text-slate-400 px-1 py-2">No options</div>
            ) : (
              options.map((opt) => (
                <label
                  key={opt.id}
                  className="flex items-center gap-2 px-1.5 py-1 rounded-lg hover:bg-slate-50 cursor-pointer text-xs"
                >
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(opt.id)}
                    onChange={(e) =>
                      onChange(
                        e.target.checked
                          ? [...selectedIds, opt.id]
                          : selectedIds.filter((id) => id !== opt.id)
                      )
                    }
                    className="accent-[#183b6d]"
                  />
                  <span className="truncate">{opt.label}</span>
                </label>
              ))
            )}
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="w-full py-1 rounded-lg bg-[#ebf3fd] text-[#183b6d] text-[11px] font-semibold"
          >
            Done
          </button>
        </div>
      )}
    </div>
  );
}

export function QuestionBankPage() {
  const { showToast } = useToast();
  const [courses, setCourses] = useState<any[]>([]);
  const [chapters, setChapters] = useState<any[]>([]);
  const [topics, setTopics] = useState<any[]>([]);
  const [questions, setQuestions] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  // Filters
  const [courseId, setCourseId] = useState('');
  const [chapterId, setChapterId] = useState('');
  const [topicId, setTopicId] = useState('');
  const [questionType, setQuestionType] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [isActive, setIsActive] = useState('');
  const [search, setSearch] = useState('');

  // Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);

  // Separate Marking Configuration Modal (100% backed by Supabase public.marking_configs)
  const [marksConfigOpen, setMarksConfigOpen] = useState(false);
  const [impAllowedMarks, setImpAllowedMarks] = useState('2');
  const [markingConfigs, setMarkingConfigs] = useState<any[]>([]);
  const [mcForm, setMcForm] = useState({
    courseId: 0,
    chapterId: 0,
    topicId: 0,
    questionType: 'MCQ',
    partName: 'Part A',
    marksPerQuestion: 2,
    questionsNeeded: 10,
  });
  const [mcChapters, setMcChapters] = useState<any[]>([]);
  const [mcTopics, setMcTopics] = useState<any[]>([]);
  const [selectedChapterIds, setSelectedChapterIds] = useState<number[]>([]);
  const [selectedTopicIds, setSelectedTopicIds] = useState<number[]>([]);

  async function loadMarkingConfigs() {
    try {
      const res = await api.get('/questions/marking-configs');
      setMarkingConfigs(res.data);
    } catch {
      // ignore if backend not restarted yet
    }
  }

  useEffect(() => {
    if (marksConfigOpen) loadMarkingConfigs();
  }, [marksConfigOpen]);

  useEffect(() => {
    if (!mcForm.courseId) {
      setMcChapters([]);
      setSelectedChapterIds([]);
      return;
    }
    api.get(`/courses/${mcForm.courseId}/chapters`).then((res) => {
      setMcChapters(res.data);
      setSelectedChapterIds([]);
      setMcTopics([]);
      setSelectedTopicIds([]);
    });
  }, [mcForm.courseId]);

  useEffect(() => {
    if (selectedChapterIds.length === 0) {
      setMcTopics([]);
      setSelectedTopicIds([]);
      return;
    }
    Promise.all(selectedChapterIds.map((chId) => api.get(`/courses/chapters/${chId}/topics`))).then((results) => {
      const merged = results.flatMap((r, i) =>
        r.data.map((t: any) => ({ ...t, _chapterId: selectedChapterIds[i] }))
      );
      setMcTopics(merged);
      setSelectedTopicIds((prev) => prev.filter((id) => merged.some((m) => m.id === id)));
    });
  }, [selectedChapterIds]);

  async function handleAddMarkingConfig(e: React.FormEvent) {
    e.preventDefault();
    if (!mcForm.courseId || selectedChapterIds.length === 0 || selectedTopicIds.length === 0) {
      return showToast('Please select a Course, at least one Chapter, and at least one Topic', 'error');
    }
    try {
      let savedCount = 0;
      for (const tId of selectedTopicIds) {
        const topicObj = mcTopics.find((t) => t.id === tId);
        if (!topicObj) continue;
        await api.post('/questions/marking-configs', {
          courseId: mcForm.courseId,
          chapterId: topicObj._chapterId || topicObj.chapterId,
          topicId: tId,
          questionType: mcForm.questionType,
          partName: mcForm.partName,
          marksPerQuestion: mcForm.marksPerQuestion,
          questionsNeeded: mcForm.questionsNeeded,
        });
        savedCount++;
      }
      showToast(`Saved ${savedCount} marking config(s) to Supabase!`);
      setImpAllowedMarks(String(mcForm.marksPerQuestion));
      loadMarkingConfigs();
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Failed to save marking config', 'error');
    }
  }

  async function handleDeleteMarkingConfig(id: number) {
    await api.delete(`/questions/marking-configs/${id}`);
    showToast('Marking config deleted');
    loadMarkingConfigs();
  }

  // Inline Topic-Wise Bulk Import Modal (uses configured Allowed Marks)
  const [importOpen, setImportOpen] = useState(false);
  const [impType, setImpType] = useState<'MCQ' | 'THEORY'>('MCQ');
  const [impFile, setImpFile] = useState<File | null>(null);
  const [impPreview, setImpPreview] = useState<any>(null);
  const [impLoading, setImpLoading] = useState(false);
  const [form, setForm] = useState({
    courseId: 0,
    chapterId: 0,
    topicId: 0,
    questionType: 'MCQ',
    statement: '',
    difficulty: 'MEDIUM',
    marks: 2,
    explanation: '',
    expectedAnswer: '',
    evalGuidelines: '',
    isActive: true,
    options: [
      { label: 'A', text: '', isCorrect: true },
      { label: 'B', text: '', isCorrect: false },
      { label: 'C', text: '', isCorrect: false },
      { label: 'D', text: '', isCorrect: false },
    ],
  });
  const [modalChapters, setModalChapters] = useState<any[]>([]);
  const [modalTopics, setModalTopics] = useState<any[]>([]);

  useEffect(() => {
    api.get('/courses', { params: { includeInactive: true } }).then((res) => setCourses(res.data));
  }, []);

  useEffect(() => {
    if (!courseId) {
      setChapters([]);
      setChapterId('');
      return;
    }
    api.get(`/courses/${courseId}/chapters`).then((res) => setChapters(res.data));
  }, [courseId]);

  useEffect(() => {
    if (!chapterId) {
      setTopics([]);
      setTopicId('');
      return;
    }
    api.get(`/courses/chapters/${chapterId}/topics`).then((res) => setTopics(res.data));
  }, [chapterId]);

  async function loadQuestions() {
    const res = await api.get('/questions', {
      params: {
        ...(courseId ? { courseId } : {}),
        ...(chapterId ? { chapterId } : {}),
        ...(topicId ? { topicId } : {}),
        ...(questionType ? { questionType } : {}),
        ...(difficulty ? { difficulty } : {}),
        ...(isActive ? { isActive } : {}),
        ...(search ? { search } : {}),
        limit: 100,
      },
    });
    setQuestions(res.data.data);
    setTotal(res.data.total);
    setSelectedIds([]);
  }

  useEffect(() => {
    loadQuestions();
  }, [courseId, chapterId, topicId, questionType, difficulty, isActive, search]);

  useEffect(() => {
    if (!form.courseId) return;
    api.get(`/courses/${form.courseId}/chapters`).then((res) => setModalChapters(res.data));
  }, [form.courseId]);

  useEffect(() => {
    if (!form.chapterId) return;
    api.get(`/courses/chapters/${form.chapterId}/topics`).then((res) => setModalTopics(res.data));
  }, [form.chapterId]);

  function openCreate() {
    setEditing(null);
    const defaultCourse = courseId ? Number(courseId) : courses[0]?.id || 0;
    setForm({
      courseId: defaultCourse,
      chapterId: 0,
      topicId: 0,
      questionType: 'MCQ',
      statement: '',
      difficulty: 'MEDIUM',
      marks: 2,
      explanation: '',
      expectedAnswer: '',
      evalGuidelines: '',
      isActive: true,
      options: [
        { label: 'A', text: '', isCorrect: true },
        { label: 'B', text: '', isCorrect: false },
        { label: 'C', text: '', isCorrect: false },
        { label: 'D', text: '', isCorrect: false },
      ],
    });
    setModalOpen(true);
  }

  function openEdit(q: any) {
    setEditing(q);
    setForm({
      courseId: q.courseId,
      chapterId: q.chapterId,
      topicId: q.topicId,
      questionType: q.questionType,
      statement: q.statement,
      difficulty: q.difficulty,
      marks: q.marks,
      explanation: q.explanation || '',
      expectedAnswer: q.expectedAnswer || '',
      evalGuidelines: q.evalGuidelines || '',
      isActive: q.isActive,
      options:
        q.options?.length > 0
          ? q.options.map((o: any) => ({ label: o.label, text: o.text, isCorrect: o.isCorrect }))
          : [
              { label: 'A', text: '', isCorrect: true },
              { label: 'B', text: '', isCorrect: false },
              { label: 'C', text: '', isCorrect: false },
              { label: 'D', text: '', isCorrect: false },
            ],
    });
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    try {
      const payload = {
        ...form,
        options: form.questionType === 'MCQ' ? form.options.filter((o) => o.text.trim()) : undefined,
      };
      if (editing) {
        await api.put(`/questions/${editing.id}`, payload);
        showToast('Question updated');
      } else {
        await api.post('/questions', payload);
        showToast('Question created');
      }
      setModalOpen(false);
      loadQuestions();
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Failed to save question', 'error');
    }
  }

  async function handleBulk(action: 'ACTIVATE' | 'DEACTIVATE' | 'DELETE') {
    if (selectedIds.length === 0) return;
    await api.post('/questions/bulk-action', { ids: selectedIds, action });
    showToast(`Applied ${action} to ${selectedIds.length} questions`);
    loadQuestions();
  }

  async function handleDelete(id: number) {
    if (!confirm('Delete this question?')) return;
    await api.delete(`/questions/${id}`);
    showToast('Question deleted');
    loadQuestions();
  }

  async function handleImportPreview(e: React.FormEvent) {
    e.preventDefault();
    if (!courseId || !chapterId || !topicId) {
      return showToast('Please select Course, Chapter, and Topic in the filter bar first', 'error');
    }
    if (!impFile) return showToast('Select an Excel (.xlsx) or CSV (.csv) file', 'error');
    setImpLoading(true);
    try {
      const fd = new FormData();
      fd.append('courseId', courseId);
      fd.append('chapterId', chapterId);
      fd.append('topicId', topicId);
      fd.append('questionType', impType);
      fd.append('allowedMarks', impAllowedMarks);
      fd.append('file', impFile);
      const res = await api.post('/questions/import/preview', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setImpPreview(res.data);
      showToast(`Validated ${res.data.totalRows} rows: ${res.data.validRows} valid, ${res.data.invalidRows} rejected`);
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Preview failed', 'error');
    } finally {
      setImpLoading(false);
    }
  }

  async function handleImportConfirm() {
    if (!impPreview) return;
    const validRows = (impPreview.rows || []).filter((r: any) => r.isValid);
    if (validRows.length === 0) return showToast('No valid rows to import', 'error');
    setImpLoading(true);
    try {
      const res = await api.post('/questions/import/confirm', {
        batchId: impPreview.batchId,
        courseId: impPreview.courseId,
        questionType: impPreview.questionType,
        rows: validRows,
      });
      showToast(res.data.message);
      setImportOpen(false);
      setImpPreview(null);
      setImpFile(null);
      loadQuestions();
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Import failed', 'error');
    } finally {
      setImpLoading(false);
    }
  }

  const token = localStorage.getItem('lms_admin_token') || '';

  return (
    <div className="space-y-5">
      {/* Filters */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              placeholder="Search question statement..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-sm"
            />
          </div>
          <select value={courseId} onChange={(e) => setCourseId(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-200 text-sm">
            <option value="">All Courses</option>
            {courses.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}
          </select>
          <select value={chapterId} onChange={(e) => setChapterId(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-200 text-sm">
            <option value="">All Chapters</option>
            {chapters.map((ch) => <option key={ch.id} value={ch.id}>Ch {ch.chapterNumber}</option>)}
          </select>
          <select value={topicId} onChange={(e) => setTopicId(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-200 text-sm">
            <option value="">All Topics</option>
            {topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <select value={questionType} onChange={(e) => setQuestionType(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-200 text-sm">
            <option value="">All Types</option>
            <option value="MCQ">MCQ</option>
            <option value="THEORY">Theory</option>
          </select>
          <select value={difficulty} onChange={(e) => setDifficulty(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-200 text-sm">
            <option value="">All Difficulty</option>
            <option value="EASY">Easy</option>
            <option value="MEDIUM">Medium</option>
            <option value="HARD">Hard</option>
          </select>
          <select value={isActive} onChange={(e) => setIsActive(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-200 text-sm">
            <option value="">All Status</option>
            <option value="true">Active</option>
            <option value="false">Inactive</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
          <div className="flex items-center gap-3">
            <span className="text-sm font-semibold text-slate-700">Total Filtered Questions: {total}</span>
            {selectedIds.length > 0 && (
              <div className="flex items-center gap-1.5">
                <button onClick={() => handleBulk('ACTIVATE')} className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-medium">Activate ({selectedIds.length})</button>
                <button onClick={() => handleBulk('DEACTIVATE')} className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 text-xs font-medium">Deactivate</button>
                <button onClick={() => handleBulk('DELETE')} className="px-2.5 py-1 rounded-lg bg-red-50 text-red-700 text-xs font-medium">Delete</button>
              </div>
            )}
          </div>
          <div className="flex items-center gap-2">
            <a
              href={`/api/questions/export?token=${token}&courseId=${courseId}&questionType=${questionType}`}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="w-4 h-4" /> Export Excel
            </a>
            <button
              onClick={() => setMarksConfigOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#0ea5e9]/40 bg-[#ebf3fd] text-[#183b6d] text-sm font-semibold hover:bg-[#dceafb]"
            >
              Marks Config ({impAllowedMarks})
            </button>
            <button
              onClick={() => {
                setImpPreview(null);
                setImpFile(null);
                setImportOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0ea5e9] hover:bg-sky-600 text-white text-sm font-semibold"
            >
              <Upload className="w-4 h-4" /> Bulk Import (Topic-Wise)
            </button>
            <button onClick={openCreate} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#183b6d] hover:bg-[#1e437a] text-white text-sm font-semibold">
              <Plus className="w-4 h-4" /> Add Question
            </button>
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
              <tr>
                <th className="px-3 py-3 w-8">
                  <input
                    type="checkbox"
                    checked={questions.length > 0 && selectedIds.length === questions.length}
                    onChange={(e) => setSelectedIds(e.target.checked ? questions.map((q) => q.id) : [])}
                  />
                </th>
                <th className="px-4 py-3">Question</th>
                <th className="px-4 py-3">Mapping</th>
                <th className="px-4 py-3">Type / Diff</th>
                <th className="px-4 py-3">Marks</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {questions.map((q) => (
                <tr key={q.id} className="hover:bg-slate-50/70">
                  <td className="px-3 py-3">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(q.id)}
                      onChange={(e) =>
                        setSelectedIds((prev) =>
                          e.target.checked ? [...prev, q.id] : prev.filter((id) => id !== q.id)
                        )
                      }
                    />
                  </td>
                  <td className="px-4 py-3 max-w-md">
                    <div className="font-medium text-slate-900 line-clamp-2">{q.statement}</div>
                    {q.questionType === 'MCQ' && (
                      <div className="text-xs text-slate-500 mt-1">
                        Correct: <span className="font-semibold text-emerald-700">{q.options?.find((o: any) => o.isCorrect)?.label}</span>
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    <span className="font-semibold text-indigo-600">{q.course?.code}</span> → Ch {q.chapter?.chapterNumber} → {q.topic?.name}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium mr-1 ${q.questionType === 'MCQ' ? 'bg-blue-50 text-blue-700' : 'bg-purple-50 text-purple-700'}`}>
                      {q.questionType}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-xs bg-slate-100 text-slate-700">{q.difficulty}</span>
                  </td>
                  <td className="px-4 py-3 font-medium">{q.marks}</td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${q.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>
                      {q.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right space-x-1">
                    <button onClick={() => openEdit(q)} className="p-1.5 rounded-lg hover:bg-indigo-50 text-indigo-600"><Edit2 className="w-4 h-4" /></button>
                    <button onClick={() => handleDelete(q.id)} className="p-1.5 rounded-lg hover:bg-red-50 text-red-600"><Trash2 className="w-4 h-4" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Separate Marking Configuration Modal (Course -> Chapter -> Topic -> Type -> Part -> Marks -> Qty) */}
      {marksConfigOpen && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-3xl w-full p-6 shadow-xl space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-[#0f172a]">Marking Configuration (Blueprint)</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Configure Course → Chapter → Topic → Type → Part → Marks per Question & Questions Needed.
                </p>
              </div>
              <button onClick={() => setMarksConfigOpen(false)} className="px-3 py-1 rounded-lg bg-slate-100 text-xs">Close</button>
            </div>

            <form onSubmit={handleAddMarkingConfig} className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#f5f8fc] p-4 rounded-2xl border">
              <select required value={mcForm.courseId} onChange={(e) => setMcForm({ ...mcForm, courseId: Number(e.target.value), chapterId: 0, topicId: 0 })} className="px-3 py-2 rounded-xl border bg-white text-xs">
                <option value={0}>Select Course</option>
                {courses.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}
              </select>
              <MultiSelectDropdown
                label="Chapters"
                options={mcChapters.map((ch) => ({ id: ch.id, label: `Ch ${ch.chapterNumber}: ${ch.title}` }))}
                selectedIds={selectedChapterIds}
                onChange={setSelectedChapterIds}
              />
              <MultiSelectDropdown
                label="Topics"
                options={mcTopics.map((t) => ({ id: t.id, label: t.name }))}
                selectedIds={selectedTopicIds}
                onChange={setSelectedTopicIds}
              />
              <select value={mcForm.questionType} onChange={(e) => setMcForm({ ...mcForm, questionType: e.target.value })} className="px-3 py-2 rounded-xl border bg-white text-xs">
                <option value="MCQ">MCQ</option>
                <option value="THEORY">Theory</option>
              </select>
              <input required value={mcForm.partName} onChange={(e) => setMcForm({ ...mcForm, partName: e.target.value })} placeholder="Part (e.g., Part A)" className="px-3 py-2 rounded-xl border bg-white text-xs" />
              <input required type="number" step="0.5" min="0.5" value={mcForm.marksPerQuestion} onChange={(e) => setMcForm({ ...mcForm, marksPerQuestion: Number(e.target.value) })} placeholder="Marks / Q" className="px-3 py-2 rounded-xl border bg-white text-xs" />
              <input required type="number" min="1" value={mcForm.questionsNeeded} onChange={(e) => setMcForm({ ...mcForm, questionsNeeded: Number(e.target.value) })} placeholder="Questions Needed" className="px-3 py-2 rounded-xl border bg-white text-xs" />
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setMcForm({ courseId: 0, chapterId: 0, topicId: 0, questionType: 'MCQ', partName: 'Part A', marksPerQuestion: 2, questionsNeeded: 10 })}
                  className="px-3 py-2 rounded-xl border bg-white text-slate-600 text-xs font-semibold hover:bg-slate-50"
                >
                  Clear
                </button>
                <button type="submit" className="flex-1 px-4 py-2 rounded-xl bg-[#183b6d] text-white text-xs font-semibold">
                  + Save
                </button>
              </div>
            </form>

            <div className="border rounded-xl overflow-hidden">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b text-slate-600">
                  <tr>
                    <th className="px-3 py-2">Course / Ch / Topic</th>
                    <th className="px-3 py-2">Type</th>
                    <th className="px-3 py-2">Part</th>
                    <th className="px-3 py-2">Marks / Q</th>
                    <th className="px-3 py-2">Needed</th>
                    <th className="px-3 py-2">Total Marks</th>
                    <th className="px-3 py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {markingConfigs.length === 0 ? (
                    <tr><td colSpan={7} className="px-3 py-6 text-center text-slate-400">No marking configs saved yet.</td></tr>
                  ) : (
                    markingConfigs.map((mc) => (
                      <tr key={mc.id}>
                        <td className="px-3 py-2">Course #{mc.courseId} → Ch #{mc.chapterId} → Topic #{mc.topicId}</td>
                        <td className="px-3 py-2 font-semibold">{mc.questionType}</td>
                        <td className="px-3 py-2">{mc.partName}</td>
                        <td className="px-3 py-2 font-semibold text-[#183b6d]">{mc.marksPerQuestion}</td>
                        <td className="px-3 py-2">{mc.questionsNeeded}</td>
                        <td className="px-3 py-2 font-bold text-emerald-700">{mc.marksPerQuestion * mc.questionsNeeded}</td>
                        <td className="px-3 py-2 text-right">
                          <button onClick={() => handleDeleteMarkingConfig(mc.id)} className="text-red-500 hover:underline">Delete</button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Inline Topic-Wise Bulk Import Modal */}
      {importOpen && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-3xl w-full p-6 shadow-xl max-h-[90vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-[#0f172a]">Topic-Wise Bulk Import (Strict Validation)</h2>
                <p className="text-xs text-slate-500">
                  Locked to selected Course / Chapter / Topic. Other topics, invalid difficulty levels, and disallowed marks are rejected.
                </p>
              </div>
              <button onClick={() => setImportOpen(false)} className="px-3 py-1 rounded-lg bg-slate-100 text-xs">Close</button>
            </div>

            <div className="flex flex-wrap items-center gap-2 bg-white p-3 rounded-xl border border-slate-200/80 text-xs">
              <span className="font-semibold text-slate-600 mr-1">Download Template:</span>
              <a
                href={`/api/questions/import/template?type=MCQ&format=xlsx&token=${token}`}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#ebf3fd] text-[#183b6d] font-semibold hover:bg-[#dceafb]"
              >
                <Download className="w-3.5 h-3.5" /> MCQ (.xlsx)
              </a>
              <a
                href={`/api/questions/import/template?type=MCQ&format=csv&token=${token}`}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold hover:bg-slate-200"
              >
                <Download className="w-3.5 h-3.5" /> MCQ (.csv)
              </a>
              <a
                href={`/api/questions/import/template?type=THEORY&format=xlsx&token=${token}`}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-purple-50 text-purple-700 font-semibold hover:bg-purple-100"
              >
                <Download className="w-3.5 h-3.5" /> Theory (.xlsx)
              </a>
            </div>

            <form onSubmit={handleImportPreview} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end bg-[#f5f8fc] p-4 rounded-2xl border">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Question Type</label>
                <select value={impType} onChange={(e) => setImpType(e.target.value as 'MCQ' | 'THEORY')} className="w-full px-3 py-2 rounded-xl border bg-white text-sm">
                  <option value="MCQ">MCQ</option>
                  <option value="THEORY">Theory</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Excel / CSV File</label>
                <input type="file" accept=".xlsx,.xls,.csv" onChange={(e) => setImpFile(e.target.files?.[0] || null)} className="w-full text-xs" />
              </div>
              <button type="submit" disabled={impLoading} className="px-4 py-2 rounded-xl bg-[#183b6d] text-white text-sm font-semibold">
                {impLoading ? 'Validating...' : 'Validate File'}
              </button>
            </form>
            <div className="text-[11px] text-slate-500">
              Active Marking Rule: <strong className="text-[#183b6d]">{impAllowedMarks} mark(s)</strong> (configure via <strong>Marks Config</strong> button).
            </div>

            {impPreview && (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex gap-2">
                    <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 font-semibold">
                      Valid: {impPreview.validRows}
                    </span>
                    <span className="px-2.5 py-1 rounded-full bg-red-50 text-red-700 font-semibold">
                      Rejected: {impPreview.invalidRows}
                    </span>
                  </div>
                  <button
                    onClick={handleImportConfirm}
                    disabled={impLoading || impPreview.validRows === 0}
                    className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold disabled:opacity-50"
                  >
                    Confirm Import ({impPreview.validRows} Valid Only)
                  </button>
                </div>

                <div className="max-h-64 overflow-y-auto border rounded-xl">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 border-b text-slate-600 sticky top-0">
                      <tr>
                        <th className="px-3 py-2">Row</th>
                        <th className="px-3 py-2">Status</th>
                        <th className="px-3 py-2">Marks</th>
                        <th className="px-3 py-2">Statement</th>
                        <th className="px-3 py-2">Errors</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {(impPreview.rows || []).map((r: any) => (
                        <tr key={r.rowNumber} className={r.isValid ? 'bg-white' : 'bg-red-50/50'}>
                          <td className="px-3 py-2 font-mono">{r.rowNumber}</td>
                          <td className="px-3 py-2">
                            {r.isValid ? (
                              <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold"><CheckCircle2 className="w-3.5 h-3.5" /> Valid</span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-red-700 font-semibold"><AlertTriangle className="w-3.5 h-3.5" /> Rejected</span>
                            )}
                          </td>
                          <td className="px-3 py-2 font-semibold">{r.marks}</td>
                          <td className="px-3 py-2 max-w-xs truncate">{r.statement}</td>
                          <td className="px-3 py-2 text-red-600">{r.errors?.join('; ')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Create/Edit Question Modal */}
      {modalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <h2 className="text-lg font-bold text-slate-900 mb-4">{editing ? 'Edit Question' : 'Add Question'}</h2>
            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <select required value={form.courseId} onChange={(e) => setForm({ ...form, courseId: Number(e.target.value), chapterId: 0, topicId: 0 })} className="px-3 py-2 rounded-xl border border-slate-300 text-sm">
                  <option value={0}>Select Course</option>
                  {courses.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}
                </select>
                <select required value={form.chapterId} onChange={(e) => setForm({ ...form, chapterId: Number(e.target.value), topicId: 0 })} className="px-3 py-2 rounded-xl border border-slate-300 text-sm">
                  <option value={0}>Select Chapter</option>
                  {modalChapters.map((ch) => <option key={ch.id} value={ch.id}>Ch {ch.chapterNumber}: {ch.title}</option>)}
                </select>
                <select required value={form.topicId} onChange={(e) => setForm({ ...form, topicId: Number(e.target.value) })} className="px-3 py-2 rounded-xl border border-slate-300 text-sm">
                  <option value={0}>Select Topic</option>
                  {modalTopics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <select value={form.questionType} disabled={!!editing} onChange={(e) => setForm({ ...form, questionType: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-300 text-sm">
                  <option value="MCQ">MCQ</option>
                  <option value="THEORY">Theory</option>
                </select>
                <select value={form.difficulty} onChange={(e) => setForm({ ...form, difficulty: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-300 text-sm">
                  <option value="EASY">Easy</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="HARD">Hard</option>
                </select>
                <input type="number" step="0.5" min="0.5" required value={form.marks} onChange={(e) => setForm({ ...form, marks: Number(e.target.value) })} className="px-3 py-2 rounded-xl border border-slate-300 text-sm" placeholder="Marks" />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Question Statement *</label>
                <textarea required rows={3} value={form.statement} onChange={(e) => setForm({ ...form, statement: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
              </div>

              {form.questionType === 'MCQ' ? (
                <div className="space-y-2">
                  <label className="block text-xs font-medium text-slate-700">Options (Select radio for Correct Answer)</label>
                  {form.options.map((opt, idx) => (
                    <div key={opt.label} className="flex items-center gap-2">
                      <input
                        type="radio"
                        name="correctOpt"
                        checked={opt.isCorrect}
                        onChange={() =>
                          setForm({
                            ...form,
                            options: form.options.map((o, i) => ({ ...o, isCorrect: i === idx })),
                          })
                        }
                      />
                      <span className="font-semibold text-sm w-5">{opt.label}.</span>
                      <input
                        required={idx < 2}
                        value={opt.text}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            options: form.options.map((o, i) => (i === idx ? { ...o, text: e.target.value } : o)),
                          })
                        }
                        className="flex-1 px-3 py-1.5 rounded-xl border border-slate-300 text-sm"
                        placeholder={`Option ${opt.label}`}
                      />
                    </div>
                  ))}
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1 mt-2">Explanation / Solution</label>
                    <textarea rows={2} value={form.explanation} onChange={(e) => setForm({ ...form, explanation: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Expected Answer / Answer Key *</label>
                    <textarea required rows={3} value={form.expectedAnswer} onChange={(e) => setForm({ ...form, expectedAnswer: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Evaluation Guidelines</label>
                    <textarea rows={2} value={form.evalGuidelines} onChange={(e) => setForm({ ...form, evalGuidelines: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-xl border border-slate-200 text-sm">Cancel</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-medium">Save Question</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
