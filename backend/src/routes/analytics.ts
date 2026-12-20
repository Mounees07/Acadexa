import { Router } from 'express';
import * as XLSX from 'xlsx';
import PDFDocument from 'pdfkit';
import { prisma } from '../lib/prisma';
import { authenticate, authorize } from '../middleware/auth';

const router = Router();
router.use(authenticate);

// Admin Dashboard KPIs + Charts (dynamically computed from DB)
router.get('/dashboard', authorize('SUPER_ADMIN', 'ADMIN', 'CONTENT_MANAGER', 'ASSESSMENT_MANAGER', 'EVALUATOR'), async (_req, res) => {
  try {
    const [
      totalCourses,
      totalChapters,
      totalTopics,
      totalMaterials,
      totalQuestions,
      mcqQuestionsCount,
      theoryQuestionsCount,
      totalAssessments,
      publishedAssessments,
      totalUsers,
      totalAttempts,
      results,
      courses,
      chapters,
      topics,
      evaluatedResponses,
    ] = await Promise.all([
      prisma.course.count({ where: { deletedAt: null } }),
      prisma.chapter.count({ where: { deletedAt: null } }),
      prisma.topic.count({ where: { deletedAt: null } }),
      prisma.learningMaterial.count({ where: { deletedAt: null } }),
      prisma.question.count({ where: { deletedAt: null } }),
      prisma.question.count({ where: { deletedAt: null, questionType: 'MCQ' } }),
      prisma.question.count({ where: { deletedAt: null, questionType: 'THEORY' } }),
      prisma.assessment.count({ where: { deletedAt: null } }),
      prisma.assessment.count({ where: { deletedAt: null, status: { in: ['PUBLISHED', 'ACTIVE'] } } }),
      prisma.user.count({ where: { deletedAt: null } }),
      prisma.assessmentAttempt.count({ where: { status: { in: ['SUBMITTED', 'AUTO_SUBMITTED', 'EVALUATED'] } } }),
      prisma.assessmentResult.findMany({
        include: { assessment: { select: { courseId: true, title: true } } },
      }),
      prisma.course.findMany({
        where: { deletedAt: null },
        include: {
          _count: {
            select: {
              questions: { where: { deletedAt: null } },
              enrollments: true,
              assessments: { where: { deletedAt: null } },
            },
          },
        },
      }),
      prisma.chapter.findMany({ where: { deletedAt: null }, include: { course: { select: { code: true } } } }),
      prisma.topic.findMany({ where: { deletedAt: null }, include: { chapter: { select: { title: true, courseId: true } } } }),
      prisma.studentResponse.findMany({
        where: {
          isAttempted: true,
          attempt: { status: { in: ['SUBMITTED', 'AUTO_SUBMITTED', 'EVALUATED'] } },
        },
        include: {
          question: { select: { courseId: true, chapterId: true, topicId: true, marks: true } },
        },
      }),
    ]);

    const avgStudentPerformance =
      results.length > 0
        ? Math.round((results.reduce((s, r) => s + r.percentage, 0) / results.length) * 100) / 100
        : 0;

    // Course-wise question distribution & average scores
    const courseQuestionDistribution = courses.map((c) => {
      const courseResults = results.filter((r) => r.assessment.courseId === c.id);
      const avgScore =
        courseResults.length > 0
          ? Math.round((courseResults.reduce((s, r) => s + r.percentage, 0) / courseResults.length) * 100) / 100
          : 0;
      return {
        courseId: c.id,
        courseCode: c.code,
        courseName: c.name,
        questionsCount: c._count.questions,
        enrolledStudents: c._count.enrollments,
        assessmentsCount: c._count.assessments,
        avgScore,
      };
    });

    // Assessment participation trends (grouped by date)
    const attemptsByDate = new Map<string, number>();
    const allAttempts = await prisma.assessmentAttempt.findMany({
      where: { status: { in: ['SUBMITTED', 'AUTO_SUBMITTED', 'EVALUATED'] } },
      select: { submittedAt: true, startedAt: true },
      orderBy: { startedAt: 'asc' },
    });
    for (const a of allAttempts) {
      const dt = (a.submittedAt || a.startedAt).toISOString().slice(0, 10);
      attemptsByDate.set(dt, (attemptsByDate.get(dt) || 0) + 1);
    }
    const participationTrends = Array.from(attemptsByDate.entries()).map(([date, attempts]) => ({
      date,
      attempts,
    }));

    // Chapter-wise performance (based on attempted responses)
    const chapterPerformance = chapters.map((ch) => {
      const resps = evaluatedResponses.filter((r) => r.question.chapterId === ch.id);
      const totalMarks = resps.reduce((s, r) => s + r.question.marks, 0);
      const obtained = resps.reduce((s, r) => s + (r.marksObtained ?? 0), 0);
      const avgPercentage = totalMarks > 0 ? Math.round((obtained / totalMarks) * 10000) / 100 : 0;
      return {
        chapterId: ch.id,
        chapterTitle: `${ch.course.code}: Ch ${ch.chapterNumber} - ${ch.title}`,
        attemptedCount: resps.length,
        avgPercentage,
      };
    });

    // Topic-wise performance (based on attempted responses)
    const topicPerformance = topics.map((t) => {
      const resps = evaluatedResponses.filter((r) => r.question.topicId === t.id);
      const totalMarks = resps.reduce((s, r) => s + r.question.marks, 0);
      const obtained = resps.reduce((s, r) => s + (r.marksObtained ?? 0), 0);
      const avgPercentage = totalMarks > 0 ? Math.round((obtained / totalMarks) * 10000) / 100 : 0;
      return {
        topicId: t.id,
        topicName: t.name,
        attemptedCount: resps.length,
        avgPercentage,
      };
    });

    res.json({
      kpis: {
        totalCourses,
        totalChapters,
        totalTopics,
        totalMaterials,
        totalQuestions,
        mcqQuestionsCount,
        theoryQuestionsCount,
        totalAssessments,
        publishedAssessments,
        totalUsers,
        assessmentParticipation: totalAttempts,
        avgStudentPerformance,
      },
      charts: {
        courseQuestionDistribution,
        mcqVsTheory: [
          { name: 'MCQ', value: mcqQuestionsCount },
          { name: 'Theory', value: theoryQuestionsCount },
        ],
        participationTrends,
        chapterPerformance,
        topicPerformance,
      },
    });
  } catch (err) {
    console.error('Admin dashboard error:', err);
    res.status(500).json({ error: 'Failed to load dashboard analytics' });
  }
});

