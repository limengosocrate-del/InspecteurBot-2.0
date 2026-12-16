/* ==========================================================================
   INSPECTEURBOT RDC - ACADÉMIE IGT
   Module Revision Engine: Smart Spaced Repetition & Mastery System
   ========================================================================== */

class RevisionEngine {
  constructor() {}

  getQuestionStatus(record) {
    if (!record || record.vues === 0) return 'NOUVELLE';
    if (record.maitrise < 50) return 'EN APPRENTISSAGE';
    if (record.maitrise < 80) return 'RÉUSSIE';
    return 'MAÎTRISÉE';
  }

  updateMastery(profile, questionId, isCorrect, levelNum = 1, categoryName = '') {
    if (!profile.questions) profile.questions = {};
    
    let record = profile.questions[questionId] || {
      qid: questionId,
      niveau: levelNum,
      vues: 0,
      bonnes: 0,
      mauvaises: 0,
      serie: 0,
      maitrise: 0,
      derniereVue: null,
      prochaineRevision: null
    };

    if (categoryName) record.categorie = categoryName;
    record.vues += 1;
    record.derniereVue = new Date().toISOString();

    if (isCorrect) {
      record.bonnes += 1;
      record.serie += 1;
      record.maitrise = Math.min(100, record.maitrise + 25 + (record.serie * 5));
    } else {
      record.mauvaises += 1;
      record.serie = 0;
      record.maitrise = Math.max(0, record.maitrise - 20);
    }

    // Schedule next revision (Spaced repetition)
    const delayHours = isCorrect ? Math.pow(2, record.serie) * 12 : 1;
    const nextDate = new Date();
    nextDate.setHours(nextDate.getHours() + delayHours);
    record.prochaineRevision = nextDate.toISOString();

    profile.questions[questionId] = record;
    this.recalculateGlobalStats(profile);
  }

  recalculateGlobalStats(profile) {
    const qMap = profile.questions || {};
    const records = Object.values(qMap);
    
    let totalVues = 0;
    let totalBonnes = 0;
    let totalMauvaises = 0;
    let sumMaitrise = 0;

    records.forEach(r => {
      totalVues += r.vues;
      totalBonnes += r.bonnes;
      totalMauvaises += r.mauvaises;
      sumMaitrise += r.maitrise;
    });

    profile.statistiques = {
      vues: totalVues,
      bonnes: totalBonnes,
      mauvaises: totalMauvaises,
      tempsTotal: profile.statistiques ? profile.statistiques.tempsTotal || 0 : 0,
      maitriseGlobale: records.length > 0 ? Math.round(sumMaitrise / records.length) : 0
    };
  }

  selectNextQuestion(questionBank, profile, targetLevel = 1, lastQuestionId = null) {
    const pool = (Array.isArray(questionBank) ? questionBank : []).filter(q => Number(q.niveau) === Number(targetLevel) && (!q.source || q.source === 'FORMATION'));
    if (!pool.length) return null;
    if (!profile.questions) profile.questions = {};
    if (!profile.questionCycles) profile.questionCycles = {};
    let cycle = profile.questionCycles[targetLevel] || { cycle: 1, seenIds: [], initialized: false };
    const seen = new Set((cycle.seenIds || []).map(String));
    if (!cycle.initialized) {
      pool.forEach(q => { const record = profile.questions[String(q.id)]; if (record && Number(record.vues) > 0) seen.add(String(q.id)); });
      cycle.initialized = true;
    }
    let remaining = pool.filter(q => !seen.has(String(q.id)));
    if (!remaining.length) {
      cycle = { cycle: Number(cycle.cycle || 1) + 1, seenIds: [], initialized: true };
      remaining = pool.slice();
    }
    let candidates = remaining.filter(q => String(q.id) !== String(lastQuestionId));
    if (!candidates.length) candidates = remaining;
    const status = q => this.getQuestionStatus(profile.questions[String(q.id)]);
    const newOrWeak = candidates.filter(q => status(q) === 'NOUVELLE' || status(q) === 'EN APPRENTISSAGE');
    const learning = candidates.filter(q => status(q) === 'RÉUSSIE');
    const mastered = candidates.filter(q => status(q) === 'MAÎTRISÉE');
    const selectedPool = newOrWeak.length ? newOrWeak : (learning.length ? learning : (mastered.length ? mastered : candidates));
    const shuffled = selectedPool.slice();
    for (let i = shuffled.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]; }
    const selected = shuffled[0];
    if (!selected) return null;
    cycle.seenIds = Array.from(new Set([...(cycle.seenIds || []).map(String), String(selected.id)]));
    profile.questionCycles[targetLevel] = cycle;
    if (window.persistenceEngine && window.persistenceEngine.storageReady) window.persistenceEngine.saveProfile(profile);
    return selected;
  }

  getRevisionCandidates(questionBank, profile, targetLevel = 1) {
    const pool = (Array.isArray(questionBank) ? questionBank : []).filter(q =>
      q && Number(q.niveau) === Number(targetLevel) &&
      (!q.source || q.source === 'FORMATION') &&
      q.id != null && q.question && Array.isArray(q.choix) && Array.isArray(q.bonne)
    );
    const now = Date.now();
    return pool.filter(q => {
      const record = profile?.questions?.[String(q.id)];
      if (!record || Number(record.vues || 0) <= 0) return false;
      const mastery = Number(record.maitrise || 0);
      const mistakes = Number(record.mauvaises || 0);
      const dueAt = record.prochaineRevision ? new Date(record.prochaineRevision).getTime() : 0;
      const isDue = Number.isFinite(dueAt) && dueAt > 0 && dueAt <= now;
      return mastery < 80 || mistakes > 0 || isDue;
    });
  }

  selectNextRevisionQuestion(questionBank, profile, targetLevel = 1, seenIds = []) {
    const seen = new Set((seenIds || []).map(String));
    const candidates = this.getRevisionCandidates(questionBank, profile, targetLevel)
      .filter(q => !seen.has(String(q.id)));
    if (!candidates.length) return null;
    candidates.sort((a, b) => {
      const ra = profile.questions[String(a.id)] || {};
      const rb = profile.questions[String(b.id)] || {};
      const errorDiff = Number(rb.mauvaises || 0) - Number(ra.mauvaises || 0);
      if (errorDiff) return errorDiff;
      const masteryDiff = Number(ra.maitrise || 0) - Number(rb.maitrise || 0);
      if (masteryDiff) return masteryDiff;
      const da = new Date(ra.prochaineRevision || 0).getTime() || 0;
      const db = new Date(rb.prochaineRevision || 0).getTime() || 0;
      return da - db;
    });
    const first = candidates[0];
    const priority = q => {
      const r = profile.questions[String(q.id)] || {};
      return [Number(r.mauvaises || 0), Number(r.maitrise || 0), new Date(r.prochaineRevision || 0).getTime() || 0].join('|');
    };
    const topPriority = priority(first);
    const tied = candidates.filter(q => priority(q) === topPriority);
    return tied[Math.floor(Math.random() * tied.length)] || first;
  }

}

window.revisionEngine = new RevisionEngine();
