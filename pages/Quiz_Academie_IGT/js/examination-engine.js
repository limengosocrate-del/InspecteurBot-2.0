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
    const examPool = dedicatedExamPool;

    if (!examPool || examPool.length < levelInfo.examReq) {
      this.lastShortage = { niveau: targetLevel, available: examPool?.length || 0, required: levelInfo.examReq };
      console.warn("Banque d'examen insuffisante", this.lastShortage);
      return null;
    }

    // Tirage aléatoire sans répétition pour ce compte et ce niveau jusqu'à épuisement du cycle.
    profile.examQuestionCycles = profile.examQuestionCycles || {};
    let cycle = profile.examQuestionCycles[String(targetLevel)] || { cycle: 1, seenIds: [] };
    const seen = new Set((cycle.seenIds || []).map(String));
    let unseen = examPool.filter(q => !seen.has(String(q.id)));
    if (!unseen.length) { cycle = { cycle: Number(cycle.cycle || 1) + 1, seenIds: [] }; unseen = examPool.slice(); }
    const targetCount = Math.min(levelInfo.examReq, unseen.length);
    const shuffled = unseen.slice();
    for (let i = shuffled.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]; }
    const selectedQuestions = shuffled.slice(0, targetCount);
    profile.examQuestionCycles[String(targetLevel)] = cycle;
    window.persistenceEngine.saveProfile(profile);

    this.currentExamSession = {
      id: (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'exam-' + Date.now() + '-' + Math.random().toString(36).slice(2),
      niveau: targetLevel,
      grade: levelInfo.grade,
      cycle: cycle.cycle,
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

    session.answers.push({ qid: q.id, choiceIds, isCorrect });
    const profile = window.persistenceEngine.getProfile();
    profile.examQuestionCycles = profile.examQuestionCycles || {};
    const cycle = profile.examQuestionCycles[String(session.niveau)] || { cycle: session.cycle || 1, seenIds: [] };
    cycle.seenIds = Array.from(new Set([...(cycle.seenIds || []).map(String), String(q.id)]));
    profile.examQuestionCycles[String(session.niveau)] = cycle;
    window.persistenceEngine.saveProfile(profile);

    session.currentIndex++;

    if (Number(profile.examenVies ?? 5) <= 0) {
      session.viesEpuisees = true;
      return this.finalizeExam();
    }
    if (session.currentIndex >= session.questions.length) {
      return this.finalizeExam();
    }

    return { sessionOver: false, nextQuestion: session.questions[session.currentIndex] };
  }

  finalizeExam() {
    const session = this.currentExamSession;
    const total = session.questions.length;
    const scorePct = Math.round((session.bonnes / total) * 100);
    const isPassed = !session.viesEpuisees && scorePct >= 80;

    const endTime = new Date();
    const durationSec = Math.round((endTime - session.startTime) / 1000);

    const examResult = {
      type: 'EXAMEN_PASSAGE',
      score: scorePct,
      reussi: isPassed,
      questions: total,
      reponsesTraitees: session.currentIndex,
      bonnes: session.bonnes,
      mauvaises: session.mauvaises,
      temps: durationSec,
      date: new Date().toISOString().split('T')[0],
      sessionId: session.id,
      cycle: session.cycle,
      niveau: session.niveau,
      grade: session.grade
    };

    const profile = window.persistenceEngine.getProfile();
    if (!profile.examens) profile.examens = [];
    profile.examens.unshift(examResult);
    if (profile.examens.length > 200) profile.examens.length = 200;

    // Enregistrer le passage et déterminer précisément le niveau éventuellement débloqué.
    const previousLevel = Number(profile.niveauActuel || 1);
    const unlocked = isPassed && previousLevel === Number(session.niveau) ? window.niveauEngine.unlockNextLevel(profile) : false;
    examResult.niveauDebloque = unlocked ? Number(profile.niveauActuel) : null;
    examResult.viesEpuisees = Boolean(session.viesEpuisees);
    examResult.reponsesTraitees = Number(session.currentIndex || 0);

    window.persistenceEngine.saveProfile(profile);
    if (window.interfaceEngine?.syncAcademyProgress) {
      window.interfaceEngine.syncAcademyProgress(profile).catch(err => console.warn('Progression de niveau non synchronisée:', err));
    }
    this.currentExamSession = null;

    return { sessionOver: true, result: examResult };
  }
}

window.examinationEngine = new ExaminationEngine();