// Student Dashboard
router.get('/student/dashboard', async (req, res) => {
  try {
    const studentId = req.user!.id;
    const [availableCourses, enrollments, assessments, results] = await Promise.all([
      prisma.course.findMany({
        where: { isActive: true, isAvailable: true, deletedAt: null },
        include: { _count: { select: { chapters: { where: { deletedAt: null } } } } },
      }),
      prisma.courseEnrollment.findMany({
        where: { studentId, status: 'ACTIVE' },
        include: { course: true },
      }),
      prisma.assessment.findMany({
        where: {
          course: { enrollments: { some: { studentId, status: 'ACTIVE' } } },
          status: { in: ['PUBLISHED', 'ACTIVE', 'COMPLETED'] },
          deletedAt: null,
        },
        include: {
          course: { select: { id: true, code: true, name: true } },
          attempts: { where: { studentId } },
        },
        orderBy: { startDateTime: 'asc' },
      }),
      prisma.assessmentResult.findMany({
        where: { studentId, isPublished: true },
        include: { assessment: { select: { title: true, course: { select: { code: true } } } } },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    const enrolledCourseIds = enrollments.map((e) => e.courseId);
    const recentMaterials = await prisma.learningMaterial.findMany({
      where: { courseId: { in: enrolledCourseIds }, isActive: true, isPublished: true, deletedAt: null },
      include: {
        course: { select: { code: true, name: true } },
        topic: { select: { name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 6,
    });

    const now = new Date();
    const upcomingAssessments = assessments.filter((a) => a.startDateTime > now);
    const activeAssessments = assessments.filter(
      (a) => a.startDateTime <= now && a.endDateTime >= now && a.attempts.every((at) => at.status === 'IN_PROGRESS')
    );
    const completedAssessments = assessments.filter((a) =>
      a.attempts.some((at) => ['SUBMITTED', 'AUTO_SUBMITTED', 'EVALUATED'].includes(at.status))
    );

    const overallPerformance =
      results.length > 0
        ? Math.round((results.reduce((s, r) => s + r.percentage, 0) / results.length) * 100) / 100
        : 0;

    res.json({
      availableCourses,
      enrolledCourses: enrollments.map((e) => e.course),
      recentMaterials,
      upcomingAssessments,
      activeAssessments,
      completedAssessments,
      recentResults: results.slice(0, 5),
      overallPerformance,
    });
  } catch (err) {
    console.error('Student dashboard error:', err);
    res.status(500).json({ error: 'Failed to load student dashboard' });
  }
});

// ---- HIERARCHICAL ANALYTICS ENGINE (Section 8) ----

// 8.1 Course-wise Statistics
router.get('/courses', authorize('SUPER_ADMIN', 'ADMIN', 'ASSESSMENT_MANAGER', 'EVALUATOR', 'CONTENT_MANAGER'), async (req, res) => {
  try {
    const courseId = req.query.courseId ? Number(req.query.courseId) : undefined;
    const where: Record<string, unknown> = { deletedAt: null };
    if (courseId) where.id = courseId;

    const courses = await prisma.course.findMany({
      where,
      include: {
        enrollments: { where: { status: 'ACTIVE' } },
        questions: { where: { deletedAt: null } },
        assessments: {
          where: { deletedAt: null },
          include: {
            attempts: {
              where: { status: { in: ['SUBMITTED', 'AUTO_SUBMITTED', 'EVALUATED'] } },
              include: { result: true },
            },
          },
        },
      },
    });

    const stats = courses.map((c) => {
      const mcqCount = c.questions.filter((q) => q.questionType === 'MCQ').length;
      const theoryCount = c.questions.filter((q) => q.questionType === 'THEORY').length;
      const allAttempts = c.assessments.flatMap((a) => a.attempts);
      const results = allAttempts.map((a) => a.result).filter((r): r is NonNullable<typeof r> => Boolean(r));

      const scores = results.map((r) => r.percentage);
      const avgScore = scores.length ? Math.round((scores.reduce((s, v) => s + v, 0) / scores.length) * 100) / 100 : 0;
      const highestScore = scores.length ? Math.max(...scores) : 0;
      const lowestScore = scores.length ? Math.min(...scores) : 0;
      const passed = results.filter((r) => r.isPassed).length;
      const passPercentage = results.length ? Math.round((passed / results.length) * 10000) / 100 : 0;
      const failurePercentage = results.length ? Math.round(((results.length - passed) / results.length) * 10000) / 100 : 0;

      const uniqueStudentsAttempted = new Set(allAttempts.map((a) => a.studentId)).size;
      const completionPercentage =
        c.enrollments.length > 0 ? Math.round((uniqueStudentsAttempted / c.enrollments.length) * 10000) / 100 : 0;

      return {
        courseId: c.id,
        code: c.code,
        name: c.name,
        enrolledStudents: c.enrollments.length,
        totalAssessments: c.assessments.length,
        totalAttempts: allAttempts.length,
        totalQuestions: c.questions.length,
        mcqQuestions: mcqCount,
        theoryQuestions: theoryCount,
        avgScore,
        highestScore,
        lowestScore,
        passPercentage,
        failurePercentage,
        completionPercentage,
      };
    });

    res.json(stats);
  } catch (err) {
    console.error('Course stats error:', err);
    res.status(500).json({ error: 'Failed to compute course statistics' });
  }
});

// 8.2 Chapter-wise Statistics for a Course
router.get('/courses/:courseId/chapters', authorize('SUPER_ADMIN', 'ADMIN', 'ASSESSMENT_MANAGER', 'EVALUATOR', 'CONTENT_MANAGER'), async (req, res) => {
  try {
    const courseId = Number(req.params.courseId);
    const chapters = await prisma.chapter.findMany({
      where: { courseId, deletedAt: null },
      orderBy: { sequenceOrder: 'asc' },
      include: {
        questions: {
          where: { deletedAt: null },
          include: {
            responses: {
              where: { attempt: { status: { in: ['SUBMITTED', 'AUTO_SUBMITTED', 'EVALUATED'] } } },
            },
          },
        },
      },
    });

    const stats = chapters.map((ch) => {
      const allResponses = ch.questions.flatMap((q) =>
        q.responses.map((r) => ({ ...r, maxMarks: q.marks }))
      );
      const attempted = allResponses.filter((r) => r.isAttempted);
      const unanswered = allResponses.filter((r) => !r.isAttempted);
      const correct = attempted.filter((r) => r.isCorrect === true);
      const incorrect = attempted.filter((r) => r.isCorrect === false);

      const attemptIds = new Set(attempted.map((r) => r.attemptId));
      const marksList = attempted.map((r) => r.marksObtained ?? 0);
      const totalMax = attempted.reduce((s, r) => s + r.maxMarks, 0);
      const totalObtained = marksList.reduce((s, v) => s + v, 0);

      // Performance strictly on attempted responses
      const avgMarks = attempted.length ? Math.round((totalObtained / attempted.length) * 100) / 100 : 0;
      const avgPercentage = totalMax > 0 ? Math.round((totalObtained / totalMax) * 10000) / 100 : 0;
      const highestScore = marksList.length ? Math.max(...marksList) : 0;
      const lowestScore = marksList.length ? Math.min(...marksList) : 0;

      const totalResp = allResponses.length;
      const correctPct = attempted.length ? Math.round((correct.length / attempted.length) * 10000) / 100 : 0;
      const incorrectPct = attempted.length ? Math.round((incorrect.length / attempted.length) * 10000) / 100 : 0;
      const unansweredPct = totalResp ? Math.round((unanswered.length / totalResp) * 10000) / 100 : 0;

      return {
        chapterId: ch.id,
        chapterNumber: ch.chapterNumber,
        title: ch.title,
        totalQuestions: ch.questions.length,
        totalAttempts: attemptIds.size,
        attemptedResponses: attempted.length,
        avgMarks,
        avgPercentage,
        highestScore,
        lowestScore,
        correctPercentage: correctPct,
        incorrectPercentage: incorrectPct,
        unansweredPercentage: unansweredPct,
      };
    });

    res.json(stats);
  } catch (err) {
    res.status(500).json({ error: 'Failed to compute chapter statistics' });
  }
});

// 8.3 Topic-wise Statistics for a Chapter
router.get('/chapters/:chapterId/topics', authorize('SUPER_ADMIN', 'ADMIN', 'ASSESSMENT_MANAGER', 'EVALUATOR', 'CONTENT_MANAGER'), async (req, res) => {
  try {
    const chapterId = Number(req.params.chapterId);
    const topics = await prisma.topic.findMany({
      where: { chapterId, deletedAt: null },
      orderBy: { sequenceOrder: 'asc' },
      include: {
        questions: {
          where: { deletedAt: null },
          include: {
            responses: {
              where: { attempt: { status: { in: ['SUBMITTED', 'AUTO_SUBMITTED', 'EVALUATED'] } } },
              include: { attempt: { select: { studentId: true } } },
            },
          },
        },
      },
    });

    const stats = topics.map((t) => {
      const allResponses = t.questions.flatMap((q) =>
        q.responses.map((r) => ({ ...r, maxMarks: q.marks, difficulty: q.difficulty }))
      );
      const attempted = allResponses.filter((r) => r.isAttempted);
      const unanswered = allResponses.filter((r) => !r.isAttempted);
      const correct = attempted.filter((r) => r.isCorrect === true);
      const incorrect = attempted.filter((r) => r.isCorrect === false);

      const totalMax = attempted.reduce((s, r) => s + r.maxMarks, 0);
      const totalObtained = attempted.reduce((s, r) => s + (r.marksObtained ?? 0), 0);
      const avgMarks = attempted.length ? Math.round((totalObtained / attempted.length) * 100) / 100 : 0;
      const avgPercentage = totalMax > 0 ? Math.round((totalObtained / totalMax) * 10000) / 100 : 0;
      const participatingStudents = new Set(attempted.map((r) => r.attempt.studentId)).size;

      // Difficulty-wise breakdown
      const difficultyBreakdown = (['EASY', 'MEDIUM', 'HARD'] as const).map((diff) => {
        const sub = attempted.filter((r) => r.difficulty === diff);
        const subMax = sub.reduce((s, r) => s + r.maxMarks, 0);
        const subObt = sub.reduce((s, r) => s + (r.marksObtained ?? 0), 0);
        return {
          difficulty: diff,
          attempted: sub.length,
          avgPercentage: subMax > 0 ? Math.round((subObt / subMax) * 10000) / 100 : 0,
        };
      });

      const passCount = attempted.filter((r) => (r.marksObtained ?? 0) >= r.maxMarks * 0.5).length;
      const topicPassPercentage = attempted.length ? Math.round((passCount / attempted.length) * 10000) / 100 : 0;

      return {
        topicId: t.id,
        name: t.name,
        totalQuestions: t.questions.length,
        questionsAttempted: attempted.length,
        correctResponses: correct.length,
        incorrectResponses: incorrect.length,
        unansweredQuestions: unanswered.length,
        avgMarks,
        avgPercentage,
        studentParticipation: participatingStudents,
        topicPassPercentage,
        isWeakTopic: attempted.length > 0 && avgPercentage < 50,
        difficultyBreakdown,
      };
    });

    res.json(stats);
  } catch (err) {
    res.status(500).json({ error: 'Failed to compute topic statistics' });
  }
});

// 8.4 Question-wise Statistics (with filters)
router.get('/questions', authorize('SUPER_ADMIN', 'ADMIN', 'ASSESSMENT_MANAGER', 'EVALUATOR', 'CONTENT_MANAGER'), async (req, res) => {
  try {
    const courseId = req.query.courseId ? Number(req.query.courseId) : undefined;
    const chapterId = req.query.chapterId ? Number(req.query.chapterId) : undefined;
    const topicId = req.query.topicId ? Number(req.query.topicId) : undefined;
    const questionType = (req.query.questionType as string) || undefined;
    const difficulty = (req.query.difficulty as string) || undefined;

    const where: Record<string, unknown> = { deletedAt: null };
    if (courseId) where.courseId = courseId;
    if (chapterId) where.chapterId = chapterId;
    if (topicId) where.topicId = topicId;
    if (questionType) where.questionType = questionType;
    if (difficulty) where.difficulty = difficulty;

    const questions = await prisma.question.findMany({
      where,
      include: {
        course: { select: { code: true } },
        chapter: { select: { chapterNumber: true, title: true } },
        topic: { select: { name: true } },
        options: { orderBy: { label: 'asc' } },
        responses: {
          where: { attempt: { status: { in: ['SUBMITTED', 'AUTO_SUBMITTED', 'EVALUATED'] } } },
          include: { theoryEvaluation: true },
        },
      },
      take: 100,
    });

    const stats = questions.map((q) => {
      const attempted = q.responses.filter((r) => r.isAttempted);
      const unanswered = q.responses.filter((r) => !r.isAttempted);
      const correct = attempted.filter((r) => r.isCorrect === true);
      const incorrect = attempted.filter((r) => r.isCorrect === false);

      const avgMarks = attempted.length
        ? Math.round((attempted.reduce((s, r) => s + (r.marksObtained ?? 0), 0) / attempted.length) * 100) / 100
        : 0;
      const correctPct = attempted.length ? Math.round((correct.length / attempted.length) * 10000) / 100 : 0;

      const optionDistribution =
        q.questionType === 'MCQ'
          ? q.options.map((o) => ({
              label: o.label,
              text: o.text,
              isCorrect: o.isCorrect,
              selectedCount: attempted.filter((r) => r.selectedOptionId === o.id).length,
            }))
          : [];

      return {
        questionId: q.id,
        statement: q.statement,
        questionType: q.questionType,
        difficulty: q.difficulty,
        marks: q.marks,
        courseCode: q.course.code,
        chapterTitle: q.chapter.title,
        topicName: q.topic.name,
        totalAttempted: attempted.length,
        correctCount: correct.length,
        incorrectCount: incorrect.length,
        unansweredCount: unanswered.length,
        correctPercentage: correctPct,
        avgMarks,
        optionDistribution,
      };
    });

    res.json(stats);
  } catch (err) {
    res.status(500).json({ error: 'Failed to compute question statistics' });
  }
});

// 8.5 Student-wise Analytics
router.get('/students/:studentId', authorize('SUPER_ADMIN', 'ADMIN', 'ASSESSMENT_MANAGER', 'EVALUATOR'), async (req, res) => {
  try {
    const studentId = Number(req.params.studentId);
    const student = await prisma.user.findUnique({
      where: { id: studentId },
      select: { id: true, name: true, email: true, rollNumber: true, department: true },
    });
    if (!student) return res.status(404).json({ error: 'Student not found' });

    const attempts = await prisma.assessmentAttempt.findMany({
      where: { studentId, status: { in: ['SUBMITTED', 'AUTO_SUBMITTED', 'EVALUATED'] } },
      include: {
        assessment: { include: { course: { select: { id: true, code: true, name: true } } } },
        result: true,
        responses: {
          where: { isAttempted: true },
          include: {
            question: {
              include: {
                course: { select: { id: true, code: true, name: true } },
                chapter: { select: { id: true, title: true } },
                topic: { select: { id: true, name: true } },
              },
            },
          },
        },
      },
      orderBy: { startedAt: 'asc' },
    });

    const allAttemptedResps = attempts.flatMap((a) => a.responses);

    // Group by Topic
    const topicMap = new Map<number, { topicId: number; name: string; obtained: number; max: number; count: number }>();
    for (const r of allAttemptedResps) {
      const t = r.question.topic;
      const cur = topicMap.get(t.id) || { topicId: t.id, name: t.name, obtained: 0, max: 0, count: 0 };
      cur.obtained += r.marksObtained ?? 0;
      cur.max += r.question.marks;
      cur.count += 1;
      topicMap.set(t.id, cur);
    }

    const topicPerformance = Array.from(topicMap.values()).map((t) => ({
      ...t,
      percentage: t.max > 0 ? Math.round((t.obtained / t.max) * 10000) / 100 : 0,
    }));

    const strongTopics = topicPerformance.filter((t) => t.percentage >= 70);
    const weakTopics = topicPerformance.filter((t) => t.percentage < 50);

    res.json({
      student,
      attemptHistory: attempts.map((a) => ({
        attemptId: a.id,
        assessmentTitle: a.assessment.title,
        courseCode: a.assessment.course.code,
        attemptNumber: a.attemptNumber,
        submittedAt: a.submittedAt,
        marksObtained: a.result?.marksObtained ?? 0,
        totalMarks: a.result?.totalMarks ?? a.assessment.totalMarks,
        percentage: a.result?.percentage ?? 0,
        isPassed: a.result?.isPassed ?? false,
      })),
      topicPerformance,
      strongTopics,
      weakTopics,
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load student analytics' });
  }
});

// 8.6 Export Analytics Report (Excel or PDF)
router.get('/export', authorize('SUPER_ADMIN', 'ADMIN', 'ASSESSMENT_MANAGER', 'EVALUATOR'), async (req, res) => {
  try {
    const format = ((req.query.format as string) || 'xlsx').toLowerCase();
    const courseId = req.query.courseId ? Number(req.query.courseId) : undefined;

    const results = await prisma.assessmentResult.findMany({
      where: courseId ? { assessment: { courseId } } : {},
      include: {
        assessment: { include: { course: true } },
        attempt: { include: { student: { select: { name: true, email: true, rollNumber: true } } } },
      },
      orderBy: { createdAt: 'desc' },
    });

    const rows = results.map((r) => ({
      Student: r.attempt.student.name,
      RollNumber: r.attempt.student.rollNumber || '-',
      Email: r.attempt.student.email,
      Course: r.assessment.course.code,
      Assessment: r.assessment.title,
      Attempt: r.attempt.attemptNumber,
      MarksObtained: r.marksObtained,
      TotalMarks: r.totalMarks,
      Percentage: `${r.percentage}%`,
      Status: r.isPassed ? 'PASS' : 'FAIL',
      Evaluation: r.evaluationStatus,
    }));

    if (format === 'pdf') {
      const doc = new PDFDocument({ margin: 40, size: 'A4' });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'attachment; filename="lms_analytics_report.pdf"');
      doc.pipe(res);

      doc.fontSize(18).text('LMS Assessment Analytics Report', { align: 'center' });
      doc.moveDown(0.5);
      doc.fontSize(10).text(`Generated: ${new Date().toLocaleString()} | Total Records: ${rows.length}`, { align: 'center' });
      doc.moveDown(1);

      rows.forEach((row, idx) => {
        doc
          .fontSize(10)
          .text(
            `${idx + 1}. ${row.Student} (${row.RollNumber}) | ${row.Course} - ${row.Assessment} | ${row.MarksObtained}/${row.TotalMarks} (${row.Percentage}) | ${row.Status}`
          );
        doc.moveDown(0.3);
      });

      doc.end();
      return;
    }

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, 'Analytics Report');
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="lms_analytics_report.xlsx"');
    res.send(buf);
  } catch (err) {
    console.error('Export analytics error:', err);
    res.status(500).json({ error: 'Failed to export analytics report' });
  }
});

export default router;
