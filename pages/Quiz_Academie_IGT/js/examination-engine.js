/* ==========================================================================
   INSPECTEURBOT RDC - ACADÉMIE IGT
   Module Examination Engine: Official Grade Pass Examinations
   ========================================================================== */

class ExaminationEngine {
  constructor() {
    this.currentExamSession = null;
  }

  startExam(questionBank, profile, targetLevel = 1) {
    const levelInfo = window.niveauEngine.getLevelInfo(targetLevel);
    const dedicatedExamPool = questionBank.filter(q => Number(q.niveau) === Number(targetLevel) && q.source === 'EXAMEN');
    // En attendant une banque d'examen dédiée, les questions de formation du niveau servent de base d'évaluation.
    const examPool = dedicatedExamPool.length
      ? dedicatedExamPool
      : questionBank.filter(q => Number(q.niveau) === Number(targetLevel) && (!q.source || q.source === 'FORMATION'));

    if (!examPool || examPool.length < levelInfo.examReq) {
      this.lastShortage = { niveau: targetLevel, available: examPool?.length || 0, required: levelInfo.examReq };
      console.warn("Banque d'examen insuffisante", this.lastShortage);
      return null;
    }

    // L'examen ne démarre que si le nombre officiel de questions est réellement disponible.
    const targetCount = levelInfo.examReq;
    const selectedQuestions = [...examPool].sort(() => Math.random() - 0.5).slice(0, targetCount);

    this.currentExamSession = {
      niveau: targetLevel,
      grade: levelInfo.grade,
      questions: selectedQuestions.map(q => ({ ...q, source: 'EXAMEN' })),
      currentIndex: 0,
      bonnes: 0,
      mauvaises: 0,
      startTime: new Date(),
      answers: []
    };

    return this.currentExamSession;
  }

  recordExamAnswer(choiceIds) {
    if (!this.currentExamSession) return null;

    const session = this.currentExamSession;
    const q = session.questions[session.currentIndex];
    
    const isCorrect = choiceIds.length === q.bonne.length && choiceIds.every(id => q.bonne.includes(id));

    if (isCorrect) {
      session.bonnes++;
    } else {
      session.mauvaises++;
    }

    session.answers.push({
      qid: q.id,
      choiceIds,
      isCorrect
    });

    session.currentIndex++;

    if (session.currentIndex >= session.questions.length) {
      return this.finalizeExam();
    }

    return { sessionOver: false, nextQuestion: session.questions[session.currentIndex] };
  }

  finalizeExam() {
    const session = this.currentExamSession;
    const total = session.questions.length;
    const scorePct = Math.round((session.bonnes / total) * 100);
    const isPassed = scorePct >= 80;

    const endTime = new Date();
    const durationSec = Math.round((endTime - session.startTime) / 1000);

    const examResult = {
      score: scorePct,
      reussi: isPassed,
      questions: total,
      bonnes: session.bonnes,
      mauvaises: session.mauvaises,
      temps: durationSec,
      date: new Date().toISOString().split('T')[0],
      niveau: session.niveau,
      grade: session.grade
    };

    const profile = window.persistenceEngine.getProfile();
    if (!profile.examens) profile.examens = [];
    profile.examens.unshift(examResult);

    // If passed, check unlocking next level!
    if (isPassed) {
      window.niveauEngine.unlockNextLevel(profile);
    }

    window.persistenceEngine.saveProfile(profile);
    if (window.interfaceEngine?.syncAcademyProgress) {
      window.interfaceEngine.syncAcademyProgress(profile).catch(err => console.warn('Progression de niveau non synchronisée:', err));
    }
    this.currentExamSession = null;

    return { sessionOver: true, result: examResult };
  }
}

window.examinationEngine = new ExaminationEngine();
